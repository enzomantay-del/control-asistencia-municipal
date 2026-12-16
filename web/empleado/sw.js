self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open("asist-v3").then((c) =>
      c.addAll([
        "/empleado/",
        "/shared/styles.css",
        "/shared/api.js",
        "/shared/logo-municipalidad.png",
        "/empleado/icon.svg",
        "/empleado/manifest.webmanifest",
      ])
    )
  );
});

self.addEventListener("fetch", (e) => {
  if (e.request.url.includes("/api/")) return;
  e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
});