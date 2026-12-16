/* Harfüzyon — çevrimdışı önbellek. Önce ağ: güncellemeler hemen görünür. Dosya listesi değişince VERSION'ı artırın. */
const VERSION = 'akrostis-v19';
const ASSETS = [
  './', './index.html', './kaynaklar.html', './gizlilik.html', './kosullar.html', './hesap-silme.html', './manifest.webmanifest',
  './js/config.js', './js/online.js', './js/core.js', './js/meta.js', './js/game.js',
  './data/dict.js', './data/mains.js', './data/related.js',
  './fonts/font.css',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/logo.webp', './icons/banner.webp'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Önce ağ (güncel sürüm hemen gelsin), ağ yoksa önbellek. Başarılı yanıtlar önbelleği tazeler.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    // no-cache: tarayıcının HTTP önbelleği atlanmasın ama doğrulansın (eski dosya gelmesin)
    fetch(req, { cache: 'no-cache' }).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true })
      .then((hit) => hit || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error())))
  );
});
