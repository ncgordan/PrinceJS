"use strict";

// Registra el service worker (sw.js). En localhost no se activa salvo con ?sw=1,
// para que los cambios en el código se vean al recargar. ?sw=off lo desinstala.
(function () {
  if (!("serviceWorker" in navigator)) {
    return;
  }
  let param = new URLSearchParams(window.location.search).get("sw");
  if (param === "off") {
    window.caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key.startsWith("princejs-")).map((key) => window.caches.delete(key)))
      )
      .then(() => navigator.serviceWorker.getRegistrations())
      .then((registrations) => registrations.forEach((registration) => registration.unregister()));
    return;
  }
  let local = ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
  if (local && !param) {
    // Si ya se instaló con ?sw=1, se sigue comprobando si hay versión nueva
    navigator.serviceWorker.getRegistration().then((registration) => registration && registration.update());
    return;
  }
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("sw.js", { updateViaCache: "none" })
      // Comprueba en cada carga si hay una versión nueva publicada (se activa en la siguiente)
      .then((registration) => registration.update())
      .catch((err) => {
        // eslint-disable-next-line no-console
        console.warn("Service worker no registrado:", err);
      });
  });
})();
