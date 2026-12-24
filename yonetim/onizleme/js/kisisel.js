/*
 * Harfüzyon 2.0.3 · Kişiye özel içerik
 * Her şey telefondaki profilden hesaplanır; dışarıya ek veri gitmez.
 *   - Ana ekran: selam + o gün için tek öneri (seri, unvan, rekor, zayıf harfe göre kelime)
 *   - Profil → Senin oyunun: harf haritası, kelime zevkin, bu haftan
 */
(function (root) {
  'use strict';
  const ABC = [...'abcçdefghıijklmnoöprsştuüvyz'];   // ğ ile kelime başlamaz
  const HARD = new Set([...'jıü']);                    // kelimesi zaten az olan harfler öneriye girmez
  const DAY = 864e5;

  /** Ana ekranın sol üstü: 06-12, 12-18, 18-00, 00-06 */
  function hello(hour) { return hour < 6 ? 'Gece kuşu' : hour < 12 ? 'Günaydın' : hour < 18 ? 'Hoş geldin' : 'İyi akşamlar'; }

  /** Oyuncunun kelimelerinden özet */
  function insights(P, C, now) {
    const words = Object.keys(P.words || {}), letters = {}, rar = {};
    ABC.forEach((l) => { letters[l] = 0; });
    let len = 0, week = 0, longest = '';
    for (const w of words) {
      if (letters[w[0]] != null) letters[w[0]]++;
      const k = C.rarityLabel(P.words[w]).key; rar[k] = (rar[k] || 0) + 1;
      len += w.length; if (w.length > longest.length) longest = w;
      if (now - ((P.found[w] || {}).t || 0) < 7 * DAY) week++;
    }
    const by = ABC.filter((l) => !HARD.has(l)).sort((a, b) => letters[a] - letters[b] || a.localeCompare(b, 'tr'));
    const fav = Object.entries(P.uses || {}).sort((a, b) => b[1] - a[1])[0];
    const rare = (rar.nadir || 0) + (rar.cok || 0) + (rar.hazine || 0);
    return { total: words.length, letters, rar, week, longest, avgLen: words.length ? len / words.length : 0,
      weak: by.slice(0, 3), strong: by.slice(-3).reverse(), fav: fav && fav[1] > 2 ? { w: fav[0], n: fav[1] } : null, rareShare: words.length ? rare / words.length : 0 };
  }
  function style(I) {
    if (I.total < 15) return null;
    if (I.rareShare >= 0.45) return { name: 'Hazine avcısı', text: 'Kelimelerinin neredeyse yarısı nadir. Puanını kelime seçimin getiriyor.' };
    if (I.avgLen >= 6.5) return { name: 'Uzun kelimeci', text: 'Ortalama ' + I.avgLen.toFixed(1).replace('.', ',') + ' harflik kelimeler yazıyorsun.' };
    if (I.rareShare < 0.2) return { name: 'Hızlı eller', text: 'Çoğunlukla bilinen kelimeler yazıyorsun. Arada nadir bir kelime puanını katlar.' };
    return { name: 'Dengeli oyuncu', text: 'Hem hızlı hem çeşitli yazıyorsun.' };
  }
  /** Zayıf harfte, Defter'de olmayan, anlatılabilen bir kelime. Aynı gün hep aynı kelime. */
  function wordFor(letter, P, C, seed) {
    const pool = C.MAIN_WORDS.filter((w) => w[0] === letter && w.length >= 5 && P.words[w] == null);
    if (!pool.length) return null;
    const start = seed % pool.length;
    for (let i = 0; i < Math.min(20, pool.length); i++) { const w = pool[(start + i) % pool.length], c = C.cluesFor(w); if (c.length >= 2) return { w, clues: c }; }
    return null;
  }
  // ---------- Haftalık kişisel hedef ----------
  /** Haftanın pazartesisi: 'YYYY-MM-DD' (telefonun saatiyle) */
  function weekOf(ms) {
    const d = new Date(ms); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  /** Oyuncunun eksiğine göre: az kelimesi olan harf, nadir kelime ya da uzun kelime. Haftadan haftaya değişir. */
  function newGoal(P, C, now) {
    const week = weekOf(now), n = Math.round(Date.parse(week + 'T00:00:00Z') / DAY / 7), I = insights(P, C, now), g = { week, t: now };
    if (I.total < 15) return Object.assign(g, { k: 'new', n: 15 });
    return Object.assign(g, [{ k: 'letter', l: I.weak[n % I.weak.length], n: 5 }, { k: 'rare', n: I.rareShare >= 0.3 ? 15 : 8 }, { k: 'long', n: I.avgLen >= 6.5 ? 15 : 8 }][n % 3]);
  }
  const GOAL_POINTS = 5000;   // supabase/v2-hedef.sql ile aynı
  const RARE = new Set(['nadir', 'cok', 'hazine']);
  function goalCount(g, P, C) {
    let c = 0;
    for (const w in P.found) {
      if (!((P.found[w] || {}).t >= g.t) || P.words[w] == null) continue;
      if (g.k === 'letter' ? w[0] === g.l : g.k === 'rare' ? RARE.has(C.rarityLabel(P.words[w]).key) : g.k === 'long' ? w.length >= 8 : true) c++;
    }
    return Math.min(c, g.n);
  }
  const goalText = (g, C) => (g.k === 'letter' ? C.upper(g.l) + ' ile başlayan ' + g.n + ' yeni kelime bul' : g.k === 'rare' ? g.n + ' yeni nadir kelime bul' : g.k === 'long' ? '8 harf ve üstü ' + g.n + ' yeni kelime bul' : g.n + ' yeni kelime bul');

  /** Ana ekran önerisi: { kind, title, text, word? }. ds: günlük oyun durumu, t: unvan */
  function pick(P, C, { now, day, ds, t, goal }) {
    if (!P.games) return null;
    if (ds && !ds.played && ds.streak > 1) return { kind: 'daily', title: ds.streak + ' günlük serin sürüyor', text: 'Günün Akrostişi\'ni oyna, seriyi bozma.' };
    if (t && t.next && t.progress >= 0.8) return { kind: 'title', title: t.next + ' unvanına az kaldı', text: Math.round(t.toNext).toLocaleString('tr-TR') + ' puan daha.' };
    if (goal && !goal.done && goal.count > 0 && goal.n - goal.count <= 2) return { kind: 'goal', title: 'Hedefe ' + (goal.n - goal.count) + ' kelime kaldı', text: goal.text };
    const seed = Math.floor(Date.parse(day + 'T00:00:00Z') / DAY), I = insights(P, C, now), list = [];
    if (goal && !goal.done) list.push({ kind: 'goal', title: 'Haftalık hedef', text: goal.text });
    if (I.total >= 15) {
      const l = I.weak[seed % I.weak.length], x = wordFor(l, P, C, seed);
      if (x) list.push({ kind: 'word', word: x.w, title: 'Senin için: ' + x.w, text: C.upper(l) + ' harfinde ' + (I.letters[l] ? 'yalnız ' + I.letters[l] : 'hiç') + ' kelimen ' + (I.letters[l] ? 'var' : 'yok') + '. Anlamına bak.' });
      if (I.week >= 5) list.push({ kind: 'me', title: 'Bu hafta ' + I.week + ' yeni kelime', text: 'Harf haritana ve kelime zevkine bak.' });
    }
    return list.length ? list[seed % list.length] : null;
  }

  const pure = { GOAL_POINTS, weekOf, newGoal, goalCount, goalText, insights, style, wordFor, pick, hello, ABC };
  if (typeof module !== 'undefined' && module.exports) { module.exports = pure; return; }

  const G = root.Game, V = root.V2;
  if (!G || !V || !G.M) return;
  const { C, M, esc, fmt } = G;
  const $ = (id) => document.getElementById(id);
  const lead = document.querySelector('#startScreen .lead');
  const card = document.createElement('button');
  card.type = 'button'; card.id = 'forYou'; card.className = 'foryou'; card.hidden = true;
  lead.after(card);
  // Haftalık hedef: sol üstte, karşılamanın altında ince çubuk (hedef sırası gelen öneri kartının yerine)
  const top = document.createElement('button');
  top.type = 'button'; top.id = 'goalTop'; top.className = 'goaltop'; top.hidden = true;
  $('hi').after(top);
  top.addEventListener('click', () => { G.ev('foryou', { k: 'goal' }); openGoal(); });
  function paintTop(s) {
    top.hidden = !(M.profile.games > 0);
    top.classList.toggle('done', s.done);
    top.setAttribute('aria-label', 'Haftalık hedef: ' + s.text + ', ' + (s.done ? 'tamamlandı' : s.count + '/' + s.n));
    top.innerHTML = '<span><b>Haftalık hedef</b><em>' + (s.done ? '✓' : s.count + '/' + s.n) + '</em><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></span><i><i style="width:' + Math.round((s.done ? 1 : s.count / s.n) * 100) + '%"></i></i>';
  }
  let cur = null;
  function greet() {
    const acc = G.Account.get(), name = acc && acc.name ? String(acc.name).split(' ')[0] : '';
    $('hi').innerHTML = hello(new Date().getHours()) + (name ? '<b>' + esc(name) + '</b>' : '');
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) greet(); });
  const ring = (s) => '<span class="ring" style="--p:' + Math.round((s.done ? 1 : s.count / s.n) * 100) + '%"><i>' + (s.done ? '✓' : s.count + '/' + s.n) + '</i></span>';
  function goalNow() {
    const P = M.profile, now = Date.now();
    if (!P.goal || P.goal.week !== weekOf(now)) { P.goal = newGoal(P, C, now); M.save(); }
    const g = P.goal, count = goalCount(g, P, C);
    return { count, n: g.n, text: goalText(g, C), done: !!P.goals[g.week], week: g.week };
  }
  /** Oyun bitince çağrılır; hedef o oyunda tamamlandıysa yazısını döndürür */
  function checkGoal() {
    const s = goalNow();
    if (s.done || s.count < s.n) return '';
    const O = G.O, signed = !!(O && O.user());
    if (!M.goalDone(s.week, M.profile.goal.k, GOAL_POINTS, !G.Account.get())) return '';
    if (signed) O.submitGoal(s.week, GOAL_POINTS);
    return '🎯 Haftalık hedef tamam: +' + fmt(GOAL_POINTS) + ' puan';
  }
  function openGoal() {
    const s = goalNow(), left = 7 - (new Date().getDay() + 6) % 7;
    const el = V.layer('goalLayer', 'Haftalık hedef');
    V.open(el, '<h2>Haftalık hedef</h2><p class="sub">Her pazartesi kelimelerine göre yenilenir. Bütün oyunlardaki yeni kelimeler sayılır.</p>' +
      '<div class="v2card goalcard">' + ring(s) + '<div><b>' + esc(s.text) + '</b><p>' + (s.done ? 'Tamamladın! Yenisi pazartesi gelecek.' : left === 1 ? 'Son gün' : left + ' gün kaldı') + '</p></div></div>' +
      '<p class="goalbadge">' + (s.done ? '🎯 <b>+' + fmt(GOAL_POINTS) + ' puan</b> toplam puanına eklendi' : 'Tamamlayınca <b>' + fmt(GOAL_POINTS) + ' puan</b> kazanırsın') + '</p>');
  }
  function paint() {
    greet();
    const day = C.dayKey(), g = goalNow();
    paintTop(g);
    cur = pick(M.profile, C, { now: Date.now(), day, ds: M.dailyStatus(day), t: M.titleOf(M.profile.xp), goal: g });
    lead.hidden = !!cur || M.profile.games > 0; card.hidden = !cur || cur.kind === 'goal';   // hedef zaten yukarıda; o gün kart çıkmaz
    if (!cur) return;
    card.innerHTML = '<span class="fy"><b>' + esc(cur.title) + '</b><span>' + esc(cur.text) + '</span></span><span class="go" aria-hidden="true">›</span>';
  }
  card.addEventListener('click', () => {
    if (!cur) return;
    G.ev('foryou', { k: cur.kind });
    if (cur.kind === 'daily') $('dailyBtn').click();
    else if (cur.kind === 'title') V.openTitles();
    else if (cur.kind === 'word') V.wordCard(cur.word);
    else if (cur.kind === 'me') openMe();
  });

  // ---------- Senin oyunun ----------
  function openMe() {
    const P = M.profile, I = insights(P, C, Date.now()), st = style(I), el = V.layer('meLayer', 'Senin oyunun');
    if (I.total < 15) {
      V.open(el, '<h2>Senin oyunun</h2><p class="empty">Burada harf haritan ve kelime zevkin görünecek. Defterinde 15 kelime olunca açılır, şu an ' + I.total + '.</p>');
      return;
    }
    const max = Math.max(...Object.values(I.letters), 1), L = (a) => a.map((l) => C.upper(l)).join(', ');
    const seed = Math.floor(Date.now() / DAY), tips = I.weak.map((l) => wordFor(l, P, C, seed)).filter(Boolean);
    V.open(el, '<h2>Senin oyunun</h2><div class="v2card mestyle"><b>' + st.name + '</b><p>' + st.text + '</p></div>' +
      '<div class="statgrid"><div><b>' + fmt(I.week) + '</b>bu hafta yeni</div><div><b>%' + Math.round(I.rareShare * 100) + '</b>nadir kelime</div><div><b>' + I.avgLen.toFixed(1).replace('.', ',') + '</b>ortalama harf</div></div>' +
      '<h3>Harf haritan</h3><p class="sub">Güçlü: <b>' + L(I.strong) + '</b> · Zayıf: <b>' + L(I.weak) + '</b></p>' +
      '<div class="lmap noswipe">' + ABC.map((l) => '<div title="' + I.letters[l] + ' kelime" aria-label="' + C.upper(l) + ', ' + I.letters[l] + ' kelime"><i style="height:' + Math.max(4, Math.round(I.letters[l] / max * 100)) + '%"' + (I.weak.includes(l) ? ' class="weak"' : '') + '></i><span>' + C.upper(l) + '</span></div>').join('') + '</div>' +
      (tips.length ? '<h3>Sana önerilen kelimeler</h3><ul class="wlist">' + tips.map((x) => '<li data-w="' + esc(x.w) + '"><span class="w">' + esc(x.w) + '</span><span class="u">' + x.clues.map(esc).join(', ') + '</span></li>').join('') + '</ul>' : '') +
      '<h3>Kelimelerin</h3><ul class="tight">' + [
        I.fav ? 'En sevdiğin: <b>' + esc(I.fav.w) + '</b> · ' + I.fav.n + ' kez' : '',
        P.stats.bestWord ? 'En çok puan getiren: <b>' + esc(P.stats.bestWord.word) + '</b> · ' + fmt(P.stats.bestWord.points) : '',
        'En uzunu: <b>' + esc(I.longest) + '</b> · ' + I.longest.length + ' harf'
      ].filter(Boolean).map((x) => '<li>' + x + '</li>').join('') + '</ul>');
    el.onclick = (e) => { const li = e.target.closest('li[data-w]'); if (li) V.wordCard(li.dataset.w); };
  }
  const t = $('v2Titles');
  t.insertAdjacentHTML('beforebegin', '<button class="setrow" id="v2Me" type="button"><span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 20V11M10 20V5M15 20v-7M20 20V8"/></svg>Senin oyunun</span></button>');
  $('v2Me').addEventListener('click', openMe);
  $('goalBtn').addEventListener('click', openGoal);
  root.Kisisel = Object.assign({ paint, openMe, openGoal, checkGoal }, pure);
  paint();
})(typeof window !== 'undefined' ? window : globalThis);
