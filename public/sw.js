const CACHE_NAME = "epler-ai-shell-v21";
const SHELL = ["/", "/index.html", "/chat.js", "/auth.js", "/manifest.webmanifest", "/icons/epler-ai.svg", "/connections.html", "/connections.js", "/permissions.html", "/permissions.js", "/media-studio.html", "/media-studio.js", "/memory.html", "/memory.js", "/missions.html", "/missions.js", "/companion-rig.js", "/models/epler-rigged-figure.gltf", "/vendor/three/three.module.min.js", "/vendor/three/examples/jsm/loaders/GLTFLoader.js", "/vendor/three/examples/jsm/utils/BufferGeometryUtils.js"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((key) => key.startsWith("epler-ai-shell-") && key !== CACHE_NAME)
        .map((key) => caches.delete(key))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  // Never cache API responses, authentication, user data, or generated files.
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    const cachePath = url.pathname === "/" ? "/index.html" : url.pathname;
    event.respondWith(fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(cachePath, copy));
      }
      return response;
    }).catch(async () => (await caches.match(request)) || (await caches.match(cachePath)) || (await caches.match("/index.html"))));
    return;
  }

  event.respondWith(caches.match(request).then((cached) => {
    if (cached) return cached;
    return fetch(request).then((response) => {
      if (response.ok && response.type === "basic") {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
      }
      return response;
    });
  }));
});
