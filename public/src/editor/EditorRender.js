"use strict";

// Dibuja el nivel con el propio motor del juego (LevelBuilder + clases de casillas),
// así el editor muestra exactamente los mismos sprites que el juego.

PrinceJS.Editor.ACTOR_FRAMES = {
  kid: "kid-15",
  guard: "-16",
  fatguard: "fatguard-16",
  jaffar: "jaffar-16",
  skeleton: "skeleton-16",
  goldskeleton: "skeleton-16",
  shadow: "shadow-15"
};

PrinceJS.Editor.GOLD_COLOR = 0xffc83c;

PrinceJS.Editor.WALL_COLORS = ["#D8A858", "#E0A45C", "#E0A860", "#D8A054", "#E0A45C", "#D8A458", "#E0A858", "#D8A860"];

PrinceJS.Editor.Render = function (parent, onReady) {
  this.parent = parent;
  this.onReady = onReady;
  this.zoom = 2;
  this.level = null;
  this.trobs = [];
  this.ready = false;
  this.renderRequested = true;
  this.error = null;

  let self = this;
  this.game = new Phaser.Game({
    width: PrinceJS.ROOM_WIDTH,
    height: PrinceJS.ROOM_HEIGHT,
    renderer: Phaser.CANVAS,
    parent: parent,
    transparent: false,
    antialias: false,
    state: {
      preload: function () {
        self.preload(this);
      },
      create: function () {
        self.create(this);
      },
      render: function () {
        self.game.lockRender = true;
      }
    }
  });
};

PrinceJS.Editor.Render.prototype = {
  preload: function (state) {
    let load = state.load;
    let atlas = ["dungeon", "palace", "general", "kid", "fatguard", "jaffar", "skeleton", "shadow", "mouse"];
    for (let i = 1; i <= 7; i++) {
      atlas.push("guard-" + i);
    }
    atlas.forEach((key) => {
      load.atlasJSONHash(key, "assets/gfx/" + key + ".png", "assets/gfx/" + key + ".json");
    });
  },

  create: function () {
    let game = this.game;
    game.stage.backgroundColor = "#000000";
    game.stage.disableVisibilityChange = true;
    game.input.enabled = false;
    // El editor no reproduce sonidos
    game.sound.play = function () {
      return null;
    };
    game.scale.scaleMode = Phaser.ScaleManager.USER_SCALE;
    Phaser.Canvas.setImageRenderingCrisp(game.canvas);
    this.ready = true;
    if (this.onReady) {
      this.onReady();
    }
  },

  // Delegado vacío: el editor no ejecuta la lógica del juego
  delegate: {
    fireEvent: function () {},
    floorStartFall: function () {},
    floorStopFall: function () {},
    checkGateFastDropped: function () {}
  },

  get pixelWidth() {
    return this.width * PrinceJS.ROOM_WIDTH;
  },

  get pixelHeight() {
    return this.height * PrinceJS.ROOM_HEIGHT + 3;
  },

  build: function (levelJSON) {
    if (!this.ready) {
      return;
    }
    let game = this.game;
    game.world.removeAll(true);
    this.trobs = [];
    this.error = null;
    this.width = levelJSON.size.width;
    this.height = levelJSON.size.height;

    // LevelBuilder sustituye los datos de las casillas por objetos: se le pasa una copia
    let json = PrinceJS.Editor.Model.clone(levelJSON);
    try {
      this.level = new PrinceJS.LevelBuilder(game, this.delegate).buildFromJSON(json);
      this.level.delegate = this.delegate;
      this.trobs = this.level.trobs.filter(
        (t) => t instanceof PrinceJS.Tile.Torch || t instanceof PrinceJS.Tile.Potion || t instanceof PrinceJS.Tile.Sword
      );
      this.trobs.forEach((t) => t.update());
    } catch (err) {
      this.error = err;
      // eslint-disable-next-line no-console
      console.error(err);
    }

    this.actors = game.add.group();
    this.actors.z = 20;
    (levelJSON.guards || []).forEach((g) => this.addActor(levelJSON, g, false));
    if (levelJSON.prince) {
      this.addActor(levelJSON, levelJSON.prince, true);
    }
    game.world.sort("z");

    if (game.width !== this.pixelWidth || game.height !== this.pixelHeight) {
      game.scale.setGameSize(this.pixelWidth, this.pixelHeight);
    }
    game.world.setBounds(0, 0, this.pixelWidth, this.pixelHeight);
    game.camera.setPosition(0, 0);
    this.setZoom(this.zoom);
    this.requestRender();
  },

  addActor: function (levelJSON, data, isPrince) {
    let index = levelJSON.room.findIndex((r) => r && r.id === data.room);
    if (index < 0) {
      return;
    }
    let rx = index % levelJSON.size.width;
    let ry = Math.floor(index / levelJSON.size.width);
    let key;
    let frame;
    if (isPrince) {
      key = "kid";
      frame = PrinceJS.Editor.ACTOR_FRAMES.kid;
    } else if (data.type === "guard" || !data.type) {
      key = "guard-" + Math.max(1, Math.min(7, data.colors || 1));
      frame = key + PrinceJS.Editor.ACTOR_FRAMES.guard;
    } else {
      key = data.type === "goldskeleton" ? "skeleton" : data.type;
      frame = PrinceJS.Editor.ACTOR_FRAMES[data.type];
    }
    if (!this.game.cache.checkImageKey(key)) {
      return;
    }
    let col = data.location % 10;
    let row = Math.floor(data.location / 10);
    let sprite = this.game.make.sprite(
      rx * PrinceJS.ROOM_WIDTH + col * PrinceJS.BLOCK_WIDTH + 16,
      ry * PrinceJS.ROOM_HEIGHT + 3 + (row + 1) * PrinceJS.BLOCK_HEIGHT - 10,
      key,
      frame
    );
    sprite.anchor.setTo(0.5, 1);
    if (data.type === "goldskeleton") {
      sprite.tint = PrinceJS.Editor.GOLD_COLOR;
    }
    // Los sprites miran a la izquierda por defecto
    sprite.scale.x = (data.direction || 1) > 0 ? -1 : 1;
    if (data.visible === false) {
      sprite.alpha = 0.4;
    }
    this.actors.add(sprite);
  },

  setZoom: function (zoom) {
    this.zoom = zoom;
    this.game.scale.setUserScale(zoom, zoom);
    this.game.scale.refresh();
    this.requestRender();
  },

  animate: function () {
    if (!this.trobs.length) {
      return;
    }
    this.trobs.forEach((t) => {
      try {
        t.update();
      } catch (err) {
        // Ignorado: una casilla rara no debe parar el editor
      }
    });
    this.requestRender();
  },

  requestRender: function () {
    this.game.lockRender = false;
  },

  // ---- Miniaturas de la paleta (mismos frames del atlas) --------------------------

  frame: function (key, name) {
    let data = this.game.cache.getFrameData(key);
    return data ? data.getFrameByName(name) : null;
  },

  drawFrame: function (ctx, key, name, dx = 0, dy = 0, cropTop = 0) {
    let frame = this.frame(key, name);
    if (!frame) {
      return;
    }
    let image = this.game.cache.getImage(key);
    let sy = frame.y + cropTop;
    let h = frame.height - cropTop;
    if (h <= 0) {
      return;
    }
    ctx.drawImage(image, frame.x, sy, frame.width, h, dx, dy + cropTop, frame.width, h);
  },

  thumbnail: function (element, modifier, type, canvas) {
    canvas = canvas || document.createElement("canvas");
    canvas.width = 60;
    canvas.height = 79;
    let ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, 60, 79);
    if (!this.ready) {
      return canvas;
    }
    let palace = type === PrinceJS.Level.TYPE_PALACE;
    let k = palace ? "palace" : "dungeon";
    let L = PrinceJS.Level;
    let back = (name, x, y, crop) => this.drawFrame(ctx, k, name, x, y, crop);
    let general = (name, x, y) => this.drawFrame(ctx, "general", name, x, y);
    let base = () => back(k + "_" + element);
    let front = () => back(k + "_" + element + "_fg");

    switch (element) {
      case L.TILE_WALL:
        back(k + "_wall_" + (modifier ? 1 : 0));
        if (palace) {
          ctx.fillStyle = PrinceJS.Editor.WALL_COLORS[0];
          ctx.fillRect(0, 16, 32, 20);
          ctx.fillStyle = PrinceJS.Editor.WALL_COLORS[5];
          ctx.fillRect(0, 36, 32, 21);
          ctx.fillStyle = PrinceJS.Editor.WALL_COLORS[2];
          ctx.fillRect(0, 57, 32, 22);
          back("W_1", 0, 16);
        } else {
          back("SWS_1");
        }
        break;
      case L.TILE_SPACE:
      case L.TILE_FLOOR:
        base();
        back(k + "_" + element + "_" + modifier);
        front();
        break;
      case L.TILE_SPIKES: {
        let m = modifier;
        if (m > 2 && m < 6) {
          m = 5;
        }
        if (m === 6) {
          m = 4;
        }
        if (m > 6) {
          m = 9 - m;
        }
        base();
        back(k + "_2_" + m);
        front();
        back(k + "_2_" + m + "_fg");
        break;
      }
      case L.TILE_GATE:
        base();
        back(k + "_gate", 0, 0, modifier ? 46 : 0);
        front();
        break;
      case L.TILE_POTION: {
        if (modifier === L.POTION_MICE) {
          base();
          back(k + "_10_fg_1");
          this.drawFrame(ctx, "mouse", "mouse-3", 22, 50);
          break;
        }
        if (modifier === L.POTION_FIRE) {
          base();
          back(k + "_10_fg_3");
          let flame = this.frame("general", "fire_1");
          if (flame) {
            let image = this.game.cache.getImage("general");
            ctx.drawImage(
              image,
              flame.x,
              flame.y,
              flame.width,
              flame.height,
              23,
              49,
              flame.width / 2,
              flame.height / 2
            );
          }
          break;
        }
        let m = Math.max(1, Math.min(5, modifier));
        let color = ["red", "red", "green", "green", "blue"][m - 1];
        base();
        back(k + "_10_fg_" + m);
        general("bubble_1_" + color, 25, m > 1 && m < 5 ? 49 : 53);
        break;
      }
      case L.TILE_PORTAL:
        // Como la puerta de salida, pero siempre abierta (se ve la escalera)
        back(k + "_17");
        back(k + "_17_fg");
        break;
      case L.TILE_EXIT_RIGHT:
        base();
        back(k + "_door", palace ? 7 : 10, 12);
        front();
        break;
      case L.TILE_CHOPPER:
        base();
        back(k + "_chopper_5");
        front();
        back(k + "_chopper_5_fg");
        break;
      case L.TILE_TORCH:
      case L.TILE_TORCH_WITH_DEBRIS:
        base();
        general("fire_1", 40, 18);
        front();
        break;
      case L.TILE_TAPESTRY:
      case L.TILE_TAPESTRY_TOP:
        if (palace && modifier > 0) {
          back(k + "_" + element + "_" + modifier);
          back(k + "_" + element + "_" + modifier + "_fg");
        } else {
          base();
          front();
        }
        break;
      case L.TILE_BALCONY_RIGHT:
        base();
        if (palace) {
          back(k + "_balcony", 0, -4);
        }
        front();
        break;
      case L.TILE_MIRROR:
        back(k + "_1");
        back(k + "_1_fg");
        if (palace) {
          back(k + "_1_mirror", 3, -3);
          back(k + "_1_fg_mirror", 3, -3);
        } else {
          ctx.fillStyle = "rgba(160, 200, 255, 0.55)";
          ctx.fillRect(8, 14, 14, 40);
        }
        break;
      default:
        base();
        front();
        break;
    }
    return canvas;
  },

  actorThumbnail: function (type, colors, canvas) {
    canvas = canvas || document.createElement("canvas");
    canvas.width = 40;
    canvas.height = 60;
    let ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, 40, 60);
    if (!this.ready) {
      return canvas;
    }
    let key;
    let name;
    if (type === "kid") {
      key = "kid";
      name = PrinceJS.Editor.ACTOR_FRAMES.kid;
    } else if (type === "guard") {
      key = "guard-" + Math.max(1, Math.min(7, colors || 1));
      name = key + PrinceJS.Editor.ACTOR_FRAMES.guard;
    } else {
      key = type === "goldskeleton" ? "skeleton" : type;
      name = PrinceJS.Editor.ACTOR_FRAMES[type];
    }
    let frame = this.frame(key, name);
    if (frame) {
      this.drawFrame(ctx, key, name, Math.round((40 - frame.width) / 2), 60 - frame.height);
    }
    if (type === "goldskeleton") {
      // Tinte dorado: multiplicar por el color y recuperar la transparencia del sprite
      ctx.globalCompositeOperation = "multiply";
      ctx.fillStyle = "#" + PrinceJS.Editor.GOLD_COLOR.toString(16);
      ctx.fillRect(0, 0, 40, 60);
      ctx.globalCompositeOperation = "destination-in";
      this.drawFrame(ctx, key, name, Math.round((40 - frame.width) / 2), 60 - frame.height);
      ctx.globalCompositeOperation = "source-over";
    }
    return canvas;
  }
};
