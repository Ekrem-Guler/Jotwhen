// Only the empty capture page is cached. Workspace and API responses stay private.
const cacheName = "jotwhen-capture-v1";
self.addEventListener("install",event=>{
  event.waitUntil(caches.open(cacheName).then(cache=>cache.add("/offline.html")));
});
self.addEventListener("activate",event=>event.waitUntil(
  caches.delete("zeronote-capture-v1").then(()=>self.clients.claim())));
self.addEventListener("fetch",event=>{
  const url = new URL(event.request.url);
  if (event.request.mode !== "navigate" || url.origin !== location.origin || url.pathname !== "/") return;
  event.respondWith(fetch(event.request).catch(async ()=> (await caches.open(cacheName)).match("/offline.html")));
});
