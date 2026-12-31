/*
 * Harfüzyon 2.0.4 · Harfüzyon+ (reklamsız üyelik; aylık abonelik)
 *
 * Üye olunca: hiç reklam yok, sınırsız oda, sıralamada ve profilde özel çerçeve, her ay 2.000 coin (en büyük paket kadar),
 * günlük girişte 2 kat coin, günde 2 ücretsiz ipucu (üye olmayan bunu reklamla alır, js/ads.js).
 * (2.0.4'teki "her ay 10 ipucu + 10 pas" yerine; coin'le daha fazlası alınır. Sayılar js/meta.js COIN, veren js/coin.js monthly.)
 * 2.0.3'te bir kez ödeyip alanların üyeliği süresizdir (state.kind 'life'); onlara abonelik satılmaz.
 *
 * config.js → plus.mode
 *   'off'   : hiçbir yerde görünmez
 *   'test'  : ekranlar ve satın alma akışı çalışır, PARA ÇEKİLMEZ. Mağaza paketine giremez (scripts/build-www.mjs durdurur).
 *   'store' : App Store / Google Play satın alması (js/magaza.js). Fiyat mağazadan gelir; ürün satışta değilse gizlenir.
 *
 * Panelden verilen üyelik (sunucu: my_plus) her kipte geçerlidir.
 */
(function (root) {
  'use strict';
  const tx = (typeof window !== 'undefined' && window.tx) || Object.assign((tr) => tr, { n: (n, w) => n + ' ' + w });   // js/dil.js
  const PROMO = { games: 10, days: 3 };   // en az 10 oyunda bir ve iki gösterim arasında en az 3 gün

  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  /** Başlangıçtan n ay sonrası; ayın son gününü aşmaz (31 Ocak + 1 ay = 28 Şubat) */
  function addMonths(ms, n) {
    const d = new Date(ms), day = d.getUTCDate();
    const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1, d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()));
    t.setUTCDate(Math.min(day, new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate()));
    return t.getTime();
  }
  /** Üyeliğin içinde bulunulan ayı: { key, next }. Aylık haklar key değişince yenilenir. */
  function periodOf(since, now) {
    let n = 0;
    while (n < 1200 && addMonths(since, n + 1) <= now) n++;
    return { key: iso(new Date(addMonths(since, n))), next: addMonths(since, n + 1) };
  }
  /** Süresiz üyeliğin bitişi. Sunucudaki karşılığı: 9999-12-31 (supabase/v2-0-3.sql, plus_forever) */
  const FOREVER = Date.UTC(9999, 11, 31);
  const isForever = (st) => !!st && st.until >= FOREVER;
  const isActive = (st, now) => !!(st && st.since && st.until > now);
  /** Tanıtım zamanı mı? st: { games, last } */
  const promoDue = (st, now) => !!st && (st.games || 0) >= PROMO.games && now - (st.last || 0) >= PROMO.days * 864e5;

  const rules = { addMonths, periodOf, isActive, isForever, FOREVER, promoDue, PROMO };
  if (typeof module !== 'undefined' && module.exports) { module.exports = rules; return; }

  const G = root.Game, V = root.V2;
  if (!G || !V) { root.Plus = Object.assign({ active: () => false, period: () => '', enabled: () => false, afterGame: () => false, adShown() {}, open() {}, paintHome() {} }, rules); return; }
  const { M, store, esc, toast } = G;
  const fmt = (n) => Math.round(n).toLocaleString(root.Dil.loc);
  const $ = (id) => document.getElementById(id);
  const CFG = Object.assign({ mode: 'off', price: '', was: '' }, (root.HARFIYEN_CONFIG || {}).plus);
  const K = { st: 'harfuzyon.plus', promo: 'harfuzyon.promo' };
  const uid = () => (G.O && G.O.user() ? G.O.user().id : null);

  // ---------- üyelik durumu ----------
  // { src: 'test' | 'server' | 'store', since, until, uid, kind: 'sub' | 'life', willCancel }
  function state() {
    const s = store.get(K.st, null);
    if (!isActive(s, Date.now())) return null;
    if (s.src === 'test') return CFG.mode === 'test' ? s : null;   // test üyeliği yayın sürümünde geçmez
    if (s.src === 'store') return CFG.mode === 'store' ? s : null; // mağaza hesabının; giriş gerekmez
    return s.uid === uid() ? s : null;                             // sunucudan gelen, hesabındır
  }
  const active = () => !!state();
  const period = () => { const s = state(); return s ? periodOf(s.since, Date.now()).key : ''; };
  const storeApi = () => (CFG.mode === 'store' ? root.PlusStore || null : null);
  /** Satın alma ekranları gösterilsin mi? */
  const enabled = () => CFG.mode === 'test' || !!(storeApi() && storeApi().ready());

  function changed() {
    document.body.classList.toggle('isplus', active());
    paintRow(); paintHome();
    if (root.Coin) { root.Coin.monthly(); root.Coin.paint(); }
    const E = G.el;
    if (!E.start.classList.contains('hidden')) G.renderStart();
    if (!E.profile.classList.contains('hidden')) G.renderProfile();
    if (!E.board.classList.contains('hidden')) G.renderBoard();
  }
  /** Sunucudaki üyelik (panelden verilen ya da mağazanın doğruladığı) */
  async function sync() {
    if (!G.O || !G.O.myPlus || !uid()) return;
    const r = await G.O.myPlus();
    if (!r) return;                                                // SQL henüz çalışmadı ya da internet yok
    const cur = store.get(K.st, null), was = active();
    if (cur && cur.src === 'store' && isActive(cur, Date.now())) return;   // mağaza kaydı önce gelir
    if (r.on) store.set(K.st, { src: 'server', since: Date.parse(r.since), until: Date.parse(r.until), uid: uid() });
    else if (cur && cur.src === 'server') store.del(K.st);
    if (was !== active()) changed();
  }

  /** js/magaza.js: mağazadaki üyelik { kind, since, until }. null: bu mağaza hesabında yok (bittiyse ya da iade edildiyse kapanır) */
  function fromStore(p) {
    const cur = store.get(K.st, null), was = active();
    if (p) { store.set(K.st, { src: 'store', kind: p.kind, since: p.since, until: p.kind === 'life' ? FOREVER : p.until, willCancel: !!p.willCancel }); }
    else if (cur && cur.src === 'store') { store.del(K.st); sync(); }
    if (was !== active()) changed();
  }

  // ---------- satın alma ----------
  const priceNow = () => { const A = storeApi(); return A ? A.price() : { now: CFG.price, was: CFG.was }; };
  function buy(btn) {
    const A = storeApi();
    if (A) {
      btn.disabled = true;
      A.buy().then((ok) => (ok ? sync().then(welcome) : null)).catch(() => toast(tx('Satın alma tamamlanamadı. Ücret alınmadıysa tekrar dene.', 'The purchase could not be completed. If you were not charged, try again.'))).finally(() => { btn.disabled = false; });
      return;
    }
    if (CFG.mode !== 'test') return;
    const p = priceNow();
    V.sheet('<h3>' + tx('Test ödemesi', 'Test payment') + '</h3><p class="muted">' + tx('Bu bir denemedir: kart istenmez, para çekilmez. Yayında burada telefonun kendi ödeme penceresi açılır.', 'This is a trial: no card is needed and nothing is charged. In the live app your phone\'s own payment window opens here.') + '</p>' +
      '<div class="paybox"><div><span>' + tx('Harfüzyon+', 'Letter Fusion+') + '</span><b>' + tx('Aylık', 'Monthly') + '</b></div><div><span>' + tx('Tutar', 'Amount') + '</span><b>' + esc(p.now) + ' ' + tx('/ ay', '/ month') + '</b></div></div>' +
      '<button class="primary center" type="button" data-pay>' + tx('Ödemeyi onayla', 'Confirm payment') + '</button><button class="opt plain" type="button" data-close>' + tx('Vazgeç', 'Cancel') + '</button>', (w, done) => {
      w.querySelector('[data-pay]').addEventListener('click', (e) => {
        const b = e.currentTarget;
        b.disabled = true; b.innerHTML = '<span class="spin sm"></span> ' + tx('İşleniyor…', 'Processing…');
        setTimeout(() => {
          const now = Date.now();
          store.set(K.st, { src: 'test', kind: 'sub', since: now, until: addMonths(now, 1), uid: uid() });
          G.ev('plus', { k: 'test_buy' });
          done(); welcome();
        }, 1200);
      });
    });
  }
  function welcome() { changed(); if (!active()) return; G.Sound.play('record'); open('welcome'); $('plusLayer').scrollTop = 0; toast(tx('Harfüzyon+ açıldı. İyi oyunlar!', 'Letter Fusion+ is on. Have fun!')); }

  // ---------- Harfüzyon+ ekranı ----------
  const I = {
    ad: '<path d="M4 5h16v11H4zM9 20h6M5 4l14 14"/>', room: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0M18 7v6M15 10h6"/>',
    hint: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
    coin: '<circle cx="12" cy="12" r="8.5"/><path d="' + tx('M9.3 8.5v7M14.7 8.5v7M9.3 12h5.4', 'M10.2 8.5v7h4.3') + '"/>', gift: '<rect x="4" y="11" width="16" height="9" rx="1.5"/><path d="M3 7.5h18V11H3zM12 7.5V20M12 7.5C9 7.5 7.5 6.300 7.5 5S9 3 12 7.5C15 3 16.5 3.700 16.5 5S15 7.5 12 7.5z"/>',
    frame: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/><circle cx="12" cy="12" r="3.4"/>'
  };
  const icon = (k) => '<i class="pic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + I[k] + '</svg></i>';
  const day = (ms) => new Date(ms).toLocaleDateString(root.Dil.loc, { day: 'numeric', month: 'long' });
  function preview() {
    const acc = G.Account.get(), name = acc ? acc.name : tx('Sen', 'You');
    return '<div class="pprev" aria-label="' + tx('Sıralamada böyle görünürsün', 'This is how you appear on the leaderboard') + '"><span class="rk">7</span><span class="av plusav">' + G.avatarHtml(G.myAvatar(acc), name) + '</span><span class="nm"><span class="nmt">' + esc(name) + '</span>' + G.plusMark + '</span><span class="sc">' + fmt(M.profile.xp) + '</span></div>';
  }
  function open(source) {
    const on = active(), s = state(), p = priceNow(), CO = M.COIN;
    if (!on && !enabled()) return;
    G.ev('plus', { k: 'open', from: source || '' });
    const el = V.layer('plusLayer', tx('Harfüzyon+', 'Letter Fusion+'));
    el.querySelector('.back').textContent = tx('← Geri', '← Back');
    const row = (k, t, d) => '<li>' + icon(k) + '<span><b>' + t + '</b><small>' + d + '</small></span></li>';
    const html = '<div class="plus v2stack"><div class="phero"><h2>' + tx('Harfüzyon', 'Letter Fusion') + '<em>+</em></h2><p>' + (on ? (isForever(s) ? tx('Üyeliğin süresiz. Teşekkürler!', 'Your membership never expires. Thank you!') : tx('Üyeliğin açık. Teşekkürler!', 'Your membership is active. Thank you!')) : tx('Reklamsız oyna, sıralamada öne çık.', 'Play without ads and stand out on the leaderboard.')) + '</p></div>' + preview() +
      '<ul class="pben">' +
        row('ad', tx('Hiç reklam yok', 'No ads at all'), tx('Oyun sonunda da oda kurarken de', 'After games and when creating rooms')) +
        row('room', tx('Sınırsız oda', 'Unlimited rooms'), tx('Harf Odası\'nı istediğin kadar kur', 'Create as many Letter Rooms as you like')) +
        row('frame', tx('Özel çerçeve', 'Special frame'), tx('Genel sıralamada ve profilinde', 'On the leaderboard and your profile')) +
        row('coin', tx('Her ay ' + fmt(CO.plusMonth) + ' coin', fmt(CO.plusMonth) + ' coins every month'), tx('Kullanmadığın sonraki aya kalır', 'Unused coins carry over')) +
        row('gift', tx('Günlük girişte 2 kat coin', 'Double daily login coins'), tx('Haftada ' + CO.login.reduce((a, b) => a + b, 0) + ' yerine ' + CO.login.reduce((a, b) => a + b, 0) * CO.plusLogin, CO.login.reduce((a, b) => a + b, 0) * CO.plusLogin + ' a week instead of ' + CO.login.reduce((a, b) => a + b, 0))) +
        (root.Ads && root.Ads.DEF ? row('hint', tx('Günde ' + root.Ads.DEF.hintPerDay + ' ücretsiz ipucu', root.Ads.DEF.hintPerDay + ' free hints a day'), tx('Reklam izlemeden, sonsuz oyun için', 'No ad to watch, for endless games')) : '') + '</ul>' +
      (on
        ? '<div class="v2card pstat"><div><b>' + fmt(M.coins()) + '</b>' + tx('coin', 'coins') + '</div><p>' +
          (isForever(s) ? tx('Sıradaki ' + fmt(CO.plusMonth) + ' coin: ' + day(periodOf(s.since, Date.now()).next), 'Next ' + fmt(CO.plusMonth) + ' coins: ' + day(periodOf(s.since, Date.now()).next))
            : s.kind === 'sub' && !s.willCancel ? tx('Aboneliğin ' + day(s.until) + ' günü yenilenir, ' + fmt(CO.plusMonth) + ' coin daha gelir.', 'Your subscription renews on ' + day(s.until) + ' and brings ' + fmt(CO.plusMonth) + ' more coins.') : tx('Üyeliğin ' + day(s.until) + ' gününe kadar açık.', 'Your membership is active until ' + day(s.until) + '.')) + '</p></div>' +
          (s.src === 'store' && s.kind === 'sub' && storeApi() ? '<button class="secondary" type="button" data-manage>' + tx('Aboneliği yönet ya da iptal et', 'Manage or cancel subscription') + '</button>' : '') +
          (s.src === 'test' ? '<button class="secondary" type="button" data-reset>' + tx('Test üyeliğini kapat', 'Turn off test membership') + '</button>' : '')
        : '<div class="pbuy"><div class="pprice">' + '<b>' + esc(p.now) + '</b><span>' + tx('ayda', 'a month') + '</span></div>' +
          '<button class="primary center" type="button" data-buy>' + tx('Abone ol', 'Subscribe') + '</button>' +
          '<p class="fine">' + tx('Aylık abonelik. İptal etmezsen her ay ' + esc(p.now) + ' ile kendiliğinden yenilenir. İstediğin an telefonunun abonelik ayarlarından iptal edebilirsin; ay sonuna kadar açık kalır.', 'Monthly subscription. Renews automatically at ' + esc(p.now) + ' a month unless you cancel. Cancel any time in your phone\'s subscription settings; it stays active until the end of the period.') +
          (CFG.mode === 'test' ? ' ' + tx('Test sürümü: para çekilmez.', 'Test version: nothing is charged.') : p.note ? ' ' + esc(p.note) : '') +
          ' <a href="' + tx('kosullar.html', 'terms.html') + '">' + tx('Koşullar', 'Terms') + '</a> · <a href="' + tx('gizlilik.html', 'privacy.html') + '">' + tx('Gizlilik', 'Privacy') + '</a>' + (storeApi() ? ' · <button class="linkbtn" type="button" data-restore>' + tx('Satın almayı geri yükle', 'Restore purchases') + '</button>' : '') + '</p></div>') + '</div>';
    V.open(el, html);
    el.onclick = (e) => {
      const b = e.target.closest('[data-buy],[data-reset],[data-restore],[data-manage]'); if (!b) return;
      if ('buy' in b.dataset) buy(b);
      else if ('manage' in b.dataset) storeApi().manage().catch(() => toast(tx('Telefonunun ayarlarından Abonelikler bölümünü aç.', 'Open Subscriptions in your phone\'s settings.')));
      else if ('restore' in b.dataset) storeApi().restore().then(sync).then(() => { if (active()) welcome(); else toast(tx('Bu hesapta satın alma bulunamadı.', 'No purchase was found on this account.')); }).catch(() => toast(tx('Şu an geri yüklenemedi.', 'Could not restore right now.')));
      else { store.del(K.st); changed(); open('reset'); }
    };
  }

  // ---------- arada bir tanıtım ----------
  const onEnd = () => !G.playing() && !document.hidden && !G.el.end.classList.contains('hidden');
  /** Her oyunun sonunda çağrılır. Tanıtım çıkacaksa true (o oyunda reklam gösterilmez). */
  function afterGame() {
    if (active() || !enabled()) return false;
    const st = store.get(K.promo, null) || { games: 0, last: 0 };
    st.games++;
    const due = promoDue(st, Date.now());
    store.set(K.promo, st);
    if (due) setTimeout(() => {
      if (!onEnd() || active() || document.querySelector('.sheetwrap.open, .v2layer.open')) return;  // sırası bozulursa sonraki oyunda
      store.set(K.promo, { games: 0, last: Date.now() });
      promo();
    }, 1600);
    return due;
  }
  function promo() {
    G.ev('plus', { k: 'promo' });
    V.sheet('<div class="promo"><button class="px" type="button" data-close aria-label="' + tx('Kapat', 'Close') + '">✕</button><h3>' + tx('Harfüzyon', 'Letter Fusion') + '<em>+</em> ' + tx('ile öne çık', 'helps you stand out') + '</h3>' + preview() +
      '<ul class="pmini"><li>' + tx('Reklamlardan kurtul', 'Get rid of ads') + '</li><li>' + tx('Sıralamada özel çerçeve ile öne çık', 'Stand out on the leaderboard with a special frame') + '</li><li>' + tx('Sınırsız oda kurma hakkı', 'Create unlimited rooms') + '</li><li>' + tx('Her ay ' + fmt(M.COIN.plusMonth) + ' coin', fmt(M.COIN.plusMonth) + ' coins every month') + '</li></ul>' +
      '<button class="primary center" type="button" data-see>' + tx('Harfüzyon+\'ı gör', 'See Letter Fusion+') + '</button><button class="opt plain" type="button" data-close>' + tx('Şimdi değil', 'Not now') + '</button></div>', (w, done) => {
      w.querySelector('[data-see]').addEventListener('click', () => { done(); open('promo'); });
    });
  }
  /** Geçiş reklamı kapandı: bitiş ekranında küçük "✕ Reklamları kaldır" */
  function adShown() {
    if (active() || !enabled()) return;
    let b = $('noAds');
    if (!b) {
      b = document.createElement('button');
      b.id = 'noAds'; b.type = 'button'; b.className = 'noads'; b.textContent = root.tx('Reklamları kaldır', 'Remove ads');
      b.addEventListener('click', () => open('ad'));
      G.el.end.appendChild(b);
    }
    b.hidden = false;
  }
  const hideChip = () => { const b = $('noAds'); if (b) b.hidden = true; };

  // ---------- Profil satırı ----------
  function paintRow() {
    const b = $('v2Plus'); if (!b) return;
    b.hidden = !active() && !enabled();
    b.querySelector('[data-t]').textContent = active() ? root.tx('Üyeliğin açık', 'Membership active') : root.tx('Reklamsız, sınırsız oda, her ay ' + fmt(M.COIN.plusMonth) + ' coin', 'No ads, unlimited rooms, ' + fmt(M.COIN.plusMonth) + ' coins a month');
  }
  $('profCard').insertAdjacentHTML('afterend', '<button class="plusrow" id="v2Plus" type="button"><span class="pl">' + root.tx('Harfüzyon', 'Letter Fusion') + '<em>+</em></span><span class="pt" data-t></span><span aria-hidden="true">›</span></button>');
  $('v2Plus').addEventListener('click', () => open('profile'));

  // ---------- Ana menü: kartların altında küçük altın "Reklamları kaldır" ----------
  $('homeFoot').insertAdjacentHTML('afterbegin', '<button class="noads home" id="homeNoAds" type="button" hidden><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 7.5l4.6 3.6L12 4.5l4.4 6.6L21 7.5l-1.7 9.6H4.7z"/><rect x="4.7" y="18.4" width="14.6" height="2.4" rx="1.2"/></svg>' + root.tx('Reklamları kaldır', 'Remove ads') + '</button>');
  $('homeNoAds').addEventListener('click', () => open('home'));
  /** Üyede, satış kapalıyken ve reklamlar panelden kapatılmışken görünmez */
  function paintHome() {
    const L = root.Services && root.Services.live;
    $('homeNoAds').hidden = active() || !enabled() || !!(L && L('ads_enabled') === false);
  }

  root.Plus = Object.assign({ fromStore, refresh: changed, paintHome, active, period, enabled, open, afterGame, adShown, hideChip, sync, promo, mode: CFG.mode }, rules);
  changed();
  if (G.O && G.O.onChange) G.O.onChange(() => { changed(); sync(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
  setTimeout(sync, 1500);
})(typeof window !== 'undefined' ? window : globalThis);
