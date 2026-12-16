/* Harfiyen — arayüz ve oyun akışı */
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
    help: $('helpScreen'), book: $('bookScreen'), helpBtn: $('helpBtn'), bookBtn: $('bookBtn')
  };

  // ---------- Kalıcı ilerleme (defter, XP, günlük seri). Depolama kapalıysa bellekte. ----------
  const storage = (() => { try { return window.localStorage; } catch (e) { return null; } })();
  const M = window.Meta ? window.Meta.create(storage) : null;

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
      letterTimer: 0, lowTimer: 0, timers: [],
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
      mode: S.mode, playing: S.playing, busy: S.busy, score: S.score, streak: S.streak, strikes: S.strikes, cleanRun: S.cleanRun, round: S.round,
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
  }

  function renderTiles(enter) {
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
    if (S.pausedAt) {        // sekme gizliyken yeni harf başladı: süre sekme görününce başlar
      S.pausedAt = S.letterStart;
      freezeBar(1);
      return;
    }
    runClock();
  }
  // Uyuyan sekme vb. için yedek: süre bittiyse yakala
  setInterval(() => { if (S.playing && !S.busy && !S.pausedAt && S.letterMs && remainingMs() <= 0) letterTimeUp(); }, 500);

  // ---------- Ekranlar ----------
  const SCREENS = () => [el.start, el.end, el.help, el.book];
  function show(screen) {
    SCREENS().forEach((sc) => sc.classList.toggle('hidden', sc !== screen));
    document.body.classList.toggle('onscreen', !!screen); // ekran açıkken arkadaki oyun görünmesin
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
    el.startBtn.textContent = 'Sonsuz oyun';
    const P = M ? M.profile : { best: 0, xp: 0, words: {} };
    el.startBest.textContent = P.best ? 'Sonsuz rekor ' + fmt(P.best) : '';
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
    if (!S.playing || S.busy) return;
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
        unknown: '“' + esc(v.word) + '” sözlükte yok'
      }[v.reason];
      restartAnim(el.entry, 'shake');
      if (v.strike) { el.input.value = ''; strike(msg); }
      else { say(msg); el.input.select(); }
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
    // Sade geri bildirim: kelime, puan, etiket. Ayrıntılı döküm Puanlama panelinde (oyuncuyu bilgiyle boğmamak için).
    say('<b>' + esc(v.word) + '</b> +' + fmt(pts.total) + ' · <span class="tag">' + label.name + (v.related ? ' · akraba' : '') + '</span>' +
      (isNew ? ' <span class="new">yeni</span>' : ''));
    el.input.value = '';
    renderTop(true);
    advance();
  }

  function pass() {
    if (!S.playing || S.busy) return;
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
    if (!S.playing || S.busy) return;
    el.input.focus({ preventScroll: true });
    if (S.hintFor === S.idx) return; // bu harf için zaten gösterildi
    const h = C.hintFor(S.main, S.letters[S.idx], S.used);
    if (!h) { say('Bu harf için ipucu yok'); return; }
    S.hintFor = S.idx;
    S.wordUsedHint = true;
    S.score = Math.max(0, S.score - C.RULES.hintCost);
    const shown = C.upper(h.word.slice(0, 2)) + ' ' + '_ '.repeat(Math.max(0, h.word.length - 2)).trim();
    say('İpucu: <b>' + shown + '</b> (' + h.word.length + ' harf' + (h.related ? ', akraba' : '') + ') · −' + C.RULES.hintCost);
    renderTop(true);
  }

  function letterTimeUp() {
    if (!S.playing || S.busy) return;
    S.busy = true;
    stopClock();
    freezeBar(0);
    S.results[S.idx] = { missed: true };
    el.input.value = '';
    strike('Süre doldu');
    if (!S.playing) return;
    renderTiles(false);
    later(advance, 900);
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
    let dailyRec = null, rank = null;
    if (S.mode === 'daily' && M) {
      rank = M.dailyRankOf(S.score);
      // bitmemiş kelimeleri ızgarada boş göster
      while (S.grid.length < S.plan.words.length) S.grid.push([...S.plan.words[S.grid.length]].map(() => 'miss'));
      dailyRec = M.recordDaily(S.today, { score: S.score, rank: rank.name, grid: S.grid });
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
    if (bestNew || (S.mode === 'daily' && dailyRec && dailyRec.counted)) later(() => confetti($('confetti'), 28), 250);
    else $('confetti').textContent = '';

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
    el.again.textContent = S.mode === 'daily' ? 'Sonsuz oyuna geç' : 'Tekrar oyna';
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
    if (P.best) st.push('Sonsuz oyun rekoru: <b>' + fmt(P.best) + '</b>');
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
  function toMenu() {
    renderStart();
    show(el.start);
    (el.dailyBtn.disabled ? el.startBtn : el.dailyBtn).focus({ preventScroll: true });
  }

  // ---------- Sekme gizlenince süre dursun ----------
  document.addEventListener('visibilitychange', () => {
    if (!S.playing) return;
    if (document.hidden) {
      if (S.pausedAt) return;
      S.pausedAt = now();
      if (!S.busy) { stopClock(); freezeBar(remainingMs() / S.letterMs); }
    } else if (S.pausedAt) {
      S.letterStart += now() - S.pausedAt;
      S.pausedAt = 0;
      if (!S.busy) runClock();
    }
  });

  // ---------- Klavye açılınca düzen: görünür alanı izle ----------
  const vv = window.visualViewport;
  function fitViewport() {
    if (vv) document.documentElement.style.setProperty('--app-h', Math.round(vv.height) + 'px');
    if (window.scrollY) window.scrollTo(0, 0);
  }
  if (vv) { vv.addEventListener('resize', fitViewport); vv.addEventListener('scroll', fitViewport); }
  fitViewport();

  // ---------- Olaylar ----------
  el.entry.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  el.pass.addEventListener('click', pass);
  el.hint.addEventListener('click', hint);
  for (const b of [el.pass, el.hint, el.go]) {
    b.addEventListener('pointerdown', (e) => { if (S.playing) e.preventDefault(); }); // odak girişte kalsın, klavye kapanmasın
  }
  el.startBtn.addEventListener('click', () => startGame('endless'));
  el.dailyBtn.addEventListener('click', () => startGame('daily'));
  el.again.addEventListener('click', () => startGame('endless'));
  el.menu.addEventListener('click', toMenu);
  el.share.addEventListener('click', shareResult);
  el.helpBtn.addEventListener('click', () => openPanel(el.help, renderHelp));
  el.bookBtn.addEventListener('click', () => openPanel(el.book, renderBook));
  document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', toMenu));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && (!el.help.classList.contains('hidden') || !el.book.classList.contains('hidden'))) toMenu();
  });

  // ---------- Açılış ----------
  reset();
  renderTop(false);
  setBar(1);
  renderStart();
  if (!el.dailyBtn.disabled) el.dailyBtn.focus({ preventScroll: true });
})();
