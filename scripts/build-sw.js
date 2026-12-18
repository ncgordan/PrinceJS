"use strict";

// Genera sw-manifest.js: la lista de ficheros que el service worker guarda al instalarse
// y una versión calculada a partir de su contenido. Ejecutar con `npm run sw` antes de publicar.

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = path.join(__dirname, "..");

// Ficheros que se guardan al instalar (el juego funciona sin conexión con ellos)
const PRECACHE = [
  "index.html",
  "editor.html",
  "site.webmanifest",
  "lib/phaser.min.js",
  { dir: "src", ext: [".js"], recursive: true },
  { dir: "assets/web", ext: [".css", ".png", ".svg"] },
  { dir: "assets/font", ext: [".fnt", ".png"] },
  { dir: "assets/gfx", ext: [".png", ".json"] },
  { dir: "assets/anims", ext: [".json"] },
  { dir: "assets/sfx", ext: [".mp3"] },
  { dir: "assets/cutscenes", ext: [".json"] },
  { dir: "assets/maps", ext: [".json"], match: /^level\d+\.json$/ },
  // Música que se carga siempre (Preloader y cada nivel). La de las escenas se guarda al sonar por primera vez
  { fromSource: ["src/Preloader.js", "src/Game.js"], match: /assets\/music\/[^"']+\.mp3/g }
];

function listDir(entry) {
  let dir = path.join(ROOT, entry.dir);
  let result = [];
  for (let name of fs.readdirSync(dir).sort()) {
    let full = path.join(dir, name);
    let rel = path.posix.join(entry.dir, name);
    if (fs.statSync(full).isDirectory()) {
      if (entry.recursive) {
        result.push(...listDir({ ...entry, dir: rel }));
      }
      continue;
    }
    if (entry.ext && !entry.ext.includes(path.extname(name).toLowerCase())) {
      continue;
    }
    if (entry.match && !entry.match.test(name)) {
      continue;
    }
    result.push(rel);
  }
  return result;
}

function collect() {
  let files = [];
  for (let entry of PRECACHE) {
    if (typeof entry === "string") {
      files.push(entry);
    } else if (entry.fromSource) {
      for (let file of [].concat(entry.fromSource)) {
        let source = fs.readFileSync(path.join(ROOT, file), "utf8");
        files.push(...(source.match(entry.match) || []));
      }
    } else {
      files.push(...listDir(entry));
    }
  }
  files = [...new Set(files)];
  let missing = files.filter((f) => !fs.existsSync(path.join(ROOT, f)));
  if (missing.length) {
    throw new Error("No existen: " + missing.join(", "));
  }
  return files;
}

let files = collect();
let hash = crypto.createHash("sha256");
let bytes = 0;
for (let file of files) {
  let data = fs.readFileSync(path.join(ROOT, file));
  bytes += data.length;
  hash.update(file);
  hash.update(data);
}
let version = hash.digest("hex").slice(0, 12);

let output =
  '"use strict";\n\n' +
  "// Generado por scripts/build-sw.js (npm run sw). No editar a mano.\n" +
  "/* global self */\n" +
  "self.PRINCEJS_SW = {\n" +
  `  version: "${version}",\n` +
  "  precache: [\n" +
  files.map((file) => `    "${file}"`).join(",\n") +
  "\n  ]\n};\n";
fs.writeFileSync(path.join(ROOT, "sw-manifest.js"), output);

// eslint-disable-next-line no-console
console.log(`sw-manifest.js: ${files.length} ficheros, ${(bytes / 1024 / 1024).toFixed(1)} MB, versión ${version}`);
