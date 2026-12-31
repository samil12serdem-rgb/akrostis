/*
 * Harfüzyon 2.0 · Reklamlar (Google AdMob, @capacitor-community/admob)
 *
 * Kurallar (Osman, 21 Ara 2026):
 *   - Harf Odası: günde 3 oda kurma hakkı ücretsiz. 4. ve sonrası için ödüllü reklam izlenir, her reklam 1 hak verir.
 *   - Sonsuz oyun: günün ilk geçiş reklamı 2 oyundan sonra, sonrakiler 3 oyunda bir (2.0.3).
 *   - Sonsuz oyunun bitiş ekranında isteğe bağlı ödüllü reklam: sonraki sonsuz oyuna +1 ipucu, günde 2 (2.0.3).
 *   - Harfüzyon+ üyesi hiç reklam görmez; aynı günlük 2 hakkı reklam izlemeden alır (2.1).
 *   - Günün Akrostişi'nde ve başka hiçbir yerde reklam yok.
 * Sayılar canlı ayarlardan gelir (admin paneli → Uygulama ayarları), uygulama güncellemesi gerekmez.
 *
 * Saf kısım (rules) testte çalışır; reklam SDK'sı yalnız telefonda ve config.js → ads: true iken yüklenir.
 * Reklam yüklenemezse oyuncu cezalandırılmaz: oda hakkı yine verilir.
 */
(function (root) {
  'use strict';
  const tx = (typeof window !== 'undefined' && window.tx) || Object.assign((tr) => tr, { n: (n, w) => n + ' ' + w });   // js/dil.js

  const DEF = { roomFree: 3, endlessEvery: 3, endlessFirst: 2, hintPerDay: 2 };

  /** Bugünkü oda hakkı durumu. st: { day, used, bonus } */
  function roomState(st, day, free) {
    const s = st && st.day === day ? st : { day, used: 0, bonus: 0 };
    const left = Math.max(0, free + (s.bonus || 0) - (s.used || 0));
    return { day, used: s.used || 0, bonus: s.bonus || 0, left, needAd: left <= 0 };
  }
  /** Sonsuz oyun sayacı { since: son reklamdan beri biten oyun, day: son reklamın günü }. Oyun bitince bir artar; eski kayıt düz sayıydı. */
  function endlessNext(st) { const o = st && typeof st === 'object' ? st : { since: 0, day: '' }; return { since: (o.since || 0) + 1, day: o.day || '' }; }
  /** Reklam gerekir mi? Günün ilk reklamı 2 oyundan sonra, sonrakiler `every` (3) oyunda bir. every 0: kapalı */
  function endlessDue(st, day, every) { return every > 0 && st.since >= (st.day === day ? every : Math.min(DEF.endlessFirst, every)); }

  /** Bitiş ekranındaki +1 ipucu reklamı. st: { day, n: bugün izlenen, wait: sonraki oyuna bekleyen }. Bekleyen ipucu gün değişince silinmez. */
  function hintState(st, day) {
    const o = st || {}, n = o.day === day ? o.n || 0 : 0;
    return { day, n, wait: Math.max(0, o.wait || 0), waitp: Math.max(0, o.waitp || 0), left: Math.max(0, DEF.hintPerDay - n) };
  }
  /** Reklam izlenince yeni bonus: en az 1 hak açılır */
  function grantBonus(s, free) { return Math.max((s.bonus || 0) + 1, (s.used || 0) - free + 1); }

  const rules = { roomState, endlessNext, endlessDue, grantBonus, hintState, DEF };
  if (typeof module !== 'undefined' && module.exports) { module.exports = rules; return; }

  const G = root.Game;
  if (!G) { root.Ads = Object.assign({ canCreateRoom: () => true, useRoom() {}, askRoom(f) { f(); }, beforeEnd: async () => false, prep() {}, hintOffer() {}, canReward: () => false, takeHints: () => ({ hint: 0, pass: 0 }), giveBack() {} }, rules); return; }
  const CFG = root.HARFIYEN_CONFIG || {};
  const CAP = root.Capacitor;
  const native = !!(CAP && CAP.isNativePlatform && CAP.isNativePlatform());
  const platform = native ? CAP.getPlatform() : 'web';
  const TEST = !(CFG.release === true);
  const store = G.store;
  const K = { room: 'harfuzyon.ads.room', endless: 'harfuzyon.ads.endless', hint: 'harfuzyon.ads.hint' };
  const $ = (id) => document.getElementById(id);

  // Google'ın herkese açık TEST reklam kimlikleri. Gerçek kimlikler AdMob hesabı açılınca config.js → admob'a yazılır.
  const TEST_IDS = {
    ios: { rewarded: 'ca-app-pub-3940256099942544/1712485313', interstitial: 'ca-app-pub-3940256099942544/4411468910' },
    android: { rewarded: 'ca-app-pub-3940256099942544/5224354917', interstitial: 'ca-app-pub-3940256099942544/1033173712' }
  };
  const ids = () => (CFG.admob && CFG.admob[platform]) || TEST_IDS[platform] || {};
  const useTestAds = () => !(CFG.admob && CFG.admob[platform]) || TEST;

  // canlı ayarlar (js/services.js → Services.live)
  const live = (k, d) => { const L = root.Services && root.Services.live; const v = L ? L(k) : undefined; return typeof v === 'number' ? v : d; };
  const freeRooms = () => live('room_free_per_day', DEF.roomFree);
  const every = () => live('endless_ad_every', DEF.endlessEvery);
  const plus = () => !!(root.Plus && root.Plus.active());   // Harfüzyon+ üyesine hiçbir yerde reklam yok
  const adsOn = () => {
    if (plus()) return false;
    const L = root.Services && root.Services.live; const v = L ? L('ads_enabled') : undefined;
    return CFG.ads === true && native && v !== false;  // panelden tek tuşla kapatılabilir
  };

  // ---------- SDK ----------
  const AdMob = native && CAP.Plugins ? CAP.Plugins.AdMob : null;
  const FRESH = 50 * 60 * 1000;   // hazır bekleyen reklam 1 saatte bayatlar (Google); 50 dakikada yenilenir
  const RETRY = 60 * 1000;        // yüklenemeyen reklam en erken 1 dakika sonra yeniden istenir (üst üste istek hesaba zarar verir)
  let ready = null, privacyRequired = false, formDue = false;
  // Reklam hatası panele (Hatalar → ads) yazılır: aynı hata oturumda bir kez
  const told = new Set();
  function adErr(what, e) {
    const m = (what + ': ' + ((e && e.code) != null ? '[' + e.code + '] ' : '') + String((e && e.message) || e)).slice(0, 180);
    if (told.has(m)) return; told.add(m);
    G.ev('error', { msg: m, src: 'ads' });
  }
  const wait = (p, ms, what) => new Promise((ok, no) => { const t = setTimeout(() => no(new Error(what || 'zaman aşımı')), ms); p.then((v) => { clearTimeout(t); ok(v); }, (e) => { clearTimeout(t); no(e); }); });
  // AB/İngiltere'deki kullanıcı onayını sonradan değiştirebilmeli (Google şartı). Ayarlar'daki satır bunu açar.
  async function privacyOptions() {
    if (!AdMob) return;
    try { await AdMob.showPrivacyOptionsForm(); } catch (e) { adErr('privacy form', e); }
  }
  /** iOS izleme izni (ATT). Oyun sürerken ve ipucu/pas alırken ASLA sorulmaz (Şamil, 28 Aralık 2026): ana ekranda ya da oyun bitince
      reklam hazırlanırken bir kez sorulur. Sorulmadan da, hayır denince de reklam gelir, yalnız kişiselleştirilmez. */
  let tracked = platform !== 'ios';
  async function askTracking() {
    if (tracked || G.playing()) return;
    tracked = true;
    try { const t = await AdMob.trackingAuthorizationStatus(); if (t.status === 'notDetermined') await AdMob.requestTrackingAuthorization(); } catch (e) { adErr('att', e); }
  }
  function init() {
    if (!AdMob || !adsOn()) return Promise.resolve(false); // sonradan panelden açılırsa yeniden denenir
    if (ready) return ready;
    ready = (async () => {
      try {
        await AdMob.initialize({ initializeForTesting: useTestAds() });
        // AB/İngiltere vb. için Google onay formu (UMP). Türkiye'de genelde gerekmez; gerekirse kendisi açılır.
        try {
          const c = await AdMob.requestConsentInfo();
          if (c && c.isConsentFormAvailable && c.status === 'REQUIRED') {
            if (G.playing()) { ready = null; formDue = true; return false; }   // form da oyunun ortasında açılmaz; onaysız reklam istenmez
            formDue = false;
            await AdMob.showConsentForm();
          }
          privacyRequired = !!(c && c.privacyOptionsRequirementStatus === 'REQUIRED');
        } catch (e) { adErr('consent', e); }
        return true;
      } catch (e) { adErr('ads init', e); ready = null; return false; } // bir sonraki reklamda yeniden dene
    })();
    return ready;
  }
  /** Bir reklam türünü önceden yükler; aynı anda tek istek, bayatlayan yenilenir. */
  function slot(kind, prepare) {
    let at = 0, failed = 0, loading = null;
    return {
      ok: () => at > 0 && Date.now() - at < FRESH,
      used() { at = 0; },
      /** ask: izin penceresi şu an açılabilir mi */
      load(force, ask) {
        if (this.ok()) return Promise.resolve(true);
        if (loading) return loading;
        if (!force && failed && Date.now() - failed < RETRY) return Promise.resolve(false);
        loading = (async () => {
          if (ask !== false && adsOn()) await askTracking();
          if (!(await init())) return false;
          const id = ids()[kind]; if (!id) return false;
          try { await prepare({ adId: id, isTesting: useTestAds() }); at = Date.now(); failed = 0; return true; }
          catch (e) { at = 0; failed = Date.now(); adErr(kind + ' yüklenemedi', e); return false; }
        })().finally(() => { loading = null; });
        return loading;
      }
    };
  }
  const inter = slot('interstitial', (o) => AdMob.prepareInterstitial(o));
  const reward = slot('rewarded', (o) => AdMob.prepareRewardVideoAd(o));

  // adId verilmez: eklenti her türde son hazırlananı gösterir (test kipinde kimliği kendisi değiştirir)
  async function showInter() {
    inter.used();
    try { await AdMob.showInterstitial(); G.ev('ad', { k: 'inter' }); return true; }
    catch (e) { adErr('interstitial gösterilemedi', e); return false; }
  }
  /** still: yükleme sürerken oyuncu ekrandan ayrıldıysa reklam açılmaz */
  async function showRewarded(k, still) {
    try {
      if (!reward.ok()) { G.toast(tx('Reklam hazırlanıyor…', 'Preparing the ad…')); if (!(await wait(reward.load(true), 15000, 'rewarded 15 sn içinde yüklenmedi'))) return 'none'; }
    } catch (e) { adErr('rewarded', e); return 'none'; }
    if (still && !still()) return 'left';
    reward.used();
    try {
      const r = await AdMob.showRewardVideoAd();
      G.ev('ad', { k: k || 'reward' });
      return r ? 'ok' : 'skip';
    } catch (e) {
      const m = e ? (e.message || '') + ' ' + (e.code || '') : '';
      if (/dismiss|cancel|closed before/i.test(m)) return 'skip';
      adErr('rewarded gösterilemedi', e); return 'none';
    }
  }

  // ---------- Harf Odası hakkı ----------
  const today = () => G.C.dayKey();
  const rs = () => roomState(store.get(K.room, null), today(), freeRooms());
  const limited = () => !plus() && (adsOn() || TEST); // reklam kapalıyken yayında sınır yok
  function canCreateRoom() { return !limited() || !rs().needAd; }
  function useRoom() { const s = rs(); store.set(K.room, { day: s.day, used: s.used + 1, bonus: s.bonus }); }
  // reklam her zaman 1 hak verir (sayı sunucudan yüksek geldiyse bile)
  function grant() { const s = rs(); store.set(K.room, { day: s.day, used: s.used, bonus: grantBonus(s, freeRooms()) }); }
  /** Bugün kurulan oda sayısı sunucudan (room_quota). Telefondaki sayı düşükse düzeltilir. → değişti mi */
  async function syncRooms() {
    const O = root.Online;
    if (limited() && rs().left <= 1) reward.load();       // hak bitmek üzere: ödüllü reklam hazır beklesin
    if (!O || !O.room || !O.user || !O.user()) return false;
    try {
      const q = await O.room('quota', {});
      const s = rs();
      if (!q || q.day !== s.day || !(q.used > s.used)) return false;
      store.set(K.room, { day: s.day, used: q.used, bonus: s.bonus });
      if (limited() && rs().left <= 1) reward.load();
      return true;
    } catch (e) { return false; }                          // internet yok ya da sunucu eski: telefondaki sayı geçerli
  }
  function askRoom(then) {
    const V = root.V2; if (!V) return;
    V.sheet('<h3>' + tx('Bugünkü oda hakkın bitti', 'You\'ve used today\'s rooms') + '</h3><p class="muted">' + tx('Her gün ' + freeRooms() + ' oda ücretsiz. Kısa bir reklam izle, 1 oda daha kur. Odaya katılmak her zaman ücretsiz.', 'You can create ' + tx.n(freeRooms(), 'free room') + ' a day. Watch a short ad to create 1 more. Joining a room is always free.') + '</p>' +
      '<button class="opt" type="button" data-ad><span class="ic">' + V.ic('film') + '</span><span>' + tx('Reklam izle, oda kur', 'Watch an ad, create a room') + '</span></button>' +
      (root.Plus && root.Plus.enabled() ? '<button class="opt" type="button" data-plus><span class="ic">' + V.ic('crown') + '</span><span>' + tx('Reklamları kaldır', 'Remove ads') + '<small>' + tx('Harfüzyon+ ile sınırsız oda', 'Unlimited rooms with Letter Fusion+') + '</small></span></button>' : '') +
      '<button class="opt" type="button" data-close><span class="ic">' + V.ic('clock') + '</span><span>' + tx('Yarın tekrar', 'Try again tomorrow') + '</span></button>', (w, done) => {
      const pb = w.querySelector('[data-plus]');
      if (pb) pb.addEventListener('click', () => { done(); root.Plus.open('room'); });
      w.querySelector('[data-ad]').addEventListener('click', async () => {
        done();
        let res;
        if (adsOn()) res = await showRewarded();
        else res = await fakeAd(); // test sürümü: reklam yerine 3 saniyelik örnek
        if (res === 'skip') { G.toast(tx('Reklam yarıda kaldı, hak verilmedi.', 'The ad was not finished, so no room was added.')); return; }
        if (res === 'none') G.toast(tx('Reklam yüklenemedi; bu odayı ücretsiz kurabilirsin.', 'The ad could not load, so this room is free.'));
        grant();
        then();
      });
    });
  }
  function fakeAd() {
    return new Promise((resolve) => {
      const V = root.V2;
      let n = 3;
      const close = V.sheet('<h3>' + tx('Örnek reklam', 'Sample ad') + '</h3><p class="muted">' + tx('Test sürümü: telefonda burada Google reklamı oynar.', 'Test version: a Google ad plays here on a phone.') + '</p><p style="font-size:44px;text-align:center;margin:8px 0" data-n>3</p>');
      const t = setInterval(() => {
        n--; const el = document.querySelector('.sheetwrap [data-n]'); if (el) el.textContent = String(n);
        if (n <= 0) { clearInterval(t); close(); resolve('ok'); }
      }, 1000);
    });
  }

  // ---------- Sonsuz oyun: günün ilk reklamı 2, sonrakiler 3 oyunda bir ----------
  // Sırası gelen reklam yüklenemezse hakkı yanmaz: bir sonraki oyunun sonunda gösterilir. Oyun sürerken asla çıkmaz.
  // 2.0.3: reklam bitiş ekranından ÖNCE çıkar. Hazır değilse beklenmez, sonraki oyuna kalır: böylece reklam hiçbir zaman
  // "Tekrar oyna"ya basılırken ekrana düşmez (yanlış dokunma hem oyuncuyu kızdırır hem AdMob hesabına zarar verir).
  const due = (more) => { const st = store.get(K.endless, null); const o = st && typeof st === 'object' ? st : { since: 0, day: '' }; return endlessDue({ since: (o.since || 0) + more, day: o.day || '' }, today(), every()); };
  /** Sonsuz oyun bitti. skip: bu oyunun sonunda Harfüzyon+ tanıtımı çıkacak. → reklam gösterildi mi (kapanınca döner) */
  async function beforeEnd(skip) {
    if (root.Plus) root.Plus.hideChip();
    store.set(K.endless, endlessNext(store.get(K.endless, null)));
    if (!adsOn()) return false;
    if (!due(0)) { if (due(1)) inter.load(); return false; }      // sıradaki oyunun reklamı önceden hazırlanır
    if (skip || document.hidden) return false;
    if (!inter.ok()) { inter.load(); return false; }
    await pause(600);                                             // klavye kapansın, hızlı yazan yanlışlıkla reklama dokunmasın
    if (document.hidden || G.playing()) return false;
    const closed = interClosed();
    if (!(await showInter())) { closed.cancel(); return false; }
    store.set(K.endless, { since: 0, day: today() });
    await closed.done;
    if (every() === 1) setTimeout(() => inter.load(), 2000);
    return true;
  }
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  /** Reklamın kapanmasını bekler. Haber hiç gelmezse oyuncu bitiş ekranını yine görür (en geç 90 sn). */
  function interClosed() {
    let end; const done = new Promise((r) => { end = r; });
    const t = setTimeout(end, 90000);
    const hs = ['interstitialAdDismissed', 'interstitialAdFailedToShow'].map((n) => { try { return AdMob.addListener(n, () => end()); } catch (e) { return null; } });
    done.then(() => { clearTimeout(t); hs.forEach((h) => Promise.resolve(h).then((x) => x && x.remove && x.remove()).catch(() => {})); });
    return { done, cancel: end };
  }
  /** Oyun başlarken: bu oyunun sonunda reklam varsa hazır olsun. İzin penceresi burada çıkmaz: oyun başlıyor. */
  function prep() { if (ready && adsOn() && due(1)) inter.load(false, false); }
  setTimeout(() => { if (adsOn() && !G.playing() && due(1)) inter.load(); }, 3000);

  // ---------- Bitiş ekranı: isteğe bağlı reklam → sonraki sonsuz oyuna +1 ipucu (günde 2) ----------
  // Yalnız sonsuz oyunda geçer (günlük ve oda sıralamasına karışmaz).
  // 2.0.4: oyun içinde hak bitince de sunulur (js/market.js); o sırada oyun durur, ana kelime görünmez. Günlük sınır ortaktır.
  const hs = () => hintState(store.get(K.hint, null), today());
  function hintOffer(show) {
    let b = $('hintAd');
    const can = show && (plus() || adsOn() || TEST) && hs().left > 0;
    if (!can) { if (b) b.hidden = true; return; }
    if (!b) {
      b = document.createElement('button'); b.id = 'hintAd'; b.type = 'button'; b.className = 'hintad';
      G.el.again.insertAdjacentElement('afterend', b);
      b.addEventListener('click', () => watchHint(b));
    }
    b.hidden = false; b.disabled = false; b.textContent = plus() ? tx('Harfüzyon+: ücretsiz +1 ipucu al', 'Letter Fusion+: get a free hint') : tx('Reklam izle, +1 ipucu kazan', 'Watch an ad, get +1 hint');
    if (adsOn()) reward.load();
  }
  const onEnd = () => !G.playing() && !document.hidden && !G.el.end.classList.contains('hidden');
  /** İzleyene sıradaki geçiş reklamı bir oyun geç gelir */
  function delayInter() { const st = store.get(K.endless, null); if (st && typeof st === 'object') store.set(K.endless, { since: (st.since || 0) - 1, day: st.day || '' }); }
  const canReward = () => hs().left > 0 && (plus() || ((adsOn() || TEST) && !(formDue && G.playing())));
  /** Oyun içi pencere: ödüllü reklam → 'ok' | 'skip' | 'none' | 'left'. still: pencere hâlâ açık mı */
  async function rewardNow(still) {
    if (!canReward()) return 'none';
    const res = plus() ? 'ok' : adsOn() ? await showRewarded('hint', still) : await pause(1800).then(() => 'ok');   // test sürümü: reklam yok, kısa bekleme
    if (res === 'ok') { const s = hs(); store.set(K.hint, Object.assign(s, { n: s.n + 1 })); delayInter(); }
    return res;
  }
  async function watchHint(b) {
    if (b.disabled) return;
    b.disabled = true;
    const res = plus() ? 'ok' : adsOn() ? await showRewarded('hint', onEnd) : await fakeAd();
    if (res === 'ok') {
      const s = hs();
      store.set(K.hint, Object.assign(s, { n: s.n + 1, wait: s.wait + 1 }));
      delayInter();
      b.textContent = tx('✓ Sonraki oyuna +1 ipucu eklendi', '✓ +1 hint added to your next game');
      return;
    }
    b.disabled = false;
    if (res === 'skip') G.toast(tx('Reklam yarıda kaldı, ipucu eklenmedi.', 'The ad was not finished, so no hint was added.'));
    else if (res === 'none') G.toast(tx('Reklam şu an yüklenemedi, biraz sonra yeniden dene.', 'The ad could not load right now. Try again in a moment.'));
  }
  /** Sonsuz oyun başladı: bekleyen ipuçlarını alır */
  function takeHints() { const s = hs(), got = { hint: s.wait, pass: s.waitp }; if (s.wait || s.waitp) store.set(K.hint, Object.assign(s, { wait: 0, waitp: 0 })); return got; }
  /** Reklamla kazanılıp kullanılmadan biten oyunun ipucu ve pası sonraki oyuna kalır */
  function giveBack(n, p) { if (n > 0 || p > 0) { const s = hs(); store.set(K.hint, Object.assign(s, { wait: s.wait + (n || 0), waitp: s.waitp + (p || 0) })); } }

  root.Ads = Object.assign({ canCreateRoom, useRoom, askRoom, syncRooms, beforeEnd, prep, hintOffer, canReward, rewardNow, loadReward: () => (canReward() && adsOn() ? reward.load() : Promise.resolve(false)), takeHints, giveBack, roomLeft: () => (plus() ? Infinity : rs().left), roomLimited: limited, init, privacyOptions, needsPrivacy: () => privacyRequired }, rules);
})(typeof window !== 'undefined' ? window : globalThis);
