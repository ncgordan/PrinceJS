"use strict";

// Interfaz del editor de niveles: herramientas, paneles, ratón, teclado, ficheros y "Probar".

PrinceJS.Editor.DRAFT_KEY = "princejs-editor-draft";
PrinceJS.Editor.ZOOMS = [1, 1.5, 2, 3, 4];
PrinceJS.Editor.MARGIN_X = PrinceJS.ROOM_WIDTH;
PrinceJS.Editor.MARGIN_Y = PrinceJS.ROOM_HEIGHT;

PrinceJS.Editor.App = function () {
  this.model = new PrinceJS.Editor.Model();
  this.tool = "paint";
  this.brush = { element: PrinceJS.Level.TILE_FLOOR, modifier: 0 };
  this.selection = null;
  this.picking = false;
  this.sharedEvents = true;
  this.hover = null;
  this.fileHandle = null;
  this.fileName = null;
  this.levelId = null;
  this.stroke = null;
  this.pan = null;
  this.buildQueued = false;

  this.$ = (id) => document.getElementById(id);
  this.viewport = this.$("viewport");
  this.stage = this.$("stage");
  this.phaserBox = this.$("phaser");
  this.overlay = this.$("overlay");

  this.render = new PrinceJS.Editor.Render(this.phaserBox, () => this.start());
};

PrinceJS.Editor.App.prototype = {
  // ---- Arranque ----------------------------------------------------------------------

  start: function () {
    this.bindToolbar();
    this.bindMouse();
    this.bindKeyboard();
    window.addEventListener("resize", () => this.layout());
    this.viewport.addEventListener("scroll", () => this.drawOverlay());

    let draft;
    try {
      draft = JSON.parse(window.localStorage.getItem(PrinceJS.Editor.DRAFT_KEY) || "null");
    } catch (err) {
      draft = null;
    }
    if (draft && draft.level) {
      this.loadLevel(draft.level, draft.fileName, draft.levelId);
      this.model.dirty = !!draft.dirty;
      this.setStatus("Recuperado el último borrador.");
    } else {
      this.loadLevel(PrinceJS.Editor.Model.newLevel(), null, null);
    }
    this.setTool("paint");
    this.buildPalette();
    this.updateBrush();
    setInterval(() => {
      if (this.$("chkAnimate").checked) {
        this.render.animate();
      }
    }, 100);
  },

  loadLevel: function (level, fileName, levelId) {
    this.model.load(level);
    this.fileName = fileName || null;
    this.levelId = levelId !== undefined && levelId !== null ? levelId : level.id || null;
    this.fileHandle = null;
    this.selection = null;
    this.picking = false;
    this.rebuild(true);
    this.refreshPanels();
    this.centerOn(this.model.level.prince.room);
  },

  // ---- Cambios ----------------------------------------------------------------------

  rebuild: function (now) {
    if (now) {
      this.buildQueued = false;
      this.render.build(this.model.level);
      this.layout();
      return;
    }
    if (this.buildQueued) {
      return;
    }
    this.buildQueued = true;
    window.requestAnimationFrame(() => {
      if (this.buildQueued) {
        this.rebuild(true);
      }
    });
  },

  changed: function (options = {}) {
    this.model.dirty = true;
    if (options.rebuild !== false) {
      this.rebuild(!!options.now);
    }
    if (options.palette) {
      this.buildPalette();
      this.updateBrush();
    }
    this.refreshPanels();
    this.saveDraft();
  },

  saveDraft: function () {
    clearTimeout(this.draftTimer);
    this.draftTimer = setTimeout(() => {
      try {
        window.localStorage.setItem(
          PrinceJS.Editor.DRAFT_KEY,
          JSON.stringify({
            level: this.model.level,
            fileName: this.fileName,
            levelId: this.levelId,
            dirty: this.model.dirty
          })
        );
      } catch (err) {
        // Sin espacio en localStorage: no es grave
      }
    }, 300);
  },

  refreshPanels: function () {
    this.renderLevelProps();
    this.renderSelection();
    this.renderPrince();
    this.renderWarnings();
    this.updateStatus();
    this.$("btnUndo").disabled = !this.model.undoStack.length;
    this.$("btnRedo").disabled = !this.model.redoStack.length;
    this.drawOverlay();
  },

  setStatus: function (text) {
    this.statusMessage = text;
    this.updateStatus();
    clearTimeout(this.statusTimer);
    this.statusTimer = setTimeout(() => {
      this.statusMessage = null;
      this.updateStatus();
    }, 4000);
  },

  updateStatus: function () {
    let name = this.suggestedName();
    let text = name + (this.model.dirty ? " ● sin guardar" : "");
    if (this.statusMessage) {
      text = this.statusMessage + " · " + text;
    }
    this.$("status").textContent = text;
    document.title = (this.model.dirty ? "● " : "") + name + " · Editor PrinceJS";
  },

  suggestedName: function () {
    if (this.model.level && this.model.level.file) {
      return this.model.level.file + ".json";
    }
    if (this.levelId) {
      return "level" + this.levelId + ".json";
    }
    return this.fileName || "nivel.json";
  },

  // ---- Geometría ---------------------------------------------------------------------

  layout: function () {
    let z = this.render.zoom;
    let MX = PrinceJS.Editor.MARGIN_X;
    let MY = PrinceJS.Editor.MARGIN_Y;
    let w = this.render.pixelWidth || PrinceJS.ROOM_WIDTH;
    let h = this.render.pixelHeight || PrinceJS.ROOM_HEIGHT;
    this.stage.style.width = (w + 2 * MX) * z + "px";
    this.stage.style.height = (h + 2 * MY) * z + "px";
    this.phaserBox.style.left = MX * z + "px";
    this.phaserBox.style.top = MY * z + "px";
    this.$("zoomLabel").textContent = z + "×";

    let rect = this.viewport.getBoundingClientRect();
    let mainRect = this.viewport.parentElement.getBoundingClientRect();
    let dpr = window.devicePixelRatio || 1;
    this.overlay.style.left = rect.left - mainRect.left + "px";
    this.overlay.style.top = rect.top - mainRect.top + "px";
    this.overlay.style.width = this.viewport.clientWidth + "px";
    this.overlay.style.height = this.viewport.clientHeight + "px";
    this.overlay.width = Math.round(this.viewport.clientWidth * dpr);
    this.overlay.height = Math.round(this.viewport.clientHeight * dpr);
    this.drawOverlay();
  },

  toScreen: function (lx, ly) {
    let z = this.render.zoom;
    return {
      x: (lx + PrinceJS.Editor.MARGIN_X) * z - this.viewport.scrollLeft,
      y: (ly + PrinceJS.Editor.MARGIN_Y) * z - this.viewport.scrollTop
    };
  },

  cellFromEvent: function (e) {
    let rect = this.stage.getBoundingClientRect();
    let z = this.render.zoom;
    let lx = (e.clientX - rect.left) / z - PrinceJS.Editor.MARGIN_X;
    let ly = (e.clientY - rect.top) / z - PrinceJS.Editor.MARGIN_Y;
    let rx = Math.floor(lx / PrinceJS.ROOM_WIDTH);
    let ry = Math.floor(ly / PrinceJS.ROOM_HEIGHT);
    let col = Math.floor((lx - rx * PrinceJS.ROOM_WIDTH) / PrinceJS.BLOCK_WIDTH);
    let row = Math.floor((ly - ry * PrinceJS.ROOM_HEIGHT) / PrinceJS.BLOCK_HEIGHT);
    col = Math.max(0, Math.min(9, col));
    row = Math.max(0, Math.min(2, row));
    let room = this.model.roomAt(rx, ry);
    return { rx, ry, col, row, location: row * 10 + col, room: room ? room.id : null };
  },

  blockRect: function (roomId, location) {
    let pos = this.model.roomPos(roomId);
    if (!pos) {
      return null;
    }
    let x = pos.x * PrinceJS.ROOM_WIDTH + (location % 10) * PrinceJS.BLOCK_WIDTH;
    let y = pos.y * PrinceJS.ROOM_HEIGHT + Math.floor(location / 10) * PrinceJS.BLOCK_HEIGHT;
    return { x, y, w: PrinceJS.BLOCK_WIDTH, h: PrinceJS.BLOCK_HEIGHT };
  },

  centerOn: function (roomId, location) {
    let pos = this.model.roomPos(roomId);
    if (!pos) {
      return;
    }
    let z = this.render.zoom;
    let lx = pos.x * PrinceJS.ROOM_WIDTH + (location !== undefined ? (location % 10) * 32 : 160);
    let ly = pos.y * PrinceJS.ROOM_HEIGHT + (location !== undefined ? Math.floor(location / 10) * 63 : 95);
    this.viewport.scrollLeft = (lx + PrinceJS.Editor.MARGIN_X) * z - this.viewport.clientWidth / 2;
    this.viewport.scrollTop = (ly + PrinceJS.Editor.MARGIN_Y) * z - this.viewport.clientHeight / 2;
    this.drawOverlay();
  },

  setZoom: function (zoom, anchor) {
    let old = this.render.zoom;
    if (zoom === old) {
      return;
    }
    let vw = this.viewport.clientWidth;
    let vh = this.viewport.clientHeight;
    let ax = anchor ? anchor.x : vw / 2;
    let ay = anchor ? anchor.y : vh / 2;
    let cx = (this.viewport.scrollLeft + ax) / old;
    let cy = (this.viewport.scrollTop + ay) / old;
    this.render.setZoom(zoom);
    this.layout();
    this.viewport.scrollLeft = cx * zoom - ax;
    this.viewport.scrollTop = cy * zoom - ay;
    this.drawOverlay();
  },

  stepZoom: function (dir, anchor) {
    let zooms = PrinceJS.Editor.ZOOMS;
    let i = zooms.indexOf(this.render.zoom);
    i = Math.max(0, Math.min(zooms.length - 1, (i < 0 ? 2 : i) + dir));
    this.setZoom(zooms[i], anchor);
  },

  // ---- Capa de ayudas (rejilla, selección, conexiones) ---------------------------------

  drawOverlay: function () {
    let canvas = this.overlay;
    let ctx = canvas.getContext("2d");
    let dpr = window.devicePixelRatio || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!this.model.level) {
      return;
    }
    ctx.scale(dpr, dpr);
    let z = this.render.zoom;
    let model = this.model;
    let RW = PrinceJS.ROOM_WIDTH;
    let RH = PrinceJS.ROOM_HEIGHT;

    // Habitaciones y celdas vacías
    let showCells = this.tool === "rooms";
    for (let y = -1; y <= model.height; y++) {
      for (let x = -1; x <= model.width; x++) {
        let room = model.roomAt(x, y);
        let p = this.toScreen(x * RW, y * RH);
        if (room) {
          ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
          ctx.lineWidth = 1;
          ctx.strokeRect(p.x + 0.5, p.y + 0.5, RW * z - 1, RH * z - 1);
          ctx.font = "bold 12px system-ui, sans-serif";
          let label = String(room.id);
          let tw = ctx.measureText(label).width + 10;
          ctx.fillStyle = "rgba(0, 0, 0, 0.65)";
          ctx.fillRect(p.x + 4, p.y + 4, tw, 18);
          ctx.fillStyle = "#f5c97a";
          ctx.fillText(label, p.x + 9, p.y + 17);
        } else if (showCells && this.isNextToRoom(x, y)) {
          ctx.setLineDash([6, 6]);
          ctx.strokeStyle = "rgba(245, 201, 122, 0.45)";
          ctx.strokeRect(p.x + 4, p.y + 4, RW * z - 8, RH * z - 8);
          ctx.setLineDash([]);
          ctx.fillStyle = "rgba(245, 201, 122, 0.6)";
          ctx.font = 16 * Math.min(2, z) + "px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("+ habitación", p.x + (RW * z) / 2, p.y + (RH * z) / 2 + 6);
          ctx.textAlign = "start";
        }
      }
    }

    // Conexiones de eventos
    let showAll = this.$("chkAllLinks").checked;
    let buttons = model.buttons();
    let sel = this.selection;

    // Parejas de puertas interiores
    let portals = model.portals();
    portals.forEach((p) => {
      let selected = sel && sel.kind === "tile" && sel.room === p.room && sel.location === p.location;
      model.portalPartners(p.room, p.location).forEach((q) => {
        let partnerSelected = sel && sel.kind === "tile" && sel.room === q.room && sel.location === q.location;
        // Cada pareja se dibuja una vez (desde la primera puerta de la lista)
        if (portals.indexOf(p) < portals.findIndex((x) => x.room === q.room && x.location === q.location)) {
          if (showAll || selected || partnerSelected) {
            this.drawPortalLink(ctx, p, q, p.pair);
          }
        }
      });
    });
    buttons.forEach((b) => {
      let selectedButton = sel && sel.kind === "tile" && sel.room === b.room && sel.location === b.location;
      let targets = model.chain(b.tile.modifier);
      let selectedTarget =
        sel && sel.kind === "tile" && targets.some((t) => t.room === sel.room && t.location === sel.location);
      if (!showAll && !selectedButton && !selectedTarget) {
        return;
      }
      targets.forEach((t) => {
        this.drawLink(ctx, b, t, selectedButton || selectedTarget ? 1 : 0.45);
      });
    });

    // Objetivos posibles al elegir destino
    if (this.picking) {
      model.level.room.forEach((room) => {
        if (!room || room.id <= 0) {
          return;
        }
        room.tile.forEach((t, location) => {
          if (PrinceJS.Editor.TRIGGER_TARGETS.includes(t.element)) {
            this.strokeBlock(ctx, room.id, location, "#6ab0ff", 2, true);
          }
        });
      });
    }

    // Etiquetas de guardias y príncipe
    model.level.guards.forEach((g) => {
      let r = this.blockRect(g.room, g.location);
      if (!r) {
        return;
      }
      let p = this.toScreen(r.x, r.y);
      this.tag(ctx, p.x + 2, p.y + 2, "⚔ " + (g.skill || 0), "#e06a58");
    });
    let prince = model.level.prince;
    let pr = this.blockRect(prince.room, prince.location);
    if (pr) {
      let p = this.toScreen(pr.x, pr.y);
      this.tag(ctx, p.x + 2, p.y + 2, "♚ inicio", "#8fcf7a");
    }

    // Selección
    if (sel) {
      if (sel.kind === "tile") {
        this.strokeBlock(ctx, sel.room, sel.location, "#f5c97a", 3);
      } else if (sel.kind === "room") {
        let pos = model.roomPos(sel.room);
        if (pos) {
          let p = this.toScreen(pos.x * RW, pos.y * RH);
          ctx.strokeStyle = "#f5c97a";
          ctx.lineWidth = 3;
          ctx.strokeRect(p.x + 1.5, p.y + 1.5, RW * z - 3, RH * z - 3);
        }
      } else if (sel.kind === "guard" && sel.guard) {
        this.strokeBlock(ctx, sel.guard.room, sel.guard.location, "#e06a58", 3);
      }
    }

    // Cursor
    let h = this.hover;
    if (h && h.room && this.tool !== "rooms") {
      if (this.tool === "paint" && !this.picking) {
        let r = this.blockRect(h.room, h.location);
        let p = this.toScreen(r.x, r.y - 13);
        ctx.globalAlpha = 0.55;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(this.brushCanvas(), p.x, p.y, 60 * z, 79 * z);
        ctx.globalAlpha = 1;
      }
      this.strokeBlock(ctx, h.room, h.location, "rgba(255, 255, 255, 0.85)", 1);
    }
  },

  isNextToRoom: function (x, y) {
    let m = this.model;
    if (!m.roomIds().length) {
      return x === 0 && y === 0;
    }
    return !!(m.roomAt(x - 1, y) || m.roomAt(x + 1, y) || m.roomAt(x, y - 1) || m.roomAt(x, y + 1));
  },

  strokeBlock: function (ctx, roomId, location, color, width, dashed) {
    let r = this.blockRect(roomId, location);
    if (!r) {
      return;
    }
    let z = this.render.zoom;
    let p = this.toScreen(r.x, r.y);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    if (dashed) {
      ctx.setLineDash([4, 3]);
    }
    ctx.strokeRect(p.x + width / 2, p.y + width / 2, r.w * z - width, r.h * z - width);
    ctx.setLineDash([]);
  },

  tag: function (ctx, x, y, text, color) {
    ctx.font = "bold 11px system-ui, sans-serif";
    let w = ctx.measureText(text).width + 8;
    ctx.fillStyle = "rgba(0, 0, 0, 0.7)";
    ctx.fillRect(x, y, w, 16);
    ctx.fillStyle = color;
    ctx.fillText(text, x + 4, y + 12);
  },

  drawPortalLink: function (ctx, a, b, pair) {
    let ra = this.blockRect(a.room, a.location);
    let rb = this.blockRect(b.room, b.location);
    if (!ra || !rb) {
      return;
    }
    let p1 = this.toScreen(ra.x + 16, ra.y + 30);
    let p2 = this.toScreen(rb.x + 16, rb.y + 30);
    ctx.strokeStyle = "rgba(190, 140, 255, 0.9)";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
    ctx.setLineDash([]);
    [p1, p2].forEach((p) => this.tag(ctx, p.x - 10, p.y - 8, "⇅" + pair, "#be8cff"));
  },

  drawLink: function (ctx, button, target, alpha) {
    let a = this.blockRect(button.room, button.location);
    let b = this.blockRect(target.room, target.location);
    if (!a || !b) {
      return;
    }
    let z = this.render.zoom;
    let colors = {};
    colors[PrinceJS.Level.TILE_RAISE_BUTTON] = "106, 207, 122";
    colors[PrinceJS.Level.TILE_DROP_BUTTON] = "224, 106, 88";
    colors[PrinceJS.Level.TILE_STUCK_BUTTON] = "245, 201, 122";
    let color = "rgba(" + (colors[button.tile.element] || "255, 255, 255") + ", " + alpha + ")";
    let p1 = this.toScreen(a.x + 16, a.y + 50);
    let p2 = this.toScreen(b.x + 16, b.y + 32);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    let mx = (p1.x + p2.x) / 2;
    let my = Math.min(p1.y, p2.y) - 30 * z;
    ctx.quadraticCurveTo(mx, my, p2.x, p2.y);
    ctx.stroke();
    let angle = Math.atan2(p2.y - my, p2.x - mx);
    ctx.beginPath();
    ctx.moveTo(p2.x, p2.y);
    ctx.lineTo(p2.x - 10 * Math.cos(angle - 0.4), p2.y - 10 * Math.sin(angle - 0.4));
    ctx.lineTo(p2.x - 10 * Math.cos(angle + 0.4), p2.y - 10 * Math.sin(angle + 0.4));
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(p1.x, p1.y, 4, 0, Math.PI * 2);
    ctx.fill();
  },

  // ---- Herramientas y paleta -------------------------------------------------------------

  setTool: function (tool) {
    this.tool = tool;
    this.picking = false;
    document.querySelectorAll("#tools button").forEach((b) => {
      b.classList.toggle("active", b.dataset.tool === tool);
    });
    if (tool === "rooms" && this.selection && this.selection.kind !== "room") {
      this.selection = null;
    }
    this.viewport.style.cursor = tool === "paint" ? "crosshair" : "default";
    this.refreshPanels();
  },

  buildPalette: function () {
    let box = this.$("palette");
    box.innerHTML = "";
    let type = this.model.level ? this.model.level.type : 0;
    PrinceJS.Editor.TILES.forEach((info) => {
      let item = document.createElement("div");
      item.className = "item" + (info.el === this.brush.element ? " active" : "");
      item.title = info.name + " (elemento " + info.el + ")";
      let mod = info.mods.length ? info.mods[0].v : 0;
      if (info.el === this.brush.element && !info.event) {
        mod = this.brush.modifier;
      }
      item.appendChild(this.render.thumbnail(info.el, mod, type));
      let label = document.createElement("span");
      label.textContent = info.name;
      item.appendChild(label);
      item.addEventListener("click", () => {
        let modifier = info.event ? -1 : info.mods.length ? info.mods[0].v : 0;
        if (info.portal) {
          modifier = this.model.freePortalPair();
        }
        this.setBrush(info.el, modifier);
        if (this.tool !== "paint") {
          this.setTool("paint");
        }
      });
      box.appendChild(item);
    });
  },

  setBrush: function (element, modifier) {
    this.brush = { element, modifier };
    this.buildPalette();
    this.updateBrush();
    this.drawOverlay();
  },

  brushCanvas: function () {
    if (!this._brushCanvas) {
      this._brushCanvas = document.createElement("canvas");
    }
    let mod = this.brush.modifier < 0 ? 0 : this.brush.modifier;
    return this.render.thumbnail(this.brush.element, mod, this.model.level.type, this._brushCanvas);
  },

  updateBrush: function () {
    let box = this.$("brushInfo");
    box.innerHTML = "";
    let info = PrinceJS.Editor.tileInfo(this.brush.element);
    let canvasBox = document.createElement("div");
    canvasBox.className = "canvasBox";
    let canvas = this.render.thumbnail(
      this.brush.element,
      Math.max(0, this.brush.modifier),
      this.model.level ? this.model.level.type : 0
    );
    canvasBox.appendChild(canvas);
    box.appendChild(canvasBox);
    let fields = document.createElement("div");
    fields.className = "fields";
    let name = document.createElement("strong");
    name.textContent = info.name;
    fields.appendChild(name);
    fields.appendChild(
      this.modifierSelect(this.brush.element, this.brush.modifier, true, (v) => {
        this.brush.modifier = v;
        this.updateBrush();
        this.buildPalette();
      })
    );
    let hint = document.createElement("p");
    hint.className = "hint";
    hint.textContent = "Clic: pintar · Arrastrar: pintar varias · Clic derecho: copiar casilla";
    fields.appendChild(hint);
    box.appendChild(fields);
  },

  // Desplegable de modificador. Para botones, el modificador es el número de evento.
  modifierSelect: function (element, value, forBrush, onChange) {
    let select = document.createElement("select");
    let info = PrinceJS.Editor.tileInfo(element);
    let options = [];
    if (info.event) {
      if (forBrush) {
        options.push({ v: -1, name: "Evento nuevo en cada botón" });
      }
      let seen = new Set();
      this.model.buttons().forEach((b) => {
        let e = b.tile.modifier;
        if (!seen.has(e)) {
          seen.add(e);
          let n = this.model.chain(e).length;
          options.push({ v: e, name: "Evento " + e + " (" + n + " destino" + (n === 1 ? "" : "s") + ")" });
        }
      });
      options.sort((a, b) => a.v - b.v);
    } else {
      options = info.mods.slice();
    }
    if (!options.some((o) => o.v === value)) {
      options.push({ v: value, name: "Valor " + value });
    }
    options.forEach((o) => {
      let opt = document.createElement("option");
      opt.value = o.v;
      opt.textContent = o.name;
      opt.selected = o.v === value;
      select.appendChild(opt);
    });
    select.addEventListener("change", () => onChange(parseInt(select.value, 10)));
    return select;
  },

  // ---- Ratón -----------------------------------------------------------------------------

  bindMouse: function () {
    let vp = this.viewport;
    vp.addEventListener("contextmenu", (e) => e.preventDefault());
    vp.addEventListener("mousedown", (e) => this.onMouseDown(e));
    window.addEventListener("mousemove", (e) => this.onMouseMove(e));
    window.addEventListener("mouseup", (e) => this.onMouseUp(e));
    vp.addEventListener("mouseleave", () => {
      this.hover = null;
      this.$("hover").innerHTML = "&nbsp;";
      this.drawOverlay();
    });
    vp.addEventListener(
      "wheel",
      (e) => {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          let rect = vp.getBoundingClientRect();
          this.stepZoom(e.deltaY < 0 ? 1 : -1, { x: e.clientX - rect.left, y: e.clientY - rect.top });
        }
      },
      { passive: false }
    );
  },

  onMouseDown: function (e) {
    if (e.target !== this.stage && !this.stage.contains(e.target)) {
      return;
    }
    if (document.activeElement && document.activeElement !== document.body) {
      document.activeElement.blur();
    }
    if (e.button === 1 || (e.button === 0 && this.spaceDown)) {
      e.preventDefault();
      this.pan = { x: e.clientX, y: e.clientY, sl: this.viewport.scrollLeft, st: this.viewport.scrollTop };
      this.viewport.style.cursor = "grabbing";
      return;
    }
    let cell = this.cellFromEvent(e);

    if (e.button === 2) {
      if (cell.room) {
        let tile = this.model.tile(cell.room, cell.location);
        this.setBrush(tile.element, tile.modifier);
        this.setStatus("Pincel: " + PrinceJS.Editor.tileName(tile.element));
      }
      return;
    }
    if (e.button !== 0) {
      return;
    }

    if (this.picking) {
      this.addTarget(cell);
      return;
    }

    switch (this.tool) {
      case "paint":
        if (!cell.room) {
          return;
        }
        this.model.snapshot();
        this.stroke = { changed: false, last: null };
        this.paintAt(cell);
        break;
      case "select":
        this.selection = cell.room ? { kind: "tile", room: cell.room, location: cell.location } : null;
        this.refreshPanels();
        break;
      case "rooms":
        this.roomClick(cell);
        break;
      case "guard":
        this.guardClick(cell);
        break;
      case "prince":
        this.princeClick(cell);
        break;
    }
  },

  onMouseMove: function (e) {
    if (this.pan) {
      this.viewport.scrollLeft = this.pan.sl - (e.clientX - this.pan.x);
      this.viewport.scrollTop = this.pan.st - (e.clientY - this.pan.y);
      return;
    }
    if (!this.stage.contains(e.target) && e.target !== this.stage && !this.stroke) {
      return;
    }
    let cell = this.cellFromEvent(e);
    let key = cell.room + ":" + cell.location;
    if (!this.hover || this.hover.key !== key) {
      this.hover = cell.room ? Object.assign({ key }, cell) : null;
      this.showHoverInfo(cell);
      this.drawOverlay();
    }
    if (this.stroke && cell.room) {
      this.paintAt(cell);
    }
  },

  onMouseUp: function () {
    if (this.pan) {
      this.pan = null;
      this.viewport.style.cursor = this.tool === "paint" ? "crosshair" : "default";
    }
    if (this.stroke) {
      if (!this.stroke.changed) {
        this.model.undoStack.pop();
      }
      this.stroke = null;
      this.refreshPanels();
    }
  },

  showHoverInfo: function (cell) {
    let el = this.$("hover");
    if (!cell.room) {
      el.textContent =
        this.tool === "rooms" ? "Fuera del mapa: clic junto a una habitación para crear otra" : "Sin habitación";
      return;
    }
    let tile = this.model.tile(cell.room, cell.location);
    let text =
      "Habitación " +
      cell.room +
      " · casilla " +
      (cell.location + 1) +
      " (fila " +
      (cell.row + 1) +
      ", columna " +
      (cell.col + 1) +
      ") · " +
      PrinceJS.Editor.tileName(tile.element) +
      " · modificador " +
      tile.modifier;
    let guard = this.model.guardAt(cell.room, cell.location);
    if (guard) {
      text += " · guardia";
    }
    el.textContent = text;
  },

  paintAt: function (cell) {
    let key = cell.room + ":" + cell.location;
    if (this.stroke.last === key) {
      return;
    }
    this.stroke.last = key;
    if (this.model.setTile(cell.room, cell.location, this.brush.element, this.brush.modifier)) {
      this.stroke.changed = true;
      this.model.dirty = true;
      this.rebuild();
      this.saveDraft();
    }
  },

  roomClick: function (cell) {
    if (cell.room) {
      this.selection = { kind: "room", room: cell.room };
      this.refreshPanels();
      return;
    }
    let { rx, ry } = cell;
    let inside = rx >= -1 && ry >= -1 && rx <= this.model.width && ry <= this.model.height;
    if (!inside || (!this.isNextToRoom(rx, ry) && this.model.roomIds().length)) {
      this.setStatus("Las habitaciones nuevas deben estar junto a otra.");
      return;
    }
    this.model.snapshot();
    let shiftX = rx < 0 ? 1 : 0;
    let shiftY = ry < 0 ? 1 : 0;
    let room = this.model.addRoom(rx, ry);
    this.selection = { kind: "room", room: room.id };
    this.changed({ now: true });
    if (shiftX || shiftY) {
      let z = this.render.zoom;
      this.viewport.scrollLeft += shiftX * PrinceJS.ROOM_WIDTH * z;
      this.viewport.scrollTop += shiftY * PrinceJS.ROOM_HEIGHT * z;
    }
    this.setStatus("Habitación " + room.id + " creada.");
  },

  guardClick: function (cell) {
    if (!cell.room) {
      return;
    }
    let existing = this.model.guardAt(cell.room, cell.location);
    if (existing) {
      this.selection = { kind: "guard", guard: existing };
      this.refreshPanels();
      return;
    }
    this.model.snapshot();
    let defaults = this.lastGuard ? PrinceJS.Editor.Model.clone(this.lastGuard) : null;
    let guard = this.model.placeGuard(cell.room, cell.location, defaults);
    this.selection = { kind: "guard", guard };
    this.changed();
  },

  princeClick: function (cell) {
    if (!cell.room) {
      return;
    }
    this.model.snapshot();
    this.model.level.prince.room = cell.room;
    this.model.level.prince.location = cell.location;
    this.changed();
  },

  addTarget: function (cell) {
    let sel = this.selection;
    this.picking = false;
    if (!cell.room || !sel || sel.kind !== "tile") {
      this.refreshPanels();
      return;
    }
    let tile = this.model.tile(sel.room, sel.location);
    let targets = this.model.chain(tile.modifier).map((t) => ({ room: t.room, location: t.location }));
    if (targets.some((t) => t.room === cell.room && t.location === cell.location)) {
      this.setStatus("Ese destino ya estaba.");
      this.refreshPanels();
      return;
    }
    let target = this.model.tile(cell.room, cell.location);
    if (!PrinceJS.Editor.TRIGGER_TARGETS.includes(target.element)) {
      this.setStatus("Aviso: el destino no es un rastrillo ni una puerta de salida.");
    }
    this.model.snapshot();
    targets.push({ room: cell.room, location: cell.location });
    this.model.setButtonTargets(sel.room, sel.location, targets, this.sharedEvents);
    this.changed({ rebuild: false });
  },

  // ---- Teclado -----------------------------------------------------------------------------

  bindKeyboard: function () {
    window.addEventListener("keydown", (e) => {
      let typing = ["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName);
      let ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.key.toLowerCase() === "s") {
        e.preventDefault();
        this.save(e.shiftKey);
        return;
      }
      if (typing) {
        return;
      }
      if (ctrl && e.key.toLowerCase() === "z") {
        e.preventDefault();
        e.shiftKey ? this.redo() : this.undo();
        return;
      }
      if (ctrl && e.key.toLowerCase() === "y") {
        e.preventDefault();
        this.redo();
        return;
      }
      if (ctrl) {
        return;
      }
      let tools = { b: "paint", v: "select", r: "rooms", g: "guard", p: "prince" };
      let k = e.key.toLowerCase();
      if (tools[k]) {
        this.setTool(tools[k]);
      } else if (k === "+" || k === "=") {
        this.stepZoom(1);
      } else if (k === "-") {
        this.stepZoom(-1);
      } else if (e.key === "Escape") {
        this.picking = false;
        this.selection = null;
        this.refreshPanels();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        this.deleteSelection();
      } else if (e.key === " ") {
        this.spaceDown = true;
        e.preventDefault();
      }
    });
    window.addEventListener("keyup", (e) => {
      if (e.key === " ") {
        this.spaceDown = false;
      }
    });
  },

  deleteSelection: function () {
    let sel = this.selection;
    if (!sel) {
      return;
    }
    if (sel.kind === "guard") {
      this.model.snapshot();
      this.model.removeGuard(sel.guard);
      this.selection = null;
      this.changed();
    } else if (sel.kind === "room") {
      this.deleteRoom(sel.room);
    } else if (sel.kind === "tile") {
      this.model.snapshot();
      if (this.model.setTile(sel.room, sel.location, PrinceJS.Level.TILE_SPACE, 0)) {
        this.changed();
      } else {
        this.model.undoStack.pop();
      }
    }
  },

  deleteRoom: function (id) {
    if (this.model.roomIds().length <= 1) {
      this.setStatus("El nivel necesita al menos una habitación.");
      return;
    }
    if (this.model.level.prince.room === id) {
      this.setStatus("Mueve antes al príncipe a otra habitación.");
      return;
    }
    this.model.snapshot();
    this.model.deleteRoom(id);
    this.selection = null;
    this.changed({ now: true });
    this.setStatus("Habitación " + id + " borrada.");
  },

  undo: function () {
    if (this.model.undo()) {
      this.afterHistory();
    }
  },

  redo: function () {
    if (this.model.redo()) {
      this.afterHistory();
    }
  },

  afterHistory: function () {
    // Las referencias a guardias quedan obsoletas tras deshacer
    if (this.selection && this.selection.kind === "guard") {
      this.selection = null;
    }
    this.rebuild(true);
    this.buildPalette();
    this.updateBrush();
    this.refreshPanels();
    this.saveDraft();
  },

  // ---- Paneles ------------------------------------------------------------------------------

  el: function (tag, attrs, children) {
    let node = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (k === "text") {
        node.textContent = v;
      } else if (k === "html") {
        node.innerHTML = v;
      } else if (k.startsWith("on")) {
        node.addEventListener(k.slice(2), v);
      } else if (v !== undefined && v !== null && v !== false) {
        node.setAttribute(k, v === true ? "" : v);
      }
    });
    (children || []).forEach((c) => c && node.appendChild(typeof c === "string" ? document.createTextNode(c) : c));
    return node;
  },

  field: function (label, control) {
    return [this.el("label", { text: label }), control];
  },

  selectOf: function (options, value, onChange) {
    let select = this.el("select");
    options.forEach((o) => {
      let opt = this.el("option", { value: o.v, text: o.name });
      opt.selected = String(o.v) === String(value);
      select.appendChild(opt);
    });
    select.addEventListener("change", () => onChange(select.value));
    return select;
  },

  // Aplica un cambio guardando historial
  edit: function (fn, options) {
    this.model.snapshot();
    fn();
    this.changed(options);
  },

  renderLevelProps: function () {
    let level = this.model.level;
    let box = this.$("levelProps");
    box.innerHTML = "";
    let form = this.el("div", { class: "form" });

    let name = this.el("input", { type: "text", value: level.name || "" });
    name.addEventListener("change", () => this.edit(() => (level.name = name.value), { rebuild: false }));
    form.append(...this.field("Nombre", name));

    let type = this.selectOf(
      [
        { v: 0, name: "Mazmorra" },
        { v: 1, name: "Palacio" }
      ],
      level.type,
      (v) => this.edit(() => (level.type = parseInt(v, 10)), { now: true, palette: true })
    );
    form.append(...this.field("Tipo", type));

    let number = this.el("input", { type: "number", min: 0, max: 14, value: level.number });
    number.addEventListener("change", () =>
      this.edit(() => (level.number = Math.max(0, Math.min(14, parseInt(number.value, 10) || 0))), {
        rebuild: false
      })
    );
    form.append(...this.field("Nivel base", number));
    form.append(
      this.el("p", {
        class: "hint full",
        text: "Fija la vida de los guardias y, si es 1–14, los eventos especiales de ese nivel original (0 = ninguno)."
      })
    );

    let special = this.el("input", { type: "checkbox" });
    special.checked = level.prince.specialEvents !== false;
    special.addEventListener("change", () =>
      this.edit(
        () => {
          if (special.checked) {
            delete level.prince.specialEvents;
          } else {
            level.prince.specialEvents = false;
          }
        },
        { rebuild: false }
      )
    );
    form.append(...this.field("Eventos esp.", this.el("span", {}, [special, " activados"])));

    let id = this.el("input", { type: "number", min: 1, value: level.id || this.levelId || "" });
    id.addEventListener("change", () => {
      let n = parseInt(id.value, 10);
      this.edit(
        () => {
          if (n > 0) {
            level.id = n;
            level.file = "level" + n;
            this.levelId = n;
          } else {
            delete level.id;
            delete level.file;
          }
          this.fileHandle = null;
        },
        { rebuild: false }
      );
    });
    form.append(...this.field("Nº de fichero", id));
    form.append(
      this.el("p", {
        class: "hint full",
        html:
          "Se guarda como <b>" +
          this.suggestedName() +
          "</b>. Para jugarlo: cópialo a <code>assets/maps/custom/</code> (nº ≥ 90) y abre <code>index.html?level=" +
          (level.id || this.levelId || "N") +
          "</code>."
      })
    );

    form.append(
      ...this.field(
        "Tamaño",
        this.el("span", {
          text: this.model.width + " × " + this.model.height + " (" + this.model.roomIds().length + " hab.)"
        })
      )
    );
    let grid = this.el("div", { class: "row full" }, [
      this.el("button", { text: "+ fila ↑", onclick: () => this.edit(() => this.model.addRow("top"), { now: true }) }),
      this.el("button", {
        text: "+ fila ↓",
        onclick: () => this.edit(() => this.model.addRow("bottom"), { now: true })
      }),
      this.el("button", {
        text: "+ col ←",
        onclick: () => this.edit(() => this.model.addColumn("left"), { now: true })
      }),
      this.el("button", {
        text: "+ col →",
        onclick: () => this.edit(() => this.model.addColumn("right"), { now: true })
      }),
      this.el("button", {
        text: "Recortar",
        title: "Quitar filas y columnas vacías de los bordes",
        onclick: () => {
          this.model.snapshot();
          if (this.model.trim()) {
            this.changed({ now: true });
          } else {
            this.model.undoStack.pop();
          }
        }
      })
    ]);
    form.append(grid);
    box.appendChild(form);
  },

  renderSelection: function () {
    let box = this.$("selProps");
    let title = this.$("selTitle");
    box.innerHTML = "";
    let sel = this.selection;
    if (sel && sel.kind === "guard" && !this.model.level.guards.includes(sel.guard)) {
      sel = this.selection = null;
    }
    if (sel && (sel.kind === "tile" || sel.kind === "room") && !this.model.room(sel.room)) {
      sel = this.selection = null;
    }
    if (!sel) {
      title.textContent = "Selección";
      let hints = {
        paint: "Elige una casilla en la paleta y pinta en el mapa. Clic derecho copia una casilla al pincel.",
        select: "Haz clic en una casilla para ver y cambiar sus propiedades y las conexiones de los botones.",
        rooms: "Clic en una habitación para seleccionarla, o en «+ habitación» para crear una nueva al lado.",
        guard:
          "Clic en una casilla para poner el guardia de esa habitación (uno por habitación). Clic sobre un guardia para editarlo.",
        prince: "Clic en una casilla para que el príncipe empiece ahí."
      };
      box.appendChild(this.el("p", { class: "hint", text: hints[this.tool] }));
      return;
    }
    if (sel.kind === "tile") {
      title.textContent = "Casilla";
      this.renderTileProps(box, sel);
    } else if (sel.kind === "room") {
      title.textContent = "Habitación " + sel.room;
      this.renderRoomProps(box, sel);
    } else if (sel.kind === "guard") {
      title.textContent = "Guardia";
      this.renderGuardProps(box, sel.guard);
    }
  },

  renderTileProps: function (box, sel) {
    let model = this.model;
    let tile = model.tile(sel.room, sel.location);
    let info = PrinceJS.Editor.tileInfo(tile.element);
    let head = this.el("div", { class: "brush" }, [
      this.el("div", { class: "canvasBox" }, [
        this.render.thumbnail(tile.element, Math.max(0, tile.modifier), model.level.type)
      ]),
      this.el("div", { class: "fields" }, [
        this.el("strong", { text: info.name }),
        this.el("span", {
          class: "hint",
          text:
            "Habitación " +
            sel.room +
            " · casilla " +
            (sel.location + 1) +
            " (fila " +
            (Math.floor(sel.location / 10) + 1) +
            ", col. " +
            ((sel.location % 10) + 1) +
            ")"
        }),
        this.el("button", {
          text: "Usar como pincel",
          onclick: () => {
            this.setBrush(tile.element, tile.modifier);
          }
        })
      ])
    ]);
    box.appendChild(head);

    let form = this.el("div", { class: "form" });
    let typeSelect = this.selectOf(
      PrinceJS.Editor.TILES.map((t) => ({ v: t.el, name: t.name })),
      tile.element,
      (v) => {
        let el = parseInt(v, 10);
        let ti = PrinceJS.Editor.tileInfo(el);
        let mod = ti.event ? -1 : ti.mods.length ? ti.mods[0].v : 0;
        if (ti.portal) {
          mod = model.freePortalPair();
        }
        this.edit(() => model.setTile(sel.room, sel.location, el, mod));
      }
    );
    form.append(...this.field("Tipo", typeSelect));
    if (!info.event) {
      form.append(
        ...this.field(
          "Modificador",
          this.modifierSelect(tile.element, tile.modifier, false, (v) =>
            this.edit(() => model.setTile(sel.room, sel.location, tile.element, v))
          )
        )
      );
    }
    if (tile.element === PrinceJS.Level.TILE_GATE) {
      let mute = this.el("input", { type: "checkbox" });
      mute.checked = tile.mute === false;
      mute.addEventListener("change", () =>
        this.edit(
          () => {
            if (mute.checked) {
              tile.mute = false;
            } else {
              delete tile.mute;
            }
          },
          { rebuild: false }
        )
      );
      form.append(...this.field("Sonido", this.el("span", {}, [mute, " oírlo desde cualquier habitación"])));
    }
    box.appendChild(form);

    if (info.event) {
      this.renderButtonEvents(box, sel, tile);
    }
    if (tile.element === PrinceJS.Level.TILE_PORTAL) {
      box.appendChild(this.el("h2", { text: "Lleva a", style: "margin-top:10px" }));
      let partners = model.portalPartners(sel.room, sel.location);
      let list = this.el("ul", { class: "list" });
      partners.forEach((q) => {
        list.appendChild(
          this.el("li", {}, [
            this.el("span", {
              class: "link",
              text: "Puerta interior · hab. " + q.room + ", casilla " + (q.location + 1),
              onclick: () => {
                this.selection = { kind: "tile", room: q.room, location: q.location };
                this.centerOn(q.room, q.location);
                this.refreshPanels();
              }
            })
          ])
        );
      });
      box.appendChild(list);
      box.appendChild(
        this.el("p", {
          class: "hint",
          text:
            partners.length === 1
              ? "El príncipe entra pulsando arriba delante de la puerta; los ratones que le siguen la usan solos. Pon «Puerta salida (izq.)» a su izquierda para completar el marco."
              : "Necesita exactamente otra puerta interior con la misma pareja."
        })
      );
    }
    let triggers = model.buttonsTargeting(sel.room, sel.location);
    if (triggers.length || PrinceJS.Editor.TRIGGER_TARGETS.includes(tile.element)) {
      box.appendChild(this.el("h2", { text: "Lo activan", style: "margin-top:10px" }));
      if (!triggers.length) {
        box.appendChild(
          this.el("p", { class: "hint", text: "Ningún botón. Selecciona un botón y añade esta casilla como destino." })
        );
      }
      let list = this.el("ul", { class: "list" });
      triggers.forEach((b) => {
        list.appendChild(
          this.el("li", {}, [
            this.el("span", {
              class: "link",
              text: PrinceJS.Editor.tileName(b.tile.element) + " · hab. " + b.room + ", casilla " + (b.location + 1),
              onclick: () => {
                this.selection = { kind: "tile", room: b.room, location: b.location };
                this.centerOn(b.room, b.location);
                this.refreshPanels();
              }
            })
          ])
        );
      });
      box.appendChild(list);
    }
  },

  renderButtonEvents: function (box, sel, tile) {
    let model = this.model;
    let targets = model.chain(tile.modifier);
    let users = model.buttonsUsingEvent(tile.modifier);
    box.appendChild(this.el("h2", { text: "Destinos (evento " + tile.modifier + ")", style: "margin-top:10px" }));
    let actionText =
      tile.element === PrinceJS.Level.TILE_RAISE_BUTTON
        ? "Abre lo que tenga como destino."
        : tile.element === PrinceJS.Level.TILE_DROP_BUTTON
          ? "Cierra lo que tenga como destino."
          : "Botón ya pulsado al empezar: cierra sus destinos.";
    box.appendChild(this.el("p", { class: "hint", text: actionText }));
    let list = this.el("ul", { class: "list" });
    targets.forEach((t, i) => {
      let target = model.tile(t.room, t.location);
      let label =
        (target ? PrinceJS.Editor.tileName(target.element) : "¿?") +
        " · hab. " +
        t.room +
        ", casilla " +
        (t.location + 1);
      list.appendChild(
        this.el("li", {}, [
          this.el("span", {
            class: "link",
            text: label,
            onclick: () => this.centerOn(t.room, t.location)
          }),
          this.el("button", {
            text: "✕",
            title: "Quitar destino",
            onclick: () => {
              let rest = targets.filter((_, j) => j !== i).map((x) => ({ room: x.room, location: x.location }));
              this.edit(() => model.setButtonTargets(sel.room, sel.location, rest, this.sharedEvents), {
                rebuild: false
              });
            }
          })
        ])
      );
    });
    if (!targets.length) {
      list.appendChild(this.el("li", {}, [this.el("span", { class: "hint", text: "Sin destinos" })]));
    }
    box.appendChild(list);
    let add = this.el("button", {
      text: this.picking ? "Haz clic en el destino… (Esc cancela)" : "+ Añadir destino",
      class: this.picking ? "picking" : "",
      onclick: () => {
        this.picking = !this.picking;
        this.refreshPanels();
      }
    });
    box.appendChild(add);
    if (users.length > 1) {
      let shared = this.el("input", { type: "checkbox" });
      shared.checked = this.sharedEvents;
      shared.addEventListener("change", () => {
        this.sharedEvents = shared.checked;
      });
      box.appendChild(
        this.el("p", { class: "hint" }, [
          "Este evento lo comparten " + users.length + " botones. ",
          this.el("label", {}, [shared, " Cambiar en todos"])
        ])
      );
    }
  },

  renderRoomProps: function (box, sel) {
    let model = this.model;
    let pos = model.roomPos(sel.room);
    let guard = model.guardInRoom(sel.room);
    let neighbours = [
      ["izquierda", model.roomAt(pos.x - 1, pos.y)],
      ["derecha", model.roomAt(pos.x + 1, pos.y)],
      ["arriba", model.roomAt(pos.x, pos.y - 1)],
      ["abajo", model.roomAt(pos.x, pos.y + 1)]
    ]
      .filter(([, r]) => r)
      .map(([n, r]) => n + ": " + r.id);
    let form = this.el("div", { class: "form" });
    form.append(
      ...this.field("Posición", this.el("span", { text: "columna " + (pos.x + 1) + ", fila " + (pos.y + 1) }))
    );
    form.append(...this.field("Vecinas", this.el("span", { text: neighbours.join(" · ") || "ninguna" })));
    form.append(
      ...this.field("Guardia", this.el("span", { text: guard ? "sí (casilla " + (guard.location + 1) + ")" : "no" }))
    );
    box.appendChild(form);
    box.appendChild(
      this.el("p", {
        class: "hint",
        text: "Las habitaciones se conectan solas con las que tienen al lado en la rejilla."
      })
    );
    box.appendChild(
      this.el("div", { class: "row", style: "display:flex;gap:4px;flex-wrap:wrap;margin-top:6px" }, [
        this.el("button", {
          text: "Rellenar con el pincel",
          onclick: () => {
            this.edit(() => {
              for (let i = 0; i < PrinceJS.Editor.ROOM_TILES; i++) {
                model.setTile(sel.room, i, this.brush.element, this.brush.modifier);
              }
            });
          }
        }),
        this.el("button", { text: "Ir al centro", onclick: () => this.centerOn(sel.room) }),
        this.el("button", { class: "danger", text: "Borrar habitación", onclick: () => this.deleteRoom(sel.room) })
      ])
    );
  },

  renderGuardProps: function (box, guard) {
    let head = this.el("div", { class: "brush" }, [
      this.el("div", { class: "canvasBox" }, [this.render.actorThumbnail(guard.type || "guard", guard.colors)]),
      this.el("div", { class: "fields" }, [
        this.el("span", {
          class: "hint",
          text: "Habitación " + guard.room + " · casilla " + (guard.location + 1)
        })
      ])
    ]);
    box.appendChild(head);
    let form = this.el("div", { class: "form" });
    let update = (fn) =>
      this.edit(() => {
        fn();
        this.lastGuard = PrinceJS.Editor.Model.clone(guard);
      });
    form.append(
      ...this.field(
        "Tipo",
        this.selectOf(PrinceJS.Editor.GUARD_TYPES, guard.type || "guard", (v) =>
          update(() => {
            guard.type = v;
            guard.colors = v === "guard" ? guard.colors || 1 : 0;
          })
        )
      )
    );
    if ((guard.type || "guard") === "guard") {
      form.append(
        ...this.field(
          "Color",
          this.selectOf(PrinceJS.Editor.GUARD_COLORS, guard.colors || 1, (v) =>
            update(() => (guard.colors = parseInt(v, 10)))
          )
        )
      );
    }
    let skill = this.el("input", { type: "number", min: 0, max: 11, value: guard.skill || 0 });
    skill.addEventListener("change", () =>
      update(() => (guard.skill = Math.max(0, Math.min(11, parseInt(skill.value, 10) || 0))))
    );
    form.append(...this.field("Habilidad", skill));
    form.append(
      ...this.field(
        "Mira hacia",
        this.selectOf(
          [
            { v: -1, name: "Izquierda" },
            { v: 1, name: "Derecha" }
          ],
          guard.direction || -1,
          (v) => update(() => (guard.direction = parseInt(v, 10)))
        )
      )
    );
    let visible = this.el("input", { type: "checkbox" });
    visible.checked = guard.visible !== false;
    visible.addEventListener("change", () =>
      update(() => {
        if (visible.checked) {
          delete guard.visible;
        } else {
          guard.visible = false;
        }
      })
    );
    form.append(...this.field("Visible", visible));
    let active = this.el("input", { type: "checkbox" });
    active.checked = guard.active !== false;
    active.addEventListener("change", () =>
      update(() => {
        if (active.checked) {
          delete guard.active;
        } else {
          guard.active = false;
        }
      })
    );
    form.append(...this.field("Activo", active));
    box.appendChild(form);
    box.appendChild(
      this.el("p", {
        class: "hint",
        text: "Habilidad 0–11: más alta, mejor esgrime. Usa la herramienta Guardias para moverlo."
      })
    );
    box.appendChild(
      this.el("button", {
        class: "danger",
        text: "Borrar guardia",
        onclick: () => this.deleteSelection()
      })
    );
  },

  renderPrince: function () {
    let box = this.$("princeProps");
    box.innerHTML = "";
    let prince = this.model.level.prince;
    let head = this.el("div", { class: "brush" }, [
      this.el("div", { class: "canvasBox" }, [this.render.actorThumbnail("kid")]),
      this.el("div", { class: "fields" }, [
        this.el("span", {
          class: "link",
          text: "Habitación " + prince.room + " · casilla " + ((prince.location || 0) + 1),
          onclick: () => this.centerOn(prince.room, prince.location)
        }),
        this.el("span", { class: "hint", text: "Muévelo con la herramienta Príncipe (P)." })
      ])
    ]);
    box.appendChild(head);
    let form = this.el("div", { class: "form" });
    form.append(
      ...this.field(
        "Mira hacia",
        this.selectOf(
          [
            { v: -1, name: "Izquierda" },
            { v: 1, name: "Derecha" }
          ],
          prince.direction || 1,
          (v) => this.edit(() => (prince.direction = parseInt(v, 10)))
        )
      )
    );
    let turn = this.el("input", { type: "checkbox" });
    turn.checked = prince.turn !== false;
    turn.addEventListener("change", () =>
      this.edit(
        () => {
          if (turn.checked) {
            delete prince.turn;
          } else {
            prince.turn = false;
          }
        },
        { rebuild: false }
      )
    );
    form.append(...this.field("Al empezar", this.el("span", {}, [turn, " se da la vuelta"])));
    form.append(
      ...this.field(
        "Espada",
        this.selectOf(
          [
            { v: "", name: "Sí (por defecto)" },
            { v: "true", name: "Sí, siempre" },
            { v: "false", name: "No" }
          ],
          prince.sword === undefined ? "" : String(prince.sword),
          (v) =>
            this.edit(
              () => {
                if (v === "") {
                  delete prince.sword;
                } else {
                  prince.sword = v === "true";
                }
              },
              { rebuild: false }
            )
        )
      )
    );
    box.appendChild(form);
  },

  renderWarnings: function () {
    let list = this.$("warnings");
    list.innerHTML = "";
    let warnings = this.model.validate();
    if (!warnings.length) {
      list.appendChild(this.el("li", { class: "ok", text: "Todo en orden." }));
      return;
    }
    warnings.forEach((w) => {
      let item = this.el("li", { text: "⚠ " + w.text });
      if (w.room) {
        item.classList.add("click");
        item.addEventListener("click", () => {
          if (w.location !== undefined) {
            this.selection = { kind: "tile", room: w.room, location: w.location };
          }
          this.centerOn(w.room, w.location);
          this.refreshPanels();
        });
      }
      list.appendChild(item);
    });
  },

  // ---- Barra de herramientas y ficheros -----------------------------------------------------

  bindToolbar: function () {
    document.querySelectorAll("#tools button").forEach((b) => {
      b.addEventListener("click", () => this.setTool(b.dataset.tool));
    });
    this.$("btnNew").addEventListener("click", () => {
      if (this.confirmDiscard()) {
        this.loadLevel(PrinceJS.Editor.Model.newLevel(), null, null);
        this.buildPalette();
        this.updateBrush();
        this.setStatus("Nivel nuevo.");
      }
    });
    this.$("btnOpen").addEventListener("click", () => this.open());
    this.$("fileInput").addEventListener("change", (e) => {
      let file = e.target.files[0];
      e.target.value = "";
      if (file) {
        file.text().then((text) => this.openText(text, file.name, null));
      }
    });
    this.$("btnLoadGame").addEventListener("click", () => this.loadFromGame());
    this.$("gameLevelNumber").addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        this.loadFromGame();
      }
    });
    this.$("btnSave").addEventListener("click", () => this.save(false));
    this.$("btnSaveAs").addEventListener("click", () => this.save(true));
    this.$("btnUndo").addEventListener("click", () => this.undo());
    this.$("btnRedo").addEventListener("click", () => this.redo());
    this.$("btnZoomIn").addEventListener("click", () => this.stepZoom(1));
    this.$("btnZoomOut").addEventListener("click", () => this.stepZoom(-1));
    this.$("chkAllLinks").addEventListener("change", () => this.drawOverlay());
    this.$("btnTest").addEventListener("click", () => this.test());
    window.addEventListener("beforeunload", (e) => {
      if (this.model.dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    });
  },

  confirmDiscard: function () {
    return !this.model.dirty || window.confirm("Hay cambios sin guardar. ¿Descartarlos?");
  },

  open: async function () {
    if (!this.confirmDiscard()) {
      return;
    }
    if (window.showOpenFilePicker) {
      try {
        let [handle] = await window.showOpenFilePicker({
          types: [{ description: "Nivel PrinceJS", accept: { "application/json": [".json"] } }]
        });
        let file = await handle.getFile();
        this.openText(await file.text(), file.name, handle);
      } catch (err) {
        if (err.name !== "AbortError") {
          this.setStatus("No se pudo abrir: " + err.message);
        }
      }
    } else {
      this.$("fileInput").click();
    }
  },

  openText: function (text, name, handle) {
    let level;
    try {
      level = JSON.parse(text);
    } catch (err) {
      window.alert("El fichero no es un JSON válido: " + err.message);
      return;
    }
    if (!level || !level.size || !level.room) {
      window.alert("El fichero no parece un nivel de PrinceJS (faltan size o room).");
      return;
    }
    let match = /level(\d+)\.json$/i.exec(name || "");
    this.loadLevel(level, name, level.id || (match ? parseInt(match[1], 10) : null));
    this.fileHandle = handle;
    this.buildPalette();
    this.updateBrush();
    this.setStatus("Abierto " + name + ".");
  },

  loadFromGame: async function () {
    let n = parseInt(this.$("gameLevelNumber").value, 10);
    if (!(n > 0)) {
      return;
    }
    if (!this.confirmDiscard()) {
      return;
    }
    let path = (n < 90 ? "assets/maps/" : "assets/maps/custom/") + "level" + n + ".json";
    try {
      let response = await fetch(path, { cache: "no-store" });
      if (!response.ok) {
        throw new Error("HTTP " + response.status);
      }
      let level = await response.json();
      this.loadLevel(level, "level" + n + ".json", n);
      this.buildPalette();
      this.updateBrush();
      this.setStatus("Cargado " + path + ".");
    } catch (err) {
      window.alert(
        "No se pudo cargar " + path + " (" + err.message + "). Abre el editor desde un servidor web, p. ej. npm start."
      );
    }
  },

  serialize: function () {
    return JSON.stringify(this.model.level, undefined, 2) + "\n";
  },

  save: async function (saveAs) {
    let data = this.serialize();
    let name = this.suggestedName();
    try {
      if (!saveAs && this.fileHandle) {
        await this.writeHandle(this.fileHandle, data);
      } else if (window.showSaveFilePicker) {
        let handle = await window.showSaveFilePicker({
          suggestedName: name,
          types: [{ description: "Nivel PrinceJS", accept: { "application/json": [".json"] } }]
        });
        await this.writeHandle(handle, data);
        this.fileHandle = handle;
        this.fileName = handle.name;
      } else {
        let url = URL.createObjectURL(new Blob([data], { type: "application/json" }));
        let a = this.el("a", { href: url, download: name });
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        this.fileName = name;
      }
      this.model.dirty = false;
      this.saveDraft();
      this.setStatus("Guardado " + (this.fileName || name) + ".");
      this.refreshPanels();
    } catch (err) {
      if (err.name !== "AbortError") {
        this.setStatus("No se pudo guardar: " + err.message);
      }
    }
  },

  writeHandle: async function (handle, data) {
    let writable = await handle.createWritable();
    await writable.write(data);
    await writable.close();
  },

  test: function () {
    try {
      window.localStorage.setItem(PrinceJS.EDITOR_STORAGE_KEY, JSON.stringify(this.model.level));
    } catch (err) {
      window.alert("No se pudo preparar la prueba: " + err.message);
      return;
    }
    let warnings = this.model.validate().filter((w) => /príncipe|no existe/.test(w.text));
    if (warnings.length) {
      this.setStatus("Ojo: " + warnings[0].text);
    }
    window.open("index.html?editor=1", "princejs-test");
  }
};

window.addEventListener("load", () => {
  PrinceJS.Editor.app = new PrinceJS.Editor.App();
});
