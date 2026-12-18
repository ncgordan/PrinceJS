"use strict";

// Skins del príncipe: se recolorea la paleta de assets/gfx/kid.png al cargar.
// La clave del atlas sigue siendo "kid", así que el resto del código no cambia.
// Uso: index.html?skin=azul (versión corta: ?k=azul)

PrinceJS.Skins = {
  DEFAULT: "original",

  // Colores originales de kid.png agrupados por papel (cada uno tiene dos tonos casi iguales)
  ROLES: {
    clothes: ["#FFFFDD", "#FCFCD8"],
    clothesShade: ["#DDBBAA", "#D8B8A0"],
    skin: ["#DD8866", "#DC806C"],
    skinShade: ["#BB7766", "#B07060"],
    hair: ["#BB9900", "#B89000"],
    hairShade: ["#775533", "#785C38"]
  },

  // Cada skin indica el color nuevo de los papeles que cambia; el resto se queda igual
  LIST: {
    original: {},
    azul: { clothes: "#8CB4F0", clothesShade: "#4E78C0" },
    rojo: { clothes: "#E86A5A", clothesShade: "#A83A30" },
    verde: { clothes: "#8CD08C", clothesShade: "#4E944E" },
    negro: { clothes: "#4A4A58", clothesShade: "#2A2A34" },
    morado: { clothes: "#B48CE0", clothesShade: "#7650A8" },
    dorado: { clothes: "#F0D070", clothesShade: "#B8902C" },
    moreno: { skin: "#B07048", skinShade: "#84502E", hair: "#3A2A1A", hairShade: "#1E140C" }
  },

  isValid: function (name) {
    return Object.prototype.hasOwnProperty.call(PrinceJS.Skins.LIST, name);
  },

  // Valor para la URL: no se escribe si es el skin por defecto
  queryValue: function () {
    return PrinceJS.skin && PrinceJS.skin !== PrinceJS.Skins.DEFAULT ? PrinceJS.skin : undefined;
  },

  hexToInt: function (hex) {
    return parseInt(hex.replace("#", ""), 16);
  },

  // Recolorea la textura ya cargada en la caché de Phaser (llamar antes de crear sprites del príncipe)
  apply: function (game, name = PrinceJS.skin, key = "kid") {
    let skin = PrinceJS.Skins.LIST[name];
    if (!skin || !Object.keys(skin).length) {
      return false;
    }
    let entry = game.cache.getImage(key, true);
    if (!entry || !entry.data || !entry.base) {
      return false;
    }

    let map = {};
    Object.keys(skin).forEach((role) => {
      let target = PrinceJS.Skins.hexToInt(skin[role]);
      (PrinceJS.Skins.ROLES[role] || []).forEach((hex) => {
        map[PrinceJS.Skins.hexToInt(hex)] = target;
      });
    });

    let source = entry.data;
    let canvas = document.createElement("canvas");
    canvas.width = source.width;
    canvas.height = source.height;
    let ctx = canvas.getContext("2d");
    ctx.drawImage(source, 0, 0);
    let image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let px = image.data;
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] === 0) {
        continue;
      }
      let target = map[(px[i] << 16) | (px[i + 1] << 8) | px[i + 2]];
      if (target !== undefined) {
        px[i] = (target >> 16) & 0xff;
        px[i + 1] = (target >> 8) & 0xff;
        px[i + 2] = target & 0xff;
      }
    }
    ctx.putImageData(image, 0, 0);

    entry.data = canvas;
    entry.base.source = canvas;
    entry.base.dirty();
    return true;
  }
};
