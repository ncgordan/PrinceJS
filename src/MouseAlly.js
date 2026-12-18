"use strict";

// Ratones aliados de la poción de ratones (PrinceJS.Level.POTION_MICE).
// Tecla M: alternan entre seguir al príncipe y "¡a por ellos!". Con esta orden cada ratón va a por
// el enemigo más cercano al que pueda llegar (muerde una vez y desaparece) y, si no hay ninguno,
// se queda pisando un botón de abrir libre (no desaparece). Los que sobran siguen al príncipe.
// Atraviesan rastrillos, pero no saltan: se paran en los bordes y ante los muros.

PrinceJS.MouseAlly = function (game, level, room, charX, charBlockY, direction, index, layer) {
  PrinceJS.Mouse.call(this, game, level, room, charBlockY * 10, direction);
  layer.add(this);

  this.index = index;
  this.charX = charX;
  this.charY = PrinceJS.Utils.convertBlockYtoY(charBlockY);
  this.charBlockY = charBlockY;
  this.alive = true;
  this.buttonTarget = null;
  this.raiseTimer = PrinceJS.MouseAlly.RAISE_TICKS + index;
  this.action = "raise";
  this.processCommand();
  this.updateBlockXY();
  this.updateCharPosition();
};

PrinceJS.MouseAlly.prototype = Object.create(PrinceJS.Mouse.prototype);
PrinceJS.MouseAlly.prototype.constructor = PrinceJS.MouseAlly;

PrinceJS.MouseAlly.COUNT = 12;
PrinceJS.MouseAlly.RAISE_TICKS = 8;
PrinceJS.MouseAlly.FOLLOW_GAP = 16; // píxeles detrás del príncipe
PrinceJS.MouseAlly.FOLLOW_SPACING = 7; // píxeles entre ratones
PrinceJS.MouseAlly.ARRIVE_DISTANCE = 4;
PrinceJS.MouseAlly.BITE_DISTANCE = 8;

// Botones a los que van con la orden de ataque (los de cerrar solo se pisan si pasan por encima)
PrinceJS.MouseAlly.BUTTON_TARGETS = [PrinceJS.Level.TILE_RAISE_BUTTON];

PrinceJS.MouseAlly.ORDER_FOLLOW = "follow";
PrinceJS.MouseAlly.ORDER_ATTACK = "attack";

// Crea los ratones repartidos detrás del príncipe, en su fila
PrinceJS.MouseAlly.summon = function (game, level, kid, layer) {
  let mice = [];
  for (let i = 0; i < PrinceJS.MouseAlly.COUNT; i++) {
    let offset = -kid.charFace * (6 + (i % 6) * 4);
    let spot = PrinceJS.MouseAlly.findSpot(level, kid.room, kid.charX + offset, kid.charBlockY);
    if (!spot) {
      spot = { room: kid.room, charX: kid.charX };
    }
    mice.push(new PrinceJS.MouseAlly(game, level, spot.room, spot.charX, kid.charBlockY, kid.charFace, i, layer));
  }
  return mice;
};

// Normaliza la posición (cambiando de habitación si hace falta) y comprueba que haya suelo
PrinceJS.MouseAlly.findSpot = function (level, room, charX, charBlockY) {
  let rooms = level.rooms;
  while (charX < 0 || charX >= PrinceJS.MouseAlly.ROOM_UNITS) {
    let next = charX < 0 ? rooms[room].links.left : rooms[room].links.right;
    if (!next || next <= 0 || !rooms[next]) {
      return null;
    }
    charX += charX < 0 ? PrinceJS.MouseAlly.ROOM_UNITS : -PrinceJS.MouseAlly.ROOM_UNITS;
    room = next;
  }
  let blockX = Math.max(0, Math.min(9, PrinceJS.Utils.convertXtoBlockX(charX)));
  let tile = level.getTileAt(blockX, charBlockY, room);
  if (!tile || !tile.isWalkable()) {
    return null;
  }
  return { room, charX };
};

// Ancho de una habitación en las unidades de charX (140 = 320 píxeles)
PrinceJS.MouseAlly.ROOM_UNITS = 140;

PrinceJS.MouseAlly.prototype.worldX = function () {
  return this.baseX + PrinceJS.Utils.convertX(this.charX);
};

// Altura del suelo en el mundo: sirve para saber si dos personajes están en el mismo piso
PrinceJS.MouseAlly.floorOf = function (level, room, charBlockY) {
  return level.rooms[room].y * 3 + charBlockY;
};

// Columna global de un bloque dentro de su fila de habitaciones
PrinceJS.MouseAlly.column = function (level, room, blockX) {
  return level.rooms[room].x * 10 + Math.max(0, Math.min(9, blockX));
};

PrinceJS.MouseAlly.roomAt = function (level, x, y) {
  if (!level.mouseRoomMap) {
    level.mouseRoomMap = {};
    level.rooms.forEach((room, id) => {
      if (room) {
        level.mouseRoomMap[room.x + "," + room.y] = id;
      }
    });
  }
  return level.mouseRoomMap[x + "," + y];
};

// ¿Puede ir andando por su piso desde donde está hasta ese bloque? (sin huecos ni muros)
PrinceJS.MouseAlly.prototype.canReach = function (room, blockX) {
  let rowY = this.level.rooms[this.room].y;
  if (!this.level.rooms[room] || this.level.rooms[room].y !== rowY) {
    return false;
  }
  let from = PrinceJS.MouseAlly.column(this.level, this.room, PrinceJS.Utils.convertXtoBlockX(this.charX));
  let to = PrinceJS.MouseAlly.column(this.level, room, blockX);
  let step = to > from ? 1 : -1;
  for (let col = from; col !== to; ) {
    col += step;
    let id = PrinceJS.MouseAlly.roomAt(this.level, Math.floor(col / 10), rowY);
    if (!id) {
      return false;
    }
    let tile = this.level.getTileAt(col % 10, this.charBlockY, id);
    if (!tile || !tile.isWalkable()) {
      return false;
    }
  }
  return true;
};

PrinceJS.MouseAlly.buttonKey = function (button) {
  return button.room + ":" + button.blockX;
};

// Botón de abrir libre más cercano al que pueda llegar
PrinceJS.MouseAlly.prototype.findButton = function (floor, claimed) {
  if (this.buttonTarget) {
    let tile = this.level.getTileAt(this.buttonTarget.blockX, this.charBlockY, this.buttonTarget.room);
    if (
      tile &&
      PrinceJS.MouseAlly.BUTTON_TARGETS.includes(tile.element) &&
      this.canReach(this.buttonTarget.room, this.buttonTarget.blockX)
    ) {
      return this.buttonTarget;
    }
    claimed.delete(PrinceJS.MouseAlly.buttonKey(this.buttonTarget));
    this.buttonTarget = null;
  }
  let mouseX = this.worldX();
  let best = null;
  let bestDistance = Infinity;
  this.level.rooms.forEach((room, id) => {
    if (!room || PrinceJS.MouseAlly.floorOf(this.level, id, this.charBlockY) !== floor) {
      return;
    }
    for (let blockX = 0; blockX < 10; blockX++) {
      let tile = this.level.getTileAt(blockX, this.charBlockY, id);
      if (!PrinceJS.MouseAlly.BUTTON_TARGETS.includes(tile.element)) {
        continue;
      }
      let button = { room: id, blockX };
      if (claimed.has(PrinceJS.MouseAlly.buttonKey(button)) || !this.canReach(id, blockX)) {
        continue;
      }
      let distance = Math.abs(PrinceJS.MouseAlly.buttonX(button, this.level) - mouseX);
      if (distance < bestDistance) {
        best = button;
        bestDistance = distance;
      }
    }
  });
  if (best) {
    this.buttonTarget = best;
    claimed.add(PrinceJS.MouseAlly.buttonKey(best));
  }
  return best;
};

PrinceJS.MouseAlly.tileX = function (tile, level) {
  return level.rooms[tile.room].x * PrinceJS.ROOM_WIDTH + tile.roomX * PrinceJS.BLOCK_WIDTH + 16;
};

// Puerta interior alcanzable en su piso cuya pareja está en el piso de destino
PrinceJS.MouseAlly.prototype.findPortalTo = function (floor, targetFloor) {
  let mouseX = this.worldX();
  let best = null;
  let bestDistance = Infinity;
  this.level.rooms.forEach((room, id) => {
    if (!room || PrinceJS.MouseAlly.floorOf(this.level, id, this.charBlockY) !== floor) {
      return;
    }
    for (let blockX = 0; blockX < 10; blockX++) {
      let tile = this.level.getTileAt(blockX, this.charBlockY, id);
      if (tile.element !== PrinceJS.Level.TILE_PORTAL) {
        continue;
      }
      let partner = tile.partner(this.level);
      if (!partner || PrinceJS.MouseAlly.floorOf(this.level, partner.room, partner.roomY) !== targetFloor) {
        continue;
      }
      if (!this.canReach(id, blockX)) {
        continue;
      }
      let distance = Math.abs(PrinceJS.MouseAlly.tileX(tile, this.level) - mouseX);
      if (distance < bestDistance) {
        best = tile;
        bestDistance = distance;
      }
    }
  });
  return best;
};

PrinceJS.MouseAlly.prototype.usePortal = function (to) {
  if (!to) {
    return;
  }
  this.room = to.room;
  this.charBlockY = to.roomY;
  this.charX = PrinceJS.Utils.convertBlockXtoX(to.roomX) + 7;
  this.charY = PrinceJS.Utils.convertBlockYtoY(to.roomY);
  this.updateBase();
  this.updateBlockXY();
  this.raiseTimer = 3;
  this.action = "raise";
  this.processCommand();
  this.updateCharPosition();
  this.spread();
};

PrinceJS.MouseAlly.buttonX = function (button, level) {
  return level.rooms[button.room].x * PrinceJS.ROOM_WIDTH + button.blockX * PrinceJS.BLOCK_WIDTH + 16;
};

PrinceJS.MouseAlly.prototype.updateAlly = function (order, kid, enemies, claimed) {
  if (!this.alive) {
    return;
  }
  if (this.raiseTimer > 0) {
    this.raiseTimer--;
    if (this.raiseTimer === 0) {
      this.action = "stop";
    }
    this.processCommand();
    this.updateCharPosition();
    this.spread();
    return;
  }

  let floor = PrinceJS.MouseAlly.floorOf(this.level, this.room, this.charBlockY);
  let targetX = null;
  let enemy = null;
  if (order === PrinceJS.MouseAlly.ORDER_ATTACK) {
    enemy = this.findEnemy(enemies, floor);
    if (enemy) {
      if (this.buttonTarget) {
        claimed.delete(PrinceJS.MouseAlly.buttonKey(this.buttonTarget));
        this.buttonTarget = null;
      }
      targetX = enemy.x + enemy.width / 2;
    } else {
      let button = this.findButton(floor, claimed);
      if (button) {
        targetX = PrinceJS.MouseAlly.buttonX(button, this.level);
      }
    }
  } else if (this.buttonTarget) {
    claimed.delete(PrinceJS.MouseAlly.buttonKey(this.buttonTarget));
    this.buttonTarget = null;
  }
  let portal = null;
  if (targetX === null && kid.alive && this.level.rooms[kid.room]) {
    let kidFloor = PrinceJS.MouseAlly.floorOf(this.level, kid.room, kid.charBlockY);
    if (kidFloor === floor) {
      let kidX = kid.x + kid.width / 2;
      targetX = kidX - kid.charFace * (PrinceJS.MouseAlly.FOLLOW_GAP + this.index * PrinceJS.MouseAlly.FOLLOW_SPACING);
    } else {
      // El príncipe está en otro piso: buscan una puerta interior de su piso que lleve al del príncipe
      portal = this.findPortalTo(floor, kidFloor);
      if (portal) {
        targetX = PrinceJS.MouseAlly.tileX(portal, this.level);
      }
    }
  }

  let mouseX = this.worldX();
  if (enemy && Math.abs(targetX - mouseX) <= PrinceJS.MouseAlly.BITE_DISTANCE) {
    this.bite(enemy);
    return;
  }
  if (portal && Math.abs(targetX - mouseX) <= PrinceJS.MouseAlly.ARRIVE_DISTANCE) {
    this.usePortal(portal.partner(this.level));
    return;
  }

  if (targetX === null || Math.abs(targetX - mouseX) <= PrinceJS.MouseAlly.ARRIVE_DISTANCE) {
    this.stop();
  } else {
    let dir = targetX > mouseX ? 1 : -1;
    if (dir !== this.charFace) {
      this.turn();
    }
    if (this.action !== "scurry") {
      this.action = "scurry";
    }
  }

  let before = { charX: this.charX, room: this.room };
  this.processCommand();
  if (this.action === "scurry" && !this.moveTo(this.charX)) {
    this.charX = before.charX;
    this.room = before.room;
    this.updateBase();
    this.stop();
  }
  this.updateBlockXY();
  this.checkButton();
  this.updateCharPosition();
  this.spread();
};

// Desplazamiento solo visual para que los ratones parados en el mismo sitio no se vean como uno
PrinceJS.MouseAlly.prototype.spread = function () {
  this.x += ((this.index % 4) - 1.5) * 4;
};

// Aplica el avance: cruza de habitación y no entra en muros ni en el vacío
PrinceJS.MouseAlly.prototype.moveTo = function (charX) {
  let spot = PrinceJS.MouseAlly.findSpot(this.level, this.room, charX, this.charBlockY);
  if (!spot) {
    return false;
  }
  if (spot.room !== this.room) {
    this.room = spot.room;
    this.updateBase();
  }
  this.charX = spot.charX;
  return true;
};

PrinceJS.MouseAlly.prototype.stop = function () {
  if (this.action !== "stop") {
    this.action = "stop";
  }
};

PrinceJS.MouseAlly.prototype.findEnemy = function (enemies, floor) {
  let mouseX = this.worldX();
  let best = null;
  let bestDistance = Infinity;
  for (let enemy of enemies) {
    if (!enemy.alive || !enemy.active || !enemy.visible || enemy.charName === "shadow") {
      continue;
    }
    if (
      !this.level.rooms[enemy.room] ||
      PrinceJS.MouseAlly.floorOf(this.level, enemy.room, enemy.charBlockY) !== floor
    ) {
      continue;
    }
    if (!this.canReach(enemy.room, enemy.charBlockX)) {
      continue;
    }
    let distance = Math.abs(enemy.x + enemy.width / 2 - mouseX);
    if (distance < bestDistance) {
      best = enemy;
      bestDistance = distance;
    }
  }
  return best;
};

// Muerde una vez (como una estocada: quita una vida; al esqueleto solo lo empuja) y desaparece
PrinceJS.MouseAlly.prototype.bite = function (enemy) {
  enemy.stabbed();
  this.alive = false;
  this.visible = false;
  this.destroy();
};
