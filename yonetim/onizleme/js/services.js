/* Harfüzyon 2.0 — servisler: telefon bildirimleri, kullanım verisi gönderimi, Harfüzyon motoru, hata kaydı.
 * Sunucu gerektirmeyen kısım (yerel hatırlatıcılar) hemen çalışır. Sunucu kısmı supabase/v2-servisler.sql
 * çalıştırılınca kendiliğinden devreye girer; fonksiyon yoksa sessizce bekler, oyunu hiç durdurmaz.
 * Uzak bildirim (APNs/FCM) yalnız config.js içinde push: true olunca açılır (anahtarlar hazır olmadan
 * register() çağırmak Android'de uygulamayı çökertebilir).
 * Şablonlar: docs/BILDIRIMLER.md. Kurallar: günde en çok 2 hatırlatıcı, 22.00–09.00 arası yok.
 */
(function (root) {
  'use strict';
  const tx = (typeof window !== 'undefined' && window.tx) || Object.assign((tr) => tr, { n: (n, w) => n + ' ' + w });   // js/dil.js

  // ---------- Yerel hatırlatıcı planı (DOM yok, test edilebilir) ----------
  const ID = { daily: 101, streak: 102, title: 103, back3: 104, back7: 105, word: 106 }, ENDED = 130;
  const PRIORITY = ['streak', 'daily', 'title', 'word', 'back3', 'back7'];
  const WORD_GAP = 4;   // kelime önerisi en az 4 günde bir: haftada en çok 2
  const QUIET_FROM = 22, QUIET_TO = 9;

  function at(base, dayOffset, h, m) {
    const d = new Date(base);
    d.setDate(d.getDate() + dayOffset);
    d.setHours(h, m, 0, 0);
    return d.getTime();
  }
  const dayOf = (ms) => { const d = new Date(ms); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
  const quiet = (ms) => { const h = new Date(ms).getHours(); return h >= QUIET_FROM || h < QUIET_TO; };
  const fmt = (n) => Math.round(n).toLocaleString(((root.Dil && root.Dil.loc) || 'tr-TR'));

  /**
   * s.hour: oyuncunun genelde oynadığı saat (usualHour; yoksa null)
   * s: { now, playedToday, streak, playedDailyRecently, xp, title: {next, toNext, progress, nextXp}, word: { w, title, text }, wordLast: son önerinin zamanı }
   * Uygulama arka plana geçtiğinde yeniden kurulur; böylece "3 gün oynamadın" ancak gerçekten oynamayınca çalar.
   */
  function plan(s) {
    const now = s.now, out = [];
    // günlük hatırlatma ve geri çağırma oyuncunun saatinde; 9'da ve bilinmiyorsa eski saatler
    const own = s.hour >= 10 && s.hour <= 21, dh = own ? s.hour : 9, dm = own ? 0 : 30, bh = own ? s.hour : 19, bm = own ? 0 : 30;
    // Günün Akrostişi hazır: oyuncunun saati, yoksa 09.30 (bugün oynamadıysa bugün, yoksa yarın). Son günlerde günlük oynayana.
    if (s.playedDailyRecently) {
      const today = at(now, 0, dh, dm);
      const when = !s.playedToday && today > now ? today : at(now, 1, dh, dm);
      out.push({ key: 'daily', at: when, title: tx('📅 Günün Akrostişi hazır', '📅 The Daily Acrostic is ready'), body: tx('Herkese aynı 8 kelime. Bugün sıralamada nerede olacaksın?', 'The same 8 words for everyone. Where will you rank today?'), extra: { go: 'daily' } });
    }
    // Seri: 20.00. Bugün oynamadıysa bugün; oynadıysa yarın akşam (seri yarın da sürsün diye)
    if (s.streak >= 3 && !s.playedToday && at(now, 0, 20, 0) > now) {
      out.push({ key: 'streak', at: at(now, 0, 20, 0), title: tx('🔥 ' + s.streak + ' günlük serin bozulmasın', '🔥 Keep your ' + s.streak + '-day streak alive'), body: tx('Günün Akrostişi\'ni oynamadın. Gece yarısına 4 saat kaldı.', 'You haven\'t played the Daily Acrostic. 4 hours left until midnight.'), extra: { go: 'daily' } });
    } else if (s.streak >= 2 && s.playedToday) {
      out.push({ key: 'streak', at: at(now, 1, 20, 0), title: tx('🔥 ' + (s.streak + 1) + '. gün seni bekliyor', '🔥 Day ' + (s.streak + 1) + ' is waiting for you'), body: tx('Günün Akrostişi\'ni oyna, serin sürsün.', 'Play the Daily Acrostic to keep your streak going.'), extra: { go: 'daily' } });
    }
    // Unvana az kaldı: kalan puan, basamağın %10'undan az → yarın 18.00
    if (s.title && s.title.next && s.title.progress >= 0.9) {
      out.push({ key: 'title', at: at(now, 1, 18, 0), title: tx('⭐ ' + s.title.next + ' unvanına ' + fmt(s.title.toNext) + ' puan kaldı', '⭐ ' + tx.n(s.title.toNext, 'point') + ' to the title ' + s.title.next), body: tx('Bir oyun yetebilir.', 'One game could do it.'), extra: { go: 'home' } });
    }
    // Kelime önerisi (2.0.4: ana ekrandaki kartın yerine): öğleden sonra, son öneriden en az 4 gün sonra
    if (s.word) {
      let d = 0; while (at(now, d, 17, 30) <= now + 60000 || at(now, d, 17, 30) < (s.wordLast || 0) + WORD_GAP * 864e5 - 36e5) d++;
      out.push({ key: 'word', at: at(now, d, 17, 30), title: s.word.title, body: s.word.text, extra: { word: s.word.w } });
    }
    // Geri çağırma: 3 ve 7 gün sonra 19.30 (uygulama her kapanışta yeniden kurar)
    out.push({ key: 'back3', at: at(now, 3, bh, bm), title: tx('🔤 Harfler seni özledi', '🔤 The letters miss you'), body: tx('Bugün bir oyun: belki defterine yeni bir hazine kelime girer.', 'One game today could add a new treasure word to your Word Book.'), extra: { go: 'home' } });
    out.push({ key: 'back7', at: at(now, 7, bh, bm), title: tx('🧭 Kâşif olacak kelimeler var', '🧭 Words are waiting to be discovered'), body: tx('Henüz kimsenin bulmadığı kelimeler duruyor. İlk sen bul!', 'There are words nobody has found yet. Be the first!'), extra: { go: 'home' } });
    // Günlük hatırlatma seri uyarısına 3 saatten yakınsa ikisi aynı şeyi söyler: seri kalır
    const st = out.find((n) => n.key === 'streak'), di = out.findIndex((n) => n.key === 'daily');
    if (st && di >= 0 && Math.abs(out[di].at - st.at) < 3 * 36e5) out.splice(di, 1);
    // Kurallar: geçmiş/sessiz saat yok; günde en çok 2 (önceliğe göre)
    const ok = out.filter((n) => n.at > now + 60000 && !quiet(n.at))
      .sort((a, b) => PRIORITY.indexOf(a.key) - PRIORITY.indexOf(b.key));
    const perDay = {}, res = [];
    for (const n of ok) {
      const d = dayOf(n.at);
      if ((perDay[d] || 0) >= 2) continue;
      perDay[d] = (perDay[d] || 0) + 1;
      res.push(Object.assign({ id: ID[n.key] }, n));
    }
    return res.sort((a, b) => a.at - b.at);
  }

  /** hours: 24 saatlik sayaç. En çok oynanan saat (komşu saatler yarım sayılır); 5 oyundan azsa null */
  function usualHour(hours) {
    if (!Array.isArray(hours) || hours.length !== 24 || hours.reduce((a, b) => a + b, 0) < 5) return null;
    let best = null, top = 0;
    for (let h = QUIET_TO; h < QUIET_FROM; h++) { const v = hours[h] + (hours[h - 1] + hours[h + 1]) / 2; if (v > top) { top = v; best = h; } }
    return best;
  }
  /** Yeni oyunu ekler; eski alışkanlık zamanla silinsin diye toplam 60'ı geçince yarılanır */
  function addHour(hours, h) {
    let a = Array.isArray(hours) && hours.length === 24 ? hours.slice() : new Array(24).fill(0);
    a[h]++;
    if (a.reduce((x, y) => x + y, 0) > 60) a = a.map((x) => x / 2);
    return a;
  }

  // ---------- Motor: onaylanan sözlük değişikliklerini uygula ----------
  /** list: [[kelime, kademe|null]] — null: kelimeyi sözlükten çıkar. Dönen: uygulanan sayısı */
  function applyOverrides(dict, list) {
    let n = 0;
    for (const [w, t] of list || []) {
      if (typeof w !== 'string' || !w) continue;
      if (t == null) { if (dict.delete(w)) n++; } else if (Number.isInteger(t) && t >= 0 && t <= 10) { dict.set(w, t); n++; }
    }
    return n;
  }

  /** Gönderilecek kelime olayları: son gönderimden sonrakiler, en çok 200 */
  function pendingEvents(all, sentUntil) {
    // İngilizce kelime olayı lang: 'en' taşır; sunucu ayrı sayar (supabase/v2-dil.sql)
    return all.filter((e) => (e.type === 'word' || e.type === 'error') && e.t > (sentUntil || 0)).slice(0, 200);
  }

  /** Mağaza puanlama penceresi: n. oyundan sonra, güzel biten bir oyunun ardından. 2.1: 4 ay ve 20 oyun geçince yeniden sorulur
   *  (Apple yılda en çok 3 kez gösterir, puan vermiş olana hiç göstermez). asked: { t: ne zaman, g: kaçıncı oyunda } */
  const REVIEW_AGAIN = { days: 120, games: 20 };
  function shouldAskReview(games, asked, after, happy, now) {
    if (!happy || games < (after || 3)) return false;
    if (!asked) return true;
    return !!asked.t && now - asked.t >= REVIEW_AGAIN.days * 864e5 && games - (asked.g || 0) >= REVIEW_AGAIN.games;
  }

  root.Services = { plan, usualHour, addHour, applyOverrides, pendingEvents, quiet, shouldAskReview };
  if (typeof document === 'undefined') return;

  // ---------- Uygulamaya bağlantı ----------
  const G = root.Game, O = root.Online, C = root.Core;
  if (!G) return;
  const CFG = root.HARFIYEN_CONFIG || {};
  const CAP = root.Capacitor;
  const native = !!(CAP && CAP.isNativePlatform && CAP.isNativePlatform());
  const plug = (n) => (CAP && CAP.Plugins && CAP.Plugins[n]) || null;
  const LN = native ? plug('LocalNotifications') : null;
  // push: true (iki platform) ya da { ios, android }. Android, Firebase dosyası (google-services.json) olmadan açılırsa çöker.
  const pushOn = CFG.push === true || !!(CFG.push && native && CFG.push[CAP.getPlatform()] === true);
  const PN = native && pushOn ? plug('PushNotifications') : null;
  const K = { hours: 'harfuzyon.hours', words: 'harfuzyon.consent.words', wordsAsked: 'harfuzyon.consent.asked', live: 'harfuzyon.live', review: 'harfuzyon.review.asked', on: 'harfuzyon.push.on', asked: 'harfuzyon.push.askver', word: 'harfuzyon.push.word', token: 'harfuzyon.push.token', sent: 'harfuzyon.events.sent', ov: 'harfuzyon.dictOv' + (root.Dil && root.Dil.en ? '.en' : '') };
  const store = G.store;

  // 1) Bildirim izni ve yerel hatırlatıcılar
  const wanted = () => store.get(K.on, null) === true;
  async function permitted() {
    if (!LN) return false;
    try { return (await LN.checkPermissions()).display === 'granted'; } catch (e) { return false; }
  }
  /** Son kelime önerisinin gittiği an: kurulmuş olanın saati geçtiyse gitmiştir */
  const wordLast = () => { const w = store.get(K.word, null) || {}; return w.next && w.next <= Date.now() ? w.next : w.last || 0; };
  async function reschedule() {
    if (!LN || !wanted()) return;
    try {
      const pend = await LN.getPending();
      const mine = (pend.notifications || []).filter((n) => n.id >= 101 && n.id <= 120).map((n) => ({ id: n.id }));
      if (mine.length) await LN.cancel({ notifications: mine });
      if (!(await permitted())) return;
      const M = G.M;
      const today = C.dayKey();
      const ds = M ? M.dailyStatus(today) : { played: null, streak: 0 };
      const results = M && M.profile.daily ? Object.keys(M.profile.daily.results || {}) : [];
      const recent = results.some((k) => (Date.parse(today) - Date.parse(k)) / 864e5 <= 3);
      const t = M ? M.titleOf(M.profile.xp) : null;
      const list = plan({ now: Date.now(), playedToday: !!ds.played, streak: ds.streak || 0, playedDailyRecently: recent, xp: M ? M.profile.xp : 0, title: t, hour: usualHour(store.get(K.hours, null)), word: M && root.Kisisel ? root.Kisisel.wordTip(M.profile, C, Date.now()) : null, wordLast: wordLast() });
      const wd = list.find((n) => n.key === 'word'); store.set(K.word, { last: wordLast(), next: wd ? wd.at : 0 });
      if (list.length) {
        await LN.schedule({ notifications: list.map((n) => ({ id: n.id, title: n.title, body: n.body, schedule: { at: new Date(n.at), allowWhileIdle: true }, extra: n.extra })) });
      }
    } catch (e) { /* bildirim kurulamadı: oyunu etkilemez */ }
  }
  async function cancelAll() {
    if (!LN) return;
    try {
      const pend = await LN.getPending();
      const mine = (pend.notifications || []).filter((n) => n.id >= 101 && n.id <= 120).map((n) => ({ id: n.id }));
      if (mine.length) await LN.cancel({ notifications: mine });
    } catch (e) { /* yok say */ }
  }
  async function enable(on) {
    store.set(K.on, !!on);
    syncToggle();
    if (!on) { await cancelAll(); await unregisterRemote(); return false; }
    if (!LN) return false;
    let granted = await permitted();
    if (!granted) {
      try { granted = (await LN.requestPermissions()).display === 'granted'; } catch (e) { granted = false; }
    }
    if (!granted) {
      store.set(K.on, false); syncToggle();
      // iOS izni bir kez sorar; reddedilmişse doğrudan telefonun Harfüzyon bildirim ayarlarına götür
      openSystemSettings();
      return false;
    }
    await reschedule();
    registerRemote();
    return true;
  }

  // Bildirime dokununca
  function route(extra) {
    if (!extra) return;
    if (root.V2) root.V2.closeAll();
    if (extra.word && root.V2 && C.DICT && C.DICT.has(extra.word)) { if (!G.playing()) G.toMenu(); root.V2.wordCard(extra.word); return; }
    if (extra.room && root.Rooms) { root.Rooms.openHistoryItem(extra.room, { home: true }); return; }
    G.toMenu();
    if (extra.duel && root.Duello) { root.Duello.join(extra.duel); return; }
    if (extra.go === 'daily') { const b = document.getElementById('dailyBtn'); if (b && !b.disabled) setTimeout(() => b.click(), 300); }
  }
  if (LN) {
    try { LN.addListener('localNotificationActionPerformed', (a) => route(a && a.notification && a.notification.extra)); } catch (e) { /* yok say */ }
  }

  // 2) Uzak bildirim (oda sonucu, duyuru): APNs/FCM anahtarları hazır olunca config.js'te push: true
  let regBound = false;
  async function registerRemote() {
    if (!PN || !wanted() || !O || !O.user()) return;
    try {
      if (!regBound) {
        regBound = true;
        PN.addListener('registration', async (t) => {
          const tok = t && t.value; if (!tok) return;
          store.set(K.token, tok);
          try { await O.registerPush(tok, CAP.getPlatform(), G.E ? G.E.device : null); } catch (e) { /* sunucu hazır değil */ }
        });
        PN.addListener('pushNotificationReceived', (n) => {
          // uygulama açıkken gelen bildirim: 🔔'ye düşer
          if (root.V2 && n) root.V2.Notifs.add({ icon: '🔔', title: n.title || tx('Harfüzyon', 'Letter Fusion'), text: n.body || '', room: n.data && n.data.room, duel: n.data && n.data.duel });
        });
        PN.addListener('pushNotificationActionPerformed', (a) => route(a && a.notification && a.notification.data));
      }
      const p = await PN.checkPermissions();
      if (p.receive !== 'granted') { const r = await PN.requestPermissions(); if (r.receive !== 'granted') return; }
      await PN.register();
    } catch (e) { /* yok say */ }
  }
  async function unregisterRemote() {
    const tok = store.get(K.token, null);
    if (tok && O) { await O.unregisterPush(tok); store.set(K.token, null); }
  }
  if (O && O.onChange) O.onChange((u) => { if (u) registerRemote(); });

  // 3) Ayarlar: "Bildirimler" anahtarı (Ses efektlerinin altında). Telefonun gerçek izin durumu da yazılır.
  const NOTE_ON = tx('Günün Akrostişi, seri ve oda sonuçları.', 'Daily Acrostic, streaks and room results.');
  let osState = 'unknown';   // granted | denied | prompt | unknown
  async function readOs() {
    if (!LN) return 'unknown';
    try { const p = await LN.checkPermissions(); osState = p.display === 'granted' ? 'granted' : p.display === 'denied' ? 'denied' : 'prompt'; } catch (e) { osState = 'unknown'; }
    return osState;
  }
  function openSystemSettings() {
    const NS = plug('NativeSettings');
    G.toast(tx('Telefonun ayarlarında Harfüzyon → Bildirimler\'i aç.', 'Open Letter Fusion → Notifications in your phone\'s settings.'));
    if (!NS) return;
    try { NS.open({ optionAndroid: 'app_notification', optionIOS: 'appNotification' }); } catch (e) { /* yok say */ }
  }
  function syncToggle() {
    const t = document.getElementById('pushToggle'); if (!t) return;
    t.checked = wanted() && osState !== 'denied';
    const small = t.closest('.setrow').querySelector('small');
    if (!LN) return;
    small.innerHTML = osState === 'denied'
      ? '<span style="color:#B0223F">' + tx('Telefonun ayarlarında kapalı.', 'Turned off in your phone\'s settings.') + '</span> ' + tx('Açmak için dokun, ayarlara götürelim.', 'Tap to open settings and turn it on.')
      : osState === 'granted' && wanted() ? NOTE_ON + ' <b>' + tx('Açık.', 'On.') + '</b>' : NOTE_ON;
  }
  async function refreshToggle() { await readOs(); syncToggle(); }
  (function addToggle() {
    const snd = document.getElementById('soundToggle');
    const row = snd && snd.closest('.setrow');
    if (!row || document.getElementById('pushToggle')) return;
    row.insertAdjacentHTML('afterend', '<label class="setrow" for="pushToggle" style="padding:8px 0"><span>' + (root.V2 ? root.V2.ic('bell') : '') + '<div style="text-align:left">' + tx('Bildirimler', 'Notifications') + '<small style="display:block;font-size:12.5px;font-weight:600;opacity:.7">' + tx('Günün Akrostişi, seri ve oda sonuçları.', 'Daily Acrostic, streaks and room results.') + '</small></div></span><input type="checkbox" id="pushToggle" class="switch"></label>');
    const t = document.getElementById('pushToggle');
    if (!LN) { t.disabled = true; t.closest('.setrow').querySelector('small').textContent = tx('Telefon uygulamasında açılır.', 'Available in the phone app.'); }
    t.addEventListener('change', () => {
      if (t.checked && osState === 'denied') { t.checked = false; openSystemSettings(); return; }
      enable(t.checked);
    });
    refreshToggle();
  })();

  // Kelime onayı (2.0.3): girişte işaretlenen kutu sunucuya yazılır. 2.0.4: eski metinle ("adım olmadan") giriş
  // yapmış oyuncuya pencere açılmaz, yalnız bir kez 🔔'ye bilgi düşer. Bilgi onay sayılmaz: yeni metni onaylamamış oyuncunun
  // kelimeleri panelde görünmez.
  async function checkWords() {
    const u = O && O.user && O.user(); if (!u || !O.wordsConsent) return;
    const fresh = store.get(K.words, null);
    const ok = await O.wordsConsent(fresh ? true : null);
    if (ok === true) { store.del(K.words); return; }
    if (ok === false && !fresh && root.V2 && store.get(K.wordsAsked, null) !== u.id) {
      store.set(K.wordsAsked, u.id);
      root.V2.Notifs.add({ icon: '🔒', title: tx('Gizlilik metnimiz güncellendi', 'Our Privacy Policy has been updated'), text: tx('Yeni metni Profil → Ayarlar → Gizlilik ve KVKK bölümünden okuyabilirsin.', 'You can read the new text in Profile → Settings → Privacy.') });
    }
  }
  if (O && O.onChange) O.onChange(() => { checkWords(); });
  setTimeout(checkWords, 2500);

  const start = document.getElementById('startScreen');
  // 2.0.4 (Osman'ın kararı): izin, uygulama ilk kez ya da yeni sürümle ilk kez açılınca doğrudan sorulur; arada pencere çıkmaz.
  // Telefon izni yalnız bir kez sorar: daha önce reddedildiyse sürüm başına tek küçük pencere ayarlara götürür.
  async function askPermission() {
    const ver = CFG.version || '1';
    if (!LN || store.get(K.asked, null) === ver) return;
    const os = await readOs(), off = store.get(K.on, null) === false;
    if (os === 'unknown') return;
    if (os === 'granted') { store.set(K.asked, ver); if (!off) enable(true); return; }
    if (os === 'prompt') {
      store.set(K.asked, ver);
      if (off) return;                                   // oyun içi anahtarı kendisi kapatmış
      let ok = false;
      try { ok = (await LN.requestPermissions()).display === 'granted'; } catch (e) { ok = false; }
      await readOs();
      if (ok) enable(true); else { store.set(K.on, false); syncToggle(); }
      return;
    }
    // reddedilmiş: yalnız ana ekranda, başka pencere yokken
    if (!root.V2 || G.playing() || start.classList.contains('hidden') || document.querySelector('.modal:not([hidden]), .sheetwrap')) return;
    store.set(K.asked, ver);
    root.V2.sheet('<h3>' + tx('Bildirimler kapalı', 'Notifications are off') + '</h3><p class="muted">' + tx('Oda sonuçların, serin ve yeni duyurular için telefonunun ayarlarından açabilirsin.', 'Turn them on in your phone\'s settings to get room results, streak reminders and news.') + '</p>' +
      '<button class="primary center" type="button" data-yes>' + tx('Ayarlara git', 'Open settings') + '</button><button class="opt plain" type="button" data-close>' + tx('Şimdi değil', 'Not now') + '</button>', (w, done) => {
      w.querySelector('[data-yes]').addEventListener('click', () => { done(); openSystemSettings(); });
    });
  }
  setTimeout(askPermission, 1200);
  if (start && root.MutationObserver) {
    let wasHidden = start.classList.contains('hidden');
    new MutationObserver(() => {
      const hidden = start.classList.contains('hidden');
      if (wasHidden && !hidden && !G.playing()) maybeReview();
      wasHidden = hidden;
    }).observe(start, { attributes: true, attributeFilter: ['class'] });
  }

  // 4) Kullanım verisi: kelime olayları sunucuya (yalnız giriş yapmış ve onay vermiş oyuncudan)
  let sending = false;
  async function sendEvents() {
    const E = G.E;
    if (sending || !E || !E.enabled || !O || !O.enabled) return;
    sending = true;
    try {
      for (let i = 0; i < 5; i++) {
        const batch = pendingEvents(E.all(), store.get(K.sent, 0));
        if (!batch.length) break;
        const out = O.user() ? batch : batch.filter((e) => e.type === 'error');   // girişsiz oyunun kelimeleri hiç gönderilmez (gizlilik.html)
        if (out.length) await O.logEvents(E.device, out);
        store.set(K.sent, batch[batch.length - 1].t);
        if (batch.length < 200) break;
      }
    } catch (e) { /* ağ yok ya da sunucu hazır değil: sonra */ } finally { sending = false; }
  }
  // ilk açılışta geçmiş olayları bir kerede yollama: yalnız bundan sonrası gider
  if (store.get(K.sent, null) == null) store.set(K.sent, Date.now());

  // 5) Harfüzyon motoru: yöneticinin onayladığı değişiklikler açılışta uygulanır
  // Yönetici panelden bir kelimeyi değiştirince oyuncular uygulamayı açtığında, öne getirdiğinde ve 5 dakikada bir alır.
  // Silinen kelimenin özgün kademesine dönmek için ilk sözlük kopyası saklanır.
  let cached = store.get(K.ov, { v: 0, list: [] });
  const original = new Map();
  function applyTracked(list) {
    if (!C || !C.DICT) return 0;
    for (const [w] of list || []) if (!original.has(w)) original.set(w, C.DICT.has(w) ? C.DICT.get(w) : null);
    return applyOverrides(C.DICT, list);
  }
  applyTracked(cached.list);
  async function pullOverrides() {
    if (!O || !O.enabled || !C || !C.DICT || !O.dictOverrides) return;
    try {
      const r = await O.dictOverrides(cached.v);
      if (!r || !Array.isArray(r.list)) return;
      // geri alınan değişiklikler: sunucu [kelime, "reset"] yollar → özgün kademeye dön
      const resets = r.list.filter((x) => x[1] === 'reset').map((x) => x[0]);
      for (const w of resets) { if (!original.has(w)) continue; const o = original.get(w); if (o == null) C.DICT.delete(w); else C.DICT.set(w, o); }
      const changes = r.list.filter((x) => x[1] !== 'reset');
      const map = new Map(cached.list.map((x) => [x[0], x[1]]));
      for (const w of resets) map.delete(w);
      for (const [w, t] of changes) map.set(w, t);
      cached = { v: r.version || cached.v, list: [...map] };
      store.set(K.ov, cached);
      applyTracked(changes);
    } catch (e) { /* yok say */ }
  }

  // 7) Canlı ayarlar: yönetici panelden değiştirir, oyuncuya hemen gelir (uygulama güncellemesi gerekmez)
  //    room_free_per_day, endless_ad_every, ads_enabled, review_after_games, announcement {id,title,text}, update (js/guncelle.js)
  let liveCfg = store.get(K.live, {}) || {};
  const live = (k) => liveCfg[k];
  async function pullLive() {
    if (!O || !O.appConfig) return;
    const r = await O.appConfig();
    if (!r || typeof r !== 'object') return;
    liveCfg = r; store.set(K.live, r);
    // duyuru: panelden yazılan kısa mesaj, her oyuncuya bir kez 🔔'de görünür
    // İngilizcede yalnız İngilizcesi yazılmış duyuru (announcement.en) çıkar
    const an = r.announcement, a = an && root.Dil && root.Dil.en ? (an.en && Object.assign({ id: an.id }, an.en)) : an;
    if (a && a.id && root.V2 && store.get('harfuzyon.ann.seen', null) !== a.id) {
      store.set('harfuzyon.ann.seen', a.id);
      root.V2.Notifs.add({ icon: '📣', title: String(a.title || tx('Harfüzyon', 'Letter Fusion')).slice(0, 80), text: String(a.text || '').slice(0, 300) });
    }
  }

  // 8) Mağaza puanlama: en az 3 oyundan sonra bir kez, ana menüye dönünce.
  // 2.0.4: son oyun güzel bittiyse (yeni rekor, hazine kelime, oda birinciliği); kaybeden oyuncuya sorulmaz
  let happy = false;
  async function maybeReview() {
    const M = G.M; if (!M || !native) return;
    const games = M.profile.games || 0; let asked = store.get(K.review, false);
    if (asked === true) { asked = { t: Date.now(), g: games }; store.set(K.review, asked); }   // 2.0.x yalnız "soruldu" yazıyordu: süre bugünden başlar
    if (!shouldAskReview(games, asked, live('review_after_games'), happy, Date.now())) return;
    const R = plug('InAppReview'); if (!R) return;
    store.set(K.review, { t: Date.now(), g: games });
    try { await R.requestReview(); G.ev('review_ask', {}); } catch (e) { /* yok say */ }
  }

  // 5b) Sunucudaki bildirimler uygulama içi 🔔'ye
  async function pullNotifs() {
    if (!O || !O.myNotifications || !root.V2) return;
    const list = await O.myNotifications();
    for (const n of list) {
      // başlıktaki ilk emoji simge olur ("🏁 ABC odası bitti" → 🏁 + "ABC odası bitti")
      const m = String(n.title || '').match(/^(\p{Extended_Pictographic}\uFE0F?)\s*/u);
      root.V2.Notifs.add({ icon: m ? m[1] : '🔔', title: m ? n.title.slice(m[0].length) : n.title, text: n.text, room: n.data && n.data.room, duel: n.data && n.data.duel, t: n.t });
    }
  }
  // 6) Hata kaydı: çökme sebebini görebilmek için (oturum başına en çok 10)
  let errs = 0;
  const logErr = (msg, src) => { if (errs++ < 10) G.ev('error', { msg: String(msg || '').slice(0, 200), src: String(src || '').slice(0, 120) }); };
  if (root.Depo) { root.Depo.errors.forEach((m) => logErr(m, 'depo')); root.Depo.onError = (m) => logErr(m, 'depo'); } // telefona kaydedemedi
  root.addEventListener('error', (e) => logErr(e.message, (e.filename || '').split('/').pop() + ':' + e.lineno));
  root.addEventListener('unhandledrejection', (e) => logErr(e.reason && (e.reason.message || e.reason), 'promise'));

  // Zamanlama: açılış, arka plana geçiş, ara ara
  document.addEventListener('visibilitychange', () => { if (document.hidden) { reschedule(); sendEvents(); } });
  setTimeout(() => { pullOverrides(); sendEvents(); reschedule(); registerRemote(); pullNotifs(); }, 4000);
  // öne gelince: izin durumu (ayarlardan dönmüş olabilir), bildirimler, canlı ayarlar, sözlük değişiklikleri
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) return;
    pullNotifs(); pullLive(); pullOverrides();
    const before = osState; await refreshToggle();
    if (before === 'denied' && osState === 'granted') enable(true); // ayarlardan açıp döndü
  });
  setTimeout(pullLive, 1500);
  setInterval(sendEvents, 3 * 60 * 1000);
  setInterval(() => { if (!document.hidden) { pullLive(); pullOverrides(); } }, 5 * 60 * 1000);

  // 2.0.4: oyun sürerken uygulamadan çıkıldı, oyun bitti: telefona haber + 🔔
  async function gameEnded(score, daily) {
    const title = tx('🏁 Oyunun bitti:', '🏁 Your game is over:') + ' ' + fmt(score) + ' ' + tx('puan', 'points'), body = tx((daily ? 'Günün Akrostişi: u' : 'U') + 'ygulamadan çıktığın için oyun bitti. Puanın kaydedildi.', (daily ? 'Daily Acrostic: the' : 'The') + ' game ended because you left the app. Your score is saved.');
    if (root.V2) root.V2.Notifs.add({ icon: '🏁', title: title.slice(3), text: body });
    if (!LN || !wanted() || !(await permitted())) return;
    try { await LN.schedule({ notifications: [{ id: ENDED, title, body, extra: { go: 'home' } }] }); } catch (e) { /* yok say */ }
  }

  root.Services.enable = enable;
  root.Services.gameEnded = gameEnded;
  root.Services.live = live;
  root.Services.pullLive = pullLive;
  root.Services.pullOverrides = pullOverrides;
  root.Services.reschedule = reschedule;
  // oyun saati yalnız telefonda sayılır (hatırlatma saati için)
  root.Services.notePlay = () => store.set(K.hours, addHour(store.get(K.hours, null), new Date().getHours()));
  root.Services.noteMood = (good) => { happy = !!good; };
  root.Services.sendEvents = sendEvents;
})(typeof window !== 'undefined' ? window : globalThis);
