/* Harfüzyon · Web sürümü (akrostis sitesi). Yalnız scripts/build-web.mjs ile üretilen sitede yüklenir; uygulama paketine girmez.
 *
 * Kural (Şamil, 28 Aralık 2026): web'de yalnız sonsuz oyun oynanır. Giriş, sıralama, Harf Odası ve Günün Akrostişi uygulamada.
 * Bu düğmeler görünür kalır ve uygulamayı tanıtır. Sunucuya hiçbir şey gönderilmez: site üretilirken sunucu adresi config'den silinir.
 */
(function (root) {
  'use strict';
  const G = root.Game, V = root.V2, D = root.document, cfg = root.HARFIYEN_CONFIG || {}, tx = root.tx;
  if (!root.WEB || !G || !V) return;
  const $ = (id) => D.getElementById(id);
  // İngilizce uygulama (Letter Fusion) mağazaya çıkana kadar İngilizce sayfada indirme düğmesi yok, "yakında" yazar
  const open = !root.Dil.en || cfg.enApp === true;
  const WHAT = {
    room: [tx('Harf Odası uygulamada', 'Letter Rooms are in the app'), tx('Arkadaşlarınla aynı kelimelerle, aynı anda yarışırsın.', 'Race your friends with the same words at the same time.')],
    daily: [tx('Günün Akrostişi uygulamada', 'The Daily Acrostic is in the app'), tx('Her gün herkese aynı 8 kelime gelir.', 'The same 8 words for everyone, every day.')],
    board: [tx('Sıralama uygulamada', 'The leaderboard is in the app'), tx('Giriş yapıp sıralamadaki yerini uygulamada görürsün.', 'Sign in and see your place in the app.')]
  };
  const SOON = tx('', 'Letter Fusion is coming soon to the App Store and Google Play. Until then, enjoy endless games here.');
  const button = () => (open ? '<a class="primary center webget" href="' + (root.Dil.en ? cfg.stores.ios : 'indir.html') + '">' + tx('Uygulamayı indir', 'Get the app') + '</a>' : '');

  function app(kind) {
    const w = WHAT[kind] || WHAT.board;
    V.sheet('<h3>' + w[0] + '</h3><p class="muted">' + w[1] + (open ? '' : ' ' + SOON) + '</p>' + button() +
      '<button class="opt plain" type="button" data-close>' + tx('Sonsuz oyuna devam', 'Keep playing here') + '</button>');
  }

  // Kapalı bölümlerin düğmeleri: tıklama oyuna ulaşmadan burada karşılanır (sekmeler arası kaydırma da bu düğmeye basar)
  const LOCKED = { roomBtn: 'room', dailyBtn: 'daily', boardBtn: 'board' };
  D.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('#roomBtn, #dailyBtn, #boardBtn');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    app(LOCKED[b.id]);
  }, true);

  /** Ana ekran her çizildiğinde (js/game.js renderStart) */
  function paint() {
    const t = open ? tx('Uygulamada oyna', 'Play in the app') : tx('', 'Coming soon');
    $('roomBtn').querySelector('.btnsub').textContent = t;
    $('dailyInfo').textContent = t;
  }

  // Profil: giriş kutusunun yerinde uygulama daveti
  $('signinBox').innerHTML = '<p class="note">' + tx('Giriş yapmak, sıralamayı görmek, Harf Odası ve Günün Akrostişi için uygulamayı indir. Buradaki puanların yalnız bu tarayıcıda durur.', 'Signing in, the leaderboard, Letter Rooms and the Daily Acrostic are in the app. Your points here stay in this browser only.') + (open ? '' : ' ' + SOON) + '</p>' + button();
  $('boardLockBtns').innerHTML = '';
  const note = D.querySelector('.testnote'); if (note) note.textContent = tx('Harfüzyon · web sürümü', 'Letter Fusion · web version');
  // Puanlama sayfası: günlük oyun ve sıralama başlığı web'de yok
  D.querySelectorAll('#helpScreen h3').forEach((x) => { if (x.textContent.trim() === tx('Günün Akrostişi ve sıralama', 'Daily Acrostic and leaderboard')) { x.nextElementSibling.remove(); x.remove(); } });

  // Çevrimdışı: ilk ziyarette sözlük önbellek kurulmadan iner; kurulunca bir kez de oradan geçsin (yalnız oynanan dil)
  const sw = navigator.serviceWorker;
  if (sw) {
    const keep = () => root.Dil.data.forEach((f) => { root.fetch(f).catch(() => {}); });
    if (sw.controller) keep(); else sw.addEventListener('controllerchange', keep, { once: true });
  }

  root.Web = { app, paint };
  paint();
})(window);
