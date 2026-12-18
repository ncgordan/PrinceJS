"use strict";

// Puerta interior: se ve como la puerta de salida (abierta), pero al subir por ella el príncipe
// aparece en la otra puerta interior con el mismo modificador (pareja). Los ratones también la usan.

PrinceJS.Tile.Portal = function (game, modifier, type) {
  PrinceJS.Tile.ExitDoor.call(this, game, modifier, type, true);
  this.element = PrinceJS.Level.TILE_PORTAL;
  this.pair = modifier;
};

PrinceJS.Tile.Portal.prototype = Object.create(PrinceJS.Tile.ExitDoor.prototype);
PrinceJS.Tile.Portal.prototype.constructor = PrinceJS.Tile.Portal;

// Siempre abierta: no se abre ni se cierra con botones
PrinceJS.Tile.Portal.prototype.update = function () {};
PrinceJS.Tile.Portal.prototype.raise = function () {};
PrinceJS.Tile.Portal.prototype.drop = function () {};

PrinceJS.Tile.Portal.prototype.unmask = function () {
  this.tileChildFront.visible = false;
};

// La otra puerta de la pareja (null si no hay o hay más de una)
PrinceJS.Tile.Portal.prototype.partner = function (level) {
  let found = [];
  level.rooms.forEach((room) => {
    if (!room) {
      return;
    }
    room.tiles.forEach((tile) => {
      if (tile !== this && tile && tile.element === PrinceJS.Level.TILE_PORTAL && tile.pair === this.pair) {
        found.push(tile);
      }
    });
  });
  return found.length === 1 ? found[0] : null;
};
