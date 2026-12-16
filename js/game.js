/* Harfüzyon — arayüz ve oyun akışı */
(function () {
  'use strict';
  const C = window.Core;
  const $ = (id) => document.getElementById(id);
  const el = {
    score: $('score'), combo: $('combo'), lives: $('lives'), round: $('roundLabel'), timer: $('timer'), fill: $('fill'),
    tiles: $('tiles'), feedback: $('feedback'), entry: $('entry'), input: $('word'), pass: $('pass'), hint: $('hint'),
    start: $('startScreen'), startBest: $('startBest'), startBtn: $('startBtn'), dailyBtn: $('dailyBtn'), dailyInfo: $('dailyInfo'),
    titleCard: $('titleCard'), titleName: $('titleName'), titleXp: $('titleXp'), xpFill: $('xpFill'), titleNext: $('titleNext'), bookCount: $('bookCount'),
    end: $('endScreen'), endReason: $('endReason'), endScore: $('endScore'), endBest: $('endBest'), endHighlights: $('endHighlights'),
    endTitleName: $('endTitleName'), endXp: $('endXp'), endXpFill: $('endXpFill'), endTitleNext: $('endTitleNext'),
    again: $('againBtn'), share: $('shareBtn'), shareBox: $('shareBox'), menu: $('menuBtn'),
    poem: $('endPoem'), go: $('go'), dailyBadge: $('dailyBadge'),
    help: $('helpScreen'), book: $('bookScreen'), helpBtn: $('helpBtn'), bookBtn: $('bookBtn'),
    pause: $('pauseScreen'), board: $('boardScreen'), profile: $('profileScreen'), boardBtn: $('boardBtn'), profileBtn: $('profileBtn'),
    resumeBtn: $('resumeBtn'), tabbar: $('tabbar')
  };

  // ---------- Kalıcı ilerleme (defter, XP, günlük seri). Depolama kapalıysa bellekte. ----------
  const storage = (() => { try { return window.localStorage; } catch (e) { return null; } })();
  const M = window.Meta ? window.Meta.create(storage) : null;

  const store = {
    get(k, d) { try { const v = storage && storage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { if (storage) storage.setItem(k, JSON.stringify(v)); } catch (e) { /* depolama dolu/kapalı */ } }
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
      rare: () => { [783.99, 987.77, 1174.66, 1567.98].forEach((f, i) => bell(f, i * 0.085, 0.05)); } // nadir: parıltı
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
      b.setAttribute('aria-label', Sound.on ? 'Sesi kapat' : 'Sesi aç');
    }
    const t = $('soundToggle'); if (t) t.checked = Sound.on;
  }

  // ---------- Hesap: sunucu (Supabase) varsa gerçek Google/Apple girişi, yoksa demo ----------
  // Ad sağlayıcıdan gelir; oyuncu ad yazmaz.
  const O = window.Online && window.Online.enabled ? window.Online : null;
  const Account = {
    online: !!O,
    get() { return O ? O.user() : store.get('harfiyen.account', null); },
    signIn(provider) {
      if (O) return O.signIn(provider);
      store.set('harfiyen.account', { name: 'Demo Oyuncu', provider, demo: true, since: Date.now() });
      return Promise.resolve();
    },
    signOut() {
      if (O) return O.signOut();
      try { storage && storage.removeItem('harfiyen.account'); } catch (e) { /* yok say */ }
      return Promise.resolve();
    },
    remove() {
      if (O) return O.deleteAccount();
      try { storage && (storage.removeItem('harfiyen.account'), storage.removeItem('harfiyen.scores')); } catch (e) { /* yok say */ }
      return Promise.resolve();
    }
  };
  function logScore(score, mode, day) {
    const list = store.get('harfiyen.scores', []);
    list.push({ t: Date.now(), s: score, m: mode, d: day || null });
    store.set('harfiyen.scores', list.slice(-300));
  }

  const fmt = (n) => Math.round(n).toLocaleString('tr-TR');
  const fmtMult = (m) => '×' + m.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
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
      wordHadStrike: false, wordUsedHint: false, hintFor: -1, cleanRun: 0, bestPoem: null,
      bestWord: null, rarest: null, newWords: [], grid: [], words: 0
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
    el.lives.setAttribute('aria-label', 'Kalan hak: ' + left);
    el.round.textContent = S.mode === 'daily' && S.round >= 0 ? (S.round + 1) + '/' + C.RULES.dailyLengths.length : '';
    renderActions();
  }
  // Puan yetmiyorsa ipucu ve pas kapalı: bedava sonsuz pas/ipucu olmasın
  function renderActions() {
    const live = S.playing && !S.busy;
    const canPass = S.score >= C.RULES.passPenalty, canHint = S.score >= C.RULES.hintCost && S.hintFor !== S.idx;
    el.pass.disabled = !live || !canPass;
    el.hint.disabled = !live || !canHint;
    el.pass.title = canPass ? '' : 'Pas için en az ' + C.RULES.passPenalty + ' puan gerekir';
    el.hint.title = S.hintFor === S.idx ? 'Bu harf için ipucu alındı' : canHint ? '' : 'İpucu için en az ' + C.RULES.hintCost + ' puan gerekir';
  }

  function renderTiles(enter) {
    if (enter && document.documentElement.classList.contains('tight')) requestAnimationFrame(fitGame);
    if (enter) {
      el.tiles.textContent = '';
      S.letters.forEach((ch, i) => {
        const t = document.createElement('div');
        t.className = 'tile enter' + (i === S.gold ? ' gold' : '');
        t.style.setProperty('--i', i);
        t.textContent = C.upper(ch);
        el.tiles.appendChild(t);
      });
      el.tiles.setAttribute('aria-label', 'Ana kelime: ' + C.upper(S.main) + (S.gold >= 0 ? ', ' + (S.gold + 1) + '. harf altın (×2)' : ''));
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
    el.input.placeholder = letter ? C.upper(letter) + ' ile başlayan…' + (S.idx === S.gold ? ' (×2)' : '') : '';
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
    S.letterMs = C.secondsPerLetter(S.round, S.letters[S.idx]) * 1000;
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
  const TABS = () => ({ [el.book.id]: el.bookBtn, [el.start.id]: $('homeBtn'), [el.board.id]: el.boardBtn });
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
      el.startBtn.textContent = 'Açılamadı';
      $('loadHelp').hidden = false;
      return;
    }
    el.startBtn.disabled = false;
    el.dailyBtn.disabled = false;
    el.startBtn.textContent = 'Başla';
    const resumable = S.playing && S.userPaused;
    el.resumeBtn.hidden = !resumable;
    if (resumable) $('resumeInfo').textContent = (S.mode === 'daily' ? 'Günün Akrostişi' : 'Oyun') + ' · ' + fmt(S.score) + ' puan · ' + C.upper(S.main);
    const P = M ? M.profile : { best: 0, xp: 0, words: {} };
    el.startBest.textContent = P.best ? 'Rekorun ' + fmt(P.best) : '';
    // unvan kartı: ilk oyundan sonra görünür
    if (M && (P.games > 0 || P.xp > 0)) {
      const t = M.titleOf(P.xp);
      el.titleCard.hidden = false;
      el.titleName.textContent = t.name;
      el.titleXp.textContent = fmt(P.xp) + ' XP';
      el.xpFill.style.transform = 'scaleX(' + t.progress.toFixed(3) + ')';
      el.titleNext.textContent = t.next ? t.next + ' için ' + fmt(t.toNext) + ' XP' : 'En yüksek unvan';
      const n = Object.keys(P.words).length;
      el.bookCount.textContent = n ? 'Defter: ' + fmt(n) : '';
    } else {
      el.titleCard.hidden = true;
    }
    // günün oyunu (rozet: ayın günü)
    el.dailyBadge.textContent = String(new Date().getDate());
    if (M) {
      const today = C.dayKey();
      const ds = M.dailyStatus(today);
      if (ds.played) {
        el.dailyInfo.textContent = 'Bugün ' + fmt(ds.played.score) + ' · ' + ds.played.rank + (ds.streak > 1 ? ' · ' + ds.streak + ' gün seri' : '');
      } else {
        el.dailyInfo.textContent = ds.streak > 0 ? ds.streak + ' gün seri · bugünü kaçırma' : '5 kelime · herkese aynı';
      }
    }
  }

  // ---------- Akış ----------
  function startGame(mode) {
    reset(mode);
    if (S.mode === 'daily') {
      S.today = C.dayKey();
      S.plan = C.dailyPlan(S.today);
    }
    S.playing = true;
    el.input.value = '';
    el.input.disabled = false;
    show(null); // önce görünür olmalı: gizli öğe odak alamaz
    el.input.focus({ preventScroll: true }); // dokunma anında: mobil klavye açılsın
    say('');
    renderTop(false);
    nextRound();
  }

  function nextRound() {
    if (!S.playing) return;
    S.round++;
    if (S.mode === 'daily') {
      if (S.round >= S.plan.words.length) { finishDaily(); return; }
      S.main = S.plan.words[S.round];
      S.gold = S.plan.gold[S.round];
    } else {
      S.main = C.pickMain(S.round, Math.random, S.recent);
      S.gold = C.goldIndex(S.round, S.main);
    }
    S.recent = [S.main, ...S.recent].slice(0, 30);
    S.letters = [...S.main];
    S.results = S.letters.map(() => null);
    S.idx = 0;
    S.wordHadStrike = false;
    S.wordUsedHint = false;
    renderTop(false);
    say(S.gold >= 0 ? '<span class="tag">Altın harf:</span> ' + C.upper(S.letters[S.gold]) + ' harfine yazdığın kelime ×2' : '');
    renderTiles(true);
    startLetter();
  }

  function submit() {
    if (!S.playing || S.busy || S.userPaused) return;
    const letter = S.letters[S.idx];
    const v = C.validate(el.input.value, { letter, main: S.main, used: S.used });
    if (v.reason === 'empty') return;
    if (!v.ok) {
      const L = C.upper(letter);
      const msg = {
        chars: 'Sadece Türkçe harf kullan',
        letter: '<b>' + L + '</b> ile başlamalı',
        main: 'Ana kelimenin kendisi olmaz',
        used: '“' + esc(v.word) + '” bu oyunda kullanıldı',
        short: 'Biraz daha uzun bir kelime',
        typo: '“' + esc(v.word) + '” sözlükte yok · <b>' + esc(v.suggestion || '') + '</b> mi?',
        inflected: 'Eksiz, kök hâlini yaz: <b>' + esc(v.suggestion || '') + '</b>',
        unknown: '“' + esc(v.word) + '” sözlükte yok',
        blocked: 'Bu kelime oyunda kullanılamaz'
      }[v.reason];
      restartAnim(el.entry, 'shake');
      if (v.strike) { el.input.value = ''; strike(msg); }
      else { Sound.play('bad'); say(msg); el.input.select(); }
      return;
    }
    const seconds = (now() - S.letterStart) / 1000;
    const gold = S.idx === S.gold;
    const pts = C.scoreWord({ rarity: v.rarity, related: v.related, seconds, streak: S.streak, gold });
    const label = C.rarityLabel(v.rarity);
    S.score += pts.total;
    S.streak++;
    S.maxStreak = Math.max(S.maxStreak, S.streak);
    S.words++;
    S.used.add(v.word);
    S.results[S.idx] = { word: v.word, related: v.related, points: pts.total, rarity: v.rarity, label: label.key };
    if (!S.bestWord || pts.total > S.bestWord.points) S.bestWord = { word: v.word, points: pts.total };
    if (!S.rarest || v.rarity > S.rarest.rarity) S.rarest = { word: v.word, rarity: v.rarity };
    const isNew = M ? M.addWord(v.word, v.rarity, pts.total) : false;
    if (isNew) S.newWords.push(v.word);
    restartAnim(el.tiles.children[S.idx], 'glow');
    restartAnim(el.tiles.children[S.idx], 'pop');
    burst(el.tiles.children[S.idx], v.rarity >= 7 ? 10 : 6);
    Sound.play(v.rarity >= 7 ? 'rare' : 'ok');
    // Sade geri bildirim: kelime, puan, etiket. Ayrıntılı döküm Puanlama panelinde (oyuncuyu bilgiyle boğmamak için).
    say('<b>' + esc(v.word) + '</b> +' + fmt(pts.total) + ' · <span class="tag">' + label.name + (v.related ? ' · akraba' : '') + '</span>' +
      (isNew ? ' <span class="new">yeni</span>' : ''));
    el.input.value = '';
    renderTop(true);
    advance();
  }

  function pass() {
    if (!S.playing || S.busy || S.userPaused) return;
    if (S.score < C.RULES.passPenalty) { renderActions(); return; }
    Sound.play('pass');
    S.score = Math.max(0, S.score - C.RULES.passPenalty);
    S.streak = 0;
    S.results[S.idx] = { skipped: true };
    say('Pas · −' + C.RULES.passPenalty);
    el.input.value = '';
    renderTop(true);
    advance();
    el.input.focus({ preventScroll: true });
  }

  function hint() {
    if (!S.playing || S.busy || S.userPaused) return;
    el.input.focus({ preventScroll: true });
    if (S.hintFor === S.idx) return; // bu harf için zaten gösterildi
    if (S.score < C.RULES.hintCost) { renderActions(); return; }
    const h = C.hintFor(S.main, S.letters[S.idx], S.used);
    if (!h) { say('Bu harf için ipucu yok'); return; }
    S.hintFor = S.idx;
    S.wordUsedHint = true;
    S.score = Math.max(0, S.score - C.RULES.hintCost);
    Sound.play('hint');
    const shown = C.upper(h.word.slice(0, 2)) + ' ' + '_ '.repeat(Math.max(0, h.word.length - 2)).trim();
    say('İpucu: <b>' + shown + '</b> (' + h.word.length + ' harf' + (h.related ? ', akraba' : '') + ') · −' + C.RULES.hintCost);
    renderTop(true);
  }

  function letterTimeUp() {
    if (!S.playing || S.busy) return;
    S.busy = true;
    stopClock();
    freezeBar(0);
    // Süre bitince oyun biter (hak gitmez, doğrudan son)
    S.ending = true;
    S.results[S.idx] = { missed: true };
    el.input.value = '';
    el.input.disabled = true;
    Sound.play('strike');
    say('Süre doldu');
    renderTiles(false);
    renderActions();
    if (S.mode === 'daily') S.grid.push(gridRow());
    later(() => gameOver('Süre bitti', 'Süre doldu'), 900);
  }

  function advance() {
    if (!S.playing) return;
    const next = S.results.findIndex((r) => !r);
    if (next === -1) { wordDone(); return; }
    S.idx = next;
    startLetter();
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
    // Hak geri kazanmak zor olmalı: art arda N kusursuz kelime = 1 hak. Hak doluyken seri biriktirilmez.
    const need = C.RULES.cleanWordsForLife;
    S.cleanRun = clean ? S.cleanRun + 1 : 0;
    let lifeBack = false;
    if (S.cleanRun >= need) {
      if (C.RULES.lifeOnCleanWord && S.strikes > 0) { S.strikes--; lifeBack = true; }
      S.cleanRun = 0;
    }
    const runNote = clean && !lifeBack && S.strikes > 0 && S.cleanRun > 0
      ? ' · <span class="muted">hak için ' + S.cleanRun + '/' + need + '</span>' : '';
    renderTiles(false);
    renderTop(bonus > 0);
    Sound.play('word');
    if (lifeBack) restartAnim(el.lives.children[C.RULES.maxStrikes - S.strikes - 1], 'drop');
    if (bonus) later(() => say('Kusursuz kelime · <b>+' + fmt(bonus) + '</b>' + (lifeBack ? ' · <span class="warn">+1 hak</span>' : runNote)), 420);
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
    el.poem.innerHTML = '<div class="ph">En iyi akrostişin · ' + fmt(p.total) + '</div>' + p.rows.map(({ ch, r }) =>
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
      gameOver('Üç hakkın da bitti', msg);
      return;
    }
    say(msg + ' · <span class="warn">' + (left === 1 ? 'son hakkın' : left + ' hak kaldı') + '</span>');
  }

  function finishDaily() {
    gameOver('Günün Akrostişi tamam', '');
  }

  function gameOver(title, lastMsg) {
    S.playing = false;
    S.busy = true;
    clearTimers();
    el.input.disabled = true;
    const P = M ? M.profile : null;
    const prevBest = P ? P.best : 0;
    const res = M ? M.endGame({ score: S.score, mode: S.mode, bestCombo: S.maxStreak }) : null;
    S.userPaused = false;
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
      O.submit(S.score, S.mode === 'daily' ? 'daily' : 'endless', S.mode === 'daily' ? S.today : null, S.used.size);
    }

    // Başlık ve neden
    el.endReason.innerHTML = esc(title) + (lastMsg ? '<br><span class="last">' + lastMsg + '</span>' : '');
    el.endScore.textContent = fmt(S.score);

    // Rekor / derece satırı
    let bestLine = '', bestNew = false;
    if (S.mode === 'daily' && rank) {
      bestLine = 'Derece: ' + rank.name + (rank.next ? ' · ' + rank.next + ' için ' + fmt(rank.toNext) : '');
      if (dailyRec && !dailyRec.counted) bestLine += ' · tekrar oyun (sayılmaz)';
    } else if (res && res.newBest) {
      bestLine = 'Yeni rekor'; bestNew = true;
    } else if (prevBest > 0) {
      const gap = prevBest - S.score;
      bestLine = gap > 0 && gap <= prevBest * 0.3 ? 'Rekora ' + fmt(gap) + ' puan kaldı' : 'Rekor ' + fmt(prevBest);
    }
    el.endBest.textContent = bestLine;
    el.endBest.classList.toggle('new', bestNew);
    el.endReason.classList.toggle('lost', S.strikes >= C.RULES.maxStrikes);
    const party = bestNew || (S.mode === 'daily' && dailyRec && dailyRec.counted);
    if (party) later(() => confetti($('confetti'), 28), 250);
    else $('confetti').textContent = '';
    Sound.play(party ? 'record' : 'over');

    // Öne çıkanlar: en fazla 2 satır. En iyi kelimeler zaten şiirde görünüyor.
    const hl = [];
    if (dailyRec && dailyRec.counted) {
      if (dailyRec.usedFreeze) hl.push('<span class="acc">Seri koruması kullanıldı</span>');
      if (dailyRec.streak > 1) hl.push('<span class="acc">' + dailyRec.streak + ' gün seri</span>' + (dailyRec.earnedFreeze ? ' · 1 seri koruması kazandın' : ''));
    }
    if (S.newWords.length) hl.push('<span class="acc">Deftere ' + S.newWords.length + ' yeni kelime</span>');
    if (S.rarest && S.rarest.rarity >= 5) hl.push('En nadir: <b>' + esc(S.rarest.word) + '</b> · ' + C.rarityLabel(S.rarest.rarity).name);
    hl.splice(2);
    el.endHighlights.innerHTML = hl.map((h) => '<li>' + h + '</li>').join('');
    renderPoem();

    // Unvan ilerlemesi
    if (res) {
      el.endTitleName.textContent = res.promoted ? 'Yeni unvan: ' + res.after.name : res.after.name;
      el.endXp.textContent = '+' + fmt(S.score) + ' XP';
      el.endXpFill.style.transform = 'scaleX(' + res.before.progress.toFixed(3) + ')';
      el.endTitleNext.textContent = res.after.next ? res.after.next + ' için ' + fmt(res.after.toNext) + ' XP' : 'En yüksek unvan';
      later(() => { el.endXpFill.style.transform = 'scaleX(' + (res.promoted ? 1 : res.after.progress).toFixed(3) + ')'; }, 950);
    }
    $('endTitle').hidden = !res;

    // Paylaşım (yalnız günün oyunu)
    el.shareBox.hidden = true;
    el.share.hidden = S.mode !== 'daily';
    el.share.textContent = 'Sonucu paylaş';
    el.again.textContent = S.mode === 'daily' ? 'Oyuna başla' : 'Tekrar oyna';
    el.again.className = S.mode === 'daily' ? 'secondary' : 'primary';

    setTimeout(() => {
      el.input.blur();
      show(el.end);
      (S.mode === 'daily' ? el.share : el.again).focus({ preventScroll: true });
    }, 900);
  }

  function shareResult() {
    const P = M.profile;
    const r = P.daily.results[S.today] || { score: S.score, rank: M.dailyRankOf(S.score).name, grid: S.grid };
    const text = window.Meta.shareText({ key: S.today, score: r.score, rank: r.rank, streak: M.dailyStatus(S.today).streak, grid: r.grid });
    const fallback = () => {
      el.shareBox.value = text;
      el.shareBox.hidden = false;
      el.shareBox.focus();
      el.shareBox.select();
      el.share.textContent = 'Metni kopyala ve paylaş';
    };
    const copy = () => {
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(() => { el.share.textContent = 'Panoya kopyalandı'; }, fallback);
      } else fallback();
    };
    // Telefonda paylaşım menüsü; açılamazsa panoya, o da olmazsa seçili metin. Kullanıcı vazgeçerse (AbortError) bir şey yapma.
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      navigator.share({ text }).catch((e) => { if (!e || e.name !== 'AbortError') copy(); });
      return;
    }
    copy();
  }

  // ---------- Puanlama ve defter ekranları ----------
  function renderHelp() {
    const rows = [];
    const ex = { 1: 'ev, su, kitap', 2: 'kaşık, tencere', 3: 'leylek', 4: 'sarmaşık', 5: 'girift', 6: 'hercai', 7: 'zemheri', 9: 'lahza, efsunkar' };
    for (let r = 1; r <= 10; r++) {
      rows.push('<tr><td>' + r + ' · ' + C.rarityLabel(r).name + (ex[r] ? ' <i>(' + ex[r] + ')</i>' : '') + '</td><td>' + C.rarityPoints(r) + '</td></tr>');
    }
    $('rarityTable').innerHTML = rows.join('');
    if (M) $('titleLadder').textContent = M.TITLES.map((t) => t.name + (t.xp ? ' ' + fmt(t.xp) : '')).join(' → ') + ' XP. Her oyunda kazandığın puan XP olarak birikir.';
  }
  function renderBook() {
    if (!M) return;
    const c = M.collection(C.rarityLabel);
    const P = M.profile;
    $('bookSummary').textContent = c.total ? 'Bugüne kadar ' + fmt(c.total) + ' farklı kelime buldun.' : 'Henüz kelime yok. Oynadıkça bulduğun her kelime buraya yazılır.';
    const order = [['yaygin', 'yaygın'], ['bilinen', 'bilinen'], ['nadir', 'nadir'], ['cok', 'çok nadir'], ['hazine', 'hazine']];
    $('bookCounts').innerHTML = order.map(([k, n]) => '<div><b>' + fmt(c.counts[k] || 0) + '</b>' + n + '</div>').join('');
    const top = c.top.filter(([, r]) => r >= 5).slice(0, 60);
    $('bookChips').innerHTML = top.length
      ? top.map(([w, r]) => '<span class="chip' + (r >= 9 ? ' r9' : r >= 7 ? ' r7' : '') + '" title="' + C.rarityLabel(r).name + '">' + esc(w) + '</span>').join('')
      : '<p>Nadir kelime bulunca burada görünür.</p>';
    const st = [];
    if (P.best) st.push('Oyun rekoru: <b>' + fmt(P.best) + '</b>');
    if (P.stats.bestWord) st.push('En yüksek puanlı kelime: <b>' + esc(P.stats.bestWord.word) + '</b> · ' + fmt(P.stats.bestWord.points));
    if (P.stats.bestCombo) st.push('En uzun seri: <b>' + P.stats.bestCombo + '</b>');
    if (P.daily.best) st.push('En uzun günlük seri: <b>' + P.daily.best + ' gün</b>' + (P.daily.freeze ? ' · 1 seri koruması hazır' : ''));
    st.push('Oyun: <b>' + fmt(P.games) + '</b> · Toplam XP: <b>' + fmt(P.xp) + '</b>');
    $('bookStats').innerHTML = st.map((x) => '<li>' + x + '</li>').join('');
  }
  function openPanel(sc, render) {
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
  function toMenu() {
    panelFrom = null;
    renderStart();
    show(el.start);
    (el.startBtn.disabled ? el.dailyBtn : el.startBtn).focus({ preventScroll: true });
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
  function pauseGame() {
    if (!S.playing || S.userPaused || S.ending) return;
    S.userPaused = true;
    freezeClock();
    el.input.blur();
    $('pauseInfo').innerHTML = '<b>' + fmt(S.score) + '</b> puan · ' + esc(C.upper(S.main)) + ' · ' + (C.RULES.maxStrikes - S.strikes) + ' hak';
    show(el.pause);
    $('resumeGameBtn').focus({ preventScroll: true });
  }
  function resumeGame() {
    if (!S.playing) return;
    S.userPaused = false;
    show(null);
    el.input.focus({ preventScroll: true }); // dokunma anında: klavye açılsın
    thawClock();
    renderTiles(false);
    renderActions();
  }

  // ---------- Liderlik (demo: diğer oyuncular örnek veri) ----------
  const NAMES = ['Elif', 'Mert', 'Zeynep', 'Emir', 'Defne', 'Kerem', 'Ece', 'Arda', 'Duru', 'Kaan', 'Ada', 'Yusuf', 'Nehir', 'Ege', 'Selin', 'Baran', 'Irmak', 'Deniz', 'Asya', 'Alp', 'Lina', 'Efe', 'Mira', 'Can', 'Su', 'Aras', 'Ela', 'Tuna', 'Naz', 'Ozan'];
  const INIT = 'ABCÇDEFGHİKLMNOÖPRSŞTUÜVYZ';
  function seeded(seed) { let x = 0; for (const ch of seed) x = (x * 31 + ch.charCodeAt(0)) >>> 0; return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; }; }
  function sampleBoard(kind) {
    const day = C.dayKey();
    const rnd = seeded(kind + ':' + (kind === 'all' ? 'genel' : day));
    const top = { all: 9800, day: 5200, daily: 2600 }[kind];
    const n = kind === 'all' ? 30 : 24;
    const rows = [];
    for (let i = 0; i < n; i++) {
      const name = NAMES[Math.floor(rnd() * NAMES.length)] + ' ' + INIT[Math.floor(rnd() * INIT.length)] + '.';
      rows.push({ name, score: Math.round(top * Math.pow(0.9, i) * (0.92 + rnd() * 0.16)) });
    }
    return rows;
  }
  function myRecord(kind) {
    const list = store.get('harfiyen.scores', []);
    const cut = Date.now() - 24 * 3600 * 1000, today = C.dayKey();
    let best = 0;
    for (const r of list) {
      if (kind === 'day' && r.m === 'endless' && r.t >= cut) best = Math.max(best, r.s);
      if (kind === 'all' && r.m === 'endless') best = Math.max(best, r.s);
      if (kind === 'daily' && r.m === 'daily' && r.d === today) best = Math.max(best, r.s);
    }
    if (kind === 'all' && M) best = Math.max(best, M.profile.best || 0);
    return best;
  }
  let boardKind = 'day';
  let boardSeq = 0;
  const KIND_LABEL = { day: 'son 24 saatteki', all: 'genel', daily: 'bugünkü Günün Akrostişi' };
  const G_LOGO = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
  const A_LOGO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M16.37 1.43c0 1.14-.42 2.2-1.12 3.01-.75.88-1.97 1.56-2.98 1.48-.13-1.1.41-2.25 1.07-2.99.75-.85 2.03-1.48 3.03-1.5zM20.5 17.24c-.55 1.27-.82 1.84-1.53 2.96-.99 1.56-2.39 3.5-4.12 3.51-1.54.02-1.94-1-4.03-.99-2.09.01-2.53 1.01-4.07 1-1.73-.02-3.05-1.77-4.04-3.33C-.06 16.03-.35 10.9 1.43 8.2c1.26-1.92 3.25-3.04 5.12-3.04 1.9 0 3.1 1.04 4.67 1.04 1.53 0 2.46-1.05 4.66-1.05 1.66 0 3.43.91 4.69 2.47-4.12 2.26-3.45 8.14.93 9.62z"/></svg>';
  function signinButtons() {
    return '<button class="sbtn google" type="button" data-provider="google">' + G_LOGO + '<span>Google ile giriş yap</span></button>' +
      '<button class="sbtn apple" type="button" data-provider="apple">' + A_LOGO + '<span>Apple ile giriş yap</span></button>';
  }
  function bindSignin(root) {
    root.querySelectorAll('[data-provider]').forEach((b) => b.addEventListener('click', () => doSignin(b.dataset.provider, b)));
  }
  function doSignin(provider, btn) {
    if (btn) { btn.disabled = true; btn.classList.add('busy'); }
    Promise.resolve(Account.signIn(provider)).then(() => {
      if (!Account.online) { renderProfile(); if (!el.board.classList.contains('hidden')) renderBoard(); }
      // Uygulamada giriş ayrı bir tarayıcı penceresinde açılır; vazgeçilirse düğme tekrar kullanılabilsin
      else if (O && O.native && btn) { btn.disabled = false; btn.classList.remove('busy'); }
    }).catch(() => {
      if (btn) { btn.disabled = false; btn.classList.remove('busy'); }
      toast('Giriş başlatılamadı. İnternet bağlantını kontrol et.');
    });
  }
  function toast(msg) {
    let t = $('toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg;
    restartAnim(t, 'show');
  }
  const boardItem = (r, i) => '<li class="' + (r.rank <= 3 ? 'm' + r.rank : '') + (r.me ? ' me' : '') + '" style="--i:' + Math.min(i, 12) + '"><span class="rk">' + r.rank + '</span><span class="nm">' + esc(r.name) + (r.me ? ' (sen)' : '') + '</span><span class="sc">' + fmt(r.score) + '</span></li>';
  function paintBoard(rows) {
    const top = rows.filter((r) => r.rank <= 10).slice(0, 10);
    const mine = rows.find((r) => r.me);
    let html = top.map(boardItem).join('');
    if (mine && !top.includes(mine)) html += '<li class="gap" aria-hidden="true">⋯</li>' + boardItem(mine, 11);
    if (!rows.length) html = '<li class="gap">' + (boardKind === 'daily' ? 'Bugün henüz kimse oynamadı. İlk sen ol.' : 'Bu dönemde henüz skor yok. İlk sen ol.') + '</li>';
    $('boardList').innerHTML = html;
    const acc = Account.get();
    let me;
    if (!mine) me = '<div class="card meCard"><span>' + (boardKind === 'daily' ? 'Bugünün Akrostişini oynayınca sıralamaya girersin.' : 'Bu dönemde henüz rekorun yok. Bir oyun oyna, yerini al.') + '</span></div>';
    else me = '<div class="card meCard"><b>' + mine.rank + '.</b><span>' + esc(acc ? acc.name : '') + ', ' + KIND_LABEL[boardKind] + ' sıralamada <b class="inl">' + fmt(mine.score) + '</b> rekorunla ' + mine.rank + '. sıradasın.</span></div>';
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
      $('boardLockText').textContent = 'Sıralamayı görmek için giriş yap. ' + (KIND_LABEL[boardKind][0].toLocaleUpperCase('tr') + KIND_LABEL[boardKind].slice(1)) + ' sıralamada yerini de burada görürsün.';
      return;
    }
    if (!Account.online) {
      // demo: örnek oyuncular + kendi yerel rekorun
      const rows = sampleBoard(boardKind).map((r) => ({ name: r.name, score: r.score }));
      const mine = myRecord(boardKind);
      if (mine > 0) rows.push({ name: acc.name, score: mine, me: true });
      rows.sort((a, b) => b.score - a.score);
      rows.forEach((r, i) => { r.rank = i + 1; });
      paintBoard(rows);
      return;
    }
    const seq = ++boardSeq;
    $('boardMe').innerHTML = '';
    $('boardList').innerHTML = '<li class="gap">Yükleniyor…</li>';
    O.flush();
    O.leaderboard(boardKind).then((data) => {
      if (seq !== boardSeq) return;
      paintBoard((data || []).map((r) => ({ rank: Number(r.rank), name: r.display_name, score: r.best, me: !!r.is_me })));
    }).catch((e) => {
      if (seq !== boardSeq) return;
      $('boardList').innerHTML = '<li class="gap">' + (/signin/.test(e.message) ? 'Oturumun sona erdi, tekrar giriş yap.' : 'Sıralama yüklenemedi. İnternet bağlantını kontrol et.') + '</li>';
      if (/signin/.test(e.message)) renderBoard();
    });
  }

  // ---------- Profil ve ayarlar ----------
  function renderProfile() {
    const acc = Account.get();
    const P = M ? M.profile : { best: 0, xp: 0 };
    const t = M ? M.titleOf(P.xp) : { name: '' };
    const prov = acc ? (acc.provider === 'apple' ? 'Apple' : 'Google') + ' hesabı' + (acc.demo ? ' (demo)' : '') + ' · ' : 'Giriş yapılmadı · ';
    $('profCard').innerHTML = '<div class="avatar" aria-hidden="true">' + esc(acc ? C.upper(acc.name.slice(0, 1)) : '?') + '</div><div><b>' + esc(acc ? acc.name : 'Misafir') + '</b><span>' +
      prov + esc(t.name) + (P.best ? ' · rekor ' + fmt(P.best) : '') + '</span></div>';
    $('signinBox').hidden = !!acc;
    $('signOutBtn').hidden = !acc;
    $('deleteBtn').hidden = !acc;
    syncSound();
  }
  function confirmDelete() {
    $('deleteModal').hidden = false;
    $('deleteNo').focus();
  }
  function closeDelete() { $('deleteModal').hidden = true; }

  // ---------- Sekme gizlenince süre dursun ----------
  document.addEventListener('visibilitychange', () => {
    if (!S.playing) return;
    if (document.hidden) {
      freezeClock();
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
    root.classList.toggle('tighter', h < 290);
    if (window.scrollY) window.scrollTo(0, 0);
    if (Math.round(h) !== fitGame.h) { fitGame.h = Math.round(h); fitGame(); }
  }
  // Klavye açıkken (sıkı düzen) taşlar, giriş kutusu ve düğmeler kalan alanı dolduracak kadar büyür:
  // en küçük ölçekten en büyüğe ikili arama; alt sıradaki düğmeler görünür alanın içinde kalan en büyük ölçek seçilir.
  const FIT = { th: [34, 70], ih: [44, 60], ph: [34, 50], kg: [5, 18], tl: [18, 30] };
  function fitGame() {
    const root = document.documentElement, app = $('app'), last = app.querySelector('.actions');
    const set = (k) => Object.keys(FIT).forEach((n) => root.style.setProperty('--' + n, (FIT[n][0] + (FIT[n][1] - FIT[n][0]) * k).toFixed(1) + 'px'));
    if (!root.classList.contains('tight') || !last) { Object.keys(FIT).forEach((n) => root.style.removeProperty('--' + n)); return; }
    const fits = () => last.getBoundingClientRect().bottom <= app.getBoundingClientRect().bottom - 6;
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
  el.startBtn.addEventListener('click', () => startGame('endless'));
  el.dailyBtn.addEventListener('click', () => startGame('daily'));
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
  // oyun içi: durdur, ses
  $('pauseBtn').addEventListener('click', pauseGame);
  $('resumeGameBtn').addEventListener('click', resumeGame);
  $('pauseMenuBtn').addEventListener('click', toMenu);
  el.resumeBtn.addEventListener('click', resumeGame);
  document.querySelectorAll('.snd').forEach((b) => b.addEventListener('click', () => { Sound.set(!Sound.on); }));
  $('soundBtn').addEventListener('pointerdown', (e) => { if (S.playing) e.preventDefault(); });
  $('soundToggle').addEventListener('change', (e) => Sound.set(e.target.checked));
  // giriş: Google / Apple (ad sağlayıcıdan gelir)
  $('signinBox').insertAdjacentHTML('afterbegin', signinButtons());
  $('boardLockBtns').innerHTML = signinButtons();
  bindSignin($('signinBox'));
  bindSignin($('boardLockBtns'));
  $('signOutBtn').addEventListener('click', () => { Account.signOut().then(renderProfile); renderProfile(); });
  $('deleteBtn').addEventListener('click', confirmDelete);
  $('deleteNo').addEventListener('click', closeDelete);
  $('deleteYes').addEventListener('click', () => {
    const b = $('deleteYes');
    b.disabled = true;
    Account.remove().then(() => { closeDelete(); renderProfile(); toast('Hesabın ve tüm skorların silindi.'); })
      .catch(() => toast('Hesap silinemedi. İnternet bağlantını kontrol edip tekrar dene.'))
      .finally(() => { b.disabled = false; });
  });
  if (O) O.onChange(() => { if (!el.profile.classList.contains('hidden')) renderProfile(); if (!el.board.classList.contains('hidden')) renderBoard(); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!$('deleteModal').hidden) { closeDelete(); return; }
    if (S.playing && !S.userPaused && document.body.classList.contains('onscreen') === false) { pauseGame(); return; }
    if (S.userPaused && !el.pause.classList.contains('hidden')) { resumeGame(); return; }
    if ([el.help, el.book, el.board, el.profile].some((sc) => !sc.classList.contains('hidden'))) goBack();
  });

  // ---------- Arka planda süzülen alfabe: 29 harf, dört yönden, aynı anda 7-8 tane ----------
  (function floatLetters() {
    const box = document.querySelector('.bgfx');
    if (!box) return;
    const ABC = 'ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ';
    const T = 44; // saniye; her harf sürenin ~%28'inde ekranı geçer → ortalama 8 harf görünür
    const rnd = seeded('harfiyen');
    const order = [...ABC].sort(() => rnd() - 0.5);
    order.forEach((ch, i) => {
      const sp = document.createElement('span');
      sp.className = 'fl';
      sp.textContent = ch;
      const dir = i % 4, lane = 6 + rnd() * 82, drift = (rnd() - 0.5) * 30, size = 34 + Math.round(rnd() * 14);
      const r0 = Math.round((rnd() - 0.5) * 40), r1 = r0 + Math.round((rnd() - 0.5) * 120);
      let x0, y0, x1, y1;
      if (dir === 0) { x0 = '-14vw'; x1 = '110vw'; y0 = lane + 'vh'; y1 = (lane + drift) + 'vh'; }
      else if (dir === 1) { x0 = '110vw'; x1 = '-14vw'; y0 = lane + 'vh'; y1 = (lane - drift) + 'vh'; }
      else if (dir === 2) { y0 = '-10vh'; y1 = '108vh'; x0 = lane + 'vw'; x1 = (lane + drift) + 'vw'; }
      else { y0 = '108vh'; y1 = '-10vh'; x0 = lane + 'vw'; x1 = (lane - drift) + 'vw'; }
      const st = sp.style;
      st.setProperty('--s', size + 'px'); st.setProperty('--T', T + 's'); st.setProperty('--dl', (-(i * T) / ABC.length).toFixed(2) + 's');
      st.setProperty('--x0', x0); st.setProperty('--y0', y0); st.setProperty('--x1', x1); st.setProperty('--y1', y1);
      st.setProperty('--r0', r0 + 'deg'); st.setProperty('--r1', r1 + 'deg');
      box.appendChild(sp);
    });
  })();

  // ---------- Açılış ----------
  syncSound();
  // Google/Apple girişinden dönüş
  if (O) {
    const afterSignin = (r) => {
      if (!r) { O.flush(); return; }
      if (r.ok) { const u = O.user(); toast('Hoş geldin' + (u ? ', ' + u.name : '') + '!'); if (!S.playing) openPanel(el.board, renderBoard); }
      else toast('Giriş tamamlanamadı: ' + r.error);
    };
    O.onReturn(afterSignin);
    O.handleRedirect().then(afterSignin);
  }
  reset();
  renderTop(false);
  setBar(1);
  renderStart();
  if (!el.startBtn.disabled) el.startBtn.focus({ preventScroll: true });
  // Ayarlardaki sayfalardan (Kaynaklar, Gizlilik, Koşullar) dönünce profil açık gelsin
  if (location.hash === '#profil') {
    history.replaceState(null, '', location.pathname + location.search);
    openPanel(el.profile, renderProfile);
  }
})();
