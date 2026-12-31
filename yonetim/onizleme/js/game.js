/* Harfüzyon — arayüz ve oyun akışı */
(function () {
  'use strict';
  const tx = (typeof window !== 'undefined' && window.tx) || Object.assign((tr) => tr, { n: (n, w) => n + ' ' + w });   // js/dil.js
  const C = window.Core;
  const Dil = window.Dil;          // js/dil.js: oynanan dil
  const $ = (id) => document.getElementById(id);
  // iOS uygulamasında klavyenin üstündeki ^ v ✓ çubuğunu gizle (oyunda tek alan var, işe yaramıyor).
  try {
    const KB = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Keyboard;
    if (KB && KB.setAccessoryBarVisible) KB.setAccessoryBarVisible({ isVisible: false }).catch(() => {});
  } catch (e) { /* web: eklenti yok */ }
  const el = {
    score: $('score'), combo: $('combo'), lives: $('lives'), round: $('roundLabel'), timer: $('timer'), fill: $('fill'),
    tiles: $('tiles'), feedback: $('feedback'), entry: $('entry'), input: $('word'), pass: $('pass'), hint: $('hint'), passCost: $('passCost'), hintCost: $('hintCost'),
    start: $('startScreen'), startBest: $('startBest'), startBtn: $('startBtn'), dailyBtn: $('dailyBtn'), dailyInfo: $('dailyInfo'),
    titleCard: $('titleCard'), titleName: $('titleName'), titleXp: $('titleXp'), xpFill: $('xpFill'), titleNext: $('titleNext'), bookCount: $('bookCount'),
    end: $('endScreen'), endReason: $('endReason'), endScore: $('endScore'), endBest: $('endBest'), endHighlights: $('endHighlights'),
    endTitleName: $('endTitleName'), endXp: $('endXp'), endXpFill: $('endXpFill'), endTitleNext: $('endTitleNext'),
    again: $('againBtn'), share: $('shareBtn'), menu: $('menuBtn'),
    poem: $('endPoem'), go: $('go'), dailyBadge: $('dailyBadge'),
    help: $('helpScreen'), book: $('bookScreen'), helpBtn: $('helpBtn'), bookBtn: $('bookBtn'),
    pause: $('pauseScreen'), board: $('boardScreen'), profile: $('profileScreen'), boardBtn: $('boardBtn'), profileBtn: $('profileBtn'),
    resumeBtn: $('resumeBtn'), tabbar: $('tabbar')
  };

  const ROOM_WAIT = 'harfuzyon.roomWait'; // canlı oda bitene kadar sunucuda olmayan puanım { kod: { s, t } }
  // ---------- Kalıcı ilerleme (defter, XP, günlük seri). Depolama kapalıysa bellekte. ----------
  const storage = window.Depo || (() => { try { return window.localStorage; } catch (e) { return null; } })(); // js/depo.js: sağlam kayıt
  const M = window.Meta ? window.Meta.create(storage, Dil.lang) : null;
  // 2.0: kullanım verisi (kelime denemeleri, oyunlar). Test sürümünde cihazda; admin.html okur.
  const APP_VERSION = '2.0.3';
  // 2.0.2'den gelen profil hesaba hiç bağlanmadıysa puanı misafir puanıdır (ilk girişte hesaba bir kez geçer)
  if (M) M.adoptGuest(!(window.Online && window.Online.user && window.Online.user()) && (() => { try { return !storage || !storage.getItem('harfuzyon.sync.owner'); } catch (e) { return true; } })());
  const E = window.Events ? window.Events.create(storage, { version: APP_VERSION }) : null;
  const ev = (type, data) => { if (E) E.log(type, Object.assign({ uid: (Account.get() || {}).id || null }, Dil.en ? { lang: Dil.lang } : null, data)); };

  const store = {
    get(k, d) { try { const v = storage && storage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { if (storage) storage.setItem(k, JSON.stringify(v)); } catch (e) { /* depolama dolu/kapalı */ } },
    del(k) { try { if (storage) storage.removeItem(k); } catch (e) { /* yok say */ } }
  };

  // ---------- Ses efektleri: dosya yok, Web Audio ile sentezlenir. Tek dokunuşla kapanır, tercih saklanır. ----------
  const Sound = (() => {
    let ctx = null;
    let on = store.get('harfiyen.sound', true) !== false;
    const ac = () => {
      if (!ctx) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; try { ctx = new A(); } catch (e) { return null; } }
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    };
    // Aşama 13: yumuşak, çan/marimba benzeri ses — sinüs + hafif üst ton, yumuşak giriş, uzun sönüm, alçak geçiren süzgeç.
    // Yalnızca doğru kelimede çalar (düğme, hata, pas, ipucu sesleri kaldırıldı).
    function bell(freq, delay, vol) {
      const c = ac(); if (!c) return;
      const t = c.currentTime + 0.01 + (delay || 0);
      const out = c.createGain(), lp = c.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 2600; lp.Q.value = 0.3;
      out.gain.setValueAtTime(0.0001, t);
      out.gain.exponentialRampToValueAtTime(vol || 0.07, t + 0.015);
      out.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
      out.connect(lp).connect(c.destination);
      [[1, 1], [2, 0.18], [3.01, 0.05]].forEach(([m, a]) => {
        const o = c.createOscillator(), g = c.createGain();
        o.type = 'sine'; o.frequency.value = freq * m; g.gain.value = a;
        o.connect(g).connect(out); o.start(t); o.stop(t + 0.95);
      });
    }
    const FX = {
      ok: () => { bell(659.25, 0, 0.06); bell(987.77, 0.09, 0.05); },                       // mi → si
      rare: () => { [783.99, 987.77, 1174.66, 1567.98].forEach((f, i) => bell(f, i * 0.085, 0.05)); }, // nadir: parıltı
      coin: () => { bell(1318.51, 0, 0.045); bell(1760, 0.07, 0.045); }                       // 2.1: coin harcandı, alındığı duyulsun
    };
    return {
      play(name) { if (on && FX[name]) { try { FX[name](); } catch (e) { /* ses yoksa sessiz devam */ } } },
      get on() { return on; },
      set(v) { on = !!v; store.set('harfiyen.sound', on); if (on) ac(); syncSound(); }
    };
  })();
  function syncSound() {
    for (const b of document.querySelectorAll('.snd')) {
      b.setAttribute('aria-pressed', String(Sound.on));
      b.setAttribute('aria-label', Sound.on ? tx('Sesi kapat', 'Turn sound off') : tx('Sesi aç', 'Turn sound on'));
    }
    const t = $('soundToggle'); if (t) t.checked = Sound.on;
  }

  // ---------- Hesap: sunucu (Supabase) varsa gerçek Google/Apple girişi, yoksa demo ----------
  // Ad sağlayıcıdan gelir; oyuncu ad yazmaz.
  const O = window.Online && window.Online.enabled ? window.Online : null;
  // 2.0 öncesi giriş yapmış oyuncu: eski kurala (açık, kapatılabilir) göre onay vermiş sayılır; kendisi kapattıysa kapalı kalır
  if (E && O && O.user && O.user() && store.get('harfuzyon.telemetry', null) === null) E.setEnabled(true);
  const NAME_MAX = 2, NAME_WINDOW = 15 * 24 * 3600 * 1000;
  const Account = {
    online: !!O,
    get() { return O ? O.user() : store.get('harfiyen.account', null); },
    signIn(provider) {
      if (O) return O.signIn(provider);
      store.set('harfiyen.account', { name: tx('Demo Oyuncu', 'Demo Player'), provider, demo: true, since: Date.now() });
      return Promise.resolve();
    },
    signOut() {
      if (O) return O.signOut();
      try { storage && storage.removeItem('harfiyen.account'); } catch (e) { /* yok say */ }
      return Promise.resolve();
    },
    // Aşama 17: ad (15 günde 2 kez) ve fotoğraf. Demo/çevrim dışı modda aynı kurallar cihazda uygulanır.
    changesLeft(acc) {
      const cut = Date.now() - NAME_WINDOW;
      const recent = ((acc && acc.nameChanges) || []).map((t) => +new Date(t)).filter((t) => t > cut).sort((a, b) => a - b);
      return { left: Math.max(0, NAME_MAX - recent.length), next: recent.length >= NAME_MAX ? recent[0] + NAME_WINDOW : 0 };
    },
    setName(name) {
      if (O) return O.setName(name);
      const acc = store.get('harfiyen.account', null);
      const c = Account.changesLeft(acc);
      if (!c.left) return Promise.reject(new Error('ad siniri ' + new Date(c.next).toISOString()));
      acc.name = name;
      acc.nameChanges = [...(acc.nameChanges || []).filter((t) => +new Date(t) > Date.now() - NAME_WINDOW), new Date().toISOString()];
      store.set('harfiyen.account', acc);
      return Promise.resolve();
    },
    setAvatar(blob, dataUrl) {
      store.set('harfuzyon.avatarCache', { url: dataUrl, at: Date.now() }); // anında görünsün
      if (O) return O.setAvatar(blob);
      const acc = store.get('harfiyen.account', null);
      acc.avatar = dataUrl;
      store.set('harfiyen.account', acc);
      return Promise.resolve();
    },
    removeAvatar() {
      store.del('harfuzyon.avatarCache');
      if (O) return O.removeAvatar();
      const acc = store.get('harfiyen.account', null);
      delete acc.avatar;
      store.set('harfiyen.account', acc);
      return Promise.resolve();
    },
    avatarSrc(acc) {
      if (!acc || !acc.avatar) return '';
      return O ? O.avatarUrl(acc.avatar) : acc.avatar;
    },
    remove() {
      store.del('harfuzyon.avatarCache');
      if (O) return O.deleteAccount();
      try { storage && (storage.removeItem('harfiyen.account'), storage.removeItem('harfiyen.scores'), storage.removeItem('harfiyen.scores.en')); } catch (e) { /* yok say */ }
      return Promise.resolve();
    }
  };
  function logScore(score, mode, day) {
    const list = store.get(Dil.k('harfiyen.scores'), []);
    list.push({ t: Date.now(), s: score, m: mode, d: day || null });
    store.set(Dil.k('harfiyen.scores'), list.slice(-300));
  }

  const fmt = (n) => Math.round(n).toLocaleString(Dil.loc);
  const fmtMult = (m) => '×' + m.toLocaleString(Dil.loc, { maximumFractionDigits: 1 });
  const now = () => performance.now();
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- Durum ----------
  const S = {};
  function reset(mode) {
    clearTimers();
    Object.assign(S, {
      mode: mode || 'endless',   // 'endless' | 'daily'
      plan: null, today: null,
      playing: false,
      busy: false,               // geçiş anı: giriş ve süre durur
      score: 0, streak: 0, maxStreak: 0, strikes: 0, round: -1,
      main: '', letters: [], results: [], idx: 0, gold: -1,
      used: new Set(), recent: [],
      letterStart: 0, letterMs: 0, pausedAt: 0,
      letterTimer: 0, lowTimer: 0, timers: [], userPaused: false, ending: false,
      wordHadStrike: false, wordUsedHint: false, hintFor: -1, rewarded: 0, pendingNext: false, cleanRun: 0, bestPoem: null, pendingLetter: false,
      hinted: [], hintAt: 0,     // 2.0.3: bu oyunda verilen ipuçları
      extraHint: 0, extraPass: 0, // reklamla kazanılan, yalnız bu sonsuz oyunda geçen ipucu ve pas
      pausesLeft: 2,                     // bir oyunda en çok 2 durdurma
      shopOpens: 0,                      // 2.0.4: bu oyunda ipucu/pas penceresi kaç kez açıldı (sınır: SHOP_OPENS)
      boughtUsed: { hint: 0, pass: 0 }, // bu oyunda coin'le (ve eskiden parayla) alınıp kullanılanlar (sınır: M.BUY_PER_GAME)
      tally: { rare: 0, long: 0, perf: 0 }, // 2.1: haftanın görevleri için bu oyundaki sayılar
      market: false,             // 2.0.4: ipucu/pas penceresi açık, oyun durdu
      lastMiss: null,            // 2.0.4: boş kalan son harf { main, letter, word: örnek kelime }
      bestWord: null, rarest: null, newWords: [], grid: [], words: 0,
      room: null,                // 2.0: Harf Odası { seed, rounds, onWord, onEnd }
      leftRoom: false
    });
  }
  function clearTimers() {
    if (S.timers) { S.timers.forEach(clearTimeout); S.timers.length = 0; }
    clearTimeout(S.letterTimer);
    clearTimeout(S.lowTimer);
  }
  const later = (fn, ms) => { S.timers.push(setTimeout(fn, ms)); };

  // Test ve hata ayıklama için salt-okunur görünüm
  window.__akrostis = {
    state: () => ({
      mode: S.mode, playing: S.playing, busy: S.busy, paused: !!S.userPaused, score: S.score, streak: S.streak, strikes: S.strikes, cleanRun: S.cleanRun, round: S.round,
      main: S.main, idx: S.idx, letter: S.letters[S.idx] || null, results: S.results.slice(), gold: S.gold,
      used: [...S.used], remainingMs: remainingMs(), letterMs: S.letterMs, newWords: S.newWords.slice(), grid: S.grid.map((r) => r.slice())
    }),
    profile: () => (M ? JSON.parse(JSON.stringify(M.profile)) : null)
  };

  // ---------- Görüntü ----------
  function restartAnim(node, cls) {
    if (!node) return;
    node.classList.remove(cls);
    void node.offsetWidth;
    node.classList.add(cls);
  }
  // Kıvılcım ve konfeti: yalnızca süs; hareket azaltma tercihinde CSS gizler
  const calm = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 2.1: ekranın üstünde uçan küçük şeyler (coin, +puan). Koordinatlar öğelerin o anki yerinden okunur.
  const spot = (n) => { if (!n || !n.getBoundingClientRect) return n || { x: innerWidth / 2, y: innerHeight / 2 }; const r = n.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
  function fxNode(html, cls) { const e = document.createElement('span'); e.className = 'fx ' + cls; e.setAttribute('aria-hidden', 'true'); e.innerHTML = html; document.body.appendChild(e); return e; }
  const at = (p, s) => 'translate(' + p.x.toFixed(1) + 'px,' + p.y.toFixed(1) + 'px) translate(-50%,-50%) scale(' + s + ')';
  const fx = {
    /** html'den n tanesi a'dan b'ye yay çizerek gider; hepsi varınca then */
    fly(html, a, b, n, then) {
      const p = spot(a), q = spot(b);
      if (calm() || !document.body.animate) { if (then) then(); return; }
      for (let i = 0; i < n; i++) {
        const e = fxNode(html, 'fly'), m = { x: (p.x + q.x) / 2 + (i - (n - 1) / 2) * 26, y: Math.min(p.y, q.y) + Math.abs(p.y - q.y) * .35 - 14 };
        e.animate([{ transform: at(p, .5), opacity: 0 }, { transform: at(p, 1), opacity: 1, offset: .12 }, { transform: at(m, 1.15), opacity: 1, offset: .55 }, { transform: at(q, .7), opacity: .9 }], { duration: 620, delay: i * 70, easing: 'cubic-bezier(.45,.05,.4,1)', fill: 'both' });
        setTimeout(() => { e.remove(); if (i === n - 1 && then) then(); }, 640 + i * 70);
      }
    },
    /** Öğenin üstünden yükselip kaybolan yazı */
    float(html, a, cls) {
      const p = spot(a), e = fxNode(html, 'float ' + (cls || '')), up = { x: p.x, y: p.y - 34 };
      if (e.animate) e.animate(calm() ? [{ transform: at(up, 1), opacity: 1 }, { transform: at(up, 1), opacity: 0 }] : [{ transform: at(p, .7), opacity: 0 }, { transform: at({ x: p.x, y: p.y - 18 }, 1.1), opacity: 1, offset: .25 }, { transform: at(up, 1), opacity: 1, offset: .7 }, { transform: at({ x: p.x, y: p.y - 44 }, 1), opacity: 0 }], { duration: 1100, fill: 'both' });
      setTimeout(() => e.remove(), 1120);
    },
    /** Sayı eskisinden yenisine akar */
    roll(node, from, to) {
      const t0 = performance.now(), id = node.fxRoll = (node.fxRoll || 0) + 1, end = () => { if (node.fxRoll === id) node.textContent = fmt(to); };
      if (calm() || from === to) { end(); return; }
      const step = () => { if (node.fxRoll !== id) return; const k = Math.min(1, (performance.now() - t0) / 550); node.textContent = fmt(Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(step); };
      step(); setTimeout(end, 700);
    }
  };
  function burst(node, n) {
    if (!node || calm()) return;
    for (let i = 0; i < n; i++) {
      const sp = document.createElement('span');
      const a = (i / n) * Math.PI * 2 + Math.random() * .5, d = 34 + Math.random() * 22;
      sp.className = 'spark' + (i % 3 === 0 ? ' p' : '');
      sp.style.setProperty('--dx', (Math.cos(a) * d).toFixed(1) + 'px');
      sp.style.setProperty('--dy', (Math.sin(a) * d).toFixed(1) + 'px');
      node.appendChild(sp);
      setTimeout(() => sp.remove(), 750);
    }
  }
  function confetti(box, n) {
    if (!box || calm()) return;
    box.textContent = '';
    for (let i = 0; i < n; i++) {
      const c = document.createElement('i');
      const a = -Math.PI / 2 + (Math.random() - .5) * Math.PI * 1.6, d = 70 + Math.random() * 90;
      c.style.setProperty('--dx', (Math.cos(a) * d).toFixed(1) + 'px');
      c.style.setProperty('--dy', (Math.sin(a) * d + 60).toFixed(1) + 'px');
      c.style.setProperty('--rot', Math.round(Math.random() * 720 - 360) + 'deg');
      c.style.animationDelay = Math.round(Math.random() * 180) + 'ms';
      box.appendChild(c);
    }
  }
  function say(html) {
    el.feedback.innerHTML = html;
    if (html) restartAnim(el.feedback, 'show');
  }

  function renderTop(bump) {
    el.score.textContent = fmt(S.score);
    if (bump) restartAnim(el.score, 'bump');
    const m = C.comboMult(S.streak);
    el.combo.textContent = fmtMult(m);
    el.combo.classList.toggle('on', S.streak > 0);
    const left = C.RULES.maxStrikes - S.strikes;
    [...el.lives.children].forEach((d, i) => d.classList.toggle('lost', i >= left));
    el.lives.dataset.l = tx('Can', 'Lives');
    el.lives.setAttribute('aria-label', tx('Kalan can:', 'Lives left:') + ' ' + left);
    el.round.textContent = S.mode === 'daily' && S.round >= 0 ? (S.round + 1) + '/' + C.RULES.dailyLengths.length
      : S.mode === 'room' && S.round >= 0 ? tx('Tur', 'Round') + ' ' + (S.round + 1) + '/' + S.room.rounds : '';
    renderActions();
  }
  // 2.0.3: ipucu ve pas tek cüzdandan harcanır (js/meta.js). Herkes 2 + 2 ile başlar; sonsuz oyunda puan eşiklerinde
  // kazanılır. Kelimede yenilenmez, oyundan oyuna taşınır.
  // 2.1: bitince coin'le alınır (js/coin.js), oyun durmadan, düğmeye bir dokunuşla. Yalnız sonsuz oyunda ve oyun başına sınırlı:
  // Günün Akrostişi ile Harf Odası'nda herkes eşit kalsın. 2.0.4'te parayla alınmış haklar da aynı sınırla geçer, önce onlar biter.
  const NO_WALLET = { hint: 2, pass: 2 };
  const buyable = (kind) => (S.mode === 'endless' && M ? Math.min(M.bought()[kind], M.BUY_PER_GAME - S.boughtUsed[kind]) : 0);
  // 2.1: düelloda herkesin 1 ipucu ve 1 pası var, cüzdan geçmez (js/duello.js)
  const duel = () => S.mode === 'room' && !!(S.room && S.room.duel);
  const wallet = () => {
    if (duel()) return S.duelLeft;
    const w = M ? M.wallet() : NO_WALLET;
    return { hint: w.hint + S.extraHint + buyable('hint'), pass: w.pass + S.extraPass + buyable('pass') };
  };
  /** Hak yokken coin'le alınabilir mi: fiyatı, alınamıyorsa 0 */
  const coinPrice = (kind) => {
    if (S.mode !== 'endless' || !M || !window.Coin || wallet()[kind] > 0 || S.boughtUsed[kind] >= M.BUY_PER_GAME) return 0;
    const p = M.COIN.price[kind]; return M.coins() >= p ? p : 0;
  };
  /** Sıra: reklamla kazanılan, satın alınmış olan, her oyunda geçen kendi hakkı, en son coin */
  function spend(kind) {
    if (duel()) { if (S.duelLeft[kind] <= 0) return false; S.duelLeft[kind]--; return true; }
    const ex = kind === 'hint' ? 'extraHint' : 'extraPass';
    if (S[ex] > 0) { S[ex]--; return true; }
    if (!M) { if (NO_WALLET[kind] <= 0) return false; NO_WALLET[kind]--; return true; }
    if (buyable(kind) > 0 && M.spendBought(kind)) { S.boughtUsed[kind]++; return true; }
    if (M.spend(kind)) return true;
    const p = coinPrice(kind);
    if (!p || !M.spendCoins(p)) return false;
    S.boughtUsed[kind]++;
    window.Coin.spent(p, kind);
    return true;
  }
  /** Bu oyunda coin'le daha kaç tane alınabilir */
  const buyRoom = (kind) => (M ? M.BUY_PER_GAME - S.boughtUsed[kind] : 0);
  // Pencere süreyi durdurur; durdurup düşünmek avantaj olmasın diye bir oyunda en çok 2 kez açılır (ipucu ve pas birlikte sayılır).
  // Oyuncuya sınır söylenmez: üçüncüde "+" yerine 0 görünür (Şamil, 28 Aralık 2026). Coin ana menüden her zaman alınabilir.
  // 2.1: coin yetiyorsa pencere hiç açılmaz, düğme doğrudan coin'le verir; pencere yalnız coin yetmeyince gelir.
  const SHOP_OPENS = 2;
  const market = (kind) => S.mode === 'endless' && S.shopOpens < SHOP_OPENS && !!(window.Market && window.Market.enabled(buyRoom(kind)));
  function renderActions() {
    const live = S.playing && !S.busy;
    const w = wallet();
    for (const [btn, cost, n, name] of [[el.pass, el.passCost, w.pass, tx('Pas geç', 'Pass')], [el.hint, el.hintCost, w.hint, tx('İpucu', 'Hint')]]) {
      btn.disabled = !live;                       // bitince de basılabilir: pencere açılır ya da nasıl kazanılacağını söyler
      const k = btn === el.pass ? 'pass' : 'hint', coin = coinPrice(k), shop = !coin && market(k);
      btn.classList.toggle('empty', n <= 0 && !shop && !coin);
      btn.classList.toggle('more', n <= 0 && shop);   // 0 yerine "+": basınca pencere açılır, oyun durur
      btn.classList.toggle('paycoin', !!coin);           // 0 yerine coin fiyatı: basınca hemen alınır, oyun durmaz
      cost.textContent = coin ? String(coin) : n <= 0 && shop ? '+' : String(n);
      const text = [...btn.childNodes].find((x) => x.nodeType === 3 && x.nodeValue.trim());   // "İpucu" → "İpucu al": basınca alınacağı baştan belli olsun
      const label = coin || (n <= 0 && shop) ? (k === 'hint' ? (S.hintFor === S.idx && S.hintText ? tx('1 daha', '1 more') : tx('İpucu al', 'Buy hint')) : tx('Pas al', 'Buy pass')) : k === 'hint' ? tx('İpucu', 'Hint') : tx('Pas', 'Pass');
      if (text && text.nodeValue.trim() !== label) text.nodeValue = label + ' ';
      btn.setAttribute('aria-label', name + (n > 0 ? ' (' + n + ' ' + tx('kaldı)', 'left)') : coin ? ' (' + coin + ' coin)' : shop ? ' ' + tx('(bitti, yenisini al)', '(none left, get more)') : ' ' + tx('(bitti)', '(none left)')));
    }
    if (window.Coin) window.Coin.gameBar(S.mode === 'endless' && S.playing, S.score, S.fxFrom);
  }
  const noRight = (pass) => {
    // Coin geçen oyunda neden alınamadığı söylenir: ya coin yetmiyor ya da bu oyunun sınırı doldu
    if (S.mode === 'endless' && window.Coin && M) {
      const k = pass ? 'pass' : 'hint', p = M.COIN.price[k], have = M.coins();
      if (S.boughtUsed[k] >= M.BUY_PER_GAME) { say(tx('Bu oyunda coin\'le <b>' + M.BUY_PER_GAME + '</b> ' + (pass ? 'pas' : 'ipucu') + ' aldın, daha fazlası olmuyor', 'You bought <b>' + M.BUY_PER_GAME + '</b> this game, the most allowed')); return; }
      if (have < p) { say(tx('<b>' + (p - have) + ' coin</b> daha gerek · ' + (pass ? 'Pas ' : 'İpucu ') + p + ', sende ' + have, 'You need <b>' + (p - have) + ' more</b> · ' + (pass ? 'A pass' : 'A hint') + ' costs ' + p + ', you have ' + have)); return; }
    }
    const at = C.RULES.rewards.filter((r) => r[pass ? 'pass' : 'hint']).map((r) => fmt(r.at)).join(tx(' ve ', ' and ')); say(tx('<b>' + (pass ? 'Pasın' : 'İpucun') + ' bitti</b> · Sonsuz oyunda ' + at + ' puanda kazanırsın', '<b>No ' + (pass ? 'passes' : 'hints') + ' left</b> · Earn one at ' + at + ' points in an endless game'));
  };
  // 2.0.4: ipucu ve pas penceresi. Açıkken oyun gerçekten durur (ödeme ve reklam ekranı uygulamayı arka plana itse de
  // oyun bitmez), ana kelime görünmez; kapanınca kalan süreden sürer.
  function openMarket(kind) {
    if (!S.playing || S.ending || S.userPaused) return;
    S.userPaused = S.market = true;
    S.shopOpens++;
    freezeClock();
    document.body.classList.add('market');
    el.input.blur();
    saveGame();
    window.Market.open({ kind, onClose: closeMarket, game: {
      left: Math.max(1, Math.ceil(remainingMs() / 1000)), room: buyRoom,
      gain(k) { if (k === 'hint') S.extraHint++; else S.extraPass++; saveGame(); }
    } });
  }
  function closeMarket() {
    document.body.classList.remove('market');
    if (!S.market) return;
    S.market = false;
    if (!S.playing) return;
    S.userPaused = false;
    el.input.focus({ preventScroll: true });
    thawClock();
    renderTiles(false);
    renderActions();
    saveGame();
  }
  document.addEventListener('hz:wallet', () => { if (S.playing) renderActions(); });
  // Sonsuz oyunda puan eşiği geçildi mi? Her eşik oyun başına bir kez verir ve hemen kaydedilir.
  function checkRewards() {
    if (S.mode !== 'endless' || !M) return;
    let r;
    while ((r = C.RULES.rewards[S.rewarded]) && S.score >= r.at) {
      S.rewarded++;
      M.earn(r);
      const got = [r.hint && '+' + tx(r.hint + ' ipucu', tx.n(r.hint, 'hint')), r.pass && '+' + tx(r.pass + ' pas', tx.n(r.pass, 'pass', 'passes'))].filter(Boolean).join(', ');
      toast(fmt(r.at) + ' ' + tx('puanı geçtin:', 'points reached:') + ' ' + got);
      ev('reward', { at: r.at });
      restartAnim(r.hint ? el.hint : el.pass, 'gain');
      if (r.hint && r.pass) restartAnim(el.pass, 'gain');
    }
  }

  function renderTiles(enter) {
    if (enter) requestAnimationFrame(fitGame);
    if (enter) {
      el.tiles.textContent = '';
      S.letters.forEach((ch, i) => {
        const t = document.createElement('div');
        t.className = 'tile enter' + (i === S.gold ? ' gold' : '');
        t.style.setProperty('--i', i);
        t.innerHTML = '<span class="ch">' + esc(C.upper(ch)) + '</span>';
        el.tiles.appendChild(t);
      });
      el.tiles.setAttribute('aria-label', tx('Ana kelime:', 'Main word:') + ' ' + C.upper(S.main) + (S.gold >= 0 ? ', ' + tx((S.gold + 1) + '. harf altın (×2)', 'letter ' + (S.gold + 1) + ' is golden (×2)') : ''));
      el.tiles.dataset.len = String(S.letters.length);
    }
    [...el.tiles.children].forEach((t, i) => {
      const r = S.results[i];
      t.classList.toggle('active', !r && i === S.idx && !S.busy);
      t.classList.toggle('done', !!(r && r.word));
      t.classList.toggle('related', !!(r && r.related));
      t.classList.toggle('rare', !!(r && r.word && r.rarity >= 7));
      t.classList.toggle('skipped', !!(r && (r.skipped || r.missed)));
      t.title = r && r.word ? r.word : '';
    });
    const letter = S.busy ? null : S.letters[S.idx];
    el.input.placeholder = letter ? (S.hintFor === S.idx && S.hintMask ? S.hintMask : tx(C.upper(letter) + ' ile başlayan…', 'Starts with ' + C.upper(letter) + '…')) + (S.idx === S.gold ? ' (×2)' : '') : '';
  }

  function setBar(frac) {
    const f = Math.min(1, Math.max(0, frac));
    el.fill.style.transform = 'translateX(' + ((f - 1) * 100).toFixed(3) + '%)'; // kaydırma: uçtaki nokta ezilmesin
    el.timer.classList.toggle('low', f < 0.25);
    el.timer.setAttribute('aria-valuenow', String(Math.round(f * 100)));
  }

  // ---------- Süre (harf başına) ----------
  // Çubuk bir CSS geçişiyle, süre setTimeout ile yürür; ikisi aynı kalan süreden başlatılır.
  // (rAF'a bağlı değil: rAF yavaşlasa/dursa bile çubuk ile süre ayrışmaz.)
  function remainingMs() {
    if (!S.playing || !S.letterMs) return 0;
    const t = S.pausedAt || now();
    return Math.max(0, S.letterMs - (t - S.letterStart));
  }
  function stopClock() {
    clearTimeout(S.letterTimer);
    clearTimeout(S.lowTimer);
    S.letterTimer = S.lowTimer = 0;
  }
  function freezeBar(frac) {
    el.fill.style.transition = 'none';
    setBar(frac);
  }
  function runClock() {
    stopClock();
    const rem = remainingMs();
    const frac = rem / S.letterMs;
    freezeBar(frac);
    void el.fill.offsetWidth; // başlangıç durumunu uygula
    el.fill.style.transition = 'transform ' + Math.round(rem) + 'ms linear, background .4s ease';
    el.fill.style.transform = 'translateX(-100%)';
    el.timer.setAttribute('aria-valuenow', String(Math.round(frac * 100)));
    const lowAt = rem - 0.25 * S.letterMs;
    if (lowAt > 0) S.lowTimer = setTimeout(() => el.timer.classList.add('low'), lowAt);
    else el.timer.classList.add('low');
    S.letterTimer = setTimeout(letterTimeUp, rem);
  }
  function startLetter() {
    // 2.0.4: ilk oyunun ilk iki kelimesinde süre iki kat; yeni oyuncu kuralı öğrenirken hak kaybetmesin
    S.letterMs = C.secondsPerLetter(S.round, S.letters[S.idx]) * (S.firstGame && S.round < 2 ? 2 : 1) * 1000;
    S.letterStart = now();
    S.busy = false;
    S.hintFor = -1;
    renderTiles(false);
    renderActions();
    if (S.pausedAt) {        // sekme gizliyken yeni harf başladı: süre sekme görününce başlar
      S.pausedAt = S.letterStart;
      freezeBar(1);
      return;
    }
    runClock();
  }
  // Aşama 14: kalan süre çubuğun üstünde saniye saniye geri sayar (duraklatınca durur)
  const timeLeftEl = $('timeLeft');
  setInterval(() => {
    const show = S.playing && S.letterMs && !S.busy;
    const txt = show ? String(Math.ceil(remainingMs() / 1000)) : '';
    if (timeLeftEl.textContent !== txt) timeLeftEl.textContent = txt;
    timeLeftEl.classList.toggle('low', show && remainingMs() < 0.25 * S.letterMs);
  }, 100);
  // Uyuyan sekme vb. için yedek: süre bittiyse yakala
  setInterval(() => { if (S.playing && !S.busy && !S.pausedAt && S.letterMs && remainingMs() <= 0) letterTimeUp(); }, 500);

  // ---------- Ekranlar ----------
  const SCREENS = () => [el.start, el.end, el.help, el.book, el.pause, el.board, el.profile];
  const TABS = () => ({ [el.board.id]: el.boardBtn, [el.start.id]: $('homeBtn'), [el.profile.id]: el.profileBtn });
  function show(screen) {
    SCREENS().forEach((sc) => sc.classList.toggle('hidden', sc !== screen));
    document.body.classList.toggle('onscreen', !!screen); // ekran açıkken arkadaki oyun görünmesin
    // alt sekme çubuğu: açılışta ve panellerde
    document.body.classList.toggle('tabs', !!screen && [el.start, el.help, el.book, el.board, el.profile].includes(screen));
    const tabs = TABS();
    for (const id in tabs) {
      if (screen && screen.id === id) tabs[id].setAttribute('aria-current', 'page');
      else tabs[id].removeAttribute('aria-current');
    }
  }

  function renderStart() {
    const ready = C.DICT.size > 0 && C.MAIN_WORDS.length > 0;
    if (!ready) {
      el.startBtn.disabled = true;
      el.dailyBtn.disabled = true;
      el.startBtn.textContent = tx('Açılamadı', 'Could not open');
      $('loadHelp').hidden = false;
      return;
    }
    el.startBtn.disabled = false;
    el.dailyBtn.disabled = false;
    el.startBtn.innerHTML = '<span class="mic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 12c-2-2.7-3.6-4-5.5-4a4 4 0 0 0 0 8c1.9 0 3.5-1.3 5.5-4zm0 0c2 2.7 3.6 4 5.5 4a4 4 0 0 0 0-8c-1.9 0-3.5 1.3-5.5 4z"/></svg></span><span class="dtext">' + tx('Başla', 'Start') + '<span class="btnsub">' + tx('Sonsuz oyun', 'Endless game') + '</span></span><svg class="wm" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.6 1.6 4 13.700a.8.8 0 0 0 .6 1.300h5.600l-1.500 7a.6.6 0 0 0 1.100.5L20 10.300a.8.8 0 0 0-.6-1.300h-5.500l.8-7a.6.6 0 0 0-1.100-.4z"/></svg>';
    const resumable = S.playing && S.userPaused;
    el.resumeBtn.hidden = !resumable;
    if (resumable) $('resumeInfo').textContent = (S.mode === 'daily' ? tx('Günün Akrostişi ·', 'Daily Acrostic ·') + ' ' : '') + fmt(S.score) + ' ' + tx('puan ·', 'points ·') + ' ' + tx((S.round + 1) + '. kelime', 'word ' + (S.round + 1));
    const P = M ? M.profile : { best: 0, xp: 0, words: {} };
    el.startBest.textContent = '';
    // 2.0: ana ekranda unvan yok; yalnız toplam puan ve rekor
    $('homeStats').innerHTML = P.xp || P.best ? '<span>' + tx('Toplam puan', 'Total points') + ' <b>' + fmt(P.xp) + '</b></span><span>' + tx('Rekor', 'Record') + ' <b>' + fmt(P.best) + '</b></span>' : '';
    // unvan kartı: ilk oyundan sonra görünür
    if (false) {
      const t = M.titleOf(P.xp);
      el.titleCard.hidden = false;
      el.titleName.textContent = t.name;
      el.titleName.textContent = (t.icon ? t.icon + ' ' : '') + t.name;
      el.titleXp.textContent = fmt(P.xp) + ' ' + tx('puan', 'points');
      el.xpFill.style.transform = 'scaleX(' + t.progress.toFixed(3) + ')';
      el.titleNext.textContent = t.next ? tx(t.next + ' için ' + fmt(t.toNext) + ' puan', tx.n(t.toNext, 'point') + ' to ' + t.next) : tx('En yüksek unvan', 'Highest title');
      const n = Object.keys(P.words).length;
      el.bookCount.textContent = n ? tx('Defter:', 'Word Book:') + ' ' + fmt(n) : '';
    } else {
      el.titleCard.hidden = true;
    }
    if (window.Plus && window.Plus.paintHome) window.Plus.paintHome();
    if (window.Kisisel) window.Kisisel.paint();
    // günün oyunu (rozet: ayın günü)
    el.dailyBadge.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M12 12.6l1.1 2.2 2.4.3-1.8 1.6.5 2.4-2.2-1.2-2.2 1.2.5-2.4-1.8-1.6 2.4-.3z" fill="currentColor" stroke="none"/></svg>';
    if (M) {
      const today = C.dayKey();
      const ds = M.dailyStatus(today);
      el.dailyBtn.classList.toggle('played', !!ds.played);
      if (ds.played) {
        const mid = new Date(); mid.setHours(24, 0, 0, 0);
        const mins = Math.max(1, Math.round((mid - Date.now()) / 60000));
        el.dailyInfo.textContent = tx('✓ Yenisi ' + (mins >= 60 ? Math.floor(mins / 60) + ' sa ' : '') + (mins % 60) + ' dk', '✓ Next in ' + (mins >= 60 ? Math.floor(mins / 60) + ' h ' : '') + (mins % 60) + ' min');
      } else {
        el.dailyInfo.textContent = (ds.streak > 0 ? tx(ds.streak + ' gün seri, sürdür', ds.streak + '-day streak') : tx('Herkese aynı ' + C.RULES.dailyLengths.length + ' kelime', C.RULES.dailyLengths.length + ' words a day'));
      }
    }
    if (window.Web) window.Web.paint();
  }

  // ---------- Akış ----------
  function startGame(mode, room) {
    if (window.WEB && mode !== 'endless' && !(room && room.duel)) { if (window.Web) window.Web.app(mode); return; }   // web'de yalnız sonsuz oyun ve düello (js/web.js)
    reset(mode);
    if (S.mode === 'daily') {
      S.today = C.dayKey();
      S.plan = C.dailyPlan(S.today);
    }
    if (S.mode === 'room') { S.room = room; S.duelLeft = { hint: 1, pass: 1 }; }
    if (S.mode === 'endless' && window.Ads) { const x = window.Ads.takeHints(); S.extraHint = x.hint; S.extraPass = x.pass; window.Ads.prep(); }
    document.body.classList.toggle('inroom', S.mode === 'room');
    renderPauseBtn();
    ev('game_start', { mode: S.mode });
    S.firstGame = S.mode === 'endless' && !(M && M.profile.games);
    S.playing = true;
    el.input.value = '';
    el.input.disabled = false;
    show(null); // önce görünür olmalı: gizli öğe odak alamaz
    el.input.focus({ preventScroll: true }); // dokunma anında: mobil klavye açılsın
    say('');
    renderTop(false);
    nextRound();
  }

  // 2.0.3: ana kelimeler oyundan oyuna da hatırlanır; ileri turlarda hep aynı uzun kelimeler gelmesin
  const SEEN_KEY = Dil.k('harfuzyon.mains');
  const seenMains = () => { const a = store.get(SEEN_KEY, []); return Array.isArray(a) ? a : []; };
  function nextRound() {
    if (!S.playing) return;
    S.round++;
    if (S.mode === 'daily') {
      if (S.round >= S.plan.words.length) { finishDaily(); return; }
      S.main = S.plan.words[S.round];
      S.gold = S.plan.gold[S.round];
    } else if (S.mode === 'room') {
      if (S.round >= S.room.rounds) { gameOver(duel() ? tx('Düello bitti', 'Duel over') : tx('Oda oyunu bitti', 'Room game over'), ''); return; }
      // herkese aynı ana kelimeler ve altın harf (oda kurulurken bir kez seçilir)
      S.main = S.room.mains[S.round].word;
      S.gold = S.room.mains[S.round].gold;
    } else {
      S.main = C.pickMain(S.round, Math.random, S.recent, C.levelOf(M && M.profile), seenMains());
      S.gold = C.goldIndex(S.round, S.main);
    }
    S.recent = [S.main, ...S.recent].slice(0, 30);
    store.set(SEEN_KEY, [S.main, ...seenMains().filter((w) => w !== S.main)].slice(0, 900));
    S.letters = [...S.main];
    S.results = S.letters.map(() => null);
    S.idx = 0;
    S.wordHadStrike = false;
    S.wordUsedHint = false;
    S.hintFor = -1;
    renderTop(false);
    say(S.gold >= 0 ? '<span class="tag">' + tx('Altın harf:', 'Golden letter:') + '</span> ' + C.upper(S.letters[S.gold]) + tx(' harfine yazdığın kelime ×2', ' · your word there scores ×2') : '');
    renderTiles(true);
    startLetter();
    saveGame();
    if (S.firstGame && S.round === 0) say(tx('<span class="tag">İlk ipucu:</span> <b>' + esc(C.upper(S.letters[0])) + '</b> ile başlayan herhangi bir kelime yaz. Az bilinen kelime çok puan!', '<span class="tag">First tip:</span> type any word that starts with <b>' + esc(C.upper(S.letters[0])) + '</b>. Rarer words score more!'));
  }

  function submit() {
    if (!S.playing || S.busy || S.userPaused) return;
    const letter = S.letters[S.idx];
    const v = C.validate(el.input.value, { letter, main: S.main, used: S.used });
    if (v.reason === 'empty') return;
    if (!v.ok) {
      const L = C.upper(letter);
      const msg = {
        chars: tx('Sadece Türkçe harf kullan', 'Use letters only'),
        letter: tx('<b>' + L + '</b> ile başlamalı', 'It must start with <b>' + L + '</b>'),
        main: tx('Ana kelimenin kendisi olmaz', 'You can\'t use the main word itself'),
        used: '“' + esc(v.word) + tx('” bu oyunda kullanıldı', '” was already used in this game'),
        short: tx('Biraz daha uzun bir kelime', 'A slightly longer word'),
        typo: tx('“' + esc(v.word) + '” sözlükte yok · <b>' + esc(v.suggestion || '') + '</b> mi?', '“' + esc(v.word) + '” is not in the dictionary · did you mean <b>' + esc(v.suggestion || '') + '</b>?'),
        inflected: tx('Eksiz, kök hâlini yaz:', 'Type the base form:') + ' <b>' + esc(v.suggestion || '') + '</b>',
        unknown: '“' + esc(v.word) + tx('” sözlükte yok', '” is not in the dictionary'),
        blocked: tx('Bu kelime oyunda kullanılamaz', 'This word can\'t be used in the game')
      }[v.reason];
      restartAnim(el.entry, 'shake');
      ev('word', { w: v.word || '', ok: false, why: v.reason, l: letter, main: S.main, round: S.round, mode: S.mode });
      if (v.reason === 'unknown') lastUnknown = v.word;
      if (v.strike) { el.input.value = ''; strike(msg + ' <button type="button" class="suggest" data-suggest="' + esc(v.word) + '">' + tx('Sözlükte olmalı', 'Suggest this word') + '</button>'); }
      else { Sound.play('bad'); say(msg); hintBack(); const n = el.input.value.length; el.input.setSelectionRange(n, n); } // kelime seçilmez: imleç sonda kalır, oyuncu harf harf düzeltir
      return;
    }
    const seconds = (now() - S.letterStart) / 1000;
    const gold = S.idx === S.gold;
    // 2.0: kişisel düşüş — Günün Akrostişi'nde uygulanmaz (herkes eşit şartlarda)
    const uses = M && S.mode !== 'daily' && !duel() ? M.usesOf(v.word) : 0;
    const pts = C.scoreWord({ rarity: v.rarity, related: v.related, seconds, streak: S.streak, gold, uses });
    const label = C.rarityLabel(v.rarity);
    S.score += pts.total;
    S.streak++;
    S.maxStreak = Math.max(S.maxStreak, S.streak);
    S.words++;
    S.used.add(v.word);
    const shown = v.shown || v.word;   // İngilizce: "houses" yazılır, "house" sayılır
    S.results[S.idx] = { word: shown, related: v.related, points: pts.total, rarity: v.rarity, label: label.key };
    if (!S.bestWord || pts.total > S.bestWord.points) S.bestWord = { word: shown, points: pts.total };
    if (!S.rarest || v.rarity > S.rarest.rarity) S.rarest = { word: shown, rarity: v.rarity };
    const isNew = M ? M.addWord(v.word, v.rarity, pts.total, S.main) : false;
    if (isNew) S.newWords.push(v.word);
    if (v.rarity >= 5) S.tally.rare++;
    if (v.word.length >= 8) S.tally.long++;
    if (isNew) kasifCheck(v.word, v.rarity);
    ev('word', { w: v.word, ok: true, r: v.rarity, p: pts.total, rel: v.related, gold, uses, ms: Math.round(seconds * 1000), l: letter, main: S.main, round: S.round, mode: S.mode });
    if (S.room && S.room.onWord) S.room.onWord({ score: S.score, word: v.word, shown, rarity: v.rarity, points: pts.total, round: S.round, idx: S.idx });
    restartAnim(el.tiles.children[S.idx], 'glow');
    restartAnim(el.tiles.children[S.idx], 'pop');
    burst(el.tiles.children[S.idx], v.rarity >= 7 ? 10 : 6);
    Sound.play(v.rarity >= 7 ? 'rare' : 'ok');
    // Sade geri bildirim: kelime, puan, etiket. Ayrıntılı döküm Puanlama panelinde (oyuncuyu bilgiyle boğmamak için).
    const reuse = uses > 0 && pts.rarity < pts.rarityFull
      ? ' <span class="reuse" title="' + tx('İlk seferde nadirlik puanı ', 'Rarity points the first time: ') + pts.rarityFull + '">' + tx((uses + 1) + '. kullanım', 'use no. ' + (uses + 1)) + '</span>' : '';
    S.fxFrom = el.tiles.children[S.idx];
    fx.float('+' + fmt(pts.total), S.fxFrom, v.rarity >= 7 ? 'rare' : '');
    say('<b>' + esc(shown) + '</b> +' + fmt(pts.total) + ' · <span class="tag">' + label.name + (v.related ? tx(' · akraba', ' · related') : '') + '</span>' +
      (isNew ? ' <span class="new">' + tx('yeni', 'new') + '</span>' : '') + reuse);
    el.input.value = '';
    checkRewards();
    renderTop(true);
    advance();
  }

  function pass() {
    if (!S.playing || S.busy || S.userPaused) return;
    if (wallet().pass <= 0 && !coinPrice('pass')) { if (market('pass')) { openMarket('pass'); return; } noRight(true); el.input.focus({ preventScroll: true }); return; }
    const paid = coinPrice('pass');
    spend('pass');
    if (paid) window.Coin.bought(paid, el.pass); else restartAnim(el.passCost, 'tick');
    S.streak = 0;
    S.results[S.idx] = { skipped: true };
    say(paid ? tx('Pas geçtin · <b>' + fmt(M.coins()) + '</b> coin\'in kaldı', 'Passed · <b>' + fmt(M.coins()) + '</b> coins left') : tx('Pas geçtin · <b>' + wallet().pass + '</b> pasın kaldı', 'Passed · <b>' + wallet().pass + '</b> left'));
    el.input.value = '';
    renderTop(true);
    advance();
    el.input.focus({ preventScroll: true });
  }

  const HINT_KEY = Dil.k('harfuzyon.hinted');
  /** Yanlış kelimenin uyarısından sonra eldeki ipucu geri gelir: ona hak ya da coin verildi */
  let backT = 0;
  function hintBack() {
    clearTimeout(backT);
    const i = S.idx, r = S.round;
    if (S.hintFor === i) backT = setTimeout(() => { if (S.playing && !S.busy && S.idx === i && S.round === r && S.hintFor === i) say(S.hintText); }, 2600);
  }
  function hint() {
    if (!S.playing || S.busy || S.userPaused) return;
    if (wallet().hint <= 0 && !coinPrice('hint') && market('hint') && !(S.hintFor === S.idx && S.hintText && now() - S.hintAt < 1500)) { openMarket('hint'); return; }
    el.input.focus({ preventScroll: true });
    // Aynı harfte ikinci ipucu başka bir kelime verir. İpucu bittiyse ya da yanlışlıkla çift basıldıysa eldeki ipucu yeniden gösterilir.
    const again = S.hintFor === S.idx && S.hintText;
    const none = wallet().hint <= 0 && !coinPrice('hint');
    if (again && (none || now() - S.hintAt < 1500)) { say(S.hintText); return; }
    if (none) { noRight(false); return; }
    // son verilen ipuçları (önceki oyunlar dahil) tekrar gelmez; başka kelime kalmadıysa yalnız bu oyundakiler elenir
    const old = store.get(HINT_KEY, []), L = S.letters[S.idx];
    const h = C.hintFor(S.main, L, new Set([...S.used, ...S.hinted, ...old]), Math.random, S.hinted) || C.hintFor(S.main, L, new Set([...S.used, ...S.hinted]), Math.random, S.hinted);
    if (!h && again) { say(S.hintText); toast(tx('Bu harf için başka ipucu yok, ipucun eksilmedi', 'No other hint for this letter; you keep your hint')); return; }
    if (!h) { say(tx('Bu harf için ipucu yok, ipucun eksilmedi', 'No hint for this letter; you keep your hint')); return; }
    const paid = coinPrice('hint');
    spend('hint');
    S.hintFor = S.idx; S.hintAt = now();
    S.hinted.push(h.word);
    store.set(HINT_KEY, [h.word, ...old].slice(0, 60));
    S.wordUsedHint = true;
    Sound.play('hint');
    const abc = [...h.word];
    S.hintMask = abc.map((c, i) => (h.at.includes(i) ? C.upper(c) : '_')).join(' ');   // kutu boşken orada da durur: yanlış yazınca ipucu kaybolmasın
    S.hintText = '<span class="hintcard"><span class="hbox" role="img" aria-label="' + tx(abc.length + ' harfli: ', abc.length + ' letters: ') + abc.map((c, i) => (h.at.includes(i) ? C.upper(c) : tx('boş', 'blank'))).join(' ') + '">' + abc.map((c, i) => '<i' + (h.at.includes(i) ? ' class="on"' : '') + '>' + (h.at.includes(i) ? esc(C.upper(c)) : '') + '</i>').join('') + '</span>' +
      (h.clues.length || h.related ? '<span class="hsub">' + (h.related ? '<b>' + tx('Akraba, +30 puan', 'Related, +30 points') + '</b>' : '') + (h.related && h.clues.length ? ' · ' : '') + (h.clues.length ? tx('Yakını: ', 'Think of: ') + h.clues.map(esc).join(', ') : '') + '</span>' : '') + '</span>';
    // İlk gösterişte ne harcandığı da yazar; sonra yalnız ipucu kalır
    say(S.hintText.replace('</i></span>', '</i><span class="hpaid' + (paid ? '' : ' free') + '">' + (paid ? window.Coin.IC + '−' + paid : tx(wallet().hint + ' hakkın kaldı', wallet().hint + ' left')) + '</span></span>'));
    if (paid) window.Coin.bought(paid, el.hint); else restartAnim(el.hintCost, 'tick');
    renderTiles(false);
    requestAnimationFrame(fitGame);
    renderTop(false);
    saveGame();
  }

  /** Boş kalan harfe yazılabilecek bilinen bir kelime: ana kelimenin akrabası, yoksa yaygın bir kelime */
  function exampleFor(letter) {
    const h = C.hintFor(S.main, letter, new Set([...S.used, ...S.hinted]), Math.random, S.hinted);
    return h ? h.word : '';
  }
  // 2.0 (Osman'ın kararı): süre dolunca oyun bitmez. 1 can gider, sıradaki harfe geçilir.
  // 2.0.3: Günün Akrostişi'nde de öyle (önceden orada can gitmiyordu, yalnız harf boş kalıyordu).
  function letterTimeUp() {
    if (!S.playing || S.busy) return;
    stopClock();
    freezeBar(0);
    S.results[S.idx] = { missed: true };
    const miss = S.letters[S.idx], eg = exampleFor(miss);
    S.lastMiss = eg ? { letter: miss, word: eg } : null;
    const egText = eg ? '<span class="eg">' + tx('<b>' + esc(C.upper(miss)) + '</b> ile <b>' + esc(eg) + '</b> yazabilirdin', 'You could have typed <b>' + esc(eg) + '</b>') + '</span>' : '';
    S.wordHadStrike = true;
    S.streak = 0;
    el.input.value = '';
    ev('word', { w: '', ok: false, why: 'timeout', l: S.letters[S.idx], main: S.main, round: S.round, mode: S.mode });
    if (!C.RULES.timeoutCostsLife) {
      say(tx('Süre doldu ·', 'Time\'s up ·') + ' <b>' + esc(C.upper(S.letters[S.idx])) + '</b> ' + tx('boş kaldı', 'left blank'));
      renderTop(false);
      S.busy = true;
      renderTiles(false);
      later(() => { S.busy = false; advance(); }, 700);
      return;
    }
    Sound.play('strike');
    S.strikes++;
    const left = C.RULES.maxStrikes - S.strikes;
    renderTop(false);
    restartAnim(el.lives.children[Math.max(0, left)], 'drop');
    if (left <= 0) {
      S.busy = true;
      S.ending = true;
      el.input.disabled = true;
      say(tx('Süre doldu · canların bitti', 'Time\'s up · no lives left'));
      if (S.mode === 'daily') S.grid.push(gridRow());
      renderTiles(false);
      renderActions();
      later(() => gameOver(tx('Canların bitti', 'Out of lives'), tx('Son harfte süre doldu', 'Time ran out on the last letter')), 900);
      return;
    }
    say(tx('Süre doldu ·', 'Time\'s up ·') + ' <span class="warn">' + (left === 1 ? tx('son canın', 'last life') : left + ' ' + tx('can kaldı', 'lives left')) + '</span>' + egText);
    S.busy = true;
    renderTiles(false);
    later(() => { S.busy = false; advance(); }, 700);
    saveGame();
  }

  function advance() {
    if (!S.playing) return;
    const next = S.results.findIndex((r) => !r);
    if (next === -1) { wordDone(); saveGame(); return; }
    S.idx = next;
    startLetter();
    saveGame();
  }

  function gridRow() {
    return S.results.map((r) => (r && r.word ? r.label : 'miss'));
  }

  function wordDone() {
    S.busy = true;
    stopClock();
    freezeBar(remainingMs() / S.letterMs);
    S.grid.push(gridRow());
    keepPoem();
    const clean = S.results.every((r) => r && r.word) && !S.wordHadStrike && !S.wordUsedHint;
    const bonus = clean ? S.letters.length * C.RULES.wordBonusPerLetter : 0;
    S.score += bonus;
    if (clean) S.tally.perf++;
    checkRewards();
    // Can geri kazanmak zor olmalı: art arda N kusursuz kelime = 1 can. Canlar doluyken seri biriktirilmez.
    const need = C.RULES.cleanWordsForLife;
    S.cleanRun = clean ? S.cleanRun + 1 : 0;
    let lifeBack = false;
    if (S.cleanRun >= need) {
      if (C.RULES.lifeOnCleanWord && S.strikes > 0) { S.strikes--; lifeBack = true; }
      S.cleanRun = 0;
    }
    const runNote = clean && !lifeBack && S.strikes > 0 && S.cleanRun > 0
      ? ' · <span class="muted">' + tx('can için', 'extra life') + ' ' + S.cleanRun + '/' + need + '</span>' : '';
    renderTiles(false);
    renderTop(bonus > 0);
    Sound.play('word');
    if (lifeBack) restartAnim(el.lives.children[C.RULES.maxStrikes - S.strikes - 1], 'drop');
    if (bonus) later(() => say(tx('Kusursuz kelime ·', 'Perfect word ·') + ' <b>+' + fmt(bonus) + '</b>' + (lifeBack ? ' · <span class="warn">' + tx('+1 can', '+1 life') + '</span>' : runNote)), 420);
    later(nextRound, bonus ? 1300 : 900);
  }

  // Oyunun en yüksek puanlı akrostişi bitiş ekranında şiir gibi alt alta gösterilir
  function poemOf() {
    const rows = S.letters.map((ch, i) => ({ ch, r: S.results[i] || {} }));
    const total = rows.reduce((a, x) => a + (x.r.points || 0), 0);
    return { main: S.main, rows, total };
  }
  function keepPoem() {
    const p = poemOf();
    if (p.total > 0 && (!S.bestPoem || p.total > S.bestPoem.total)) S.bestPoem = p;
  }
  function renderPoem() {
    let p = S.bestPoem;
    if (!p) { const cur = poemOf(); if (cur.total > 0) p = cur; }
    if (!p) { el.poem.innerHTML = ''; return; }
    el.poem.innerHTML = '<div class="ph">' + tx('En iyi akrostişin ·', 'Your best acrostic ·') + ' ' + fmt(p.total) + '</div>' + p.rows.map(({ ch, r }) =>
      '<div class="pl' + (r.word ? (r.related ? ' rel' : '') : ' miss') + '"><i>' + esc(C.upper(ch)) + '</i>' +
      '<span>' + (r.word ? esc(r.word) : '—') + '</span>' + (r.word ? '<em>+' + fmt(r.points) + '</em>' : '') + '</div>').join('');
  }

  function strike(msg) {
    Sound.play('strike');
    S.strikes++;
    S.wordHadStrike = true;
    S.streak = 0;
    const left = C.RULES.maxStrikes - S.strikes;
    renderTop(false);
    restartAnim(el.lives.children[left], 'drop');
    if (left <= 0) {
      say(msg);
      if (S.mode === 'daily') S.grid.push(gridRow());
      gameOver(tx('Üç canın da bitti', 'You lost all three lives'), msg);
      return;
    }
    say(msg + ' · <span class="warn">' + (left === 1 ? tx('son canın', 'last life') : left + ' ' + tx('can kaldı', 'lives left')) + '</span>');
    hintBack();
    saveGame();
  }

  function finishDaily() {
    gameOver(tx('Günün Akrostişi tamam', 'Daily Acrostic complete'), '');
  }

  function gameOver(title, lastMsg, instant) {
    S.playing = false;
    const endedMode = S.mode;
    if ((S.extraHint || S.extraPass) && window.Ads) { window.Ads.giveBack(S.extraHint, S.extraPass); S.extraHint = S.extraPass = 0; }
    S.market = false; document.body.classList.remove('market');
    if (S.mode !== 'room') store.del(SAVE_KEY);   // oda oynanırken bekleyen oyun silinmez
    S.busy = true;
    clearTimers();
    el.input.disabled = true;
    const P = M ? M.profile : null;
    const prevBest = P ? P.best : 0;
    const replay = !!(M && S.mode === 'daily' && M.dailyStatus(S.today).played);
    const res = M ? M.endGame({ score: S.score, mode: S.mode, bestCombo: S.maxStreak, guest: !Account.get(), counted: !replay }) : null;
    if (window.Services && window.Services.notePlay) window.Services.notePlay();
    // 2.0.4: mağaza puanlaması yalnız güzel biten oyundan sonra sorulur (oda birinciliği: js/rooms.js)
    if (window.Services && window.Services.noteMood) window.Services.noteMood(!!(res && res.newBest && prevBest > 0) || !!(S.rarest && S.rarest.rarity >= 9));
    // 2.1: puan, haftanın biten görevi ve yeni unvan coin verir; günlüğün tekrarı saymaz
    const coin = window.Coin && !replay ? window.Coin.afterGame({ score: S.score, daily: S.mode === 'daily', words: S.words, fresh: S.newWords.length, rare: S.tally.rare, long: S.tally.long, perf: S.tally.perf, promoted: !!(res && res.promoted) }, S.mode === 'room' && !duel()) : null;
    const goalDone = coin && coin.all && window.Kisisel ? window.Kisisel.weekDone() : '';   // görevlerin hepsi bitti: 5.000 puan
    if (goalDone && S.mode === 'room') toast(goalDone);
    S.userPaused = false;
    const why = S.mode === 'room' ? 'room' : S.mode === 'daily' && S.round >= S.plan.words.length ? 'daily' : S.strikes >= C.RULES.maxStrikes ? 'lives' : 'quit';
    ev('game_end', { mode: S.mode, score: S.score, round: S.round + 1, words: S.words, why });
    if (E) E.flush();
    document.dispatchEvent(new Event('hz:gameend'));
    // 2.0: Harf Odası sonucu oda ekranında gösterilir
    if (S.mode === 'room') {
      const room = S.room;
      document.body.classList.remove('inroom');
      setTimeout(() => { el.input.blur(); room.onEnd({ score: S.score, left: !!S.leftRoom, eliminated: S.strikes >= C.RULES.maxStrikes, round: S.round, words: S.words, list: [...S.used], coin, title: res, poem: S.bestPoem || poemOf() }); }, 700);
      return;
    }
    let dailyRec = null, rank = null;
    if (S.mode === 'daily' && M) {
      rank = M.dailyRankOf(S.score);
      // bitmemiş kelimeleri ızgarada boş göster
      while (S.grid.length < S.plan.words.length) S.grid.push([...S.plan.words[S.grid.length]].map(() => 'miss'));
      dailyRec = M.recordDaily(S.today, { score: S.score, rank: rank.name, grid: S.grid });
    }
    // liderlik: günlükte yalnızca sayılan ilk oyun
    if (S.mode !== 'daily') logScore(S.score, 'endless');
    else if (dailyRec && dailyRec.counted) logScore(S.score, 'daily', S.today);
    // sunucuya: giriş yapılmışsa (günlükte sunucu da yalnızca ilk oyunu sayar)
    if (O && O.user() && (S.mode !== 'daily' || (dailyRec && dailyRec.counted))) {
      // 2.0: oda puanı 'room' olarak gider (rekor ve 24 saat sıralamasına karışmaz, toplam puana girer)
      O.submit(S.score, S.mode === 'daily' ? 'daily' : 'endless', S.mode === 'daily' ? S.today : null, S.used.size, [...S.used]);
    }

    // Başlık ve neden
    lastMsg = String(lastMsg || '').replace(/\s*<button[^>]*class="suggest"[\s\S]*?<\/button>/g, '');
    el.endReason.innerHTML = esc(title) + (lastMsg ? '<br><span class="last">' + lastMsg + '</span>' : '');
    el.endScore.textContent = fmt(S.score);

    // Rekor / derece satırı
    let bestLine = '', bestNew = false;
    if (S.mode === 'daily' && rank) {
      bestLine = tx('Derece:', 'Rank:') + ' ' + rank.name + (rank.next ? ' · ' + tx(rank.next + ' için ' + fmt(rank.toNext), fmt(rank.toNext) + ' to ' + rank.next) : '');
      if (dailyRec && !dailyRec.counted) bestLine += ' ' + tx('· tekrar oyun (sayılmaz)', '· replay (doesn\'t count)');
    } else if (res && res.newBest) {
      bestLine = tx('Yeni rekor', 'New record'); bestNew = true;
    } else if (prevBest > 0) {
      const gap = prevBest - S.score;
      bestLine = gap > 0 && gap <= prevBest * 0.3 ? tx('Rekora ' + fmt(gap) + ' puan kaldı', tx.n(gap, 'point') + ' short of your record') : tx('Rekor', 'Record') + ' ' + fmt(prevBest);
    }
    el.endBest.textContent = bestLine;
    el.endBest.classList.toggle('new', bestNew);
    el.endReason.classList.toggle('lost', S.strikes >= C.RULES.maxStrikes);
    const party = bestNew || (S.mode === 'daily' && dailyRec && dailyRec.counted);
    if (party) later(() => confetti($('confetti'), 28), 250);
    else $('confetti').textContent = '';
    Sound.play(party ? 'record' : 'over');

    // 2.0.4: sade bitiş. Görünen: puan, rekor, en iyi kelime, en çok 2 haber ve düğmeler; gerisi "Oyunun özeti"nde
    const bw = S.bestWord;
    $('endWord').hidden = !bw;
    if (bw) $('endWord').innerHTML = tx('En iyi kelimen', 'Your best word') + ' <b>' + esc(bw.word) + '</b> <em>+' + fmt(bw.points) + '</em>';
    // 2.1: kaçırdığın kelime. Süresi dolan son harfe yazılabilecek bir kelime; dokununca kelime kartı açılır
    let mb = $('endMiss');
    if (!mb) { mb = document.createElement('button'); mb.id = 'endMiss'; mb.type = 'button'; mb.className = 'endmiss'; $('endWord').insertAdjacentElement('afterend', mb); mb.addEventListener('click', () => { if (window.V2 && mb.dataset.w) window.V2.wordCard(mb.dataset.w); }); }
    const lm = S.lastMiss;
    mb.hidden = !lm;
    if (lm) { mb.dataset.w = lm.word; mb.innerHTML = tx('Kaçırdığın: <i>' + esc(C.upper(lm.letter)) + '</i> ile <b>' + esc(lm.word) + '</b>', 'You missed: <i>' + esc(C.upper(lm.letter)) + '</i> for <b>' + esc(lm.word) + '</b>') + ' <em>+' + fmt(C.rarityPoints(C.DICT.get(lm.word) || 1)) + '</em>'; }
    if (window.Coin) window.Coin.paintEnd(coin);
    const news = [], hl = [];
    if (goalDone) news.push(esc(goalDone));
    if (res && res.promoted) news.push((res.after.icon || '⭐') + ' ' + tx('Yeni unvan:', 'New title:') + ' ' + esc(res.after.name));
    if (dailyRec && dailyRec.counted) {
      if (dailyRec.usedFreeze) news.push(tx('🧊 Seri koruması kullanıldı', '🧊 Streak freeze used'));
      if (dailyRec.streak > 1) news.push('🔥 ' + dailyRec.streak + ' ' + tx('gün seri', 'day streak') + (dailyRec.earnedFreeze ? ' ' + tx('· 1 seri koruması kazandın', '· streak freeze earned') : ''));
    }
    $('endNews').innerHTML = news.slice(0, 2).map((x) => '<li>' + x + '</li>').join('');
    if (S.rewarded) hl.push(tx('Kazandın:', 'You earned:') + ' <b>' + ['hint', 'pass'].map((k) => { const n = C.RULES.rewards.slice(0, S.rewarded).reduce((a, r) => a + r[k], 0); return n ? tx(n + (k === 'hint' ? ' ipucu' : ' pas'), k === 'hint' ? tx.n(n, 'hint') : tx.n(n, 'pass', 'passes')) : ''; }).filter(Boolean).join(', ') + '</b>');
    if (S.newWords.length) hl.push('<button type="button" class="linkbtn acc" id="newWordsBtn">' + tx('Deftere ' + S.newWords.length + ' yeni kelime', tx.n(S.newWords.length, 'new word') + ' in your Word Book') + ' ›</button>');
    if (S.rarest && S.rarest.rarity >= 5) hl.push(tx('En nadir:', 'Rarest:') + ' <b>' + esc(S.rarest.word) + '</b> · ' + C.rarityLabel(S.rarest.rarity).name);
    el.endHighlights.innerHTML = hl.map((h) => '<li>' + h + '</li>').join('');
    const nw = $('newWordsBtn');
    if (nw) { const list = S.newWords.slice(); nw.addEventListener('click', () => window.V2 && window.V2.openBook({ only: list })); }
    renderPoem();
    $('endMore').open = false;

    // Unvan ilerlemesi
    if (res) {
      el.endTitleName.textContent = res.promoted ? tx('Yeni unvan:', 'New title:') + ' ' + res.after.name : res.after.name;
      el.endXp.textContent = replay ? tx('Tekrar oyun · puan eklenmez', 'Replay · no points added') : '+' + fmt(S.score) + ' ' + tx('puan', 'points');
      el.endXpFill.style.transform = 'scaleX(' + res.before.progress.toFixed(3) + ')';
      el.endTitleNext.textContent = res.after.next ? tx(res.after.next + ' için ' + fmt(res.after.toNext) + ' puan', tx.n(res.after.toNext, 'point') + ' to ' + res.after.next) : tx('En yüksek unvan', 'Highest title');
      later(() => { el.endXpFill.style.transform = 'scaleX(' + (res.promoted ? 1 : res.after.progress).toFixed(3) + ')'; }, 950);
    }
    $('endTitle').hidden = !res;

    // Paylaşım: günün oyunu ve yeni rekor
    el.share.hidden = !(S.mode === 'daily' || bestNew);
    el.share.textContent = S.mode === 'daily' ? tx('Sonucu paylaş', 'Share result') : tx('Rekoru paylaş', 'Share record');
    el.share.parentNode.classList.toggle('rec', !el.share.hidden);
    el.again.textContent = S.mode === 'daily' ? tx('Oyuna başla', 'Start playing') : tx('Tekrar oyna', 'Play again');

    setTimeout(async () => {
      el.input.blur();
      // 2.0: sonsuz oyunda geçiş reklamı (js/ads.js); Günün Akrostişi'nde reklam yok. 2.0.3: bitiş ekranından önce çıkar.
      // Arada bir (10 oyunda bir) Harfüzyon+ tanıtımı; o oyunun sonunda reklam gösterilmez
      const away = S.away; S.away = false;   // uygulamadan çıkılarak biten oyunun sonunda reklam ve tanıtım yok
      const promo = !away && !!(window.Plus && window.Plus.afterGame());
      let shown = false;
      if (window.Ads) {
        window.Ads.hintOffer(false);
        if (endedMode === 'endless' && !away) { try { shown = await window.Ads.beforeEnd(promo); } catch (e) { /* reklam bitiş ekranını hiçbir zaman engellemez */ } }
      }
      if (S.playing) return;
      show(el.end);
      el.end.scrollTop = 0;
      el.again.focus({ preventScroll: true });
      if (shown && window.Plus) window.Plus.adShown();
      if (endedMode === 'endless' && window.Ads && !shown && !promo) window.Ads.hintOffer(true);
    }, instant ? 0 : 900);
  }

  // 2.0.3: paylaşım kartları (js/paylas.js)
  function shareResult() {
    if (!window.Paylas) return;
    if (S.mode !== 'daily') { window.Paylas.record(S.score, S.rarest && S.rarest.rarity >= 5 ? S.rarest.word : ''); return; }
    const r = M.profile.daily.results[S.today] || { score: S.score, rank: M.dailyRankOf(S.score).name, grid: S.grid };
    window.Paylas.daily({ key: S.today, score: r.score, rank: r.rank, streak: M.dailyStatus(S.today).streak, grid: r.grid });
  }

  // ---------- Puanlama ve defter ekranları ----------
  const HELP_EN = { 1: 'house, water, book', 2: 'spoon, pencil', 3: 'kettle, lantern', 4: 'ivy, gazelle', 5: 'gossamer', 6: 'zephyr', 7: 'penumbra', 8: 'susurrus', 9: 'petrichor' };
  function renderHelp() {
    const rows = [];
    const ex = Dil.en ? HELP_EN : { 1: 'ev, su, kitap', 2: 'kaşık, tencere', 3: 'leylek', 4: 'sarmaşık', 5: 'girift', 6: 'hercai', 7: 'zemheri', 9: 'lahza, efsunkar' };
    for (let r = 1, a; r <= 10; r++) {
      a = r; while (r < 10 && C.rarityPoints(r + 1) === C.rarityPoints(a)) r++;   // aynı puanlı kademeler tek satır (İngilizce)
      const e = [ex[a], r > a && ex[r]].filter(Boolean).join(', ');
      rows.push('<tr><td>' + (r > a ? a + '–' + r : r) + ' · ' + C.rarityLabel(r).name + (e ? ' <i>(' + e + ')</i>' : '') + '</td><td>' + C.rarityPoints(r) + '</td></tr>');
    }
    $('rarityTable').innerHTML = rows.join('');
    if (M) $('titleLadder').textContent = M.TITLES.map((t) => t.name + (t.xp ? ' ' + fmt(t.xp) : '')).join(' → ') + tx(' XP. Her oyunda kazandığın puan XP olarak birikir.', ' XP. The points you earn in every game add up as XP.');
  }
  function renderBook() {
    if (!M) return;
    const c = M.collection(C.rarityLabel);
    const P = M.profile;
    $('bookSummary').textContent = c.total ? tx('Bugüne kadar', 'Different words found so far:') + ' ' + fmt(c.total) + ' ' + tx('farklı kelime buldun.', '.') : tx('Henüz kelime yok. Oynadıkça bulduğun her kelime buraya yazılır.', 'No words yet. Every word you find while playing is saved here.');
    const order = [['yaygin', tx('yaygın', 'common')], ['bilinen', tx('bilinen', 'familiar')], ['nadir', tx('nadir', 'rare')], ['cok', tx('çok nadir', 'very rare')], ['hazine', tx('hazine', 'treasure')]];
    $('bookCounts').innerHTML = order.map(([k, n]) => '<div><b>' + fmt(c.counts[k] || 0) + '</b>' + n + '</div>').join('');
    const top = c.top.filter(([, r]) => r >= 5).slice(0, 60);
    $('bookChips').innerHTML = top.length
      ? top.map(([w, r]) => '<span class="chip' + (r >= 9 ? ' r9' : r >= 7 ? ' r7' : '') + '" title="' + C.rarityLabel(r).name + '">' + esc(w) + '</span>').join('')
      : '<p>' + tx('Nadir kelime bulunca burada görünür.', 'Rare words you find appear here.') + '</p>';
    const st = [];
    if (P.best) st.push(tx('Oyun rekoru:', 'Best game:') + ' <b>' + fmt(P.best) + '</b>');
    if (P.stats.bestWord) st.push(tx('En yüksek puanlı kelime:', 'Highest-scoring word:') + ' <b>' + esc(P.stats.bestWord.word) + '</b> · ' + fmt(P.stats.bestWord.points));
    if (P.stats.bestCombo) st.push(tx('En uzun seri:', 'Longest streak:') + ' <b>' + P.stats.bestCombo + '</b>');
    if (P.daily.best) st.push(tx('En uzun günlük seri:', 'Longest daily streak:') + ' <b>' + tx(P.daily.best + ' gün', tx.n(P.daily.best, 'day')) + '</b>' + (P.daily.freeze ? ' ' + tx('· 1 seri koruması hazır', '· 1 streak freeze ready') : ''));
    st.push(tx('Oyun:', 'Games:') + ' <b>' + fmt(P.games) + '</b> ' + tx('· Toplam XP:', '· Total XP:') + ' <b>' + fmt(P.xp) + '</b>');
    $('bookStats').innerHTML = st.map((x) => '<li>' + x + '</li>').join('');
  }
  function openPanel(sc, render) {
    sc.style.transition = sc.style.transform = sc.style.opacity = ''; // kaydırarak kapatmadan kalan iz
    render();
    show(sc);
    sc.scrollTop = 0;
    const back = sc.querySelector('[data-back]');
    if (back) back.focus({ preventScroll: true });
  }
  // Geri: alt sayfadan (Puanlama) açıldığı yere, değilse ana menüye
  let panelFrom = null;
  function goBack() {
    const from = panelFrom;
    panelFrom = null;
    if (from === el.profile && !el.help.classList.contains('hidden')) openPanel(el.profile, renderProfile);
    else toMenu();
  }
  // Aşama 17: panellerde soldan sağa kaydırınca geri (Defter, Sıralama, Profil, Puanlama)
  function swipeBack(sc) {
    let x0 = 0, y0 = 0, t0 = 0, dx = 0, mode = '';
    const reset = (animate) => {
      sc.style.transition = animate ? 'transform .2s ease, opacity .2s ease' : '';
      sc.style.transform = ''; sc.style.opacity = '';
      if (animate) setTimeout(() => { sc.style.transition = ''; }, 220);
    };
    sc.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1 || e.target.closest('input, textarea, .cropper, .noswipe')) { mode = 'off'; return; }
      x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now(); dx = 0; mode = '';
    }, { passive: true });
    sc.addEventListener('touchmove', (e) => {
      if (mode === 'off' || mode === 'v') return;
      const mx = e.touches[0].clientX - x0, my = e.touches[0].clientY - y0;
      if (!mode) {
        if (Math.abs(mx) < 12 && Math.abs(my) < 12) return;
        mode = mx > 0 && mx > Math.abs(my) * 1.3 ? 'h' : 'v';
        if (mode === 'v') return;
      }
      dx = Math.max(0, mx);
      sc.style.transition = 'none';
      sc.style.transform = 'translateX(' + dx + 'px)';
      sc.style.opacity = String(1 - Math.min(0.5, dx / (sc.clientWidth * 1.6)));
      if (e.cancelable) e.preventDefault();
    }, { passive: false });
    const end = () => {
      if (mode !== 'h') { mode = ''; return; }
      mode = '';
      const fast = dx > 40 && dx / Math.max(1, Date.now() - t0) > 0.5;
      if (dx > Math.min(110, sc.clientWidth * 0.28) || fast) {
        sc.style.transition = 'transform .18s ease-out, opacity .18s ease-out';
        sc.style.transform = 'translateX(' + sc.clientWidth + 'px)';
        sc.style.opacity = '0';
        setTimeout(() => { goBack(); setTimeout(() => { if (sc.classList.contains('hidden')) reset(false); }, 450); }, 170);
      } else reset(true);
    };
    sc.addEventListener('touchend', end);
    sc.addEventListener('touchcancel', () => { if (mode === 'h') reset(true); mode = ''; });
  }
  function toMenu() {
    panelFrom = null;
    if (!S.playing) restoreGame();   // odaya girmeden önce yarım kalan oyun
    renderStart();
    show(el.start);
    (el.startBtn.disabled ? el.dailyBtn : el.startBtn).focus({ preventScroll: true });
  }

  // ---------- 2.0 Kâşif: kelimeyi dünyada ilk bulan ----------
  // Yalnız oyun sırasında, senin için yeni ve nadir (hazine) bir kelimede sorulur. Sunucu "kimse bulmamış" derse
  // kısa bir animasyon çıkar ve kelime Defter'inde 🧭 ile işaretlenir. Başkalarının kâşif olduğu kelimeler gösterilmez.
  // Test sürümünde sunucu işlevi yoksa: senin için yeni her hazine kelime kâşif sayılır.
  const KASIF_KEY = 'harfuzyon.kasif';
  const kasifOf = () => store.get(KASIF_KEY, {});
  function kasifCheck(word, rarity) {
    if (rarity < 9 || kasifOf()[Dil.w(word)]) return;
    const ask = O && O.claimDiscovery ? O.claimDiscovery(word) : Promise.resolve(null);
    ask.then((got) => {
      if (got === false) return;                               // sunucu: başkası daha önce bulmuş
      if (got === null && !(window.V2 && window.V2.TEST)) return; // sunucu yoksa yalnız test sürümünde
      const k = kasifOf(); k[Dil.w(word)] = Date.now(); store.set(KASIF_KEY, k);
      ev('kasif', { w: word });
      kasifShow(word);
      if (window.V2 && window.V2.Notifs) window.V2.Notifs.add({ icon: '🧭', title: tx('Kâşif oldun!', 'You\'re a discoverer!'), text: tx(word + ' kelimesini dünyada ilk sen buldun. Defterinde işaretli.', 'You are the first person in the world to find “' + word + '”. It is marked in your Word Book.') });
    });
  }
  function kasifShow(word) {
    const d = document.createElement('div');
    d.className = 'kasif';
    d.setAttribute('role', 'status');
    d.innerHTML = '<span class="kx">' + (window.V2 ? window.V2.ic('compass') : '') + '</span><b>' + tx('KÂŞİF!', 'DISCOVERER!') + '</b><span>' + tx('<i>' + esc(word) + '</i> kelimesini dünyada ilk sen buldun', 'You are the first in the world to find <i>' + esc(word) + '</i>') + '</span>';
    document.body.appendChild(d);
    if (Sound && Sound.play) try { Sound.play('record'); } catch (e) {}
    setTimeout(() => d.remove(), 2600);
  }

  // ---------- Duraklat / devam et ----------
  function freezeClock() {
    if (S.pausedAt) return;
    S.pausedAt = now();
    if (!S.busy) { stopClock(); freezeBar(remainingMs() / S.letterMs); }
  }
  function thawClock() {
    if (!S.pausedAt || S.userPaused || document.hidden) return;
    S.letterStart += now() - S.pausedAt;
    S.pausedAt = 0;
    if (!S.busy) runClock();
  }
  // Bir oyunda en çok 2 durdurma (Şamil, 28 Aralık 2026); son hak da kullanılınca durdur düğmesi kalkar.
  // Dururken ana kelime görünmez, yazılmaz da: durdurup düşünmek avantaj olmasın.
  const PAUSE_IC = $('pauseBtn').innerHTML;
  const EXIT_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="M10 8l-4 4 4 4M6 12h10"/></svg>';
  function renderPauseBtn() {
    const b = $('pauseBtn'), room = S.mode === 'room';
    b.style.visibility = S.playing && !room && S.pausesLeft <= 0 ? 'hidden' : '';
    if (b.dataset.room !== String(room)) { b.dataset.room = String(room); b.innerHTML = room ? EXIT_IC : PAUSE_IC; b.setAttribute('aria-label', room ? tx('Odadan ayrıl', 'Leave the room') : tx('Oyunu durdur', 'Pause the game')); }
  }
  function pauseGame() {
    // emniyet: oda oyunu bittiği hâlde oyun ekranı açık kaldıysa çıkış düğmesi her zaman menüye götürür
    if (!S.playing && S.mode === 'room') { toMenu(); return; }
    if (!S.playing || S.userPaused || S.ending) return;
    // Harf Odası'nda süre durmaz (herkes aynı anda oynuyor): durdur yerine "odadan ayrıl" sorulur
    if (S.mode === 'room') {
      if (!window.V2) return;
      el.input.blur();
      window.V2.sheet('<h3>' + (duel() ? tx('Düelloyu bitir?', 'End the duel?') : tx('Odadan ayrılmak istiyor musun?', 'Leave the room?')) + '</h3><p class="muted">' + (duel() ? tx('Süre akıyor. Çıkarsan şu anki puanın sayılır, bir daha oynanmaz.', 'The clock is running. If you leave, your current score counts and you can\'t play again.') : tx('Süre akmaya devam ediyor. Ayrılırsan o ana kadarki puanın sıralamada kalır; oda bitince sonucun bildirimlere gelir.', 'The clock is still running. If you leave, your score so far stays in the ranking and your result arrives in notifications when the room ends.')) + '</p>' +
        '<button class="opt" type="button" data-stay>' + tx('Oyuna dön', 'Back to game') + '</button><button class="opt danger" type="button" data-leave>' + (duel() ? tx('Bitir', 'End') : tx('Odadan ayrıl', 'Leave the room')) + '</button>', (w, done) => {
        w.querySelector('[data-stay]').addEventListener('click', () => { done(); el.input.focus({ preventScroll: true }); });
        w.querySelector('[data-leave]').addEventListener('click', () => { done(); if (S.playing) { S.leftRoom = true; stopClock(); gameOver(tx('Odadan ayrıldın', 'You left the room'), '', true); } });
      });
      return;
    }
    if (S.pausesLeft <= 0) return;
    S.pausesLeft--;
    hold();
  }
  /** Oyunu bekletir (durdur düğmesi) */
  function hold() {
    S.userPaused = true;
    freezeClock();
    el.input.blur();
    $('pauseInfo').innerHTML = '<span class="pleft">' + tx('Kalan durdurma hakkın:', 'Pauses left:') + ' <b>' + S.pausesLeft + '</b></span><span class="pstat">' + fmt(S.score) + ' ' + tx('puan ·', 'points ·') + ' ' + tx((C.RULES.maxStrikes - S.strikes) + ' can', tx.n(C.RULES.maxStrikes - S.strikes, 'life', 'lives')) + ' · ' + tx((S.round + 1) + '. kelime', 'word ' + (S.round + 1)) + '</span>' +
      (S.mode === 'endless' && window.Coin ? '<span class="pcoin">' + window.Coin.IC + '<b>' + fmt(M.coins()) + '</b> · ' + tx(wallet().hint + ' ipucu, ' + wallet().pass + ' pas', tx.n(wallet().hint, 'hint') + ', ' + tx.n(wallet().pass, 'pass', 'passes')) + '</span>' : '');
    renderPauseBtn();
    show(el.pause);
    $('resumeGameBtn').focus({ preventScroll: true });
    saveGame();
  }
  function resumeGame() {
    if (!S.playing) return;
    // gece yarısını geçen Günün Akrostişi sürdürülmez; o günün sonucu olarak yazılır
    if (S.mode === 'daily' && S.today !== C.dayKey()) { stopClock(); gameOver(tx('Günün Akrostişi yenilendi', 'A new Daily Acrostic is out'), tx('Yarım kalan oyunun o anki puanınla bitti.', 'Your unfinished game ended with the score you had.'), true); return; }
    S.userPaused = S.market = false;
    document.body.classList.remove('market');
    renderPauseBtn();
    show(null);
    el.input.focus({ preventScroll: true }); // dokunma anında: klavye açılsın
    if (S.pendingNext) { S.pendingNext = false; S.pausedAt = 0; say(''); nextRound(); saveGame(); return; }
    if (S.pendingLetter) { S.pendingLetter = false; S.pausedAt = 0; startLetter(); saveGame(); return; }
    thawClock();
    renderTiles(false);
    renderActions();
  }

  // ---------- Aşama 17: süren oyunu kaydet; uygulama kapanıp açılınca "Kaldığın yerden devam" kalsın ----------
  const SAVE_KEY = Dil.k('harfuzyon.save');
  const SAVE_V = 1;
  const SAVE_FIELDS = ['mode', 'today', 'score', 'streak', 'maxStreak', 'strikes', 'round', 'main', 'letters', 'results', 'idx', 'gold',
    'recent', 'letterMs', 'wordHadStrike', 'wordUsedHint', 'rewarded', 'cleanRun', 'bestPoem', 'bestWord', 'rarest', 'newWords', 'grid', 'words', 'extraHint', 'extraPass', 'pausesLeft', 'shopOpens', 'boughtUsed', 'tally', 'hinted', 'firstGame'];
  function saveGame() {
    if (S.mode === 'room') return;
    if (!S.playing || S.ending || !S.main) { store.del(SAVE_KEY); return; }
    const snap = { v: SAVE_V, at: Date.now(), used: [...S.used], remaining: Math.round(remainingMs()) };
    SAVE_FIELDS.forEach((k) => { snap[k] = S[k]; });
    snap.held = !!S.userPaused;
    // kelime bitti, yeni kelimeye geçiş bekleniyor: açılışta yeni kelimeden başlar
    snap.pendingNext = S.busy && S.results.every((r) => r);
    store.set(SAVE_KEY, snap);
  }
  function restoreGame() {
    const snap = store.get(SAVE_KEY, null);
    if (!snap || snap.v !== SAVE_V || !snap.main || !Array.isArray(snap.letters) || !snap.letterMs) { store.del(SAVE_KEY); return false; }
    reset(snap.mode);
    SAVE_FIELDS.forEach((k) => { if (k in snap) S[k] = snap[k]; });
    if (S.mode === 'daily') S.plan = C.dailyPlan(S.today);
    S.used = new Set(snap.used || []);
    S.playing = true;
    S.userPaused = true;
    S.pendingNext = !!snap.pendingNext;
    S.busy = S.pendingNext;
    // süre dolduktan sonra, sıradaki harfe geçmeden kapanmış: sıradaki harften başlar
    if (!S.pendingNext && S.results[S.idx]) { S.idx = S.results.findIndex((r) => !r); S.pendingLetter = true; }
    S.pausedAt = now();
    S.letterStart = S.pausedAt - (S.letterMs - Math.max(1000, Math.min(S.letterMs, snap.remaining || 0)));
    el.input.disabled = false;
    renderTop(false);
    renderTiles(true);   // taşlar baştan kurulur: yeni açılışta ekranda hiç taş yok
    freezeBar(S.pendingNext ? 0 : remainingMs() / S.letterMs);
    renderPauseBtn();
    // oyun sürerken kapanmış (çökme, zorla kapatma): uygulamadan çıkmak gibi oyunu bitirir (açılışta, aşağıda)
    S.crashed = !snap.held;
    return true;
  }

  // ---------- Liderlik (demo: diğer oyuncular örnek veri) ----------
  const NAMES = Dil.en ? ['Emma', 'Liam', 'Olivia', 'Noah', 'Ava', 'Ethan', 'Mia', 'Lucas', 'Sofia', 'Leo', 'Chloe', 'Jack', 'Grace', 'Owen', 'Ruby', 'Henry', 'Ella', 'Max', 'Nora', 'Finn', 'Isla', 'Theo', 'Lily', 'Oscar', 'Zoe', 'Sam', 'Ivy', 'Ben', 'Lucy', 'Adam'] : ['Elif', 'Mert', 'Zeynep', 'Emir', 'Defne', 'Kerem', 'Ece', 'Arda', 'Duru', 'Kaan', 'Ada', 'Yusuf', 'Nehir', 'Ege', 'Selin', 'Baran', 'Irmak', 'Deniz', 'Asya', 'Alp', 'Lina', 'Efe', 'Mira', 'Can', 'Su', 'Aras', 'Ela', 'Tuna', 'Naz', 'Ozan'];
  const INIT = Dil.en ? 'ABCDEFGHIJKLMNOPRSTUVWYZ' : 'ABCÇDEFGHİKLMNOÖPRSŞTUÜVYZ';
  function seeded(seed) { let x = 0; for (const ch of seed) x = (x * 31 + ch.charCodeAt(0)) >>> 0; return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; }; }
  function sampleBoard(kind) {
    const day = C.dayKey();
    const rnd = seeded(kind + ':' + (kind === 'all' ? 'genel' : day));
    const top = { all: 240000, day: 5200, daily: 4800 }[kind];
    const n = kind === 'all' ? 40 : 32;
    const rows = [];
    for (let i = 0; i < n; i++) {
      const name = NAMES[Math.floor(rnd() * NAMES.length)] + ' ' + INIT[Math.floor(rnd() * INIT.length)] + '.';
      rows.push({ name, score: Math.round(top * Math.pow(0.9, i) * (0.92 + rnd() * 0.16)) });
    }
    return rows;
  }
  function myRecord(kind) {
    const list = store.get(Dil.k('harfiyen.scores'), []);
    const cut = Date.now() - 24 * 3600 * 1000, today = C.dayKey();
    let best = 0;
    for (const r of list) {
      if (kind === 'day' && r.m === 'endless' && r.t >= cut) best = Math.max(best, r.s);
      if (kind === 'all' && r.m === 'endless') best = Math.max(best, r.s);
      if (kind === 'daily' && r.m === 'daily' && r.d === today) best = Math.max(best, r.s);
    }
    // 2.0: Genel sıralama toplam puana göre
    if (kind === 'all') return M ? M.profile.xp : 0;
    return best;
  }
  let boardKind = 'day';
  const BOARD_TOP = 30;
  let boardSeq = 0;
  const KIND_LABEL = { day: tx('son 24 saatteki', 'last 24 hours'), all: tx('genel', 'all-time'), daily: tx('bugünkü Günün Akrostişi', 'Daily Acrostic') };
  const G_LOGO = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
  // Apple'ın kendi logosu: sistem yazı tipindeki (SF) U+F8FF harfinin çizimi, elle çizilmedi
  const A_LOGO = '<svg viewBox="0 0 19.51 24" aria-hidden="true"><path fill="currentColor" d="M14.14 5.8Q14.48 5.8 15.3 5.91Q16.12 6.02 17.11 6.52Q18.09 7.03 18.89 8.19Q18.85 8.23 18.44 8.52Q18.04 8.8 17.55 9.35Q17.05 9.9 16.68 10.75Q16.31 11.59 16.31 12.75Q16.31 14.08 16.78 15.01Q17.25 15.94 17.88 16.5Q18.51 17.07 18.99 17.33Q19.48 17.59 19.51 17.61Q19.5 17.67 19.12 18.71Q18.74 19.74 17.87 21.01Q17.11 22.11 16.24 23.04Q15.37 23.97 14.14 23.97Q13.32 23.97 12.8 23.73Q12.27 23.49 11.71 23.25Q11.16 23.01 10.21 23.01Q9.3 23.01 8.69 23.26Q8.08 23.5 7.53 23.75Q6.98 24 6.24 24Q5.11 24 4.26 23.1Q3.4 22.21 2.51 20.95Q1.47 19.47 0.74 17.32Q0 15.18 0 13Q0 10.66 0.88 9.08Q1.76 7.49 3.15 6.68Q4.53 5.86 6.02 5.86Q6.81 5.86 7.5 6.12Q8.2 6.38 8.81 6.64Q9.42 6.9 9.92 6.9Q10.4 6.9 11.03 6.62Q11.67 6.34 12.46 6.07Q13.25 5.8 14.14 5.8ZM13.29 3.84Q12.69 4.56 11.78 5.05Q10.86 5.54 10.04 5.54Q9.87 5.54 9.72 5.51Q9.7 5.46 9.69 5.34Q9.67 5.21 9.67 5.08Q9.67 4.15 10.07 3.27Q10.48 2.4 10.99 1.83Q11.64 1.05 12.63 0.54Q13.62 0.03 14.51 0Q14.56 0.2 14.56 0.48Q14.56 1.41 14.21 2.28Q13.85 3.16 13.29 3.84Z"/></svg>';
  // 2.0: giriş için koşulların ve kullanım verisinin onayı şart (kutu işaretlenmeden giriş başlamaz)
  // Kutu her girişte boş gelir (hazır işaretli onay sayılmaz). 2.0.3 metni: kelimeler hesapla birlikte; sunucuya words_consent ile yazılır (js/services.js)
  const CONSENT_KEY = 'harfuzyon.consent', CONSENT_NEW = 'harfuzyon.consent.words';
  function signinButtons() {
    return '<label class="consent"><input type="checkbox"><span>' + tx('<a href="kosullar.html" target="_blank" rel="noopener">Koşulları</a>, <a href="gizlilik.html" target="_blank" rel="noopener">gizliliği</a> ve kelimelerimin hesabımla saklanıp incelenmesini kabul ediyorum.', 'I accept the <a href="terms.html" target="_blank" rel="noopener">Terms</a> and the <a href="privacy.html" target="_blank" rel="noopener">Privacy Policy</a>, and agree that my words are stored with my account and reviewed.') + '</span></label>' +
      '<button class="sbtn google" type="button" data-provider="google">' + G_LOGO + '<span>' + tx('Google ile giriş yap', 'Sign in with Google') + '</span></button>' +
      '<button class="sbtn apple" type="button" data-provider="apple">' + A_LOGO + '<span>' + tx('Apple ile giriş yap', 'Sign in with Apple') + '</span></button>';
  }
  function bindSignin(root) {
    root.querySelectorAll('[data-provider]').forEach((b) => b.addEventListener('click', () => doSignin(b.dataset.provider, b)));
  }
  function doSignin(provider, btn) {
    const box = btn && btn.parentElement && btn.parentElement.querySelector('.consent input');
    if (box && !box.checked) {
      toast(tx('Giriş için önce onay kutusunu işaretle.', 'Tick the consent box first to sign in.'));
      const l = box.closest('.consent'); l.classList.remove('need'); void l.offsetWidth; l.classList.add('need');
      return;
    }
    if (box) { if (window.Services && window.Services.sendEvents) window.Services.sendEvents(); store.set(CONSENT_KEY, Date.now()); store.set(CONSENT_NEW, Date.now()); if (E) E.setEnabled(true); }
    if (btn) { btn.disabled = true; btn.classList.add('busy'); }
    Promise.resolve(Account.signIn(provider)).then(() => {
      if (!Account.online) { renderProfile(); if (!el.board.classList.contains('hidden')) renderBoard(); }
      // Uygulamada giriş ayrı bir tarayıcı penceresinde açılır; vazgeçilirse düğme tekrar kullanılabilsin
      else if (O && O.native && btn) { btn.disabled = false; btn.classList.remove('busy'); }
    }).catch(() => {
      if (btn) { btn.disabled = false; btn.classList.remove('busy'); }
      toast(tx('Giriş başlatılamadı. İnternet bağlantını kontrol et.', 'Could not start sign-in. Check your internet connection.'));
    });
  }
  let toastTimer = 0;
  function toast(msg) {
    let t = $('toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg;
    // 2.0.4: ekranlarda altta çıkar, başlığı örtmez. Oyunda ve klavye açıkken üstte kalır.
    const f = document.activeElement, typing = f && /^(INPUT|TEXTAREA)$/.test(f.nodeName) && !/checkbox|radio|range/.test(f.type);
    t.classList.toggle('low', !typing && !!document.querySelector('.v2layer.open, body.onscreen'));
    t.hidden = false;
    restartAnim(t, 'show');
    // 2.0: animasyonun son karesine güvenme: süre dolunca öğeyi tamamen kaldır (hareket azaltma açıkken de)
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.classList.remove('show'); t.hidden = true; }, 3300);
  }
  const avatarHtml = (src, name) => src ? '<img src="' + esc(src) + '" alt="" loading="lazy" decoding="async">' : esc(C.upper(String(name || '?').slice(0, 1)));
  // Harfüzyon+ işareti: mor rozet içinde altın taç. Harf değil çizim: yazı tipine göre kaymaz.
  const PLUS_MARK = '<span class="ptag" role="img" aria-label="' + tx('Harfüzyon+ üyesi', 'Letter Fusion+ member') + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.6 8.2l4.3 3.3L12 5.2l4.1 6.3 4.3-3.3-1.6 9.6H5.2z" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg></span>';
  const boardItem = (r, i) => '<li class="' + (r.rank <= 3 ? 'm' + r.rank : '') + (r.me ? ' me' : '') + (r.pid && !r.me ? ' rep' : '') + (r.plus ? ' plus' : '') + '" style="--i:' + Math.min(i, 12) + '"' +
    (r.pid && !r.me ? ' data-pid="' + esc(r.pid) + '" data-name="' + esc(r.name) + '" data-score="' + r.score + '" data-av="' + esc(r.avatar || '') + '"' + (r.plus ? ' data-plus="1"' : '') + ' role="button" tabindex="0" aria-label="' + esc(r.name) + ', ' + fmt(r.score) + ' ' + tx('puan. Profil, gizle ve bildir için dokun"', 'points. Tap for profile, block and report"') : '') +
    '><span class="rk">' + r.rank + '</span><span class="av" aria-hidden="true">' + avatarHtml(r.avatar, r.name) + '</span><span class="nm">' + (r.plus ? '<span class="nmt">' : '') + esc(r.name) + (r.me ? tx(' (sen)', ' (you)') : '') + (r.plus ? '</span>' + PLUS_MARK : '') + '</span><span class="sc">' + fmt(r.score) + '</span></li>';
  /** 2.0.4: "sen" kartı sırayı tekrar etmek yerine bir üst sıra için gerekeni yazar */
  function climb(rows, mine) {
    const up = rows.filter((r) => !r.me && r.score > mine.score).sort((a, b) => a.score - b.score)[0];
    if (!up) return tx('<b class="inl">Zirvedesin!</b>', '<b class="inl">You are at the top!</b>');
    const near = up.rank >= mine.rank - 1, gap = up.score - mine.score + 1;
    const to = near ? tx('Bir üst sıra', 'the next place') : tx(up.rank + '. sıra', 'place ' + up.rank);
    if (boardKind === 'all') return tx(to + ' için <b class="inl">' + fmt(gap) + '</b> puan kaldı', '<b class="inl">' + tx.n(gap, 'point') + '</b> to ' + to);
    if (boardKind === 'daily') return tx(to + ': <b class="inl">' + fmt(up.score) + '</b> puan', 'Score for ' + to + ': <b class="inl">' + fmt(up.score) + '</b>');
    return tx(to + ' için tek oyunda <b class="inl">' + fmt(up.score + 1) + '</b> puan yap', 'Score <b class="inl">' + fmt(up.score + 1) + '</b> in one game to reach ' + to);
  }
  const isPlus = () => !!(window.Plus && window.Plus.active());
  function paintBoard(rows) {
    // 2.0: bu cihazda gizlenen oyuncular listede görünmez (Ayarlar → Gizlediğim oyuncular'dan geri açılır)
    if (M) rows = rows.filter((r) => r.me || !r.pid || !M.isHidden(r.pid));
    // Aşama 17: her sekmede ilk 30; herkes kendi rekoruyla bir kez yer alır
    const top = rows.filter((r) => r.rank <= BOARD_TOP).slice(0, BOARD_TOP);
    const mine = rows.find((r) => r.me);
    let html = top.map(boardItem).join('');
    if (mine && !top.includes(mine)) html += '<li class="gap" aria-hidden="true">⋯</li>' + boardItem(mine, BOARD_TOP + 1).replace('<li class="', '<li class="stick ');
    if (!rows.length) html = '<li class="gap">' + (boardKind === 'daily' ? tx('Bugün henüz kimse oynamadı. İlk sen ol.', 'Nobody has played today yet. Be the first.') : tx('Bu dönemde henüz skor yok. İlk sen ol.', 'No scores for this period yet. Be the first.')) + '</li>';
    $('boardList').innerHTML = html;
    let me;
    if (!mine) me = '<div class="card meCard"><span>' + (boardKind === 'daily' ? tx('Bugünün Akrostişini oynayınca sıralamaya girersin.', 'Play today\'s Daily Acrostic to get on the leaderboard.') : (boardKind === 'all' ? tx('Henüz puanın yok. Bir oyun oyna, yerini al.', 'You have no points yet. Play a game to claim your place.') : tx('Son 24 saatte oyunun yok. Bir oyun oyna, yerini al.', 'No games in the last 24 hours. Play one to claim your place.'))) + '</span></div>';
    else me = '<div class="card meCard"><b>' + mine.rank + '.</b><span>' + climb(rows, mine) + '<small>' + (boardKind === 'all' ? tx('Toplam puanın:', 'Your total:') : boardKind === 'daily' ? tx('Bugünkü puanın:', 'Your score today:') : tx('Son 24 saatteki en iyi oyunun:', 'Your best game in the last 24 hours:')) + ' ' + fmt(mine.score) + '</small></span></div>';
    $('boardMe').innerHTML = me;
  }
  function renderBoard() {
    document.querySelectorAll('[data-board]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.board === boardKind)));
    const acc = Account.get();
    const box = $('boardWrap');
    box.classList.toggle('locked', !acc);
    $('boardLock').hidden = !!acc;
    if (!acc) {
      // Girişsiz: isimler ve puanlar görünmez. Yer tutucu satırlar bulanık; gerçek veri istenmez bile.
      const rnd = seeded('kilit:' + boardKind);
      const rows = [];
      for (let i = 0; i < 8; i++) rows.push({ rank: i + 1, name: '■■■■■ ■.'.slice(0, 4 + Math.floor(rnd() * 5)), score: 1000 + Math.floor(rnd() * 9000) });
      $('boardMe').innerHTML = '';
      $('boardList').innerHTML = rows.map((r, i) => '<li class="' + (i < 3 ? 'm' + (i + 1) : '') + '" aria-hidden="true"><span class="rk">' + (i + 1) + '</span><span class="nm">' + r.name + '</span><span class="sc">●●●●</span></li>').join('');
      $('boardLockText').textContent = tx('Sıralamayı görmek için giriş yap. ' + (KIND_LABEL[boardKind][0].toLocaleUpperCase('tr') + KIND_LABEL[boardKind].slice(1)) + ' sıralamada yerini de burada görürsün.', 'Sign in to see the leaderboard and your own place on it.');
      return;
    }
    if (!Account.online) {
      // demo: örnek oyuncular + kendi yerel rekorun
      const rows = sampleBoard(boardKind).map((r, i) => ({ name: r.name, score: r.score, pid: 'demo-' + boardKind + '-' + i }));
      const mine = myRecord(boardKind);
      if (window.HARFIYEN_CONFIG && window.HARFIYEN_CONFIG.plus && window.HARFIYEN_CONFIG.plus.mode === 'test') rows[4].plus = true; // örnek çerçeve
      if (mine > 0) rows.push({ name: acc.name, score: mine, me: true, plus: isPlus(), avatar: myAvatar(acc) });
      rows.sort((a, b) => b.score - a.score);
      rows.forEach((r, i) => { r.rank = i + 1; });
      paintBoard(rows);
      return;
    }
    const seq = ++boardSeq;
    $('boardMe').innerHTML = '';
    $('boardList').innerHTML = '<li class="gap">' + tx('Yükleniyor…', 'Loading…') + '</li>';
    O.flush();
    const ask = boardKind === 'all'
      ? O.leaderboard('total').then((d) => (d && d.length ? d : O.leaderboard('all'))).catch(() => O.leaderboard('all'))
      : O.leaderboard(boardKind);
    ask.then((data) => {
      if (seq !== boardSeq) return;
      paintBoard((data || []).map((r) => ({ rank: Number(r.rank), name: r.display_name, score: r.best, me: !!r.is_me, plus: r.is_me ? isPlus() : !!r.plus, pid: r.pid,
        avatar: r.is_me ? myAvatar(acc) : (r.avatar ? O.avatarUrl(r.avatar) : '') })));
    }).catch((e) => {
      if (seq !== boardSeq) return;
      $('boardList').innerHTML = '<li class="gap">' + (/signin/.test(e.message) ? tx('Oturumun sona erdi, tekrar giriş yap.', 'Your session has ended. Please sign in again.') : tx('Sıralama yüklenemedi. İnternet bağlantını kontrol et.', 'The leaderboard could not be loaded. Check your internet connection.')) + '</li>';
      if (/signin/.test(e.message)) renderBoard();
    });
  }

  // ---------- Profil ve ayarlar ----------
  function renderProfile() {
    const acc = Account.get();
    const P = M ? M.profile : { best: 0, xp: 0 };
    const t = M ? M.titleOf(P.xp) : { name: '' };
    const prov = acc ? (acc.provider === 'apple' ? 'Apple' : 'Google') + ' ' + tx('hesabı', 'account') + (acc.demo ? ' (demo)' : '') + ' · ' : tx('Giriş yapılmadı ·', 'Not signed in ·') + ' ';
    const coin = (k) => (window.V2 ? window.V2.coin(k) : '');
    const av = '<div class="avatar' + (isPlus() ? ' plusav' : '') + '" aria-hidden="true">' + avatarHtml(myAvatar(acc), acc ? acc.name : '?') + '</div>';
    $('profCard').innerHTML = (acc
      ? '<button class="avwrap" type="button" id="avatarBtn" aria-label="' + tx('Profil fotoğrafını değiştir', 'Change profile photo') + '">' + av + '<span class="cam" aria-hidden="true">' + CAM_ICON + '</span></button>'
      : av) +
      '<div><b>' + esc(acc ? acc.name : tx('Misafir', 'Guest')) + '</b><span class="ptitle">' + (t.icon ? t.icon + ' ' : '') + esc(t.name) + '</span>' + '<span class="prov">' + prov.replace(/ · $/, '') + '</span></div>' +
      (acc ? '<button class="secondary edit-btn" type="button" id="editBtn" aria-label="' + tx('Profili düzenle', 'Edit profile') + '">' + PEN_ICON + '</button>' : '') +
      '<div class="pfoot"><div><b>' + fmt(P.xp) + '</b>' + tx('toplam puan', 'total points') + '</div><div><b>' + fmt(P.best) + '</b>' + tx('rekor', 'record') + (P.best && window.Paylas ? '<br><button class="shrec" type="button" id="shareRec">' + tx('Paylaş', 'Share') + '</button>' : '') + '</div>' +
      (M ? '<div><b class="pmed"><span>' + coin('gold') + P.badges.gold + '</span><span>' + coin('silver') + P.badges.silver + '</span><span>' + coin('bronze') + P.badges.bronze + '</span></b>' + tx('rozetler', 'badges') + '</div>' : '') + '</div>';
    if (acc) { $('editBtn').addEventListener('click', openEdit); $('avatarBtn').addEventListener('click', openEdit); }
    if ($('shareRec')) $('shareRec').addEventListener('click', () => window.Paylas.record(P.best));
    $('signinBox').hidden = !!acc;
    $('signOutBtn').hidden = !acc;
    $('deleteBtn').hidden = !acc;
    syncSound();
  }
  // ---------- Aşama 17: profili düzenle (ad, fotoğraf), fotoğraf kırpma, bildir ----------
  const PEN_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
  const CAM_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';
  function myAvatar(acc) {
    if (!acc) return '';
    const cache = store.get('harfuzyon.avatarCache', null);
    const src = Account.avatarSrc(acc);
    // yeni yüklenen fotoğraf sunucudan gelene kadar cihazdaki kopya gösterilir
    if (cache && cache.url && acc.avatar && (!O || cache.at > Date.now() - 600000)) return cache.url;
    return src;
  }
  const NAME_BAD = /(amc[ıi]k|siki[şsl]|sikt|sikey|sikim|orospu|yarr?a[kğ]|pezeven|kahpe|puşt|ibne|piç|porno|taşş?a[kğ]|yavşa[kğ]|kaltak|sürtü[kğ]|gavat|kevaşe|şerefsiz|dürzü|kancık|amına|siktir)/;
  const NAME_BAD_EN = /(fuck|nigger|nigga|faggot|whore|bitch|asshole|motherf)/, NAME_BAD_WORD_EN = /(^|[^a-z])(cunt|cunts|cock|cocks|shit|slut|sluts|rape|rapist|nazi|hitler|porn|penis|vagina|pussy|dildo|retard|kike|spic|fag|fags)($|[^a-z])/;
  const NAME_BAD_WORD = /(^|[^a-zçğıöşü])(sik|göt|çük|zeker|bızır|dılak|emcik|şıllık|yarak|taşak)($|[^a-zçğıöşü])/;
  function nameError(n) {
    if (n.length < 2) return tx('Ad en az 2 harf olmalı.', 'Your name needs at least 2 letters.');
    if (n.length > 18) return tx('Ad en çok 18 karakter olabilir.', 'Your name can have up to 18 characters.');
    // Latin harfler (Türkçe dahil), supabase/v2-dil.sql set_display_name ile aynı
    if (!/^[A-Za-zÀ-ÖØ-öø-žƠơƯưȘ-țẠ-ỹ0-9 ._-]+$/.test(n) || !/[A-Za-zÀ-ÖØ-öø-žƠơƯưȘ-țẠ-ỹ]/.test(n)) return tx('Adda yalnızca harf, rakam, boşluk ve . _ - olabilir.', 'Names can only use letters, numbers, spaces and . _ -');
    const low = n.toLocaleLowerCase(Dil.loc), base = low.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');
    if (NAME_BAD_EN.test(base.replace(/[^a-z]/g, '')) || NAME_BAD_WORD_EN.test(base)) return tx('Bu ad kullanılamaz. Lütfen başka bir ad yaz.', 'This name can\'t be used. Please choose another.');
    if (NAME_BAD.test(low.replace(/[^a-zçğıöşüâîû]/g, '')) || NAME_BAD_WORD.test(low)) return tx('Bu ad kullanılamaz. Lütfen başka bir ad yaz.', 'This name can\'t be used. Please choose another.');
    return '';
  }
  const fmtDate = (t) => new Date(t).toLocaleDateString(Dil.loc, { day: 'numeric', month: 'long' });
  let edPhoto = null; // { blob, url } | 'remove' | null
  function paintEdAvatar() {
    const acc = Account.get();
    const src = edPhoto === 'remove' ? '' : edPhoto ? edPhoto.url : myAvatar(acc);
    $('edAvatar').innerHTML = avatarHtml(src, $('nameInput').value || (acc && acc.name));
    $('photoRemove').hidden = !src;
  }
  function openEdit() {
    const acc = Account.get();
    if (!acc) return;
    edPhoto = null;
    $('nameInput').value = acc.name || '';
    const c = Account.changesLeft(acc);
    $('nameInput').disabled = !c.left;
    $('nameNote').textContent = c.left
      ? tx('Adını 15 günde en çok 2 kez değiştirebilirsin. Kalan:', 'You can change your name twice in 15 days. Changes left:') + ' ' + c.left + '.'
      : tx('Adını 2 kez değiştirdin. ' + fmtDate(c.next) + ' tarihinden sonra tekrar değiştirebilirsin.', 'You have changed your name twice. You can change it again after ' + fmtDate(c.next) + '.');
    $('editErr').textContent = '';
    paintEdAvatar();
    $('editModal').hidden = false;
    $('editSave').focus({ preventScroll: true });
  }
  function closeEdit() { $('editModal').hidden = true; edPhoto = null; }
  function saveEdit() {
    const acc = Account.get();
    if (!acc) { closeEdit(); return; }
    const name = $('nameInput').value.trim().replace(/\s+/g, ' ');
    const nameChanged = !$('nameInput').disabled && name !== acc.name;
    if (nameChanged) { const err = nameError(name); if (err) { $('editErr').textContent = err; return; } }
    const btn = $('editSave');
    btn.disabled = true;
    $('editErr').textContent = '';
    let chain = Promise.resolve();
    if (edPhoto === 'remove') chain = chain.then(() => Account.removeAvatar());
    else if (edPhoto) { const ph = edPhoto; chain = chain.then(() => Account.setAvatar(ph.blob, ph.url)); }
    if (nameChanged) chain = chain.then(() => Account.setName(name));
    chain.then(() => {
      closeEdit();
      renderProfile();
      if (!el.board.classList.contains('hidden')) renderBoard();
      toast(tx('Profilin güncellendi.', 'Profile updated.'));
    }).catch((e) => {
      const m = String((e && e.message) || '');
      const lim = m.match(/ad siniri (\S+)/);
      $('editErr').textContent = lim ? tx('Adını 2 kez değiştirdin. ' + fmtDate(lim[1]) + ' tarihinden sonra tekrar değiştirebilirsin.', 'You have changed your name twice. You can change it again after ' + fmtDate(lim[1]) + '.')
        : /uygunsuz/.test(m) ? tx('Bu ad kullanılamaz. Lütfen başka bir ad yaz.', 'This name can\'t be used. Please choose another.')
        : /karakter|uzunlu/.test(m) ? tx('Adda yalnızca harf, rakam, boşluk ve . _ - olabilir (2-18 karakter).', 'Names can only use letters, numbers, spaces and . _ - (2-18 characters).')
        : tx('Kaydedilemedi. İnternet bağlantını kontrol edip tekrar dene.', 'Could not save. Check your internet connection and try again.');
      renderProfile();
    }).finally(() => { btn.disabled = false; });
  }

  // Instagram gibi: kare alan, yuvarlak önizleme; sürükle, iki parmakla ya da kaydırıcıyla büyüt. Çıktı 320×320 JPEG.
  const Crop = (() => {
    const stage = $('cropStage'), img = $('cropImg'), zoom = $('cropZoom');
    let W = 0, H = 0, D = 0, base = 1, z = 1, tx = 0, ty = 0, src = null, done = null;
    const pts = new Map();
    let pinch = null;
    function clamp() {
      const sc = base * z;
      const mx = Math.max(0, (W * sc - D) / 2), my = Math.max(0, (H * sc - D) / 2);
      tx = Math.max(-mx, Math.min(mx, tx));
      ty = Math.max(-my, Math.min(my, ty));
    }
    function paint() {
      clamp();
      const sc = base * z;
      img.style.transform = 'translate(' + (tx - W * sc / 2) + 'px,' + (ty - H * sc / 2) + 'px) scale(' + sc + ')';
      zoom.value = String(z);
    }
    function zoomTo(nz, fx, fy) { // f: odak, sahne merkezine göre
      nz = Math.max(1, Math.min(4, nz));
      tx = fx - (fx - tx) * (nz / z);
      ty = fy - (fy - ty) * (nz / z);
      z = nz;
      paint();
    }
    const rel = (e) => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2]; };
    stage.addEventListener('pointerdown', (e) => {
      stage.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, rel(e));
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, z };
      }
      e.preventDefault();
    });
    stage.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      const prev = pts.get(e.pointerId), cur = rel(e);
      pts.set(e.pointerId, cur);
      if (pts.size >= 2 && pinch) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        const fx = (a[0] + b[0]) / 2, fy = (a[1] + b[1]) / 2;
        tx += (cur[0] - prev[0]) / 2; ty += (cur[1] - prev[1]) / 2;
        zoomTo(pinch.z * d / pinch.d, fx, fy);
      } else if (pts.size === 1) {
        tx += cur[0] - prev[0]; ty += cur[1] - prev[1];
        paint();
      }
    });
    const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; };
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointercancel', up);
    stage.addEventListener('wheel', (e) => { e.preventDefault(); const [fx, fy] = rel(e); zoomTo(z * Math.exp(-e.deltaY / 400), fx, fy); }, { passive: false });
    zoom.addEventListener('input', () => zoomTo(+zoom.value, 0, 0));
    function open(file) {
      return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const im = new Image();
        im.onload = () => {
          // çok büyük fotoğrafı küçült (bellek ve hız)
          const k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight));
          const cv = document.createElement('canvas');
          cv.width = Math.round(im.naturalWidth * k); cv.height = Math.round(im.naturalHeight * k);
          cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
          URL.revokeObjectURL(url);
          src = cv; W = cv.width; H = cv.height;
          img.src = cv.toDataURL('image/jpeg', 0.9);
          img.style.width = W + 'px'; img.style.height = H + 'px';
          $('cropModal').hidden = false;
          D = stage.clientWidth;
          base = D / Math.min(W, H);
          z = 1; tx = 0; ty = 0;
          paint();
          done = { resolve, reject };
          $('cropOk').focus({ preventScroll: true });
        };
        im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('resim')); };
        im.src = url;
      });
    }
    function finish(ok) {
      $('cropModal').hidden = true;
      const d = done; done = null;
      if (!d) return;
      if (!ok) { d.resolve(null); return; }
      const sc = base * z, OUT = 320;
      const sx = W / 2 + (-D / 2 - tx) / sc, sy = H / 2 + (-D / 2 - ty) / sc, sw = D / sc;
      const cv = document.createElement('canvas');
      cv.width = cv.height = OUT;
      const g = cv.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(src, sx, sy, sw, sw, 0, 0, OUT, OUT);
      const tryQ = (q) => cv.toBlob((b) => {
        if (b && b.size > 190000 && q > 0.5) { tryQ(q - 0.15); return; }
        d.resolve(b ? { blob: b, url: cv.toDataURL('image/jpeg', q) } : null);
      }, 'image/jpeg', q);
      tryQ(0.86);
    }
    $('cropOk').addEventListener('click', () => finish(true));
    $('cropCancel').addEventListener('click', () => finish(false));
    return { open, finish, get open_() { return !$('cropModal').hidden; } };
  })();
  function pickPhoto(input) {
    const f = input.files && input.files[0];
    input.value = '';
    if (!f) return;
    Crop.open(f).then((r) => { if (r) { edPhoto = r; paintEdAvatar(); } })
      .catch(() => { $('editErr').textContent = tx('Bu fotoğraf açılamadı. Başka bir fotoğraf seç.', 'This photo could not be opened. Choose another one.'); });
  }

  let reportPid = null;
  function openReport(li) {
    reportPid = li.dataset.pid;
    $('reportText').textContent = tx('“' + li.dataset.name + '” adlı oyuncunun adı ya da fotoğrafı uygunsuzsa bize bildir. Bu oyuncuyu sıralamada artık görmezsin.', 'If the name or photo of “' + li.dataset.name + '” is inappropriate, let us know. You will no longer see this player on the leaderboard.');
    $('reportModal').hidden = false;
    $('reportNo').focus({ preventScroll: true });
  }
  function closeReport() { $('reportModal').hidden = true; reportPid = null; }
  function sendReport() {
    const pid = reportPid;
    closeReport();
    if (!pid || !O) return;
    O.report(pid, 'uygunsuz ad/fotoğraf').then(() => { toast(tx('Bildirdin. Teşekkürler.', 'Reported. Thank you.')); renderBoard(); })
      .catch(() => toast(tx('Bildirilemedi. İnternet bağlantını kontrol et.', 'Could not send the report. Check your internet connection.')));
  }

  function confirmDelete() {
    $('deleteModal').hidden = false;
    $('deleteNo').focus();
  }
  function closeDelete() { $('deleteModal').hidden = true; }

  // ---------- Uygulamadan çıkınca ----------
  const LEFT_TEXT = tx('Oyun o anki puanınla bitti, puanın kaydedildi.', 'The game ended with the score you had, and it is saved.');
  document.addEventListener('visibilitychange', () => {
    if (!S.playing) return;
    if (document.hidden) {
      freezeClock();
      // 2.0.4: oyun sürerken uygulamadan çıkınca (ana ekran, telefon araması) oyun hemen biter, puan yazılır ve
      // telefona haber gider. Önceden durdurulmuş oyun ve açık ödeme/reklam penceresi bekler.
      if (duel()) { stopClock(); S.leftRoom = true; gameOver(LEFT_TEXT, '', true); return; }   // çıkıp düşünmek avantaj olmasın
      if (S.mode !== 'room') {
        if (M) M.save();
        if (S.userPaused) { saveGame(); return; }
        if (S.ending) { gameOver(tx('Canların bitti', 'Out of lives'), tx('Son harfte süre doldu', 'Time ran out on the last letter'), true); return; }
        const score = S.score, daily = S.mode === 'daily';
        stopClock();
        S.away = true;
        gameOver(tx('Uygulamadan çıktın', 'You left the app'), LEFT_TEXT, true);
        if (window.Services && window.Services.gameEnded) window.Services.gameEnded(score, daily);
        return;
      }
    } else if (S.pausedAt && !S.userPaused) {
      S.letterStart += now() - S.pausedAt;
      S.pausedAt = 0;
      if (!S.busy) runClock();
    }
  });

  // ---------- Klavye açılınca düzen: görünür alanı izle ----------
  const vv = window.visualViewport;
  // Aşama 12: iOS klavye açınca görünür alanı kaydırır (offsetTop); oyun alanı onunla birlikte iner,
  // alan küçüldükçe 'tight' / 'tighter' sıkı düzeni açılır (iPhone 6s'te klavye açıkken ~300 px kalır).
  function fitViewport() {
    const h = vv ? vv.height : window.innerHeight;
    const root = document.documentElement;
    root.style.setProperty('--app-h', Math.round(h) + 'px');
    root.style.setProperty('--app-y', Math.round(vv ? Math.max(0, vv.offsetTop) : 0) + 'px');
    root.classList.toggle('tight', h < 440);
    fitGame.h = 0; // yükseklik değişti: sığma yeniden denensin
    root.classList.toggle('tighter', h < 290);
    if (window.scrollY) window.scrollTo(0, 0);
    if (Math.round(h) !== fitGame.h) { fitGame.h = Math.round(h); fitGame(); }
  }
  // Klavye açıkken (sıkı düzen) taşlar, giriş kutusu ve düğmeler kalan alanı dolduracak kadar büyür:
  // en küçük ölçekten en büyüğe ikili arama; alt sıradaki düğmeler görünür alanın içinde kalan en büyük ölçek seçilir.
  // 2.0.3: taştaki harfin dikey ortası. Yazı tipinin üst/alt payı eski WebKit'te (iPhone 6s, iOS 15) farklı hesaplanıyor ve
  // harf yukarıda kalıyordu. Tahmin yerine bu telefonda ölçülür: satırın taban çizgisi (0 boyutlu öğe) + büyük harfin boyu.
  function alignTiles() {
    try {
      const box = document.createElement('div');
      box.className = 'tile'; box.style.cssText = 'position:absolute;visibility:hidden;left:0;top:0;animation:none;transform:none;width:100px;height:125px;max-width:none;font-size:100px';
      box.innerHTML = '<span class="ch" style="transform:none;white-space:nowrap">H<i style="display:inline-block;width:0;height:0"></i></span>';
      el.tiles.parentNode.appendChild(box);
      const cs = getComputedStyle(box), r = box.getBoundingClientRect(), base = box.querySelector('i').getBoundingClientRect().bottom;
      const g = document.createElement('canvas').getContext('2d');
      g.font = cs.fontWeight + ' 100px ' + cs.fontFamily;
      const cap = g.measureText('H').actualBoundingBoxAscent;
      box.remove();
      if (!(cap > 40 && cap < 100)) return;
      const off = (base - cap / 2) - (r.top + r.height / 2);      // harfin ortası kutunun ortasından ne kadar aşağıda (px, 100px yazıda)
      if (Math.abs(off) < 40) document.documentElement.style.setProperty('--ch-dy', (-off / 100).toFixed(3) + 'em');
    } catch (e) { /* ölçülemedi: düzeltmesiz */ }
  }
  alignTiles();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(alignTiles);
  if (document.fonts && document.fonts.load) document.fonts.load('800 30px Grandstander', 'H').then(alignTiles, () => {});

  const FIT = { th: [34, 70], ih: [44, 60], ph: [34, 50], kg: [5, 18], tl: [18, 30] };
  function fitGame() {
    const root = document.documentElement, app = $('app'), last = app.querySelector('.actions');
    const set = (k) => Object.keys(FIT).forEach((n) => root.style.setProperty('--' + n, (FIT[n][0] + (FIT[n][1] - FIT[n][0]) * k).toFixed(1) + 'px'));
    if (!last) return;
    const fits = () => last.getBoundingClientRect().bottom <= app.getBoundingClientRect().bottom - 6;
    if (!root.classList.contains('tight')) {
      Object.keys(FIT).forEach((n) => root.style.removeProperty('--' + n));
      // 2.0: yükseklik yetse de (ör. Harf Odası şeridi) düğmeler klavyenin altına kayıyorsa sıkı düzene geç
      if (document.body.classList.contains('onscreen') || fits()) return;
      root.classList.add('tight');
    }
    let lo = 0, hi = 1;
    set(1); if (fits()) return;
    for (let i = 0; i < 7; i++) { const m = (lo + hi) / 2; set(m); if (fits()) lo = m; else hi = m; }
    set(lo);
  }
  window.addEventListener('resize', fitViewport);
  if (vv) { vv.addEventListener('resize', fitViewport); vv.addEventListener('scroll', fitViewport); }
  fitViewport();

  // ---------- Olaylar ----------
  el.entry.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  el.pass.addEventListener('click', pass);
  el.hint.addEventListener('click', hint);
  for (const b of [el.pass, el.hint, el.go, $('entry').querySelector('.actions')]) {
    b.addEventListener('pointerdown', (e) => { if (S.playing) e.preventDefault(); }); // odak girişte kalsın, klavye kapanmasın (kapalı düğmede de)
  }
  // Aşama 17: dokunmatik ekranda pointerdown'u engellemek yetmiyor (iOS ve bazı Android'lerde odak düğmeye geçip klavye
  // kapanıyordu). Oyun sırasında düğmeye dokunuşun kendisi engellenir, eylem parmak kalkınca çalışır: odak hiç kaçmaz.
  function keepKeyboard(btn, action) {
    let inside = false;
    btn.addEventListener('touchstart', (e) => {
      if (!S.playing || S.userPaused) return;
      e.preventDefault();
      inside = true;
      btn.classList.add('press');
    }, { passive: false });
    btn.addEventListener('touchmove', (e) => {
      if (!inside) return;
      const t = e.touches[0], r = btn.getBoundingClientRect();
      inside = t.clientX >= r.left - 10 && t.clientX <= r.right + 10 && t.clientY >= r.top - 10 && t.clientY <= r.bottom + 10;
      btn.classList.toggle('press', inside);
    }, { passive: true });
    btn.addEventListener('touchend', (e) => {
      if (!btn.classList.contains('press') && !inside) return;
      e.preventDefault();
      btn.classList.remove('press');
      const go = inside && !btn.disabled;
      inside = false;
      if (go) action();
    }, { passive: false });
    btn.addEventListener('touchcancel', () => { inside = false; btn.classList.remove('press'); });
  }
  keepKeyboard(el.go, submit);
  keepKeyboard(el.pass, pass);
  keepKeyboard(el.hint, hint);
  keepKeyboard($('soundBtn'), () => Sound.set(!Sound.on));
  keepKeyboard($('pauseBtn'), pauseGame);
  // Oyun sürerken (durdurulmadıkça) odak girişten kaçarsa geri al: klavye kendi kendine kapanmasın
  el.input.addEventListener('blur', () => {
    setTimeout(() => {
      if (S.playing && !S.userPaused && !S.ending && !el.input.disabled && !document.hidden &&
          !document.body.classList.contains('onscreen') && document.activeElement !== el.input &&
          !document.querySelector('.sheetwrap')) { // alt pencere açıkken (ör. "Odadan ayrıl") klavye geri gelip onu örtmesin
        el.input.focus({ preventScroll: true });
      }
    }, 60);
  });
  // alt pencere oyun sırasında kapanınca (dışına dokunup) klavye geri gelsin
  document.addEventListener('hz:sheetclose', () => {
    if (S.playing && !S.userPaused && !S.ending && !el.input.disabled) el.input.focus({ preventScroll: true });
  });
  // Yarım kalan oyun varken yenisi başlatılırsa eskisi sessizce silinmesin
  function askWaiting(mode) {
    if (!S.playing || !S.userPaused || S.mode === 'room') return false;
    if (mode === 'daily' && S.mode === 'daily') { resumeGame(); return true; }
    if (!window.V2) return false;
    window.V2.sheet('<h3>' + tx('Yarım kalan oyunun var', 'You have an unfinished game') + '</h3><p class="muted">' + (S.mode === 'daily' ? tx('Günün Akrostişi', 'Daily Acrostic') : tx('Sonsuz oyun', 'Endless game')) + ' · ' + fmt(S.score) + ' ' + tx('puan. Yenisine başlamak için önce onu bitirmelisin.', 'points. Finish it before starting a new one.') + '</p>' +
      '<button class="primary center" type="button" data-go>' + tx('Kaldığın yerden devam et', 'Continue where you left off') + '</button><button class="opt plain" type="button" data-end>' + tx('Bitir, puanımı kaydet', 'End it and save my score') + '</button>', (w, done) => {
      w.querySelector('[data-go]').addEventListener('click', () => { done(); resumeGame(); });
      w.querySelector('[data-end]').addEventListener('click', () => { done(); stopClock(); gameOver(tx('Oyunu bitirdin', 'You ended the game'), '', true); });
    });
    return true;
  }
  el.startBtn.addEventListener('click', () => { if (!askWaiting('endless')) startGame('endless'); });
  el.dailyBtn.addEventListener('click', () => {
    if (askWaiting('daily')) return;
    // 2.0: bugün oynandıysa tekrar oyunun sayılmayacağını söyle
    if (M && M.dailyStatus(C.dayKey()).played && window.V2) {
      window.V2.sheet('<h3>' + tx('Bugünün Akrostişini oynadın', 'You\'ve played today\'s Daily Acrostic') + '</h3><p class="muted">' + tx('Tekrar oynayabilirsin ama bu oyun sıralamaya, seriye ve toplam puanına sayılmaz.', 'You can play again, but it won\'t count toward the leaderboard, your streak or your total.') + '</p>' + (window.Coin ? window.Coin.freezeRow() : '') +
        '<button class="primary center" type="button" data-go>' + tx('Yine de oyna', 'Play anyway') + '</button><button class="opt plain" type="button" data-close>' + tx('Vazgeç', 'Cancel') + '</button>', (w, done) => {
        w.querySelector('[data-go]').addEventListener('click', () => { done(); startGame('daily'); });
        if (window.Coin) window.Coin.bindFreeze(w);
      });
      return;
    }
    startGame('daily');
  });
  el.again.addEventListener('click', () => startGame('endless'));
  el.menu.addEventListener('click', toMenu);
  el.share.addEventListener('click', shareResult);
  // Puanlama artık profilin içinde: geri düğmesi profile döner
  el.helpBtn.addEventListener('click', () => { panelFrom = el.profile; openPanel(el.help, renderHelp); });
  $('homeBtn').addEventListener('click', toMenu);
  el.bookBtn.addEventListener('click', () => openPanel(el.book, renderBook));
  el.boardBtn.addEventListener('click', () => openPanel(el.board, renderBoard));
  el.profileBtn.addEventListener('click', () => openPanel(el.profile, renderProfile));
  document.querySelectorAll('[data-board]').forEach((b) => b.addEventListener('click', () => { boardKind = b.dataset.board; renderBoard(); }));
  document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', goBack));
  // Profil bir sekme: sağa/sola kaydırma sekmeler arasında geçer (js/v2.js tabSwipe); geri kaydırma yok
  [el.help, el.book].forEach(swipeBack);
  // oyun içi: durdur, ses
  $('pauseBtn').addEventListener('click', pauseGame);
  $('resumeGameBtn').addEventListener('click', resumeGame);
  $('pauseMenuBtn').addEventListener('click', toMenu);
  // Oyunu bitir: süre akmadan, oyun ekranına dönmeden hemen sonuç
  $('pauseQuitBtn').addEventListener('click', () => { if (S.playing) { stopClock(); gameOver(tx('Oyunu bitirdin', 'You ended the game'), '', true); } });
  el.resumeBtn.addEventListener('click', resumeGame);
  document.querySelectorAll('.snd').forEach((b) => b.addEventListener('click', () => { Sound.set(!Sound.on); }));
  $('soundBtn').addEventListener('pointerdown', (e) => { if (S.playing) e.preventDefault(); });
  $('soundToggle').addEventListener('change', (e) => Sound.set(e.target.checked));
  // giriş: Google / Apple (ad sağlayıcıdan gelir)
  // 2.0.4: Profil iki bölüm: Oyuncu ve Ayarlar
  function profPart(k) {
    document.querySelectorAll('[data-prof]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.prof === k)));
    $('profMe').hidden = k !== 'me'; $('profSet').hidden = k !== 'set';
    el.profile.scrollTop = 0;
  }
  $('profSeg').addEventListener('click', (e) => { const b = e.target.closest('[data-prof]'); if (b) profPart(b.dataset.prof); });
  el.profileBtn.addEventListener('click', () => profPart('me'));
  $('signinBox').insertAdjacentHTML('afterbegin', signinButtons());
  $('boardLockBtns').innerHTML = signinButtons();
  bindSignin($('signinBox'));
  bindSignin($('boardLockBtns'));
  $('signOutBtn').addEventListener('click', () => { Account.signOut().then(renderProfile); renderProfile(); });
  $('deleteBtn').addEventListener('click', confirmDelete);
  $('editSave').addEventListener('click', saveEdit);
  $('editCancel').addEventListener('click', closeEdit);
  $('photoRemove').addEventListener('click', () => { edPhoto = 'remove'; paintEdAvatar(); });
  $('photoPick').addEventListener('change', (e) => pickPhoto(e.target));
  $('photoCam').addEventListener('change', (e) => pickPhoto(e.target));
  $('nameInput').addEventListener('input', paintEdAvatar);
  $('nameInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); saveEdit(); } });
  // 2.0: oyuncuya dokununca menü: Profile git · Gizle · Bildir
  const playerMenu = (li) => (window.V2 ? window.V2.playerSheet({ id: li.dataset.pid, name: li.dataset.name, score: +li.dataset.score || 0, avatar: li.dataset.av || '', plus: !!li.dataset.plus }) : openReport(li));
  $('boardList').addEventListener('click', (e) => { const li = e.target.closest('li[data-pid]'); if (li) playerMenu(li); });
  $('boardList').addEventListener('keydown', (e) => { const li = e.target.closest('li[data-pid]'); if (li && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); playerMenu(li); } });
  $('reportYes').addEventListener('click', sendReport);
  $('reportNo').addEventListener('click', closeReport);
  $('deleteNo').addEventListener('click', closeDelete);
  $('deleteYes').addEventListener('click', () => {
    const b = $('deleteYes');
    b.disabled = true;
    Account.remove().then(() => { closeDelete(); renderProfile(); toast(tx('Hesabın ve tüm skorların silindi.', 'Your account and all your scores have been deleted.')); })
      .catch(() => toast(tx('Hesap silinemedi. İnternet bağlantını kontrol edip tekrar dene.', 'The account could not be deleted. Check your internet connection and try again.')))
      .finally(() => { b.disabled = false; });
  });
  if (O) O.onChange(() => { if (!el.profile.classList.contains('hidden')) renderProfile(); if (!el.board.classList.contains('hidden')) renderBoard(); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!$('deleteModal').hidden) { closeDelete(); return; }
    if (!$('cropModal').hidden) { Crop.finish(false); return; }
    if (!$('editModal').hidden) { closeEdit(); return; }
    if (!$('reportModal').hidden) { closeReport(); return; }
    if (S.playing && !S.userPaused && document.body.classList.contains('onscreen') === false) { pauseGame(); return; }
    if (S.userPaused && !el.pause.classList.contains('hidden')) { resumeGame(); return; }
    if ([el.help, el.book, el.board, el.profile].some((sc) => !sc.classList.contains('hidden'))) goBack();
  });

  // ---------- Arka planda süzülen alfabe: 29 harf, dört yönden, aynı anda 7-8 tane ----------
  (function floatLetters() {
    const box = document.querySelector('.bgfx');
    if (!box) return;
    const ABC = C.upper(Dil.abc);
    const T = 44; // saniye; her harf sürenin ~%28'inde ekranı geçer → ortalama 8 harf görünür
    const rnd = seeded('harfiyen');
    const order = [...ABC].sort(() => rnd() - 0.5);
    order.forEach((ch, i) => {
      const sp = document.createElement('span');
      sp.className = 'fl';
      sp.textContent = ch;
      // 2.0.4: harfler yalnız iki kenarda süzülür (sol yukarı, sağ aşağı; üst üste binmez), yazıların arkasından geçmez
      const size = 30 + Math.round(rnd() * 12), right = i % 2, up = !right, lane = rnd() * 5, drift = (rnd() - 0.5) * 3;
      const r0 = Math.round((rnd() - 0.5) * 40), r1 = r0 + Math.round((rnd() - 0.5) * 120);
      const x = (l) => (right ? 'calc(' + (103 - l).toFixed(1) + 'vw - ' + size + 'px)' : (l - 3).toFixed(1) + 'vw');
      const x0 = x(lane), x1 = x(lane + drift), y0 = up ? '108vh' : '-10vh', y1 = up ? '-10vh' : '108vh';
      const st = sp.style;
      st.setProperty('--s', size + 'px'); st.setProperty('--T', T + 's'); st.setProperty('--dl', (-(i * T) / ABC.length).toFixed(2) + 's');
      st.setProperty('--x0', x0); st.setProperty('--y0', y0); st.setProperty('--x1', x1); st.setProperty('--y1', y1);
      st.setProperty('--r0', r0 + 'deg'); st.setProperty('--r1', r1 + 'deg');
      box.appendChild(sp);
    });
  })();

  // ---------- 2.0: sözlük önerisi ("Sözlükte olmalı") ----------
  let lastUnknown = '';
  el.feedback.addEventListener('pointerdown', (e) => { if (e.target.closest('[data-suggest]') && S.playing) e.preventDefault(); });
  el.feedback.addEventListener('click', (e) => {
    const b = e.target.closest('[data-suggest]');
    if (!b) return;
    ev('suggest', { w: b.dataset.suggest, l: S.letters[S.idx], main: S.main });
    if (O && O.suggestWord) O.suggestWord(b.dataset.suggest);
    b.replaceWith(Object.assign(document.createElement('span'), { className: 'tag', textContent: tx('· önerin alındı, teşekkürler', '· suggestion received, thank you') }));
    if (S.playing) el.input.focus({ preventScroll: true });
  });

  // Sunucudaki toplam puan yerelden büyükse (yeni telefon, uygulamayı silip kurma) unvan geri gelir
  // 2.0.3: puanın tek kaynağı sunucu; yerel sayıya eklenmez, yeniden hesaplanır (js/sync.js ile aynı kural)
  const roomPending = (lang) => Object.values(store.get(ROOM_WAIT, {})).reduce((a, x) => a + (Date.now() - x.t < 864e5 && (x.lang || 'tr') === (lang || Dil.lang) ? x.s : 0), 0);
  if (O && M) {
    O.onTotal((total, lang) => { const p = O.pending(); if ((lang || 'tr') === Dil.lang && M.setServerTotal(total, ((Dil.en ? p.en : p) || { points: 0 }).points + roomPending()) && !el.start.classList.contains('hidden')) renderStart(); });
    O.onLost((score, lang) => M.credit(score, lang));
  }

  // 2.0 ekranlarının (js/v2.js, js/rooms.js) oyunla konuştuğu kapı
  window.Game = {
    plusMark: PLUS_MARK,
    C, M, E, ev, store, Account, O: O, el, esc, fmt, toast, fx, show, openPanel, toMenu, renderStart, renderBoard, renderProfile, avatarHtml, myAvatar, swipeBack, Sound,
    signinButtons, bindSignin, roomPending,
    roomWait(code, score) { const w = store.get(ROOM_WAIT, {}); if (score) w[code] = Object.assign({ s: score, t: Date.now() }, Dil.en ? { lang: Dil.lang } : null); else delete w[code]; store.set(ROOM_WAIT, w); },
    seenMains,
    startRoom(room) { startGame('room', room); },
    get state() { return S; },
    // ana menüde bekleyen oyun "oynanıyor" sayılmaz (hesap eşitleme beklemesin)
    playing: () => !!S.playing && !(S.userPaused && !el.start.classList.contains('hidden')),
    quitRoom() { if (S.playing && S.mode === 'room') { S.strikes = C.RULES.maxStrikes; gameOver(tx('Odadan çıktın', 'You left the room'), ''); } }
  };

  // ---------- Dil (js/dil.js): yönetici panelden çevirdiyse oyun o dile geçer; oyun ya da ödeme sürerken beklenir ----------
  async function panelLang() {
    const busy = () => (S.playing && !(S.userPaused && !el.start.classList.contains('hidden'))) || !!document.querySelector('.mk, #plusLayer:not(.hidden)');
    if (!O || !O.myLang || !O.user() || busy()) return;
    const l = await O.myLang();
    if (l !== undefined && !busy()) Dil.fromPanel(l, saveGame);
  }
  el.input.lang = Dil.lang;

  // ---------- Açılış ----------
  syncSound();
  ev('open', { platform: (window.Capacitor && window.Capacitor.getPlatform && window.Capacitor.getPlatform()) || 'web' });
  // Google/Apple girişinden dönüş
  if (O) {
    const afterSignin = (r) => {
      if (!r) { O.flush(); return; }
      if (r.ok) { const u = O.user(); toast(tx('Hoş geldin', 'Welcome') + (u ? ', ' + u.name : '') + '!'); if (!S.playing) openPanel(el.board, renderBoard); }
      else toast(tx('Giriş tamamlanamadı:', 'Sign-in could not be completed:') + ' ' + r.error);
    };
    O.onReturn(afterSignin);
    O.handleRedirect().then(afterSignin);
    if (O.user()) O.refreshProfile(); // ad/fotoğraf başka cihazda değişmiş olabilir
  }
  if (O) { O.onChange(panelLang); document.addEventListener('visibilitychange', () => { if (!document.hidden) panelLang(); }); window.addEventListener('load', panelLang); }
  reset();
  renderTop(false);
  setBar(1);
  restoreGame();   // 2.0.3: yarım kalan oyun "Kaldığın yerden devam et" ile sürer
  renderStart();
  // Oyun sürerken kapanmış: diğer dosyalar yüklenince o anki puanla biter
  if (S.crashed) window.addEventListener('load', () => { if (S.playing && S.crashed) { stopClock(); S.away = true; gameOver(tx('Uygulama kapandı', 'The app was closed'), LEFT_TEXT, true); } });
  if (!el.startBtn.disabled) el.startBtn.focus({ preventScroll: true });
  // Ayarlardaki sayfalardan (Kaynaklar, Gizlilik, Koşullar) dönünce profil açık gelsin
  if (location.hash === '#profil') {
    history.replaceState(null, '', location.pathname + location.search);
    openPanel(el.profile, renderProfile);
  }
})();
