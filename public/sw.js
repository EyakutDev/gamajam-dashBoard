/*
 * Çevrimdışı destek. Yalnızca herkes için aynı olan dosyalar saklanır (derleme çıktıları, simgeler, çevrimdışı sayfası).
 * Panel, API ve kişisel sayfalar hiçbir zaman saklanmaz: ortak bilgisayarda iz kalmasın, eski bilgi gösterilmesin.
 */
const CACHE = "gj-v1", OFFLINE = "/cevrimdisi.html", KEEP = [OFFLINE, "/icon.svg", "/icon-192.png"], MAX = 200;

self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(KEEP)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

/** Dosya adları içeriğe göre değiştiği için saklanan kopya eskimez; eski sürümlerin dosyaları sırayla atılır. */
async function asset(req) {
  const c = await caches.open(CACHE), hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) {
    await c.put(req, res.clone());
    const keys = (await c.keys()).filter((r) => new URL(r.url).pathname.startsWith("/_next/static/"));
    await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX)).map((r) => c.delete(r)));
  }
  return res;
}

self.addEventListener("fetch", (e) => {
  const { request: req } = e, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  if (req.mode === "navigate" && !url.pathname.startsWith("/api/")) e.respondWith(fetch(req).catch(async () => (await caches.match(OFFLINE)) ?? Response.error()));
  else if (url.pathname.startsWith("/_next/static/") || KEEP.includes(url.pathname)) e.respondWith(asset(req));
});
