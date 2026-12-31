/* Harfüzyon 2.0 — Harf Odası: Arkadaşlarınla Oyna.
 * Oda kur / oda ara (kodla ya da listeden) / hızlı eşleş · 2-5 oyuncu · herkese açık ya da gizli · 5-50 tur ·
 * herkes "Hazır" verince kurucu başlatır · kurucu oyuncu atabilir · herkes aynı ana kelimelerle aynı anda oynar ·
 * üstte canlı sıralama · sonda kürsü ve Füzyon rozetleri.
 *
 * Hakları biten oyuncu sonuncu sayılmaz: odadan ayrılır, puanı sıralamada kalır. Oda bitince ilk üçe girdiyse
 * rozetini alır; sonuç ana ekrandaki zile (bildirimler) düşer.
 *
 * Gerçek oda: giriş yapmış oyuncular sunucuda (supabase/v2-odalar.sql) buluşur. Uygulama odadayken birkaç saniyede
 * bir room_state'i sorar (lobi, canlı sıralama, tepkiler); kelimeleri tek tek yollar, sunucu denetler. Oda bitince
 * rozet, toplam puan ve 🔔 bildirimi sunucuda dağıtılır. Sunucu ayarı olmayan geliştirme kopyasında odalar botlarla çalışır.
 *
 * Füzyon rozeti kuralı (Osman):
 *   2 kişi: 1. gümüş · 3 kişi: 1. gümüş, 2. bronz · 4-5 kişi: 1. altın, 2. gümüş, 3. bronz · sonuncu almaz.
 *   Eşit puan aynı rozeti alır. Oyun sonuna kadar oynanmalı (oda erken kapanırsa rozet yok).
 *   0 puanla elenen almaz. Aynı kişilerle günde en fazla 3 odadan rozet.
 */
(function () {
  'use strict';
  const tx = (typeof window !== 'undefined' && window.tx) || Object.assign((tr) => tr, { n: (n, w) => n + ' ' + w });   // js/dil.js
  const G = window.Game, V = window.V2;
  if (!G || !V) return;
  const { C, M, esc, fmt, toast } = G;
  const $ = (id) => document.getElementById(id);
  const rnd = Math.random;
  const nth = (n) => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th');   // İngilizce sıra: 1st, 2nd
  const pick = (a) => a[Math.floor(rnd() * a.length)];

  // ---------- botlar ----------
  const BOT_NAMES = window.Dil.en ? ['Emma_K', 'liam.writes', 'Olivia', 'WordHunter', 'Noah 🌊', 'Ava', 'mia.rose', 'Ethan', 'Sofia', 'Reader_Leo', 'Chloe', 'Jack', 'Grace', 'Owen_T', 'Ruby', 'Letter Henry', 'Ella', 'Max', 'Nora', 'Finn', 'Wordsmith', 'Isla', 'Theo', 'Lily'] : ['Zeynep_K', 'mert.yazar', 'Elif', 'KelimeAvcısı', 'Deniz 🌊', 'Burak', 'ayşe.nur', 'Kerem', 'Selin', 'Okur_Emre',
    'Hilal', 'Can', 'Defne', 'Yusuf_T', 'Ece', 'Harfçi Baran', 'Naz', 'Onur', 'Gizem', 'Tuna', 'Sözcük Ustası', 'İrem', 'Kaan', 'Melis'];
  const BOT_SAY = ['👋', '🔥', '😮', '👏', '😂', '🤝', 'GG'];
  const REACTS = ['👏', '🔥', '😮', '😂', '🤝', 'GG'];
  const botId = (name) => 'bot-' + name.toLocaleLowerCase('tr').replace(/[^a-zçğıöşü0-9]/g, '');
  const blocked = (id) => M.isHidden(id);
  let BYL = null;
  function index() {
    if (BYL) return BYL;
    BYL = new Map();
    for (const [w, t] of C.DICT) {
      if (w.length < 3 || w.length > 11 || C.isBlocked(w) || C.isHidden(w)) continue;
      const l = C.firstChar(w);
      if (!BYL.has(l)) BYL.set(l, [[], [], [], [], [], []]);
      BYL.get(l)[Math.min(5, Math.floor(t / 2))].push(w);
    }
    return BYL;
  }
  function botWord(letter, main, skill, used) {
    const buckets = index().get(letter);
    if (!buckets) return null;
    const rel = C.RELATED.get(main);
    if (rel && rnd() < 0.08 + skill * 0.15) {
      const r = [...rel].filter((w) => C.firstChar(w) === letter && !used.has(w) && w !== main && !C.isHidden(w));
      if (r.length) return pick(r);
    }
    const x = rnd() * (0.45 + skill * 0.6);
    const b = x < 0.35 ? 1 : x < 0.6 ? 2 : x < 0.85 ? 3 : x < 1.05 ? 4 : 5;
    for (let k = b; k >= 0; k--) {
      const list = buckets[k].filter((w) => !used.has(w) && w !== main);
      if (list.length) return pick(list);
    }
    return null;
  }
  // engellediğin oyuncular botlar arasında da çıkmaz
  function makeBot(taken) {
    const pool = BOT_NAMES.filter((n) => !taken.has(n) && !blocked(botId(n)));
    if (!pool.length) return null;
    const name = pick(pool);
    taken.add(name);
    return { id: botId(name), name, bot: true, skill: 0.25 + rnd() * 0.7, avatar: '' };
  }

  // ---------- oda ----------
  const CODE_ABC = 'ABCDEFGHJKLMNPRSTUVYZ23456789';
  const newCode = () => Array.from({ length: 6 }, () => CODE_ABC[Math.floor(rnd() * CODE_ABC.length)]).join('');
  function me() {
    const a = G.Account.get();
    return { id: 'me', me: true, name: a && a.name ? a.name : tx('Sen', 'You'), avatar: G.myAvatar(a) || '', ready: true };
  }
  function makeRoom({ max, rounds, pub, host }) {
    const seed = 'oda-' + Date.now().toString(36) + '-' + Math.floor(rnd() * 1e9).toString(36);
    const mains = []; const recent = [], seen = G.seenMains ? G.seenMains() : [];   // odayı kuranın son gördükleri tekrar gelmesin
    for (let i = 0; i < rounds; i++) {
      const rng = C.rngFor(seed + ':' + i);
      const word = C.pickMain(i, rng, recent, 0, seen);
      recent.push(word);
      mains.push({ word, gold: C.goldIndex(i, word, rng) });
    }
    return { code: newCode(), max, rounds, pub, host, seed, mains, players: [], state: 'lobby', created: Date.now() };
  }
  const fresh = (p) => Object.assign(p, { score: 0, strikes: 0, round: 0, idx: 0, done: false, out: false, words: [], streak: 0 });
  const hasBlocked = (r) => r.players.some((p) => blocked(p.id));

  // herkese açık oda listesi (test: bot odaları)
  let lobbyList = [];
  function refreshList() {
    const taken = new Set();
    lobbyList = Array.from({ length: 4 + Math.floor(rnd() * 4) }, () => {
      const host = makeBot(taken); if (!host) return null;
      const max = 2 + Math.floor(rnd() * 4);
      const r = makeRoom({ max, rounds: pick([5, 5, 10, 10, 15, 20, 30]), pub: true, host: host.id });
      r.players.push(fresh(Object.assign(host, { ready: true })));
      const n = Math.floor(rnd() * (max - 1));
      for (let k = 0; k < n; k++) { const b = makeBot(taken); if (b) r.players.push(fresh(Object.assign(b, { ready: rnd() < 0.7 }))); }
      return r;
    }).filter((r) => r && r.players.length < r.max);
  }
  const visibleRooms = () => lobbyList.filter((r) => !hasBlocked(r));

  let R = null;            // etkin oda (R.live: sunucudaki gerçek oda)
  let timers = [];
  let speed = 1;
  const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); return t; };
  const clearAll = () => { timers.forEach(clearTimeout); timers = []; };

  // ---------- 1) Harf Odası ana ekranı ----------
  const MEDALS = { gold: '🥇', silver: '🥈', bronze: '🥉' };
  const PLUS_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" aria-hidden="true"><path d="M12 4v16M4 12h16"/></svg>';
  const SEARCH_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>';
  function openHome() {
    G.toMenu();
    if (LIVE && uid() && wantCode) { const c = wantCode; wantCode = ''; liveJoin(c, null); } else if (LIVE) resume();
    const b = M.profile.badges;
    const el = V.layer('rmHome', tx('Harf Odası', 'Letter Room'));
    if (LIVE && !uid()) {
      // gerçek oda için giriş gerekir (rozet ve puan hesabına yazılır)
      V.open(el, '<div class="rmhome v2stack"><h2>' + tx('Harf Odası', 'Letter Room') + '</h2><p class="sub">' + tx('Arkadaşlarınla aynı kelimelerle, aynı anda yarış. Odaya girmek için giriş yap: rozetlerin ve puanın hesabına yazılsın.', 'Race your friends with the same words at the same time. Sign in to enter a room, so your badges and points are saved to your account.') + '</p>' +
        '<div class="v2stack signin">' + G.signinButtons() + '</div>' +
        '<button class="badgebar" type="button" data-a="info"><span>' + tx('Füzyon rozetlerin', 'Your Fusion badges') + '</span><span>' + V.coin('gold') + b.gold + '</span><span>' + V.coin('silver') + b.silver + '</span><span>' + V.coin('bronze') + b.bronze + '</span><span class="i" aria-label="' + tx('Bilgi', 'Info') + '">i</span></button></div>');
      G.bindSignin(el);
      el.onclick = (e) => { if (e.target.closest('[data-a="info"]')) badgeInfo(); };
      const off = O.onChange(() => { off(); if (el.classList.contains('open') && uid()) openHome(); });
      return;
    }
    V.open(el, '<div class="rmhome v2stack"><h2>' + tx('Harf Odası', 'Letter Room') + '</h2><p class="sub">' + tx('Arkadaşlarınla aynı kelimelerle, aynı anda yarış. Canlı sıralamayı izle, kürsüye çık.', 'Race your friends with the same words at the same time. Watch the live ranking and reach the podium.') + '</p>' +
      '<div class="big2"><button class="primary" type="button" data-a="create"><span class="bigic">' + PLUS_IC + '</span>' + tx('Oda kur', 'Create room') + '</button><button class="secondary" type="button" data-a="find"><span class="bigic">' + SEARCH_IC + '</span>' + tx('Oda ara', 'Find a room') + '</button></div>' +
      '<button class="primary daily center" type="button" data-a="quick">' + V.ic('bolt') + tx('Hızlı eşleş', 'Quick match') + '</button>' +
      (window.Duello && window.Duello.enabled ? '<button class="secondary center" type="button" data-a="duel">' + V.ic('bolt') + tx('Arkadaşına meydan oku', 'Challenge a friend') + '</button>' : '') +
      '<button class="badgebar" type="button" data-a="info"><span>' + tx('Füzyon rozetlerin', 'Your Fusion badges') + '</span><span>' + V.coin('gold') + b.gold + '</span><span>' + V.coin('silver') + b.silver + '</span><span>' + V.coin('bronze') + b.bronze + '</span><span class="i" aria-label="' + tx('Bilgi', 'Info') + '">i</span></button>' +
      '<button class="hbtn" type="button" data-a="hist"><span>' + V.ic('clock') + tx('Geçmiş oyunların', 'Your past games') + '</span><b>' + (history().length ? history().length + ' ' : '') + '›</b></button>' +
      (LIVE ? '' : '<p class="testnote">' + tx('Test sürümü: odadaki diğer oyuncular bottur.', 'Test version: the other players in the room are bots.') + '</p>') + '</div>');
    el.onclick = (e) => {
      const a = e.target.closest('[data-a]'); if (!a) return;
      if (a.dataset.a === 'create') openCreate();
      if (a.dataset.a === 'find') openFind();
      if (a.dataset.a === 'info') badgeInfo();
      if (a.dataset.a === 'duel') window.Duello.openHome();
      if (a.dataset.a === 'hist') openHistory();
      if (a.dataset.a === 'quick') {
        if (LIVE) { liveQuick(a); return; }
        refreshList();
        const list = visibleRooms();
        if (list.length) joinRoom(pick(list)); else toast(tx('Şu an uygun oda yok. Bir oda kur!', 'No open room right now. Create one!'));
      }
    };
  }
  function badgeInfo() {
    V.sheet('<h3>' + tx('Füzyon rozetleri', 'Fusion badges') + '</h3>' +
      '<div class="binfo"><div><b>' + tx('4-5 kişilik oda', 'Room of 4-5') + '</b><span>' + V.coin('gold') + '1. ' + V.coin('silver') + '2. ' + V.coin('bronze') + '3.</span></div><div><b>' + tx('3 kişilik oda', 'Room of 3') + '</b><span>' + V.coin('silver') + '1. ' + V.coin('bronze') + '2.</span></div><div><b>' + tx('2 kişilik oda', 'Room of 2') + '</b><span>' + V.coin('silver') + '1.</span></div></div>' +
      '<p class="muted">' + tx('Sonuncu rozet almaz. Eşit puan aynı rozeti alır. Hakların bitse de puanın sıralamada kalır: ilk üçe girersen rozetin bildirimlere gelir.', 'Last place gets no badge. Equal scores get the same badge. Even if you run out of lives your score stays in the ranking: finish in the top three and your badge arrives in notifications.') + '</p>' +
      '<p class="muted">' + tx('Rozet için oyun sonuna kadar oynanmalı; oda erken kapanırsa rozet verilmez. Aynı kişilerle günde en çok 3 odadan rozet kazanılır.', 'The game must be played to the end to earn badges; no badges if the room closes early. You can earn badges from up to 3 rooms a day with the same people.') + '</p>' +
      '<button class="opt plain" data-close type="button">' + tx('Tamam', 'OK') + '</button>');
  }

  // ---------- 2) Oda kur ----------
  function openCreate() {
    const cfg = { max: 4, rounds: 10, pub: false };
    const leftText = () => (window.Ads.roomLeft() === Infinity ? tx('Harfüzyon+ · sınırsız oda', 'Letter Fusion+ · unlimited rooms') : window.Ads.roomLimited && !window.Ads.roomLimited() ? '' : window.Ads.roomLeft() > 0 ? tx('Bugün', 'Free rooms left today:') + ' ' + window.Ads.roomLeft() + ' ' + tx('ücretsiz odan var.', '') : tx('Bugünkü ücretsiz odaların bitti: kısa bir reklamla 1 oda daha kurabilirsin.', 'You\'ve used today\'s free rooms: watch a short ad to create 1 more.'));
    const el = V.layer('rmCreate', tx('Oda kur', 'Create room'));
    const paint = () => {
      V.open(el, '<div class="v2stack"><h2>' + tx('Oda kur', 'Create room') + '</h2>' +
        '<div class="v2card v2stack">' +
        '<div class="stepper"><span class="lbl">' + tx('Oyuncu sayısı', 'Players') + '<small style="display:block;font-weight:600;opacity:.6">' + tx('sen dahil', 'including you') + '</small></span><span class="ctl"><button type="button" data-s="max:-1"' + (cfg.max <= 2 ? ' disabled' : '') + '>−</button><span class="val">' + cfg.max + '</span><button type="button" data-s="max:1"' + (cfg.max >= 5 ? ' disabled' : '') + '>+</button></span></div>' +
        '<div class="stepper"><span class="lbl">' + tx('Tur sayısı', 'Rounds') + '</span><span class="ctl"><button type="button" data-s="rounds:-5"' + (cfg.rounds <= 5 ? ' disabled' : '') + '>−</button><span class="val">' + cfg.rounds + '</span><button type="button" data-s="rounds:5"' + (cfg.rounds >= 50 ? ' disabled' : '') + '>+</button></span></div>' +
        '<div class="seg2"><button type="button" data-p="0" class="' + (!cfg.pub ? 'on' : '') + '">' + V.ic('lock') + tx('Gizli', 'Private') + '</button><button type="button" data-p="1" class="' + (cfg.pub ? 'on' : '') + '">' + V.ic('globe') + tx('Herkese açık', 'Public') + '</button></div>' +
        '<p class="muted" style="margin:0;font-size:14px">' + (cfg.pub ? tx('Odan "Oda ara" listesinde koduyla görünür, herkes katılabilir.', 'Your room appears in the "Find a room" list and anyone can join.') : tx('Yalnız oda kodunu verdiğin kişiler katılabilir.', 'Only people you give the room code to can join.')) + ' ' + tx(cfg.rounds + ' tur yaklaşık ' + Math.round(cfg.rounds * 0.9) + ' dakika sürer.', cfg.rounds + ' rounds take about ' + Math.round(cfg.rounds * 0.9) + ' minutes.') + '</p></div>' +
        '<button class="primary" type="button" data-go>' + tx('Odayı kur', 'Create room') + '</button>' +
        (window.Ads ? '<p class="muted" data-left style="margin:0;text-align:center;font-size:13.5px">' + leftText() + '</p>' : '') + '</div>');
    };
    el.onclick = (e) => {
      const s = e.target.closest('[data-s]');
      if (s) { const [k, d] = s.dataset.s.split(':'); cfg[k] = Math.max(k === 'max' ? 2 : 5, Math.min(k === 'max' ? 5 : 50, cfg[k] + +d)); paint(); return; }
      const p = e.target.closest('[data-p]'); if (p) { cfg.pub = p.dataset.p === '1'; paint(); return; }
      if (e.target.closest('[data-go]')) {
        // Günde 3 oda ücretsiz; sonrası ödüllü reklamla (js/ads.js)
        if (window.Ads && !window.Ads.canCreateRoom()) { window.Ads.askRoom(() => el.querySelector('[data-go]').click()); return; }
        if (LIVE) { liveCreate(cfg, e.target.closest('[data-go]')); return; }
        if (window.Ads) window.Ads.useRoom();
        const r = makeRoom({ max: cfg.max, rounds: cfg.rounds, pub: cfg.pub, host: 'me' });
        r.players.push(fresh(me()));
        enterLobby(r);
      }
    };
    paint();
    // kalan hak sunucudan da sorulur (js/ads.js → syncRooms); değiştiyse yazı yenilenir
    if (LIVE && window.Ads && window.Ads.syncRooms) window.Ads.syncRooms().then((ch) => { const p = el.querySelector('[data-left]'); if (ch && p) p.textContent = leftText(); });
  }

  // ---------- 3) Oda ara: kod yaz ya da listeden seç ----------
  function openFind() {
    if (LIVE) lobbyList = []; else refreshList();
    let q = '';
    const el = V.layer('rmFind', tx('Oda ara', 'Find a room'));
    V.open(el, '<div class="v2stack"><div class="titlerow"><h2>' + tx('Oda ara', 'Find a room') + '</h2><button class="iconbtn" type="button" data-r aria-label="' + tx('Yenile', 'Refresh') + '">↻</button></div>' +
      '<div class="codein"><input id="rmCode" maxlength="6" placeholder="' + tx('Oda kodu', 'Room code') + '" autocomplete="off" autocapitalize="characters" spellcheck="false"><button class="minibtn" type="button" data-code>' + tx('Katıl', 'Join') + '</button></div>' +
      '<p class="sub" style="font-size:14px">' + tx('Arkadaşının verdiği kodu yaz ya da herkese açık bir odaya katıl.', 'Type the code a friend gave you, or join a public room.') + '</p><div id="rmList"></div></div>');
    const paintList = () => {
      const list = visibleRooms().filter((r) => !q || r.code.startsWith(q));
      if (LIVE && loadingList) { $('rmList').innerHTML = '<div class="waitbox"><div class="spin"></div><span>' + tx('Odalar yükleniyor…', 'Loading rooms…') + '</span></div>'; return; }
      $('rmList').innerHTML = list.length ? '<ul class="rlist">' + list.map((r) => '<li><span class="rc">' + r.code + '</span><span class="grow"><small>' + (r.n || r.players.length) + '/' + r.max + ' ' + tx('oyuncu ·', 'players ·') + ' ' + r.rounds + ' ' + tx('tur', 'rounds') + '</small></span><button class="minibtn" type="button" data-j="' + r.code + '">' + tx('Katıl', 'Join') + '</button></li>').join('') + '</ul>'
        : '<p class="empty">' + (q ? tx('Bu kodla herkese açık oda yok. Kod tamamsa "Katıl"a bas.', 'No public room has this code. If the code is complete, tap "Join".') : tx('Şu an açık oda yok. Sen kur!', 'No open rooms right now. Create one!')) + '</p>';
    };
    const inp = $('rmCode');
    inp.addEventListener('input', () => { q = inp.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); inp.value = q; paintList(); });
    el.onclick = (e) => {
      const j = e.target.closest('[data-j]'); if (j) { if (LIVE) liveJoin(j.dataset.j, j); else joinRoom(lobbyList.find((r) => r.code === j.dataset.j)); return; }
      if (e.target.closest('[data-r]')) { if (LIVE) loadList(paintList); else { refreshList(); paintList(); } return; }
      if (e.target.closest('[data-code]')) {
        if (q.length !== 6) { toast(tx('Oda kodu 6 karakter olmalı.', 'A room code has 6 characters.')); return; }
        if (LIVE) { liveJoin(q, e.target.closest('[data-code]')); return; }
        const found = lobbyList.find((r) => r.code === q);
        if (found) { joinRoom(found); return; }
        // test: arkadaşının gizli odası (bot kurar)
        const host = makeBot(new Set());
        if (!host) { toast(tx('Oda bulunamadı.', 'Room not found.')); return; }
        const r = makeRoom({ max: 4, rounds: 10, pub: false, host: host.id });
        r.code = q; r.players.push(fresh(Object.assign(host, { ready: true })));
        joinRoom(r);
      }
    };
    paintList();
    if (LIVE) loadList(paintList);
  }

  function joinRoom(r) {
    if (!r) return;
    fastForward();
    if (hasBlocked(r)) { toast(tx('Bu odada engellediğin biri var, katılamazsın.', 'Someone you blocked is in this room, so you can\'t join.')); return; }
    r.players.push(fresh(Object.assign(me(), { ready: false })));
    lobbyList = lobbyList.filter((x) => x !== r);
    enterLobby(r);
  }

  // ---------- 4) Lobi ----------
  let lobbyEl = null, countdown = 0;
  const myId = () => (R && R.live ? uid() : 'me');
  const isHost = () => !!R && R.host === myId();
  const allReady = () => R.players.every((p) => p.id === R.host || p.ready);
  function enterLobby(r) {
    fastForward();
    clearAll(); speed = 1; countdown = 0;
    R = r; R.state = 'lobby'; R.created = Date.now();
    ['rmCreate', 'rmFind', 'rmEnd'].forEach((id) => { const x = $(id); if (x) { x.onclose = null; V.close(x); } });
    stopAfter();
    lobbyEl = V.layer('rmLobby', tx('Oda', 'Room'));
    lobbyEl._parts = null;
    lobbyEl.onclose = () => { if (R && R.state === 'lobby') leaveRoom(); };
    paintLobby();
    if (R.live) return;
    R.players.filter((p) => p.bot && !p.ready).forEach(botGetsReady);
    later(arrive, 900 + rnd() * 1500);
    if (!isHost()) later(hostBotCheck, 2500);
  }
  function arrive() {
    if (!R || R.state !== 'lobby') return;
    if (R.players.length < R.max && rnd() < 0.8) {
      const b = makeBot(new Set(R.players.map((p) => p.name)));
      if (b) {
        R.players.push(fresh(Object.assign(b, { ready: false })));
        if (rnd() < 0.5) later(() => react(b, pick(['👋', '👋', '🔥', '😊'])), 600 + rnd() * 1500);
        botGetsReady(b);
        paintLobby();
      }
    }
    if (R.players.length < R.max) later(arrive, 1500 + rnd() * 3500);
  }
  function botGetsReady(b) {
    later(() => { if (R && R.state === 'lobby' && R.players.includes(b)) { b.ready = true; paintLobby(); } }, 1200 + rnd() * 3500);
  }
  // bot kurucu: herkes hazırsa başlatır; oda dolmadıysa biraz bekler
  function hostBotCheck() {
    if (!R || R.state !== 'lobby' || isHost() || countdown) return;
    if (R.players.length >= 2 && allReady() && (R.players.length >= R.max || Date.now() - R.created > 15000)) startCountdown(4);
    else later(hostBotCheck, 2000);
  }
  function startCountdown(n) {
    if (!R || countdown) return;
    countdown = n;
    const tick = () => {
      if (!R || R.state !== 'lobby') return;
      if (!allReady() || R.players.length < 2) { countdown = 0; paintLobby(); if (!isHost()) later(hostBotCheck, 1500); return; }
      paintLobby();
      if (countdown <= 0) { startPlay(); return; }
      countdown--; later(tick, 1000);
    };
    tick();
  }
  function kick(id) {
    const p = R.players.find((x) => x.id === id); if (!p) return;
    R.players = R.players.filter((x) => x !== p);
    toast(p.name + ' ' + tx('odadan çıkarıldı.', 'was removed from the room.'));
    paintLobby();
    later(arrive, 3000 + rnd() * 3000);
  }
  const TRASH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>';
  function paintLobby() {
    if (!R || !lobbyEl) return;
    const host = isHost();
    const meP = R.players.find((p) => p.me);
    const slots = [];
    for (let i = 0; i < R.max; i++) {
      const p = R.players[i];
      if (!p) { slots.push(i === R.players.length ? '<li class="invite"><button type="button" data-share>' + V.ic('plus') + tx('Arkadaşını davet et', 'Invite a friend') + '</button></li>' : '<li class="wait">' + tx('Oyuncu bekleniyor…', 'Waiting for a player…') + '</li>'); continue; }
      const st = p.away ? '<small class="no">' + (p.id === R.host ? V.ic('crown') : '') + tx('uygulamadan çıktı, bekleniyor', 'left the app, waiting') + '</small>' : p.id === R.host ? '<small>' + V.ic('crown') + tx('kurucu', 'host') + '</small>' : p.ready ? '<small class="ok">' + tx('✓ hazır', '✓ ready') + '</small>' : '<small class="no">' + tx('hazır değil', 'not ready') + '</small>';
      slots.push('<li data-pid="' + esc(p.id) + '"' + (p.me ? ' data-me' : '') + (p.away ? ' class="away"' : '') + '>' + V.avatar(p.avatar, p.name) + '<span class="grow">' + esc(p.name) + (p.me && p.name !== tx('Sen', 'You') ? tx(' (sen)', ' (you)') : '') + st + '</span>' +
        '<span class="rbub" data-b="' + esc(p.id) + '"></span>' +
        (host && !p.me ? '<button class="kick" type="button" data-kick="' + esc(p.id) + '" aria-label="' + tx(esc(p.name) + ' odadan çıkar', 'Remove ' + esc(p.name)) + '">' + TRASH + '</button>' : '') + '</li>');
    }
    // uygulamadan çıkan oyuncu 10 dk yerinde bekler ama başlatmayı durdurmaz (oyun o olmadan başlar)
    const here = R.players.filter((p) => !p.away);
    const waiting = here.filter((p) => p.id !== R.host && !p.ready).length;
    const canStart = host && here.length >= 2 && !waiting;
    // Yalnız değişen parça çizilir. Hepsi baştan çizilirse fotoğraflar yeniden yüklenir, geri sayımda (saniyede 4 kez) oyuncular titrer.
    const head = '<div class="titlerow"><h2 class="code">' + R.code + '</h2><button class="leave" type="button" data-leave>' + tx('Ayrıl', 'Leave') + '</button></div>' +
      '<div class="lobbymeta"><span>' + (R.pub ? V.ic('globe') + tx('Herkese açık', 'Public') : V.ic('lock') + tx('Gizli', 'Private')) + ' · ' + R.rounds + ' ' + tx('tur ·', 'rounds ·') + ' ' + R.players.length + '/' + R.max + ' ' + tx('oyuncu', 'players') + '</span></div>';
    const foot = countdown ? '<div class="waitbox"><div class="spin"></div><b>' + tx('Oyun <span data-cd></span> sn içinde başlıyor', 'Starting in <span data-cd></span> s') + '</b></div>'
        : host && !canStart ? '<p class="lobbynote" role="status">' + V.ic('clock') + '<span>' +
            (here.length < 2 ? (R.players.length < 2 ? tx('En az 2 oyuncu gerekli', 'At least 2 players needed') : tx('Oyuncuların dönmesi bekleniyor', 'Waiting for players to come back')) : waiting ? tx(waiting + ' kişi daha hazır olmalı', 'Waiting for ' + tx.n(waiting, 'player') + ' to be ready') : '') + '</span></p>'
        : host ? '<button class="primary" type="button" data-start>' + tx('Oyunu başlat (' + here.length + ' kişi)', 'Start (' + here.length + ' players)') + '</button>'
          : '<button class="primary ' + (meP.ready ? 'resume' : '') + '" type="button" data-ready>' + (meP.ready ? tx('✓ Hazırsın · geri al', '✓ You\'re ready · undo') : tx('Hazırım', 'I\'m ready')) + '</button>' +
            '<p class="sub center">' + (R.await ? tx('Kurucunun bekleme odasına gelmesi bekleniyor…', 'Waiting for the host to come to the lobby…') : meP.ready ? tx('Kurucunun başlatması bekleniyor…', 'Waiting for the host to start…') : tx('Hazır olduğunda kurucu oyunu başlatabilir.', 'Once you\'re ready, the host can start the game.')) + '</p>';
    const was = lobbyEl._parts;
    if (!was || was.slots.length !== slots.length || !lobbyEl.querySelector('[data-foot]')) {
      V.open(lobbyEl, '<div class="v2stack"><div class="v2stack" data-head>' + head + '</div><ul class="plist">' + slots.join('') + '</ul>' +
        '<div class="reacts">' + REACTS.map((x) => '<button type="button" data-re="' + x + '">' + x + '</button>').join('') + '</div><div class="v2stack" data-foot>' + foot + '</div></div>');
    } else {
      V.open(lobbyEl);
      if (was.head !== head) lobbyEl.querySelector('[data-head]').innerHTML = head;
      const li = [...lobbyEl.querySelector('.plist').children];
      slots.forEach((x, k) => { if (was.slots[k] !== x) li[k].outerHTML = x; });
      // busy: "Oyunu başlat"a basıldı, cevap bekleniyor
      if (was.foot !== foot) lobbyEl.querySelector('[data-foot]').innerHTML = foot;
    }
    lobbyEl._parts = { head, slots, foot };
    const cd = lobbyEl.querySelector('[data-cd]'); if (cd && cd.textContent !== String(countdown)) cd.textContent = countdown;
    lobbyEl.onclick = (e) => {
      if (e.target.closest('[data-start]')) { if (R.live) liveStart(e.target.closest('[data-start]')); else startCountdown(3); return; }
      if (e.target.closest('[data-leave]')) { V.close(lobbyEl); return; }
      if (e.target.closest('[data-share]')) { shareCode(); return; }
      if (e.target.closest('[data-ready]')) {
        meP.ready = !meP.ready; paintLobby();
        if (R.live) call('ready', { p_code: R.code, p_ready: meP.ready }).catch(netErr); else hostBotCheck();
        return;
      }
      const k = e.target.closest('[data-kick]'); if (k) { if (R.live) liveKick(k.dataset.kick); else kick(k.dataset.kick); return; }
      const re = e.target.closest('[data-re]'); if (re) { sendReact(re.dataset.re); return; }
      const li = e.target.closest('li[data-pid]');
      if (li && !li.hasAttribute('data-me')) { const p = R.players.find((x) => x.id === li.dataset.pid); if (p) V.openProfile({ id: p.id, name: p.name, avatar: p.avatar }); }
    };
  }
  function leaveRoom() {
    clearAll();
    if (R && R.live) { const code = R.code; stopLive(); forget(code); call('leave', { p_code: code }).catch(() => {}); }
    R = null; strip.hidden = true; document.body.classList.remove('inroom');
  }
  // engelleme: kurucuysan oyuncu odadan çıkar; değilsen sen ayrılırsın
  function onBlock(id) {
    if (!R || R.state !== 'lobby' || !R.players.some((p) => p.id === id)) return;
    if (isHost() && R.live) liveKick(id, true);
    else if (isHost()) { R.players = R.players.filter((p) => p.id !== id); paintLobby(); later(arrive, 3000); }
    else { V.close(lobbyEl); toast(tx('Engellediğin oyuncunun odasından ayrıldın.', 'You left the blocked player\'s room.')); }
  }

  // ---------- tepkiler ----------
  function react(p, emoji) {
    if (!p || !R) return;
    const b = document.querySelector('[data-b="' + CSS.escape(p.id) + '"]');
    const chip = strip.querySelector('[data-c="' + CSS.escape(p.id) + '"]');
    for (const host of [b, chip]) {
      if (!host) continue;
      const s = document.createElement('span'); s.className = 'bubble'; s.textContent = emoji;
      if (host === b) { s.style.cssText = 'position:static;transform:none;display:inline-block;animation:bub 1.6s ease both'; host.replaceChildren(s); }
      else { host.appendChild(s); setTimeout(() => s.remove(), 1700); }
    }
  }
  function botReply() {
    if (!R) return;
    const bots = R.players.filter((p) => p.bot && !p.out);
    if (bots.length && rnd() < 0.6) later(() => react(pick(bots), pick(BOT_SAY)), 700 + rnd() * 1600);
  }

  // ---------- 5) Oyun ----------
  const strip = document.createElement('div');
  strip.className = 'roomstrip'; strip.innerHTML = '<div class="lane"></div>'; strip.hidden = true;
  const tw = document.querySelector('#app .timerwrap');
  if (tw) tw.after(strip); else document.body.appendChild(strip);
  strip.addEventListener('click', (e) => { const c = e.target.closest('[data-c]'); if (c && R && !R.players.some((p) => p.me && p.id === c.dataset.c)) sendReact('👏'); });
  // tepki: kendi baloncuğun hemen görünür; gerçek odada diğerlerine sunucudan gider, test odasında botlar karşılık verir
  function sendReact(emoji) {
    if (!R) return;
    react(R.players.find((p) => p.me), emoji);
    if (R.live) call('react', { p_code: R.code, p_emoji: emoji }).catch(() => {}); else botReply();
  }

  function startPlay() {
    clearAll();
    R.state = 'play'; R.startedAt = Date.now();
    R.players.forEach(fresh);
    V.closeAll();
    strip.hidden = false;
    paintStrip();
    const mine = R.players.find((p) => p.me);
    const code = R.code, live = R.live;
    G.startRoom({
      seed: R.seed, rounds: R.rounds, mains: R.mains,
      onWord: (w) => {
        if (live) send('word', { p_code: code, p_round: w.round, p_idx: w.idx, p_word: w.word, p_points: w.points, p_score: w.score });
        if (!R || R.code !== code) return;
        mine.score = w.score; mine.round = w.round; mine.words.push({ r: w.round, i: w.idx, w: live ? w.word : w.shown || w.word, p: w.points, t: w.rarity }); paintStrip(); if (w.rarity >= 9) botWow();
      },
      onEnd: (res) => {
        // biten oyunun ekranı altta kalmasın: üstteki katman (bekleme, sonuç, lobi) hangi yoldan kapanırsa kapansın menü görünür
        G.toMenu();
        if (live && res.score > 0) G.roomWait(code, res.score); // sunucu puanı oda bitince yazar
        if (live) send('done', { p_code: code, p_score: res.score, p_round: res.round, p_out: !!res.eliminated, p_left: !!res.left }).then(() => { if (R && R.code === code) poll(); });
        if (!R || R.code !== code) return;
        mine.score = res.score; mine.nwords = +res.words || 0; mine.list = res.list || null; mine.done = true; mine.out = res.eliminated; mine.left = !!res.left; mine.round = res.round; userDone();
      }
    });
    if (live) { clearTimeout(pollT); pollT = setTimeout(poll, 2500); return; }
    R.players.filter((p) => p.bot).forEach((b) => later(() => botLetter(b), 2200 + rnd() * 2500));
  }
  function botWow() { if (R.live) return; const bots = R.players.filter((p) => p.bot && !p.done); if (bots.length && rnd() < 0.5) later(() => react(pick(bots), pick(['😮', '🔥', '👏'])), 800 + rnd() * 1200); }

  const live = () => R && (R.state === 'play' || R.state === 'wait' || R.state === 'bg');
  function botLetter(b) {
    if (!live() || b.done) return;
    const m = R.mains[b.round];
    if (!m) { b.done = true; checkEnd(); return; }
    const letters = [...m.word];
    const letter = letters[b.idx];
    const limit = C.secondsPerLetter(b.round, letter);
    const think = Math.min(limit * 1.05, (3 + rnd() * 8) * (1.45 - b.skill) * C.letterFactor(letter) + rnd() * 2.5);
    const used = new Set(b.words.filter((x) => x.r === b.round).map((x) => x.w));
    later(() => { if (botStep(b, m, letters, letter, limit, think, used)) later(() => botLetter(b), (b.idx === 0 ? 1600 : 250) / speed); }, (think * 1000) / speed);
  }
  // botun bir harfi: kelime ya da kaçırma. Sürüyorsa true döner.
  function botStep(b, m, letters, letter, limit, think, used) {
    {
      if (!live() || b.done) return false;
      const missChance = 0.015 + (1 - b.skill) * 0.05;
      const w = think >= limit || rnd() < missChance ? null : botWord(letter, m.word, b.skill, used);
      if (!w) {
        b.strikes++; b.streak = 0;
        // canları biten oyuncu odadan ayrılır (sonuncu sayılmaz, puanı kalır)
        if (b.strikes >= C.RULES.maxStrikes) { b.done = true; b.out = true; paintStrip(); checkEnd(); return false; }
      } else {
        const t = C.rarityOf(w);
        const pts = C.scoreWord({ rarity: t, related: C.isRelated(m.word, w), seconds: think, streak: b.streak, gold: b.idx === m.gold });
        b.streak++;
        b.score += pts.total;
        b.words.push({ r: b.round, i: b.idx, w, p: pts.total, t });
      }
      b.idx++;
      if (b.idx >= letters.length) { b.idx = 0; b.round++; if (b.round >= R.rounds) { b.done = true; paintStrip(); checkEnd(); return false; } }
      paintStrip();
      return true;
    }
  }
  // Arka planda süren oda varken yeni odaya girilirse: kalan botlar anında oynatılır, oda biter
  function fastForward() {
    if (!R || R.state !== 'bg') return;
    if (R.live) { stopLive(); R = null; return; } // sonucu sunucu saklar; resume() geçmişe yazar
    clearAll();
    for (let guard = 0; guard < 5000 && R && R.state === 'bg'; guard++) {
      const b = R.players.find((p) => p.bot && !p.done);
      if (!b) break;
      const m = R.mains[b.round];
      if (!m) { b.done = true; continue; }
      const letters = [...m.word], letter = letters[b.idx];
      const limit = C.secondsPerLetter(b.round, letter);
      const think = Math.min(limit * 1.05, (3 + rnd() * 8) * (1.45 - b.skill) * C.letterFactor(letter) + rnd() * 2.5);
      botStep(b, m, letters, letter, limit, think, new Set(b.words.filter((x) => x.r === b.round).map((x) => x.w)));
    }
    if (R && R.state === 'bg') finish();
  }

  // canlı şerit: yalnız oyunda kalanlar (canları bitenler şeritten çıkar)
  function paintStrip() {
    if (!R) return;
    const lane = strip.firstElementChild;
    const ps = ranked().filter((p) => !p.out);
    const W = lane.clientWidth || Math.min(window.innerWidth * 0.92, 460);
    const w = Math.min(104, Math.max(56, Math.floor((W - 5 * (ps.length - 1)) / Math.max(1, ps.length))));
    const x0 = Math.max(0, Math.floor((W - (ps.length * w + 5 * (ps.length - 1))) / 2));
    ps.forEach((p, i) => {
      let c = lane.querySelector('[data-c="' + CSS.escape(p.id) + '"]');
      if (!c) { c = document.createElement('div'); c.dataset.c = p.id; lane.appendChild(c); }
      c.className = 'chip2' + (p.me ? ' me' : '') + (w < 92 ? ' nar' : '');
      c.style.width = w + 'px';
      c.style.transform = 'translateX(' + (x0 + i * (w + 5)) + 'px)';
      const bub = c.querySelector('.bubble');
      c.innerHTML = V.avatar(p.avatar, p.name, 'sm') + '<span><span class="rk">' + p.rank + '.</span> ' + fmt(p.score) + (p.done ? ' ✓' : '') + '</span>';
      if (bub) c.appendChild(bub);
    });
    [...lane.children].forEach((c) => { if (!ps.some((p) => p.id === c.dataset.c)) c.remove(); });
    if (R.state === 'wait') paintWait();
  }
  function ranked() {
    const ps = R.players.slice().sort((a, b) => b.score - a.score || (a.me ? -1 : 1));
    ps.forEach((p) => { p.rank = 1 + ps.filter((q) => q.score > p.score).length; });
    return ps;
  }

  // ---------- 6) Sen bitirdin ya da canların bitti ----------
  let waitEl = null;
  function userDone() {
    if (!R) return;
    const mine = R.players.find((p) => p.me);
    if (!R.live && R.players.every((p) => p.done)) { finish(); return; }
    clearAll();
    if (mine.out || mine.left) {
      // canların bitti ya da odadan ayrıldın: oda arka planda sürer, sonuç bildirimlere düşer
      R.state = 'bg'; speed = 4;
      strip.hidden = true; document.body.classList.remove('inroom');
      G.toMenu();
      toast((mine.out ? tx('Hakların bitti, odadan ayrıldın.', 'You ran out of lives and left the room.') : tx('Odadan ayrıldın.', 'You left the room.')) + ' ' + tx('Oda bitince sonucun bildirimlere gelecek.', 'Your result will arrive in notifications when the room ends.'));
    } else {
      R.state = 'wait'; speed = 6;
      waitEl = V.layer('rmWait', tx('Bekleniyor', 'Waiting'));
      paintWait();
    }
    R.players.filter((p) => p.bot && !p.done).forEach((b) => later(() => botLetter(b), 300));
  }
  function paintWait() {
    if (!waitEl || !R) return;
    const ps = ranked();
    V.open(waitEl, '<div class="v2stack"><h2>' + tx('Bitirdin!', 'You finished!') + '</h2>' +
      '<div class="waitbox"><div class="spin"></div><span>' + tx('Diğer oyuncular bitiriyor…', 'The others are finishing…') + '</span></div>' +
      '<button class="primary" type="button" data-leave>' + tx('Ana menüye git', 'Go to main menu') + '</button><p class="sub center" style="font-size:14px;margin-top:-4px">' + tx('Beklemek zorunda değilsin: oda bitince sonucun bildirim olarak gelir, Harf Odası → Geçmiş oyunlar\'da da durur.', 'You don\'t have to wait: your result arrives as a notification when the room ends, and stays in Letter Room → Past games.') + '</p>' +
      '<ol class="standings">' + ps.map((p) => '<li class="' + (p.me ? 'me' : '') + '"><span>' + p.rank + '.</span>' + V.avatar(p.avatar, p.name, 'sm') + '<span class="grow">' + esc(p.name) +
        '<small>' + (p.out ? tx('ayrıldı', 'left') : p.done ? tx('bitirdi', 'finished') : tx('tur ', 'round ') + Math.min(R.rounds, p.round + 1) + '/' + R.rounds) + '</small></span><b>' + fmt(p.score) + '</b></li>').join('') + '</ol>' +
      '<div class="reacts">' + REACTS.map((x) => '<button type="button" data-re="' + x + '">' + x + '</button>').join('') + '</div></div>');
    waitEl.onclick = (e) => {
      if (e.target.closest('[data-leave]')) { goBackground(); return; }
      const re = e.target.closest('[data-re]'); if (re) { toast(re.dataset.re + ' ' + tx('gönderildi', 'sent')); if (R && R.live) call('react', { p_code: R.code, p_emoji: re.dataset.re }).catch(() => {}); else botReply(); }
    };
    waitEl.onclose = () => { if (R && R.state === 'wait') goBackground(true); };
  }
  // bekleme ekranından çık: oda arka planda biter, sonuç bildirime düşer
  function goBackground(closed) {
    if (!R) return;
    R.state = 'bg'; speed = 4;
    const w = waitEl; waitEl = null;
    if (w && !closed) { w.onclose = null; V.close(w); }
    G.toMenu();
    toast(tx('Oda bitince sonucun bildirimlere gelecek.', 'Your result will arrive in notifications when the room ends.'));
  }
  function checkEnd() {
    if (!R) return;
    if (R.players.every((p) => p.done)) { finish(); return; }
    if (R.state === 'wait') paintWait();
  }

  // ---------- 7) Sonuç ----------
  /** Osman'ın kuralı: 2 kişi → [gümüş] · 3 kişi → [gümüş, bronz] · 4-5 kişi → [altın, gümüş, bronz]. Sonuncu almaz. */
  function medalsFor(n) { const all = ['gold', 'silver', 'bronze']; const from = n >= 4 ? 0 : 1; return all.slice(from, from + Math.min(3, n - 1)); }
  const MNAME = { gold: tx('Altın', 'Gold'), silver: tx('Gümüş', 'Silver'), bronze: tx('Bronz', 'Bronze') };
  function finish() {
    if (!R || R.state === 'end') return;
    clearAll();
    const bg = R.state === 'bg';
    R.state = 'end';
    strip.hidden = true;
    if (waitEl) { V.close(waitEl); waitEl = null; }
    const ps = ranked();
    const n = ps.length;
    const medals = medalsFor(n);
    const day = C.dayKey(), sig = ps.map((p) => p.id).sort().join('|');
    const lim = G.store.get('harfuzyon.roomPairs', {});
    if (lim.day !== day) { lim.day = day; lim.c = {}; }
    lim.c[sig] = (lim.c[sig] || 0) + 1;
    G.store.set('harfuzyon.roomPairs', lim);
    const farm = lim.c[sig] > 3;
    ps.forEach((p) => { p.medal = !farm && p.score > 0 ? medals[p.rank - 1] || null : null; });
    const mine = ps.find((p) => p.me);
    if (mine.medal) M.addBadge(mine.medal);
    // oda puanı toplam puana girer (sunucuda 'room': rekor ve 24 saat sıralamasına karışmaz)
    if (G.O && G.O.user() && mine.score > 0) G.O.submit(mine.score, 'room', null, Math.max(1, mine.nwords || 0), mine.list);
    G.ev('room_end', { code: R.code, n, rounds: R.rounds, rank: mine.rank, score: mine.score, medal: mine.medal || '', out: mine.out, bots: true });
    const entry = saveHistory(R, ps, medals, farm);
    V.Notifs.add(mine.medal
      ? { icon: MEDALS[mine.medal], title: MNAME[mine.medal] + ' ' + tx('Füzyon rozeti kazandın!', 'Fusion badge won!'), text: tx(R.code + ' odasında ' + mine.rank + '. oldun · ' + fmt(mine.score) + ' puan' + (mine.out ? ' (canların bitmişti, puanın yetti)' : ''), 'You finished ' + nth(mine.rank) + ' in room ' + R.code + ' · ' + tx.n(mine.score, 'point') + (mine.out ? ' (you were out of lives, but your score was enough)' : '')), room: entry.id }
      : { icon: '🏁', title: tx(R.code + ' odası bitti', 'Room ' + R.code + ' is over'), text: tx(n + ' kişi içinde ' + mine.rank + '. oldun · ' + fmt(mine.score) + ' puan', 'You finished ' + nth(mine.rank) + ' of ' + n + ' · ' + tx.n(mine.score, 'point')), room: entry.id });
    R = null;
    if (bg) { toast((mine.medal ? tx(MNAME[mine.medal] + ' rozet kazandın!', MNAME[mine.medal] + ' badge won!') + ' ' : tx(entry.code + ' odası bitti. ', 'Room ' + entry.code + ' is over. ')) + tx('Sonuç bildirimlerde.', 'The result is in notifications.')); return; }
    showResult(entry, true);
    later(() => { const bots = ps.filter((p) => p.bot && !p.out); if (bots.length) react(pick(bots), 'GG'); }, 1500);
  }

  // ---------- 8) Geçmiş: her oda kaydedilir; liste 10'ar 10'ar yüklenir ----------
  const H_KEY = 'harfuzyon.roomHistory';
  const H_MAX = 200, H_WORDS = 20; // son 20 odada "kim ne yazdı" da saklanır
  const history = () => G.store.get(H_KEY, []);
  function saveHistory(room, ps, medals, farm, id) {
    const e = {
      id: id || room.code + '-' + Date.now().toString(36), t: Date.now(), code: room.code, rounds: room.rounds, n: ps.length, medals, farm,
      mains: room.mains.map((m) => m.word),
      ps: ps.map((p) => ({ id: p.id, name: p.name, me: !!p.me, bot: !!p.bot, score: p.score, rank: p.rank, medal: p.medal || null, out: !!p.out,
        w: p.words.map((x) => [x.r, x.i, x.w, x.p]) }))
    };
    const h = [e, ...history()].slice(0, H_MAX);
    h.forEach((x, k) => { if (k >= H_WORDS) x.ps.forEach((p) => { delete p.w; }); });
    try { G.store.set(H_KEY, h); } catch (err) { h.forEach((x) => x.ps.forEach((p) => { delete p.w; })); G.store.set(H_KEY, h); }
    return e;
  }
  const avOf = (p) => (p.me ? G.myAvatar(G.Account.get()) || '' : p.avatar || '');
  const whenOf = (t) => new Date(t).toLocaleString(window.Dil.loc, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  function openHistory() {
    const all = history();
    let shown = 0;
    const el = V.layer('rmHist', tx('Geçmiş oyunlar', 'Past games'));
    V.open(el, '<div class="v2stack"><h2>' + tx('Geçmiş oyunlar', 'Past games') + '</h2>' +
      (all.length ? '<p class="sub">' + tx(all.length + ' oda · en yenisi üstte. Ayrıntı için odaya dokun.', tx.n(all.length, 'room') + ' · newest first. Tap a room for details.') + '</p><ul class="hlist" id="hList"></ul><button class="secondary" type="button" id="hMore">' + tx('Daha fazla göster', 'Show more') + '</button>'
        : V.emptyBox('clock', tx('Henüz bitmiş bir Harf Odası oyunun yok. Oynadığın her oda buraya düşer.', 'You haven\'t finished a Letter Room game yet. Every room you play shows up here.'), tx('Oda kur', 'Create room'))) + '</div>');
    const list = $('hList'), more = $('hMore');
    const page = () => {
      const part = all.slice(shown, shown + 10);
      list.insertAdjacentHTML('beforeend', part.map((e) => {
        const m = e.ps.find((p) => p.me) || {};
        return '<li data-h="' + esc(e.id) + '"><span class="hmed">' + (m.medal ? V.coin(m.medal) : V.ic('flag')) + '</span><span class="grow"><b>' + esc(e.code) + '</b>' +
          '<small>' + whenOf(e.t) + ' · ' + e.n + ' ' + tx('kişi ·', 'players ·') + ' ' + e.rounds + ' ' + tx('tur', 'rounds') + '</small></span><span class="hsc"><b>' + fmt(m.score || 0) + '</b><small>' + tx(m.rank + '. oldun', 'finished ' + nth(m.rank)) + '</small></span></li>';
      }).join(''));
      shown += part.length;
      if (more) more.hidden = shown >= all.length;
    };
    if (list) {
      page();
      more.addEventListener('click', page);
      // sona yaklaşınca kendiliğinden 10 tane daha
      el.addEventListener('scroll', () => { if (shown < all.length && el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 60) page(); }, { passive: true });
    }
    el.onclick = (ev) => { if (ev.target.closest('[data-empty]')) { V.close(el); if (LIVE && !uid()) openHome(); else openCreate(); return; } const li = ev.target.closest('[data-h]'); if (li) openHistoryItem(li.dataset.h); };
  }
  // opts.home: bildirimden açıldıysa Geri doğrudan Füzyonla ekranına döner
  function openHistoryItem(id, opts) {
    const e = history().find((x) => x.id === id);
    if (!e && LIVE && uid() && /^[A-Z0-9]{6}$/.test(id)) {
      // uygulama kapalıyken biten oda: sonucu sunucudan al
      call('state', { p_code: id, p_since: 0 }).then((s) => {
        if (s && s.room && s.room.state === 'end') { recordLive(s); openHistoryItem(id, opts); } else toast(tx('Bu oda kaydı bulunamadı.', 'This room record was not found.'));
      }).catch(() => toast(tx('Oda sonucu yüklenemedi. İnternetini kontrol et.', 'The room result could not be loaded. Check your internet connection.')));
      return;
    }
    if (!e) { toast(tx('Bu oda kaydı bulunamadı.', 'This room record was not found.')); return; }
    showResult(e, false);
    if (opts && opts.home) { const el = document.getElementById('rmHistItem'); if (el) el.onclose = () => { V.closeAll(); G.toMenu(); }; }
  }
  function showResult(e, live) {
    const ps = e.ps.map((p) => Object.assign({}, p, { avatar: avOf(p) }));
    const mine = ps.find((p) => p.me) || {};
    const top = [ps[1], ps[0], ps[2]];
    if (live && mine.rank === 1 && mine.score && ps.length > 1 && window.Services && window.Services.noteMood) window.Services.noteMood(true);   // 2.0.4: puanlama sorusu
    const podium = '<div class="podium">' + top.map((p, i) => p ? '<div class="p p' + [2, 1, 3][i] + '">' + V.avatar(p.avatar, p.name) + '<span>' + esc(p.name) + '</span><span class="sc">' + fmt(p.score) + '</span><div class="stand r' + p.rank + '">' + p.rank + '</div></div>' : '<div></div>').join('') + '</div>';
    const head = !mine.score ? tx('Oda bitti', 'Room over') : mine.rank === 1 ? tx('Birincisin!', 'You came first!') : tx(mine.rank + '. oldun', 'You finished ' + nth(mine.rank));
    const el = V.layer(live ? 'rmEnd' : 'rmHistItem', live ? tx('Oda sonucu', 'Room result') : e.code);
    if (live) el.onclose = () => { leaveAfter(); G.toMenu(); };
    V.open(el, '<div class="v2stack"><h2>' + head + '</h2>' +
      '<p class="sub">' + esc(e.code) + ' · ' + whenOf(e.t) + ' · ' + e.n + ' ' + tx('kişi ·', 'players ·') + ' ' + e.rounds + ' ' + tx('tur', 'rounds') + (e.farm ? '<br><b>' + tx('Aynı kişilerle o gün 3 odadan fazla oynandığı için rozet verilmedi.', 'No badges, because more than 3 rooms were played with the same people that day.') + '</b>' : '') + '</p>' +
      // 2.0.4: sıra ile rozet ayrı. 2-3 kişilik odada birinci gümüş alır; kürsüde "2" yazan madalya kafa karıştırıyordu.
      (mine.medal ? '<div class="badgewon">' + V.coin(mine.medal) + '<span><b>' + tx(MNAME[mine.medal] + ' rozet kazandın', MNAME[mine.medal] + ' badge won') + '</b>' + (mine.rank === 1 && mine.medal !== 'gold' ? '<small>' + tx('Altın rozet için odada en az 4 kişi olmalı.', 'Gold badges need at least 4 players in the room.') + '</small>' : '') + '</span></div>' : '') +
      podium +
      '<ol class="standings">' + ps.map((p) => '<li class="' + (p.me ? 'me' : '') + '"><span>' + p.rank + '.</span>' + V.avatar(p.avatar, p.name, 'sm') + '<span class="grow">' + esc(p.name) + (p.me && p.name !== tx('Sen', 'You') ? tx(' (sen)', ' (you)') : '') +
        (p.medal || p.out ? '<small>' + [p.medal ? tx(MNAME[p.medal] + ' rozet', MNAME[p.medal] + ' badge') : '', p.out ? tx('canları bitti', 'out of lives') : ''].filter(Boolean).join(' · ') + '</small>' : '') + '</span><b>' + fmt(p.score) + '</b></li>').join('') + '</ol>' +
      (live ? '<p class="testnote">' + tx('+' + fmt(mine.score) + ' puan toplam puanına eklendi.', tx.n(mine.score, 'point') + ' added to your total.') + '</p>' +
        '<div class="reacts">' + REACTS.map((x) => '<button type="button" data-re="' + x + '">' + x + '</button>').join('') + '</div>' +
        '<div class="v2btnrow"><button class="primary" type="button" data-again>' + tx('Tekrar oyna', 'Play again') + '</button><button class="secondary" type="button" data-menu>' + tx('Ana menü', 'Main menu') + '</button></div>' +
        (LIVE ? '<p class="sub center" data-after style="font-size:14px" aria-live="polite">' + tx('Tekrar oyna\'ya basanlar aynı bekleme odasında buluşur.', 'Everyone who taps Play again meets in the same lobby.') + '</p>' : '') : '') +
      '<h3>' + tx('Kim ne yazdı?', 'Who typed what?') + '</h3><div class="cmp">' + compare(ps, e) + '</div></div>');
    el.onclick = (ev) => {
      const ag = ev.target.closest('[data-again]'); if (ag) { again(e, ag); return; }
      if (ev.target.closest('[data-menu]')) { V.close(el); return; }
      const re = ev.target.closest('[data-re]'); if (re) { toast(re.dataset.re + ' ' + tx('gönderildi', 'sent')); }
    };
    if (live && LIVE) watchAfter(e.code);
  }
  // Sonuç ekranı açıkken sunucuya "buradayım" der; kim bekleme odasında, kurucu gitti mi gösterir.
  let after = null; // { code, host, t }
  function stopAfter() { if (after) clearTimeout(after.t); after = null; }
  function leaveAfter() { if (!after) return; const code = after.code; stopAfter(); call('after', { p_code: code, p_leave: true }).catch(() => {}); }
  function watchAfter(code) {
    stopAfter();
    const a = after = { code, host: null, t: null };
    const tick = async () => {
      let s = null;
      try { s = await call('after', { p_code: code }); } catch (e) { /* bir sonrakinde */ }
      if (after !== a) return;
      if (s) { a.host = s.host; paintAfter(s); }
      a.t = setTimeout(tick, 3000);
    };
    tick();
  }
  function paintAfter(s) {
    const el = $('rmEnd'); if (!el) return;
    const b = el.querySelector('[data-again]'), t = el.querySelector('[data-after]');
    if (!b || !t) return;
    if (!b.classList.contains('busy')) b.disabled = !s.open;
    t.textContent = s.next === 'play' ? tx('Yeni oyun sensiz başladı.', 'The new game started without you.')
      : !s.open ? tx('Kurucu ana menüye döndü, bu odayla tekrar oynanamaz.', 'The host went back to the main menu, so this room can\'t play again.')
      : s.n ? tx(s.n + ' kişi bekleme odasında seni bekliyor.', tx.n(s.n, 'player') + ' waiting for you in the lobby.')
      : s.host ? tx('Kurucu sensin: ana menüye dönersen diğerleri bu odayla tekrar oynayamaz.', 'You are the host: if you go back to the main menu, the others can\'t play again in this room.')
      : tx('Tekrar oyna\'ya basanlar aynı bekleme odasında buluşur.', 'Everyone who taps Play again meets in the same lobby.');
  }
  function compare(ps, e) {
    if (!ps.some((p) => p.w)) return '<p class="empty">' + tx('Bu eski odanın kelimeleri saklanmadı (yalnız son ' + H_WORDS + ' odanın kelimeleri tutulur).', 'The words of this older room were not kept (only the last ' + H_WORDS + ' rooms keep them).') + '</p>';
    const played = Math.max(...ps.map((p) => Math.max(-1, ...(p.w || []).map((w) => w[0])))) + 1;
    const out = [];
    for (let r = 0; r < Math.min(played, e.rounds); r++) {
      const main = e.mains[r]; const letters = [...main];
      const rows = letters.map((l, i) => {
        const cells = ps.map((p) => (p.w || []).find((w) => w[0] === r && w[1] === i));
        const best = Math.max(0, ...cells.map((c) => (c ? c[3] : 0)));
        return '<tr><td class="l">' + esc(C.upper(l)) + '</td>' + cells.map((c) => c ? '<td class="' + (c[3] === best ? 'star' : '') + '">' + esc(c[2]) + ' <small>' + c[3] + '</small></td>' : '<td class="none">—</td>').join('') + '</tr>';
      }).join('');
      out.push('<details class="rw"' + (r === 0 ? ' open' : '') + '><summary class="mw">' + tx((r + 1) + '. tur', 'Round ' + (r + 1)) + ' · ' + esc(C.upper(main)) + '</summary><table><tr><th></th>' + ps.map((p) => '<th>' + esc(p.me ? tx('Sen', 'You') : p.name) + '</th>').join('') + '</tr>' + rows + '</table></details>');
    }
    return out.join('') || '<p class="empty">' + tx('Kelime yok.', 'No words.') + '</p>';
  }
  function again(e, btn) {
    if (LIVE) { liveAgain(e, btn); return; }
    const r = makeRoom({ max: Math.max(2, e.n), rounds: e.rounds, pub: false, host: 'me' });
    r.players.push(fresh(me()));
    e.ps.forEach((p) => {
      if (p.me || blocked(p.id) || rnd() > 0.85) return;
      r.players.push(fresh({ id: p.id, name: p.name, avatar: '', bot: p.bot, skill: 0.25 + rnd() * 0.7, ready: false }));
    });
    const el = $('rmEnd'); if (el) { el.onclose = null; V.close(el); }
    enterLobby(r);
  }

  // ---------- 9) Gerçek oda: sunucuyla konuşma (supabase/v2-odalar.sql) ----------
  const O = G.O;
  const LIVE = !!(O && O.enabled && O.room);
  const P_KEY = 'harfuzyon.liveRooms';   // sonucu henüz geçmişe yazılmamış odalar (uygulama kapanırsa açılışta tamamlanır)
  const D_KEY = 'harfuzyon.liveDone';    // geçmişe yazılmış oda kodları (iki kez yazılmasın)
  const uid = () => (O && O.user() ? O.user().id : null);
  const call = (fn, args) => O.room(fn, args);
  const ERR = {
    yok: tx('Bu kodla açık oda bulunamadı.', 'No open room with this code.'), dolu: tx('Oda dolu.', 'The room is full.'), basladi: tx('Bu odada oyun başladı.', 'The game in this room has started.'), atildi: tx('Bu odadan çıkarıldın, tekrar giremezsin.', 'You were removed from this room and can\'t rejoin.'),
    az: tx('En az 2 oyuncu gerekli.', 'At least 2 players are needed.'), hazir: tx('Herkes hazır olmadan başlatılamaz.', 'It can\'t start until everyone is ready.')
  };
  const ERR_AGAIN = {
    kurucu: tx('Kurucu ana menüye döndü, bu odayla tekrar oynanamaz.', 'The host went back to the main menu, so this room can\'t play again.'), basladi: tx('Yeni oyun sensiz başladı.', 'The new game started without you.'), dolu: tx('Oda dolu.', 'The room is full.'),
    atildi: tx('Bu odadan çıkarıldın, tekrar giremezsin.', 'You were removed from this room and can\'t rejoin.'), yok: tx('Bu oda artık açık değil. Yeni bir oda kurabilirsin.', 'This room is no longer open. You can create a new one.'),
    dil: tx('Bu oda İngilizce oynanıyor.', 'This room is played in Turkish.')
  };
  const GONE = { host: tx('Kurucu ana menüye döndü, bekleme odası kapandı.', 'The host went back to the main menu and the lobby closed.'), kicked: tx('Kurucu seni odadan çıkardı.', 'The host removed you from the room.'), closed: tx('Oda kapandı.', 'The room closed.'), dropped: tx('Uzun süre dönmediğin için odadan çıktın.', 'You were away too long and left the room.') };
  function netErr(e) {
    const m = (e && e.message) || '';
    toast(/signin/.test(m) ? tx('Oturumun sona erdi, tekrar giriş yap.', 'Your session has ended. Please sign in again.') : /oda siniri/.test(m) ? tx('Bugün çok oda kurdun, yarın tekrar dene.', 'You created a lot of rooms today. Try again tomorrow.')
      : /kisitli/.test(m) ? tx('Hesabın kısıtlandı.', 'Your account has been restricted.') : tx('Bağlantı kurulamadı. İnternetini kontrol et.', 'Could not connect. Check your internet connection.'));
  }
  const busy = (btn, on) => { if (btn) { btn.disabled = on; btn.classList.toggle('busy', on); } };
  let pollT = null, cdT = null, since = 0, skew = 0, queue = Promise.resolve(), loadingList = false;
  const stopLive = () => { clearTimeout(pollT); pollT = null; clearTimeout(cdT); cdT = null; };
  const pending = () => G.store.get(P_KEY, []);
  function remember(code) { G.store.set(P_KEY, [{ code, t: Date.now() }, ...pending().filter((x) => x.code !== code)].slice(0, 10)); }
  function forget(code) { G.roomWait(code, 0); G.store.set(P_KEY, pending().filter((x) => x.code !== code)); }

  // kelime ve "bitirdim" sırayla gider; bağlantı koparsa birkaç kez yeniden denenir
  function send(fn, args) {
    queue = queue.then(async () => {
      for (let i = 0; i < 5; i++) {
        try { return await call(fn, args); } catch (e) {
          if (/signin|kisitli/.test(e.message)) return null;
          await new Promise((r) => setTimeout(r, 700 * (i + 1)));
        }
      }
      return null;
    });
    return queue;
  }

  // sunucu durumunu R'ye işle. Oyun sürerken kendi puanın cihazdakidir (sunucudan daha yeni).
  function merge(s) {
    const r = s.room;
    Object.assign(R, { code: r.code, host: r.host, pub: r.pub, max: r.max, rounds: r.rounds, seed: r.seed, mains: r.mains, sstate: r.state, start: r.start, farm: r.farm, await: !!r.await });
    const me = uid(), acc = G.Account.get();
    R.players = s.players.map((p) => {
      const old = R.players.find((x) => x.id === p.id);
      const q = old || { words: [] };
      const mine = p.id === me;
      Object.assign(q, { id: p.id, me: mine, bot: false, name: mine ? (acc && acc.name) || p.name : p.name,
        avatar: mine ? G.myAvatar(acc) || '' : p.avatar ? O.avatarUrl(p.avatar) : '', ready: p.id === r.host || p.ready, medal: p.medal, srank: p.rank, away: !mine && !!p.away });
      if (!mine || R.state === 'lobby' || !old) Object.assign(q, { score: p.score, round: p.round, idx: p.idx, done: p.done, out: p.out, left: p.left });
      return q;
    });
  }
  async function poll() {
    clearTimeout(pollT); pollT = null;
    if (!R || !R.live) return;
    const code = R.code;
    let s = null;
    try { s = await call('state', { p_code: code, p_since: since }); } catch (e) { /* bir sonrakinde */ }
    if (!R || !R.live || R.code !== code) return;
    if (s) apply(s);
    if (R && R.live && R.code === code && !pollT) pollT = setTimeout(poll, R.state === 'lobby' ? 1500 : R.state === 'play' ? 2500 : 4000);
  }
  function apply(s) {
    skew = s.now - Date.now();
    if (s.gone) { gone(s.gone); return; }
    since = Math.max(since, s.last || 0);
    merge(s);
    const events = () => (s.events || []).forEach((e) => { const p = R && R.players.find((x) => x.id === e.user); if (p && !blocked(p.id)) react(p, e.emoji); });
    // süre dolup oda bittiyse ve sen hâlâ oynuyorsan: sonuç oyunun bitince gelir
    if (R.sstate === 'end') { if (R.state !== 'play') finishLive(s); return; }
    if (R.sstate === 'closed') { gone(R.await ? 'host' : 'closed'); return; }
    if (R.state === 'lobby') {
      // engellediğin biri odaya girdiyse: kurucuysan çıkar, değilsen sen ayrıl
      const bad = R.players.find((p) => !p.me && blocked(p.id));
      if (bad && isHost()) liveKick(bad.id, true);
      else if (bad) { V.close(lobbyEl); toast(tx('Engellediğin bir oyuncu odaya girdi, odadan ayrıldın.', 'A player you blocked joined, so you left the room.')); return; }
      // lobi yalnız değişince çizilir (yoksa ekrandaki tepki baloncukları silinir)
      const sig = JSON.stringify([R.host, R.await, R.max, R.players.map((p) => [p.id, p.ready, p.name, p.avatar, p.away])]);
      if (R.sstate === 'play') liveCountdown(); else if (sig !== R.sig) paintLobby();
      R.sig = sig;
      events();
      return;
    }
    if (R.state === 'play' || R.state === 'wait') paintStrip();
    events();
  }
  function gone(why) {
    const was = R && R.state;
    if (R) forget(R.code);
    stopLive();
    if (was === 'lobby' && lobbyEl) { lobbyEl.onclose = null; V.close(lobbyEl); }
    R = null; strip.hidden = true;
    toast(GONE[why] || GONE.closed);
  }
  // kurucu başlattı: herkeste aynı anda (sunucu saatine göre) geri sayım
  function liveCountdown() {
    clearTimeout(cdT); cdT = null;
    if (!R || R.state !== 'lobby') return;
    const left = R.start - (Date.now() + skew);
    if (left <= 150) { countdown = 0; startPlay(); return; }
    countdown = Math.ceil(left / 1000);
    paintLobby();
    cdT = setTimeout(liveCountdown, Math.min(250, left));
  }
  async function liveEnter(code) {
    const s = await call('state', { p_code: code, p_since: 0 });
    if (s.gone) { toast(GONE[s.gone]); return; }
    if (s.room.state !== 'lobby') { toast(ERR.basladi); call('leave', { p_code: code }).catch(() => {}); return; }
    skew = s.now - Date.now();
    if (R && R.live) stopLive();
    fastForward();
    since = s.last || 0;
    remember(code);
    const r = { live: true, players: [], state: 'lobby' };
    R = r; merge(s);
    enterLobby(r);
    pollT = setTimeout(poll, 1200);
  }
  async function liveCreate(cfg, btn) {
    busy(btn, true);
    try {
      const r = makeRoom({ max: cfg.max, rounds: cfg.rounds, pub: cfg.pub, host: 'me' });
      const code = await call('create', { p_public: !!cfg.pub, p_max: cfg.max, p_rounds: cfg.rounds, p_seed: r.seed, p_mains: r.mains });
      if (window.Ads) window.Ads.useRoom();
      await liveEnter(code);
      G.ev('room_create', { code, n: cfg.max, rounds: cfg.rounds, pub: !!cfg.pub });
    } catch (e) { netErr(e); } finally { busy(btn, false); }
  }
  // Tekrar oyna: biten odadaki herkes aynı yeni odanın bekleme odasında buluşur (room_again). Oda hakkı yalnız kurucudan düşer.
  async function liveAgain(e, btn) {
    if (btn && btn.disabled) return;
    busy(btn, true);
    try {
      let host = after && after.host;
      if (host == null) host = (await call('after', { p_code: e.code })).host;
      if (host && window.Ads && !window.Ads.canCreateRoom()) { window.Ads.askRoom(() => { busy(btn, false); liveAgain(e, btn); }); return; }
      const r = makeRoom({ max: Math.max(2, e.n), rounds: e.rounds, pub: false, host: 'me' });
      const j = await call('again', { p_code: e.code, p_seed: r.seed, p_mains: r.mains });
      if (!j || j.error) { toast(ERR_AGAIN[j && j.error] || ERR_AGAIN.yok); return; }
      if (host && window.Ads) window.Ads.useRoom();
      await liveEnter(j.code);
      G.ev('room_again', { code: j.code, host: !!host });
    } catch (x) { netErr(x); } finally { busy(btn, false); }
  }
  async function liveJoin(code, btn) {
    busy(btn, true);
    try {
      const j = await call('join', { p_code: code });
      if (j && j.error === 'dil') toast(tx('Bu oda İngilizce oynanıyor, giremezsin.', 'This room is played in Turkish, so you can\'t join it.'));
      else if (j && j.error) toast(ERR[j.error] || ERR.yok);
      else await liveEnter(j.code);
    } catch (e) { netErr(e); } finally { busy(btn, false); }
  }
  async function loadList(paint) {
    loadingList = true; paint();
    try {
      const l = await call('list', {});
      lobbyList = (l || []).map((r) => ({ code: r.code, max: r.max, rounds: r.rounds, n: r.n, players: (r.ids || []).map((id) => ({ id })) }));
    } catch (e) { lobbyList = []; netErr(e); }
    loadingList = false;
    if ($('rmList')) paint();
  }
  async function liveQuick(btn) {
    busy(btn, true);
    try {
      const l = await call('list', {});
      const ok = (l || []).filter((r) => !(r.ids || []).some((id) => blocked(id)));
      if (!ok.length) { toast(tx('Şu an açık oda yok. Bir oda kur, kodunu arkadaşlarına gönder!', 'No open rooms right now. Create one and send the code to your friends!')); return; }
      const j = await call('join', { p_code: pick(ok).code });
      if (j && j.error) toast(tx('Oda doldu, bir daha dene.', 'The room filled up, try again.')); else await liveEnter(j.code);
    } catch (e) { netErr(e); } finally { busy(btn, false); }
  }
  async function liveStart(btn) {
    busy(btn, true);
    try {
      const j = await call('start', { p_code: R.code });
      if (j && j.error) { toast(ERR[j.error] || tx('Başlatılamadı.', 'Could not start.')); return; }
      R.sstate = 'play'; R.start = j.start;
      liveCountdown();
      poll();
    } catch (e) { netErr(e); } finally { busy(btn, false); }
  }
  function liveKick(id, quiet) {
    const p = R.players.find((x) => x.id === id);
    R.players = R.players.filter((x) => x.id !== id);
    paintLobby();
    if (p && !quiet) toast(p.name + ' ' + tx('odadan çıkarıldı.', 'was removed from the room.'));
    call('kick', { p_code: R.code, p_user: id }).catch(netErr);
  }
  function shareCode() {
    if (window.Paylas) window.Paylas.room({ code: R.code, rounds: R.rounds, max: R.max });
  }

  // oda bitti: geçmişe yaz, rozeti işle, 🔔. Hem canlı bitişte hem sonradan (resume) kullanılır.
  function recordLive(s) {
    const code = s.room.code;
    const done = G.store.get(D_KEY, []);
    forget(code);
    if (done.includes(code)) return null;
    G.store.set(D_KEY, [code, ...done].slice(0, 100));
    const me = uid(), acc = G.Account.get();
    const words = s.words || [];
    const ps = s.players.map((p) => ({
      id: p.id, me: p.id === me, bot: false, name: p.id === me ? (acc && acc.name) || p.name : p.name, avatar: p.avatar ? O.avatarUrl(p.avatar) : '',
      score: p.score, rank: p.rank || 1, medal: p.medal || null, out: !!p.out,
      words: words.filter((w) => w[0] === p.id).map((w) => ({ r: w[1], i: w[2], w: w[3], p: w[4] }))
    })).sort((a, b) => a.rank - b.rank || (a.me ? -1 : b.me ? 1 : 0));
    const mine = ps.find((p) => p.me);
    if (!mine) return null;
    const n = ps.length;
    if (mine.medal) { M.addBadge(mine.medal); if (window.Coin) window.Coin.badge(mine.medal); }
    const room = { code, rounds: s.room.rounds, mains: s.room.mains };
    const entry = saveHistory(room, ps, medalsFor(n), !!s.room.farm, code);
    G.ev('room_end', { code, n, rounds: s.room.rounds, rank: mine.rank, score: mine.score, medal: mine.medal || '', out: mine.out, bots: false });
    V.Notifs.add(mine.medal
      ? { icon: MEDALS[mine.medal], title: MNAME[mine.medal] + ' ' + tx('Füzyon rozeti kazandın!', 'Fusion badge won!'), text: tx(code + ' odasında ' + mine.rank + '. oldun · ' + fmt(mine.score) + ' puan' + (mine.out ? ' (canların bitmişti, puanın yetti)' : ''), 'You finished ' + nth(mine.rank) + ' in room ' + code + ' · ' + tx.n(mine.score, 'point') + (mine.out ? ' (you were out of lives, but your score was enough)' : '')), room: code }
      : { icon: '🏁', title: tx(code + ' odası bitti', 'Room ' + code + ' is over'), text: tx(n + ' kişi içinde ' + mine.rank + '. oldun · ' + fmt(mine.score) + ' puan', 'You finished ' + nth(mine.rank) + ' of ' + n + ' · ' + tx.n(mine.score, 'point')), room: code });
    return { entry, mine, ps };
  }
  function finishLive(s) {
    if (!R || R.state === 'end') return;
    stopLive(); clearAll();
    const bg = R.state === 'bg', inLobby = R.state === 'lobby';
    R.state = 'end';
    strip.hidden = true;
    if (waitEl) { waitEl.onclose = null; V.close(waitEl); waitEl = null; }
    if (inLobby && lobbyEl) { lobbyEl.onclose = null; V.close(lobbyEl); }
    const rec = recordLive(s);
    R = null;
    if (!rec) return;
    if (bg || inLobby) { toast((rec.mine.medal ? tx(MNAME[rec.mine.medal] + ' rozet kazandın!', MNAME[rec.mine.medal] + ' badge won!') + ' ' : tx(rec.entry.code + ' odası bitti. ', 'Room ' + rec.entry.code + ' is over. ')) + tx('Sonuç bildirimlerde.', 'The result is in notifications.')); return; }
    showResult(rec.entry, true);
  }
  // uygulama kapanırken süren odalar: bittiyse geçmişe yaz; bekleme odasıysa (sunucu 10 dk yer tutar) geri dön;
  // oyun ortasında kapandıysa odadan ayrıl (diğerleri beklemesin)
  let resuming = false;
  async function resume() {
    if (resuming || !uid()) return;
    resuming = true;
    try {
      for (const x of pending()) {
        if (R && R.code === x.code) continue;
        if (Date.now() - x.t > 3 * 864e5) { forget(x.code); continue; }
        let s;
        try { s = await call('state', { p_code: x.code, p_since: 0 }); } catch (e) { continue; }
        if (!s || s.gone) { forget(x.code); continue; }
        if (s.room.state === 'end') recordLive(s);
        else if (s.room.state === 'closed') forget(x.code);
        else {
          const me = s.players.find((p) => p.id === uid());
          if (s.room.state === 'lobby' && (s.room.lang || 'tr') !== Dil.lang) { call('leave', { p_code: x.code }).catch(() => {}); forget(x.code); }   // bu arada dil değiştirildi
          else if (s.room.state === 'lobby') {
            // oyun sırasında ekranı değiştirme: oda beklemede kalır, Harf Odası'na girince açılır
            if (me && !R && !wantCode && !G.playing()) { await liveEnter(x.code).then(() => toast(tx('Odana geri döndün.', 'You\'re back in your room.'))).catch(() => {}); }
          } else if (me && !me.done) call('leave', { p_code: x.code }).catch(() => {});
        }
      }
    } finally { resuming = false; }
  }
  // Paylaşılan oda bağlantısı (indir.html → app.harfuzyon.oyun://oda?kod=ABC123)
  let wantCode = '', lastLink = '';
  function openLink(url) {
    // 2.1: düello ve davet bağlantıları (js/duello.js, js/davet.js)
    const l = window.Paylas ? window.Paylas.from(url) : null;
    if (l && l.kind === 'duello') { if (window.Duello) window.Duello.join(l.code); return; }
    if (l && l.kind === 'davet') { if (window.Davet) window.Davet.take(l.code); return; }
    const code = window.Paylas ? window.Paylas.roomFrom(url) : '';
    if (!code || !LIVE) return;
    if (R && R.code === code) return;
    if (G.playing() || (R && R.state !== 'lobby')) { toast(tx('Oyunun bitince Harf Odası → Oda ara\'ya şu kodu yaz:', 'When your game ends, open Letter Room → Find a room and type this code:') + ' ' + code); return; }
    wantCode = code;
    V.closeAll();
    openHome();
    if (!uid()) toast(tx(code + ' odasına girmek için giriş yap.', 'Sign in to join room ' + code + '.'));
  }
  if (LIVE) {
    const app = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
    if (app && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) {
      const once = (u) => { if (!u || u === lastLink) return; lastLink = u; setTimeout(() => { lastLink = ''; }, 3000); openLink(u); };
      app.addListener('appUrlOpen', (e) => once(e && e.url));
      // Kapalıyken bağlantıyla açıldıysa. Sayfa yenilenirse aynı bağlantı ikinci kez işlenmesin.
      app.getLaunchUrl().then((r) => {
        const u = r && r.url; let seen = null;
        try { seen = sessionStorage.getItem('hz.link'); if (u) sessionStorage.setItem('hz.link', u); } catch (e) { /* kapalı olabilir */ }
        if (u && u !== seen) once(u);
      }).catch(() => {});
    }
    setTimeout(resume, 1200);
    // uygulamaya dönünce beklemeden haber ver
    document.addEventListener('visibilitychange', () => { if (!document.hidden && R && R.live && pollT) poll(); });
  }

  $('roomBtn').addEventListener('click', openHome);
  window.Rooms = { openHome, medalsFor, onBlock, get room() { return R; }, finish, openHistory, openHistoryItem };
})();
