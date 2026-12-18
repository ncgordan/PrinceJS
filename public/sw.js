"use strict";

// Service worker de PrinceJS: guarda el juego para que cargue al instante y funcione sin conexión.
// La lista de ficheros y la versión salen de sw-manifest.js (npm run sw).

/* global self, caches, importScripts */

importScripts("sw-manifest.js");

const MANIFEST = self.PRINCEJS_SW || { version: "dev", precache: [] };
const PREFIX = "princejs-";
const PRECACHE = PREFIX + "precache-" + MANIFEST.version;
// Música y niveles personalizados: se guardan al usarlos y se conservan entre versiones
const RUNTIME = PREFIX + "runtime-v1";

// Tras ?sw=off deja de interceptar peticiones (y de volver a crear cachés)
let disabled = false;

const precacheUrls = new Set(MANIFEST.precache.map((file) => new URL(file, self.registration.scope).href));

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(PRECACHE)
      .then((cache) => cache.addAll(MANIFEST.precache.map((file) => new Request(file, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(PREFIX + "precache-") && key !== PRECACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  let request = event.request;
  if (disabled || request.method !== "GET") {
    return;
  }
  let url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.endsWith("/sw.js")) {
    return;
  }
  // Peticiones parciales (audio por rangos): directas a la red
  if (request.headers.has("range")) {
    return;
  }

  if (request.mode === "navigate" && url.searchParams.get("sw") === "off") {
    // Desinstalación: borra las cachés y el propio service worker
    event.waitUntil(uninstall());
    return;
  }
  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, { ignoreSearch: true }));
    return;
  }
  // Quien pide explícitamente datos frescos (p. ej. el editor al cargar un nivel)
  if (request.cache === "no-store" || request.cache === "reload" || request.cache === "no-cache") {
    event.respondWith(networkFirst(request));
    return;
  }
  let key = url.origin + url.pathname;
  if (precacheUrls.has(key)) {
    event.respondWith(cacheFirst(request));
    return;
  }
  event.respondWith(staleWhileRevalidate(request, event));
});

async function uninstall() {
  disabled = true;
  let keys = await caches.keys();
  await Promise.all(keys.filter((key) => key.startsWith(PREFIX)).map((key) => caches.delete(key)));
  await self.registration.unregister();
}

async function cacheFirst(request) {
  let cache = await caches.open(PRECACHE);
  let cached = await cache.match(request, { ignoreSearch: true });
  if (cached) {
    return cached;
  }
  let response = await fetch(request);
  if (response.ok) {
    cache.put(request, response.clone());
  }
  return response;
}

async function networkFirst(request, options = {}) {
  try {
    let response = await fetch(request);
    if (response.ok && response.type === "basic") {
      let url = new URL(request.url);
      let cacheName = precacheUrls.has(url.origin + url.pathname) ? PRECACHE : RUNTIME;
      let cache = await caches.open(cacheName);
      cache.put(options.ignoreSearch ? url.origin + url.pathname : request, response.clone());
    }
    return response;
  } catch (err) {
    let cached = await caches.match(request, { ignoreSearch: !!options.ignoreSearch });
    if (cached) {
      return cached;
    }
    if (request.mode === "navigate") {
      let index = await caches.match(new URL("index.html", self.registration.scope).href);
      if (index) {
        return index;
      }
    }
    return new Response("Sin conexión", { status: 503, statusText: "Offline" });
  }
}

async function staleWhileRevalidate(request, event) {
  let cache = await caches.open(RUNTIME);
  let cached = await cache.match(request);
  let network = fetch(request)
    .then((response) => {
      if (response.ok && response.type === "basic") {
        cache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => null);
  event.waitUntil(network);
  if (cached) {
    return cached;
  }
  let response = await network;
  return response || new Response("Sin conexión", { status: 503, statusText: "Offline" });
}
