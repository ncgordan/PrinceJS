"use strict";

// Bola de fuego que lanza el príncipe con la poción de fuego (PrinceJS.Level.POTION_FIRE).
// Avanza en horizontal por la fila del príncipe, cruza habitaciones y se apaga al chocar
// con un muro, un rastrillo cerrado o un enemigo.

PrinceJS.Fireball = function (game, level, kid, enemies, layer) {
  this.game = game;
  this.level = level;
  this.enemies = enemies;
  this.alive = true;

  this.dir = kid.charFace;
  this.room = kid.room;
  this.blockY = kid.charBlockY;
  let room = this.level.rooms[this.room];
  this.baseX = room.x * PrinceJS.ROOM_WIDTH;
  this.baseY = room.y * PrinceJS.ROOM_HEIGHT;

  this.x = kid.x + kid.width / 2 + this.dir * PrinceJS.Fireball.START_OFFSET;
  this.y = this.baseY + this.blockY * PrinceJS.BLOCK_HEIGHT + PrinceJS.Fireball.HEIGHT;

  this.step = 0;
  this.sprite = this.game.make.sprite(this.x, this.y, "general", PrinceJS.Tile.Torch.frames[0]);
  this.sprite.anchor.setTo(0.5, 0.5);
  // La llama de la antorcha, tumbada: la base va delante y la punta hace de estela
  this.sprite.angle = this.dir > 0 ? -90 : 90;
  layer.add(this.sprite);

  this.game.sound.play("StabAir");
};

PrinceJS.Fireball.SPEED = 16; // píxeles por tick (80 ms)
PrinceJS.Fireball.SUBSTEP = 4; // se comprueba el choque cada 4 píxeles
PrinceJS.Fireball.START_OFFSET = 12;
PrinceJS.Fireball.HEIGHT = 34; // altura del pecho respecto al techo del bloque
PrinceJS.Fireball.HIT_DISTANCE = 9;

PrinceJS.Fireball.prototype = {
  update: function () {
    if (!this.alive) {
      return;
    }
    let steps = PrinceJS.Fireball.SPEED / PrinceJS.Fireball.SUBSTEP;
    for (let i = 0; i < steps; i++) {
      this.x += this.dir * PrinceJS.Fireball.SUBSTEP;
      if (!this.updateRoom() || this.hitsEnemy()) {
        this.destroy();
        return;
      }
      if (this.hitsBarrier()) {
        this.game.sound.play("BumpIntoWallSoft");
        this.destroy();
        return;
      }
    }
    this.sprite.x = this.x;
    this.step = (this.step + 1) % PrinceJS.Tile.Torch.frames.length;
    this.sprite.frameName = PrinceJS.Tile.Torch.frames[this.step];
  },

  // Pasa a la habitación vecina al cruzar el borde; false si no hay habitación
  updateRoom: function () {
    let localX = this.x - this.baseX;
    let next;
    if (localX < 0) {
      next = this.level.rooms[this.room].links.left;
    } else if (localX >= PrinceJS.ROOM_WIDTH) {
      next = this.level.rooms[this.room].links.right;
    } else {
      return true;
    }
    if (!next || next <= 0 || !this.level.rooms[next]) {
      return false;
    }
    this.room = next;
    this.baseX = this.level.rooms[next].x * PrinceJS.ROOM_WIDTH;
    return true;
  },

  hitsBarrier: function () {
    let localX = this.x - this.baseX;
    let col = Math.floor(localX / PrinceJS.BLOCK_WIDTH);
    let tile = this.level.getTileAt(col, this.blockY, this.room);
    if (!tile || !tile.isBarrier()) {
      return false;
    }
    if (tile.element === PrinceJS.Level.TILE_GATE) {
      // Los barrotes están en la parte derecha de la casilla; abierto deja pasar
      let open = tile.posY <= -40;
      return !open && localX - col * PrinceJS.BLOCK_WIDTH >= 20;
    }
    return true;
  },

  hitsEnemy: function () {
    for (let enemy of this.enemies) {
      if (!enemy.alive || !enemy.active || !enemy.visible || enemy.charName === "shadow") {
        continue;
      }
      if (enemy.room !== this.room || enemy.charBlockY !== this.blockY) {
        continue;
      }
      let center = enemy.x + enemy.width / 2;
      if (Math.abs(center - this.x) <= PrinceJS.Fireball.HIT_DISTANCE) {
        // Igual que una estocada: quita una vida; al esqueleto solo lo hace retroceder
        enemy.stabbed();
        return true;
      }
    }
    return false;
  },

  destroy: function () {
    this.alive = false;
    this.sprite.destroy();
  }
};
