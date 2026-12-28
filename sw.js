/* Oyun yeni adresine taşındı: eski çevrimdışı önbellek kendini siler. scripts/build-web.mjs koyar. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('akrostis-')).map((k) => caches.delete(k)))).then(() => self.registration.unregister()));
});
