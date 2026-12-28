/* Harfüzyon web sürümü: çevrimdışı önbellek. scripts/build-web.mjs üretir, elle değiştirme. */
const VERSION = 'akrostis-935a7f76';
const ASSETS = ["./","./index.html","./js/depo.js","./js/dil.js","./js/sayfa-en.js","./js/tema.js","./js/config.js","./js/online.js","./js/core.js","./js/meta.js","./js/events.js","./js/game.js","./js/v2.js","./js/paylas.js","./js/web.js","./privacy.html","./terms.html","./credits.html","./delete-account.html","./kaynaklar.html","./gizlilik.html","./kosullar.html","./hesap-silme.html","./css/v2.css","./css/web.css","./fonts/font.css","./manifest.webmanifest","./icons/icon-192.png","./icons/icon-512.png","./icons/icon-maskable-512.png","./icons/logo.webp","./icons/banner.webp","./icons/en/logo.webp"];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('akrostis-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    // no-cache: tarayıcının önbelleği doğrulansın (eski dosya gelmesin)
    fetch(req, { cache: 'no-cache' }).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true })
      .then((hit) => hit || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error())))
  );
});
