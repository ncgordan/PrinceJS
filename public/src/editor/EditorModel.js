"use strict";

// Modelo de datos del editor: trabaja directamente sobre el JSON de nivel que usa el juego
// (assets/maps/levelN.json), sin cambiar su formato.

PrinceJS.Editor = PrinceJS.Editor || {};

PrinceJS.Editor.ROOM_TILES = 30;
PrinceJS.Editor.MAX_HISTORY = 200;

PrinceJS.Editor.BUTTONS = [
  PrinceJS.Level.TILE_STUCK_BUTTON,
  PrinceJS.Level.TILE_DROP_BUTTON,
  PrinceJS.Level.TILE_RAISE_BUTTON
];

PrinceJS.Editor.TRIGGER_TARGETS = [
  PrinceJS.Level.TILE_GATE,
  PrinceJS.Level.TILE_EXIT_LEFT,
  PrinceJS.Level.TILE_EXIT_RIGHT
];

function editorRange(from, to, label) {
  let result = [];
  for (let i = from; i <= to; i++) {
    result.push({ v: i, name: label ? label + " " + i : String(i) });
  }
  return result;
}

// Catálogo de casillas: elemento, nombre y modificadores conocidos
PrinceJS.Editor.TILES = [
  { el: 0, name: "Vacío", mods: editorRange(0, 3, "Fondo") },
  { el: 1, name: "Suelo", mods: editorRange(0, 2, "Fondo") },
  {
    el: 2,
    name: "Pinchos",
    mods: [
      { v: 0, name: "Trampa (ocultos)" },
      { v: 1, name: "Saliendo 1" },
      { v: 2, name: "Saliendo 2" },
      { v: 5, name: "Fuera (no matan)" },
      { v: 6, name: "Fuera 2 (no matan)" },
      { v: 7, name: "Entrando 1" },
      { v: 8, name: "Entrando 2" },
      { v: 9, name: "Entrando 3" }
    ]
  },
  { el: 3, name: "Columna", mods: [{ v: 0, name: "Normal" }] },
  {
    el: 4,
    name: "Rastrillo",
    mods: [
      { v: 0, name: "Cerrado" },
      { v: 1, name: "Abierto" }
    ]
  },
  { el: 15, name: "Botón abrir", mods: [], event: true },
  { el: 6, name: "Botón cerrar", mods: [], event: true },
  { el: 5, name: "Botón atascado", mods: [], event: true },
  {
    el: 11,
    name: "Suelo suelto",
    mods: [
      { v: 0, name: "Normal" },
      { v: 1, name: "Atascado" }
    ]
  },
  {
    el: 10,
    name: "Poción",
    mods: [
      { v: 1, name: "Curar 1 vida" },
      { v: 2, name: "Vida extra" },
      { v: 3, name: "Caída lenta" },
      { v: 4, name: "Pantalla invertida" },
      { v: 5, name: "Veneno" },
      { v: 6, name: "Especial (evento)" },
      { v: 7, name: "Bolas de fuego (2 min)" },
      { v: 8, name: "Ratones (12)" }
    ]
  },
  { el: 22, name: "Espada", mods: [{ v: 0, name: "Normal" }] },
  { el: 18, name: "Cuchillas", mods: editorRange(0, 5, "Variante") },
  { el: 17, name: "Puerta salida", mods: [{ v: 0, name: "Normal" }] },
  { el: 16, name: "Puerta salida (izq.)", mods: [{ v: 0, name: "Normal" }] },
  { el: 33, name: "Puerta interior", mods: editorRange(0, 15, "Pareja"), portal: true },
  { el: 20, name: "Muro", mods: editorRange(0, 1, "Variante") },
  { el: 19, name: "Antorcha", mods: [{ v: 0, name: "Normal" }] },
  { el: 30, name: "Antorcha + escombros", mods: [{ v: 0, name: "Normal" }] },
  { el: 14, name: "Escombros", mods: [{ v: 0, name: "Normal" }] },
  { el: 21, name: "Esqueleto", mods: [{ v: 0, name: "Normal" }] },
  { el: 13, name: "Espejo", mods: [{ v: 0, name: "Normal" }] },
  { el: 8, name: "Columna grande (base)", mods: [{ v: 0, name: "Normal" }] },
  {
    el: 9,
    name: "Columna grande (arriba)",
    mods: [
      { v: 0, name: "Normal" },
      { v: 1, name: "Variante 1" }
    ]
  },
  { el: 7, name: "Tapiz", mods: editorRange(0, 3, "Variante") },
  { el: 12, name: "Tapiz superior", mods: editorRange(0, 4, "Variante") },
  { el: 23, name: "Balcón izq.", mods: [{ v: 0, name: "Normal" }] },
  { el: 24, name: "Balcón dcha.", mods: [{ v: 0, name: "Normal" }] },
  { el: 25, name: "Celosía columna", mods: [{ v: 0, name: "Normal" }] },
  { el: 26, name: "Celosía soporte", mods: [{ v: 0, name: "Normal" }] },
  { el: 27, name: "Celosía pequeña", mods: [{ v: 0, name: "Normal" }] },
  { el: 28, name: "Celosía izq.", mods: [{ v: 0, name: "Normal" }] },
  { el: 29, name: "Celosía dcha.", mods: [{ v: 0, name: "Normal" }] }
];

PrinceJS.Editor.tileInfo = function (element) {
  return (
    PrinceJS.Editor.TILES.find((t) => t.el === element) || {
      el: element,
      name: "Elemento " + element,
      mods: []
    }
  );
};

PrinceJS.Editor.tileName = function (element) {
  return PrinceJS.Editor.tileInfo(element).name;
};

PrinceJS.Editor.isButton = function (element) {
  return PrinceJS.Editor.BUTTONS.includes(element);
};

PrinceJS.Editor.GUARD_TYPES = [
  { v: "guard", name: "Guardia" },
  { v: "fatguard", name: "Guardia gordo" },
  { v: "jaffar", name: "Jaffar" },
  { v: "skeleton", name: "Esqueleto (acaba en huesos)" },
  { v: "goldskeleton", name: "Esqueleto dorado (inmortal)" },
  { v: "shadow", name: "Sombra" }
];

PrinceJS.Editor.GUARD_COLORS = [
  { v: 1, name: "1 · Azul claro" },
  { v: 2, name: "2 · Granate" },
  { v: 3, name: "3 · Naranja" },
  { v: 4, name: "4 · Verde" },
  { v: 5, name: "5 · Morado" },
  { v: 6, name: "6 · Rosa" },
  { v: 7, name: "7 · Amarillo" }
];

PrinceJS.Editor.Model = function () {
  this.level = null;
  this.undoStack = [];
  this.redoStack = [];
  this.dirty = false;
};

PrinceJS.Editor.Model.clone = function (obj) {
  return JSON.parse(JSON.stringify(obj));
};

PrinceJS.Editor.Model.emptyTiles = function (fillFloor) {
  let tiles = [];
  for (let i = 0; i < PrinceJS.Editor.ROOM_TILES; i++) {
    let floor = fillFloor && i >= 20;
    tiles.push({ element: floor ? PrinceJS.Level.TILE_FLOOR : PrinceJS.Level.TILE_SPACE, modifier: 0 });
  }
  return tiles;
};

PrinceJS.Editor.Model.newLevel = function (type) {
  return {
    number: 0,
    name: "Nuevo nivel",
    size: { width: 2, height: 1 },
    type: type || PrinceJS.Level.TYPE_DUNGEON,
    room: [
      { id: 1, tile: PrinceJS.Editor.Model.emptyTiles(true) },
      { id: 2, tile: PrinceJS.Editor.Model.emptyTiles(true) }
    ],
    guards: [],
    events: [],
    prince: { location: 21, room: 1, direction: 1 }
  };
};

PrinceJS.Editor.Model.prototype = {
  // ---- Carga y normalización -------------------------------------------------

  load: function (level) {
    this.level = this.normalize(PrinceJS.Editor.Model.clone(level));
    this.undoStack = [];
    this.redoStack = [];
    this.dirty = false;
  },

  normalize: function (level) {
    level.size = level.size || { width: 1, height: 1 };
    level.room = level.room || [];
    let total = level.size.width * level.size.height;
    for (let i = 0; i < total; i++) {
      let room = level.room[i];
      if (!room || room.id === undefined || room.id === null) {
        level.room[i] = { id: -1 };
        continue;
      }
      if (room.id !== -1) {
        room.tile = room.tile || [];
        for (let t = 0; t < PrinceJS.Editor.ROOM_TILES; t++) {
          if (!room.tile[t]) {
            room.tile[t] = { element: PrinceJS.Level.TILE_SPACE, modifier: 0 };
          }
        }
      }
    }
    level.room.length = total;
    level.guards = level.guards || [];
    level.events = level.events || [];
    level.prince = level.prince || { location: 0, room: this.roomIdsOf(level)[0] || 1, direction: 1 };
    if (level.number === undefined) {
      level.number = 0;
    }
    if (level.type === undefined) {
      level.type = PrinceJS.Level.TYPE_DUNGEON;
    }
    return level;
  },

  roomIdsOf: function (level) {
    return level.room.filter((r) => r && r.id > 0).map((r) => r.id);
  },

  // ---- Historial ---------------------------------------------------------------

  snapshot: function () {
    this.undoStack.push(JSON.stringify(this.level));
    if (this.undoStack.length > PrinceJS.Editor.MAX_HISTORY) {
      this.undoStack.shift();
    }
    this.redoStack = [];
    this.dirty = true;
  },

  undo: function () {
    if (!this.undoStack.length) {
      return false;
    }
    this.redoStack.push(JSON.stringify(this.level));
    this.level = JSON.parse(this.undoStack.pop());
    this.dirty = true;
    return true;
  },

  redo: function () {
    if (!this.redoStack.length) {
      return false;
    }
    this.undoStack.push(JSON.stringify(this.level));
    this.level = JSON.parse(this.redoStack.pop());
    this.dirty = true;
    return true;
  },

  // ---- Habitaciones --------------------------------------------------------------

  get width() {
    return this.level.size.width;
  },

  get height() {
    return this.level.size.height;
  },

  roomIndex: function (x, y) {
    return y * this.width + x;
  },

  roomAt: function (x, y) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) {
      return null;
    }
    let room = this.level.room[this.roomIndex(x, y)];
    return room && room.id > 0 ? room : null;
  },

  room: function (id) {
    return this.level.room.find((r) => r && r.id === id) || null;
  },

  roomPos: function (id) {
    let index = this.level.room.findIndex((r) => r && r.id === id);
    if (index < 0) {
      return null;
    }
    return { x: index % this.width, y: Math.floor(index / this.width) };
  },

  roomIds: function () {
    return this.roomIdsOf(this.level);
  },

  nextRoomId: function () {
    let ids = this.roomIds();
    let id = 1;
    while (ids.includes(id)) {
      id++;
    }
    return id;
  },

  // Añade una habitación en (x, y); si está fuera de la rejilla, la amplía
  addRoom: function (x, y) {
    if (x < 0) {
      this.addColumn("left", -x);
      x = 0;
    }
    if (y < 0) {
      this.addRow("top", -y);
      y = 0;
    }
    if (x >= this.width) {
      this.addColumn("right", x - this.width + 1);
    }
    if (y >= this.height) {
      this.addRow("bottom", y - this.height + 1);
    }
    if (this.roomAt(x, y)) {
      return this.roomAt(x, y);
    }
    let room = { id: this.nextRoomId(), tile: PrinceJS.Editor.Model.emptyTiles(true) };
    this.level.room[this.roomIndex(x, y)] = room;
    return room;
  },

  deleteRoom: function (id) {
    let index = this.level.room.findIndex((r) => r && r.id === id);
    if (index < 0) {
      return false;
    }
    this.level.room[index] = { id: -1 };
    this.level.guards = this.level.guards.filter((g) => g.room !== id);
    return true;
  },

  addColumn: function (side, count = 1) {
    let w = this.width;
    let h = this.height;
    let rooms = [];
    for (let y = 0; y < h; y++) {
      let row = this.level.room.slice(y * w, (y + 1) * w);
      let empty = [];
      for (let i = 0; i < count; i++) {
        empty.push({ id: -1 });
      }
      rooms.push(...(side === "left" ? empty.concat(row) : row.concat(empty)));
    }
    this.level.room = rooms;
    this.level.size.width = w + count;
  },

  addRow: function (side, count = 1) {
    let empty = [];
    for (let i = 0; i < this.width * count; i++) {
      empty.push({ id: -1 });
    }
    this.level.room = side === "top" ? empty.concat(this.level.room) : this.level.room.concat(empty);
    this.level.size.height += count;
  },

  // Quita filas y columnas vacías de los bordes
  trim: function () {
    let changed = false;
    let columnEmpty = (x) => {
      for (let y = 0; y < this.height; y++) {
        if (this.roomAt(x, y)) {
          return false;
        }
      }
      return true;
    };
    let rowEmpty = (y) => {
      for (let x = 0; x < this.width; x++) {
        if (this.roomAt(x, y)) {
          return false;
        }
      }
      return true;
    };
    let removeColumn = (x) => {
      let rooms = [];
      for (let y = 0; y < this.height; y++) {
        for (let xx = 0; xx < this.width; xx++) {
          if (xx !== x) {
            rooms.push(this.level.room[this.roomIndex(xx, y)]);
          }
        }
      }
      this.level.room = rooms;
      this.level.size.width--;
    };
    let removeRow = (y) => {
      this.level.room.splice(y * this.width, this.width);
      this.level.size.height--;
    };
    while (this.width > 1 && columnEmpty(0)) {
      removeColumn(0);
      changed = true;
    }
    while (this.width > 1 && columnEmpty(this.width - 1)) {
      removeColumn(this.width - 1);
      changed = true;
    }
    while (this.height > 1 && rowEmpty(0)) {
      removeRow(0);
      changed = true;
    }
    while (this.height > 1 && rowEmpty(this.height - 1)) {
      removeRow(this.height - 1);
      changed = true;
    }
    return changed;
  },

  // ---- Casillas ------------------------------------------------------------------

  tile: function (roomId, location) {
    let room = this.room(roomId);
    return room ? room.tile[location] : null;
  },

  // Devuelve true si la casilla ha cambiado
  setTile: function (roomId, location, element, modifier) {
    let tile = this.tile(roomId, location);
    if (!tile) {
      return false;
    }
    if (PrinceJS.Editor.isButton(element) && modifier < 0) {
      if (PrinceJS.Editor.isButton(tile.element)) {
        modifier = tile.modifier;
      } else {
        modifier = this.allocChain([]);
      }
    }
    if (tile.element === element && tile.modifier === modifier) {
      return false;
    }
    tile.element = element;
    tile.modifier = modifier;
    if (element !== PrinceJS.Level.TILE_GATE) {
      delete tile.mute;
    }
    return true;
  },

  // ---- Eventos (botones → rastrillos / puertas) -----------------------------------
  // events[n] = { number, room, location (1..30), next }. Un botón usa events[modifier]
  // y sigue con n+1 mientras "next" sea 1.

  chain: function (start) {
    let result = [];
    let events = this.level.events;
    let i = start;
    while (i >= 0 && i < events.length && events[i] && result.length < 256) {
      let event = events[i];
      if (event.room > 0) {
        result.push({ index: i, room: event.room, location: event.location - 1 });
      }
      if (!event.next) {
        break;
      }
      i++;
    }
    return result;
  },

  chainCapacity: function (start) {
    let events = this.level.events;
    let i = start;
    let count = 0;
    while (i >= 0 && i < events.length && events[i] && count < 256) {
      count++;
      if (!events[i].next) {
        break;
      }
      i++;
    }
    return count;
  },

  allocChain: function (targets) {
    let events = this.level.events;
    let start = events.length;
    this.writeChain(start, targets);
    return start;
  },

  writeChain: function (start, targets) {
    let events = this.level.events;
    if (!targets.length) {
      events[start] = { number: start + 1, room: 0, location: 1, next: 0 };
      return;
    }
    targets.forEach((t, i) => {
      events[start + i] = {
        number: start + i + 1,
        room: t.room,
        location: t.location + 1,
        next: i < targets.length - 1 ? 1 : 0
      };
    });
  },

  buttons: function () {
    let result = [];
    this.level.room.forEach((room) => {
      if (!room || room.id <= 0) {
        return;
      }
      room.tile.forEach((tile, location) => {
        if (PrinceJS.Editor.isButton(tile.element)) {
          result.push({ room: room.id, location, tile });
        }
      });
    });
    return result;
  },

  buttonsUsingEvent: function (eventIndex) {
    return this.buttons().filter((b) => b.tile.modifier === eventIndex);
  },

  buttonsTargeting: function (roomId, location) {
    return this.buttons().filter((b) =>
      this.chain(b.tile.modifier).some((t) => t.room === roomId && t.location === location)
    );
  },

  // Cambia los destinos del botón. shared=true afecta a todos los botones con el mismo evento.
  setButtonTargets: function (roomId, location, targets, shared) {
    let tile = this.tile(roomId, location);
    if (!tile || !PrinceJS.Editor.isButton(tile.element)) {
      return;
    }
    let old = tile.modifier;
    let users = this.buttonsUsingEvent(old);
    let soleOwner = users.length <= 1;
    if ((shared || soleOwner) && this.level.events[old] && targets.length <= this.chainCapacity(old)) {
      // Se reescribe en su sitio
      this.writeChain(old, targets);
      return;
    }
    let start = this.allocChain(targets);
    if (shared) {
      users.forEach((b) => {
        b.tile.modifier = start;
      });
    } else {
      tile.modifier = start;
    }
  },

  // ---- Puertas interiores (se enlazan por parejas con el mismo modificador) ---------

  portals: function () {
    let result = [];
    this.level.room.forEach((room) => {
      if (!room || room.id <= 0) {
        return;
      }
      room.tile.forEach((tile, location) => {
        if (tile.element === PrinceJS.Level.TILE_PORTAL) {
          result.push({ room: room.id, location, pair: tile.modifier });
        }
      });
    });
    return result;
  },

  portalPartners: function (roomId, location) {
    let tile = this.tile(roomId, location);
    if (!tile || tile.element !== PrinceJS.Level.TILE_PORTAL) {
      return [];
    }
    return this.portals().filter((p) => p.pair === tile.modifier && !(p.room === roomId && p.location === location));
  },

  // Primera pareja libre, para que cada puerta nueva se pueda enlazar fácilmente
  freePortalPair: function () {
    let counts = {};
    this.portals().forEach((p) => {
      counts[p.pair] = (counts[p.pair] || 0) + 1;
    });
    let open = Object.keys(counts).find((pair) => counts[pair] === 1);
    if (open !== undefined) {
      return parseInt(open, 10);
    }
    let pair = 0;
    while (counts[pair]) {
      pair++;
    }
    return pair;
  },

  // ---- Guardias ------------------------------------------------------------------

  guardAt: function (roomId, location) {
    return this.level.guards.find((g) => g.room === roomId && g.location === location) || null;
  },

  guardInRoom: function (roomId) {
    return this.level.guards.find((g) => g.room === roomId) || null;
  },

  placeGuard: function (roomId, location, defaults) {
    let guard = this.guardInRoom(roomId);
    if (guard) {
      guard.location = location;
      return guard;
    }
    guard = Object.assign(
      { room: roomId, location, skill: 0, colors: 1, type: "guard", direction: -1 },
      defaults || {}
    );
    guard.room = roomId;
    guard.location = location;
    this.level.guards.push(guard);
    return guard;
  },

  removeGuard: function (guard) {
    this.level.guards = this.level.guards.filter((g) => g !== guard);
  },

  // ---- Validación ------------------------------------------------------------------

  validate: function () {
    let warnings = [];
    let level = this.level;
    let prince = level.prince;
    if (!this.room(prince.room)) {
      warnings.push({ text: "El príncipe está en una habitación que no existe." });
    } else {
      let tile = this.tile(prince.room, prince.location);
      if (tile && tile.element === PrinceJS.Level.TILE_WALL) {
        warnings.push({ text: "El príncipe empieza dentro de un muro.", room: prince.room, location: prince.location });
      }
    }
    let exits = 0;
    level.room.forEach((room) => {
      if (room && room.id > 0) {
        room.tile.forEach((t) => {
          if (t.element === PrinceJS.Level.TILE_EXIT_RIGHT) {
            exits++;
          }
        });
      }
    });
    if (!exits) {
      warnings.push({ text: "No hay ninguna puerta de salida." });
    }
    this.buttons().forEach((b) => {
      let targets = this.chain(b.tile.modifier);
      if (!targets.length) {
        warnings.push({
          text: "Botón sin destino (hab. " + b.room + ", casilla " + (b.location + 1) + ").",
          room: b.room,
          location: b.location
        });
      }
      targets.forEach((t) => {
        if (!this.room(t.room)) {
          warnings.push({
            text: "Un botón apunta a la habitación " + t.room + ", que no existe.",
            room: b.room,
            location: b.location
          });
        }
      });
    });
    let pairs = {};
    this.portals().forEach((p) => {
      (pairs[p.pair] = pairs[p.pair] || []).push(p);
    });
    Object.keys(pairs).forEach((pair) => {
      let list = pairs[pair];
      if (list.length !== 2) {
        warnings.push({
          text:
            "La pareja " +
            pair +
            " de puertas interiores tiene " +
            list.length +
            " puerta" +
            (list.length === 1 ? "" : "s") +
            " (deben ser 2).",
          room: list[0].room,
          location: list[0].location
        });
      }
    });
    level.guards.forEach((g) => {
      if (!this.room(g.room)) {
        warnings.push({ text: "Hay un guardia en la habitación " + g.room + ", que no existe." });
        return;
      }
      let tile = this.tile(g.room, g.location);
      if (tile && tile.element === PrinceJS.Level.TILE_WALL) {
        warnings.push({ text: "Un guardia está dentro de un muro.", room: g.room, location: g.location });
      }
    });
    if (!(level.number >= 0 && level.number <= 14)) {
      warnings.push({ text: "El nivel base debe estar entre 0 y 14." });
    }
    return warnings;
  }
};
