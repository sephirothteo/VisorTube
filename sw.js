// Cache only VisorTube's static files. Leave all Google and YouTube traffic alone.
const prefix = "visortube-" + self.registration.scope + "-";
const name = prefix + "5b555ba7edbb3e0c";
const files = ["index.html","routes.wasm","visortube.svg","cover.jpg","app.css","app.mjs","engine.mjs","account.mjs","feed.mjs","privacy.html","manifest.webmanifest","icon-180.png","icon-192.png","icon-512.png"].map(path => new URL(path, self.registration.scope).href);
const home = new URL("index.html", self.registration.scope).href;
self.addEventListener("install", event => {
  event.waitUntil(caches.open(name).then(cache => cache.addAll(
    files.map(file => new Request(file, { cache: "reload" }))
  )).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter(key => key.startsWith(prefix) && key !== name);
    await Promise.all(old.map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const key = url.origin + url.pathname;
  const asset = key === self.registration.scope ? home : key;
  if (!files.includes(asset)) return;
  event.respondWith(caches.open(name).then(cache => cache.match(asset)).then(hit => hit || fetch(request)));
});
