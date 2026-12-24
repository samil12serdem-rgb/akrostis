/*
 * Harfüzyon 2.0.3 · Harfüzyon+ (reklamsız üyelik; tek seferlik satın alma, süresiz)
 *
 * Üye olunca: hiç reklam yok, sınırsız oda, sıralamada ve profilde özel çerçeve, her ay 5 ipucu + 5 pas (devretmez).
 *
 * config.js → plus.mode
 *   'off'   : hiçbir yerde görünmez
 *   'test'  : ekranlar ve satın alma akışı çalışır, PARA ÇEKİLMEZ. Mağaza paketine giremez (scripts/build-www.mjs durdurur).
 *   'store' : App Store / Google Play satın alması (js/magaza.js). Fiyat mağazadan gelir; ürün satışta değilse gizlenir.
 *
 * Üstü çizili fiyat: yalnız test kipinde ya da mağaza gerçekten indirimli bir teklif döndürdüğünde gösterilir.
 * Panelden verilen üyelik (sunucu: my_plus) her kipte geçerlidir.
 */
(function (root) {
  'use strict';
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
  const { M, store, esc, fmt, toast } = G;
  const $ = (id) => document.getElementById(id);
  const CFG = Object.assign({ mode: 'off', price: '', was: '' }, (root.HARFIYEN_CONFIG || {}).plus);
  const K = { st: 'harfuzyon.plus', promo: 'harfuzyon.promo' };
  const uid = () => (G.O && G.O.user() ? G.O.user().id : null);

  // ---------- üyelik durumu ----------
  // { src: 'test' | 'server' | 'store', since, until, uid }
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
    if (cur && cur.src === 'store') return;                        // mağaza kaydı önce gelir
    if (r.on) store.set(K.st, { src: 'server', since: Date.parse(r.since), until: Date.parse(r.until), uid: uid() });
    else if (cur && cur.src === 'server') store.del(K.st);
    if (was !== active()) changed();
  }

  /** js/magaza.js: mağazadaki satın alma. null: bu mağaza hesabında yok (iade edildiyse üyelik kapanır) */
  function fromStore(p) {
    const cur = store.get(K.st, null), was = active();
    if (p) { if (!cur || cur.src !== 'store' || cur.since !== p.since) store.set(K.st, { src: 'store', since: p.since, until: FOREVER }); }
    else if (cur && cur.src === 'store') { store.del(K.st); sync(); }
    if (was !== active()) changed();
  }

  // ---------- satın alma ----------
  const priceNow = () => { const A = storeApi(); return A ? A.price() : { now: CFG.price, was: CFG.was }; };
  function buy(btn) {
    const A = storeApi();
    if (A) {
      btn.disabled = true;
      A.buy().then((ok) => (ok ? sync().then(welcome) : null)).catch(() => toast('Satın alma tamamlanamadı. Ücret alınmadıysa tekrar dene.')).finally(() => { btn.disabled = false; });
      return;
    }
    if (CFG.mode !== 'test') return;
    const p = priceNow();
    V.sheet('<h3>Test ödemesi</h3><p class="muted">Bu bir denemedir: kart istenmez, para çekilmez. Yayında burada telefonun kendi ödeme penceresi açılır.</p>' +
      '<div class="paybox"><div><span>Harfüzyon+</span><b>Süresiz</b></div><div><span>Tutar</span><b>' + (p.was ? '<s>' + esc(p.was) + '</s> ' : '') + esc(p.now) + '</b></div></div>' +
      '<button class="primary center" type="button" data-pay>Ödemeyi onayla</button><button class="opt plain" type="button" data-close>Vazgeç</button>', (w, done) => {
      w.querySelector('[data-pay]').addEventListener('click', (e) => {
        const b = e.currentTarget;
        b.disabled = true; b.innerHTML = '<span class="spin sm"></span> İşleniyor…';
        setTimeout(() => {
          const now = Date.now();
          store.set(K.st, { src: 'test', since: now, until: FOREVER, uid: uid() });
          G.ev('plus', { k: 'test_buy' });
          done(); welcome();
        }, 1200);
      });
    });
  }
  function welcome() { changed(); if (!active()) return; G.Sound.play('record'); open('welcome'); $('plusLayer').scrollTop = 0; toast('Harfüzyon+ açıldı. İyi oyunlar!'); }

  // ---------- Harfüzyon+ ekranı ----------
  const I = {
    ad: '<path d="M4 5h16v11H4zM9 20h6M5 4l14 14"/>', room: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0M18 7v6M15 10h6"/>',
    frame: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/><circle cx="12" cy="12" r="3.4"/>', bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>'
  };
  const icon = (k) => '<i class="pic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + I[k] + '</svg></i>';
  const day = (ms) => new Date(ms).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
  function preview() {
    const acc = G.Account.get(), name = acc ? acc.name : 'Sen';
    return '<div class="pprev" aria-label="Sıralamada böyle görünürsün"><span class="rk">7</span><span class="av plusav">' + G.avatarHtml(G.myAvatar(acc), name) + '</span><span class="nm">' + esc(name) + '<em class="ptag">+</em></span><span class="sc">' + fmt(M.profile.xp) + '</span></div>';
  }
  function open(source) {
    const on = active(), s = state(), p = priceNow(), w = M.wallet(period()), PL = M.PLUS, RW = G.C.RULES.rewards;
    if (!on && !enabled()) return;
    G.ev('plus', { k: 'open', from: source || '' });
    const el = V.layer('plusLayer', 'Harfüzyon+');
    const row = (k, t, d) => '<li>' + icon(k) + '<span><b>' + t + '</b><small>' + d + '</small></span></li>';
    const give = (r) => [r.hint && '+' + r.hint + ' ipucu', r.pass && '+' + r.pass + ' pas'].filter(Boolean).join(' ');
    const html = '<div class="plus v2stack"><div class="phero"><h2>Harfüzyon<em>+</em></h2><p>' + (on ? (isForever(s) ? 'Üyeliğin süresiz açık. Teşekkürler!' : 'Üyeliğin açık. Teşekkürler!') : 'Reklamsız oyna, sıralamada öne çık.') + '</p></div>' + preview() +
      '<ul class="pben">' +
        row('ad', 'Hiç reklam yok', 'Oyun sonunda da oda kurarken de') +
        row('room', 'Sınırsız oda', 'Harf Odası\'nı istediğin kadar kur') +
        row('frame', 'Özel çerçeve', 'Genel sıralamada ve profilinde') +
        row('bulb', 'Her ay ' + PL.hint + ' ipucu + ' + PL.pass + ' pas', 'Kazandıklarının üstüne eklenir, her ay yenilenir') + '</ul>' +
      (on
        ? '<div class="v2card pstat"><div><b>' + w.plus.hint + ' / ' + PL.hint + '</b>ipucu</div><div><b>' + w.plus.pass + ' / ' + PL.pass + '</b>pas</div><p>' +
          (s.until > periodOf(s.since, Date.now()).next ? 'Aylık hakların ' + day(periodOf(s.since, Date.now()).next) + ' günü yenilenir.' : 'Üyeliğin ' + day(s.until) + ' gününe kadar açık.') + '</p></div>' +
          (s.src === 'test' ? '<button class="secondary" type="button" data-reset>Test üyeliğini kapat</button>' : '')
        : '<div class="pbuy"><div class="pprice">' + (p.was ? '<s>' + esc(p.was) + '</s>' : '') + '<b>' + esc(p.now) + '</b><span>tek seferlik</span></div>' +
          '<button class="primary center" type="button" data-buy>Harfüzyon+ al</button>' +
          '<p class="fine">' + (CFG.mode === 'test' ? 'Bir kez ödenir, abonelik değildir. Test sürümü: para çekilmez.' : 'Bir kez ödersin, süresiz senin olur. Abonelik değildir.' + (p.note ? ' ' + esc(p.note) : '')) +
          ' <a href="kosullar.html">Koşullar</a> · <a href="gizlilik.html">Gizlilik</a>' + (storeApi() ? ' · <button class="linkbtn" type="button" data-restore>Satın almayı geri yükle</button>' : '') + '</p></div>') +
      '<div class="v2card pfree"><b>İpucu ve pas herkes için</b><p>Şu an <b>' + w.hint + ' ipucu</b> ve <b>' + w.pass + ' pas</b> hakkın var. Herkes ' + M.START.hint + ' ipucu ve ' + M.START.pass + ' pasla başlar. Sonsuz oyunda puanın yükseldikçe yenisini kazanırsın:</p>' +
        '<ul>' + RW.map((r) => '<li><span>' + fmt(r.at) + ' puan</span><b>' + give(r) + '</b></li>').join('') + '</ul></div></div>';
    V.open(el, html);
    el.onclick = (e) => {
      const b = e.target.closest('[data-buy],[data-reset],[data-restore]'); if (!b) return;
      if ('buy' in b.dataset) buy(b);
      else if ('restore' in b.dataset) storeApi().restore().then(sync).then(() => { if (active()) welcome(); else toast('Bu hesapta satın alma bulunamadı.'); }).catch(() => toast('Şu an geri yüklenemedi.'));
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
    V.sheet('<div class="promo"><button class="px" type="button" data-close aria-label="Kapat">✕</button><h3>Harfüzyon<em>+</em> ile öne çık</h3>' + preview() +
      '<ul class="pmini"><li>Reklamlardan kurtul</li><li>Sıralamada özel çerçeve ile öne çık</li><li>Sınırsız oda kurma hakkı</li><li>Her ay 5 ipucu ve 5 pas</li></ul>' +
      '<button class="primary center" type="button" data-see>Harfüzyon+\'ı gör</button><button class="opt plain" type="button" data-close>Şimdi değil</button></div>', (w, done) => {
      w.querySelector('[data-see]').addEventListener('click', () => { done(); open('promo'); });
    });
  }
  /** Geçiş reklamı kapandı: bitiş ekranında küçük "✕ Reklamları kaldır" */
  function adShown() {
    if (active() || !enabled()) return;
    let b = $('noAds');
    if (!b) {
      b = document.createElement('button');
      b.id = 'noAds'; b.type = 'button'; b.className = 'noads'; b.textContent = 'Reklamları kaldır';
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
    b.querySelector('[data-t]').textContent = active() ? 'Üyeliğin açık' : 'Reklamsız, sınırsız oda, özel çerçeve';
  }
  $('profCard').insertAdjacentHTML('afterend', '<button class="plusrow" id="v2Plus" type="button"><span class="pl">Harfüzyon<em>+</em></span><span class="pt" data-t></span><span aria-hidden="true">›</span></button>');
  $('v2Plus').addEventListener('click', () => open('profile'));

  // ---------- Ana menü: kartların altında küçük altın "Reklamları kaldır" ----------
  $('homeFoot').insertAdjacentHTML('afterbegin', '<button class="noads home" id="homeNoAds" type="button" hidden><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 7.5l4.6 3.6L12 4.5l4.4 6.6L21 7.5l-1.7 9.6H4.7z"/><rect x="4.7" y="18.4" width="14.6" height="2.4" rx="1.2"/></svg>Reklamları kaldır</button>');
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
