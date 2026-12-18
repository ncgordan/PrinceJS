"use strict";

// Prepara la carpeta public/ con solo lo que necesita el juego en producción
// (Wasmer Edge y otros hostings estáticos sirven public/ por defecto).
// Uso: npm run build y subir public/ al repositorio (Wasmer no la genera: solo la copia).

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const OUT = path.join(ROOT, "public");

// Ficheros y carpetas que se publican
const INCLUDE = [
  "index.html",
  "editor.html",
  "site.webmanifest",
  "sw.js",
  "sw-manifest.js",
  "lib/phaser.min.js",
  "src",
  "assets"
];

// Lo que no hace falta en el servidor (las GIF son capturas para el README)
const EXCLUDE = [/^assets\/web\/.*\.gif$/i, /(^|\/)\.DS_Store$/];

function copy(rel) {
  let from = path.join(ROOT, rel);
  let stat = fs.statSync(from);
  if (stat.isDirectory()) {
    for (let name of fs.readdirSync(from)) {
      copy(path.posix.join(rel, name));
    }
    return;
  }
  if (EXCLUDE.some((re) => re.test(rel))) {
    return;
  }
  let to = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

function size(dir) {
  return fs.readdirSync(dir).reduce((total, name) => {
    let full = path.join(dir, name);
    let stat = fs.statSync(full);
    return total + (stat.isDirectory() ? size(full) : stat.size);
  }, 0);
}

// La lista del service worker se regenera antes de copiar
require("./build-sw.js");

fs.rmSync(OUT, { recursive: true, force: true });
for (let rel of INCLUDE) {
  copy(rel);
}

// Wasmer (Anybuild) copia solo public/ y ejecuta ahí "npm install" y "npm run build":
// este package.json mínimo hace que esos pasos no fallen, porque public/ ya está construido.
fs.writeFileSync(
  path.join(OUT, "package.json"),
  JSON.stringify(
    {
      name: "princejs-public",
      private: true,
      description: "Generado por scripts/build-web.js (npm run build). No editar a mano.",
      scripts: {
        build: 'echo "public/ ya está construido"',
        start: 'echo "Se sirve como sitio estático"'
      }
    },
    undefined,
    2
  ) + "\n"
);

// eslint-disable-next-line no-console
console.log(`public/: ${(size(OUT) / 1024 / 1024).toFixed(1)} MB listos para publicar`);
