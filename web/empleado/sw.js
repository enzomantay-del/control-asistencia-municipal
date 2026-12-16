self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open("asist-v5").then((c) =>
      c.addAll([
        "/empleado/",
        "/shared/styles.css",
        "/shared/api.js",
        "/shared/toast.js",
        "/shared/logo-municipalidad.svg?v=2",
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