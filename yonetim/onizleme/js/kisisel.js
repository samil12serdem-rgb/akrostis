/*
 * Harfüzyon 2.0.3 · Kişiye özel içerik
 * Her şey telefondaki profilden hesaplanır; dışarıya ek veri gitmez.
 *   - Ana ekran: selam + haftanın görevleri (2.0.4: öneri kartı kalktı; kelime önerisi arada bir bildirim olarak gider)
 *   - Profil → Senin oyunun: harf haritası, kelime zevkin, bu haftan
 */
(function (root) {
  'use strict';
  const tx = (typeof window !== 'undefined' && window.tx) || Object.assign((tr) => tr, { n: (n, w) => n + ' ' + w });   // js/dil.js
  const en = !!(root.Dil && root.Dil.en), LOC = en ? 'en-US' : 'tr';
  const ABC = [...(en ? 'abcdefghijklmnopqrstuvwxyz' : 'abcçdefghıijklmnoöprsştuüvyz')];   // ğ ile kelime başlamaz
  const HARD = new Set([...(en ? 'xzqyj' : 'jıü')]);                    // kelimesi zaten az olan harfler öneriye girmez
  const DAY = 864e5;

  /** Ana ekranın sol üstü: 06-12, 12-18, 18-00, 00-06 */
  function hello(hour) { return hour < 6 ? tx('Gece kuşu', 'Night owl') : hour < 12 ? tx('Günaydın', 'Good morning') : hour < 18 ? tx('Hoş geldin', 'Welcome') : tx('İyi akşamlar', 'Good evening'); }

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
    const by = ABC.filter((l) => !HARD.has(l)).sort((a, b) => letters[a] - letters[b] || a.localeCompare(b, LOC));
    const fav = Object.entries(P.uses || {}).sort((a, b) => b[1] - a[1])[0];
    const rare = (rar.nadir || 0) + (rar.cok || 0) + (rar.hazine || 0);
    return { total: words.length, letters, rar, week, longest, avgLen: words.length ? len / words.length : 0,
      weak: by.slice(0, 3), strong: by.slice(-3).reverse(), fav: fav && fav[1] > 2 ? { w: fav[0], n: fav[1] } : null, rareShare: words.length ? rare / words.length : 0 };
  }
  function style(I) {
    if (I.total < 15) return null;
    if (I.rareShare >= 0.45) return { name: tx('Hazine avcısı', 'Treasure hunter'), text: tx('Kelimelerinin neredeyse yarısı nadir. Puanını kelime seçimin getiriyor.', 'Nearly half of your words are rare. Your word choice is what scores.') };
    if (I.avgLen >= 6.5) return { name: tx('Uzun kelimeci', 'Long-word lover'), text: tx('Ortalama ' + I.avgLen.toFixed(1).replace('.', ',') + ' harflik kelimeler yazıyorsun.', 'Your words are ' + I.avgLen.toFixed(1) + ' letters long on average.') };
    if (I.rareShare < 0.2) return { name: tx('Hızlı eller', 'Quick hands'), text: tx('Çoğunlukla bilinen kelimeler yazıyorsun. Arada nadir bir kelime puanını katlar.', 'You mostly type familiar words. A rare one now and then would multiply your score.') };
    return { name: tx('Dengeli oyuncu', 'All-rounder'), text: tx('Hem hızlı hem çeşitli yazıyorsun.', 'You type fast and with variety.') };
  }
  /** Zayıf harfte, Defter'de olmayan, anlatılabilen bir kelime. Aynı gün hep aynı kelime. */
  function wordFor(letter, P, C, seed) {
    const pool = C.MAIN_WORDS.filter((w) => w[0] === letter && w.length >= 5 && P.words[w] == null);
    if (!pool.length) return null;
    const start = seed % pool.length;
    for (let i = 0; i < Math.min(20, pool.length); i++) { const w = pool[(start + i) % pool.length], c = C.cluesFor(w); if (c.length >= 2) return { w, clues: c }; }
    return null;
  }
  const GOAL_POINTS = 5000;   // haftanın görevlerini bitirene; supabase/v2-hedef.sql ile aynı

  /** Haftada en çok bir iki kez giden kelime önerisi bildirimi (js/services.js): { w, title, text } ya da null */
  function wordTip(P, C, now) {
    const I = insights(P, C, now); if (I.total < 15) return null;
    const seed = Math.floor(now / DAY), l = I.weak[seed % I.weak.length], x = wordFor(l, P, C, seed);
    return x ? { w: x.w, title: tx('📖 Senin için bir kelime:', '📖 A word for you:') + ' ' + x.w, text: tx(C.upper(l) + ' harfinde ' + (I.letters[l] ? 'yalnız ' + I.letters[l] : 'hiç') + ' kelimen ' + (I.letters[l] ? 'var' : 'yok') + '. Anlamına bakmak için dokun.', 'You have ' + (I.letters[l] ? 'only ' + tx.n(I.letters[l], 'word') : 'no words yet') + ' starting with ' + C.upper(l) + '. Tap to see what it means.') } : null;
  }

  const pure = { GOAL_POINTS, insights, style, wordFor, wordTip, hello, ABC };
  if (typeof module !== 'undefined' && module.exports) { module.exports = pure; return; }

  const G = root.Game, V = root.V2;
  if (!G || !V || !G.M) return;
  const { C, M, esc, fmt } = G;
  const $ = (id) => document.getElementById(id);
  const lead = document.querySelector('#startScreen .lead');
  // Haftanın görevleri: sol üstte, karşılamanın altında ince çubuk. Kendi sayfasını açar (js/coin.js openTasks).
  const top = document.createElement('button');
  top.type = 'button'; top.id = 'goalTop'; top.className = 'goaltop'; top.hidden = true;
  $('hi').after(top);
  top.addEventListener('click', () => { G.ev('foryou', { k: 'goal' }); root.Coin.openTasks('home'); });
  function paintTop() {
    const T = M.tasks(C.dayKey()), n = T.filter((t) => t.done).length, all = n === T.length;
    top.hidden = !(M.profile.games > 0) || !root.Coin;
    top.classList.toggle('done', all);
    top.setAttribute('aria-label', tx('Haftanın görevleri: ' + T.length + ' görevden ' + n + ' tamam', 'Weekly tasks: ' + n + ' of ' + T.length + ' done'));
    // çubuk görev görev değil, hepsinin ortalaması kadar dolar: ilk görev bitmeden de ilerleme görünür
    top.innerHTML = '<span><b>' + tx('Haftanın görevleri', 'Weekly tasks') + '</b><em>' + (all ? '✓' : n + '/' + T.length) + '</em><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></span><i><i style="width:' + Math.round(T.reduce((a, t) => a + (t.done ? 1 : t.have / t.n), 0) / T.length * 100) + '%"></i></i>';
  }
  function greet() {
    const acc = G.Account.get(), name = acc && acc.name ? String(acc.name).split(' ')[0] : '';
    $('hi').innerHTML = hello(new Date().getHours()) + (name ? '<b>' + esc(name) + '</b>' : '');
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) greet(); });
  /** Haftanın bütün görevleri bitti (js/game.js): 5.000 puan, haftada bir. Yazısını döndürür */
  function weekDone() {
    const O = G.O, week = root.Meta.weekOf(C.dayKey());
    if (!M.goalDone(week, 'week', GOAL_POINTS, !G.Account.get())) return '';   // bu hafta eski sürümde alınmış
    if (O && O.user()) O.submitGoal(week, GOAL_POINTS);
    return tx('Haftanın görevleri tamam: +' + fmt(GOAL_POINTS) + ' puan', 'Weekly tasks complete: +' + tx.n(GOAL_POINTS, 'point'));
  }
  function paint() {
    greet();
    paintTop();
    lead.hidden = M.profile.games > 0;
  }

  // ---------- Senin oyunun ----------
  function openMe() {
    const P = M.profile, I = insights(P, C, Date.now()), st = style(I), el = V.layer('meLayer', tx('Senin oyunun', 'Your play style'));
    if (I.total < 15) {
      V.open(el, '<h2>' + tx('Senin oyunun', 'Your play style') + '</h2><p class="empty">' + tx('Burada harf haritan ve kelime zevkin görünecek. Defterinde 15 kelime olunca açılır, şu an ' + I.total + '.', 'Your letter map and word style will appear here once your Word Book has 15 words. So far: ' + I.total + '.') + '</p>');
      return;
    }
    const max = Math.max(...Object.values(I.letters), 1), L = (a) => a.map((l) => C.upper(l)).join(', ');
    const seed = Math.floor(Date.now() / DAY), tips = I.weak.map((l) => wordFor(l, P, C, seed)).filter(Boolean);
    V.open(el, '<h2>' + tx('Senin oyunun', 'Your play style') + '</h2><div class="v2card mestyle"><b>' + st.name + '</b><p>' + st.text + '</p></div>' +
      '<div class="statgrid"><div><b>' + fmt(I.week) + '</b>' + tx('bu hafta yeni', 'new this week') + '</div><div><b>' + tx('%' + Math.round(I.rareShare * 100), Math.round(I.rareShare * 100) + '%') + '</b>' + tx('nadir kelime', 'rare words') + '</div><div><b>' + tx(I.avgLen.toFixed(1).replace('.', ','), I.avgLen.toFixed(1)) + '</b>' + tx('ortalama harf', 'average letters') + '</div></div>' +
      '<h3>' + tx('Harf haritan', 'Your letter map') + '</h3><p class="sub">' + tx('Güçlü:', 'Strong:') + ' <b>' + L(I.strong) + '</b> ' + tx('· Zayıf:', '· Weak:') + ' <b>' + L(I.weak) + '</b></p>' +
      '<div class="lmap noswipe">' + ABC.map((l) => '<div title="' + tx(I.letters[l] + ' kelime', tx.n(I.letters[l], 'word')) + '" aria-label="' + C.upper(l) + ', ' + tx(I.letters[l] + ' kelime', tx.n(I.letters[l], 'word')) + '"><i style="height:' + Math.max(4, Math.round(I.letters[l] / max * 100)) + '%"' + (I.weak.includes(l) ? ' class="weak"' : '') + '></i><span>' + C.upper(l) + '</span></div>').join('') + '</div>' +
      (tips.length ? '<h3>' + tx('Sana önerilen kelimeler', 'Words picked for you') + '</h3><ul class="wlist">' + tips.map((x) => '<li data-w="' + esc(x.w) + '"><span class="w">' + esc(x.w) + '</span><span class="u">' + x.clues.map(esc).join(', ') + '</span></li>').join('') + '</ul>' : '') +
      '<h3>' + tx('Kelimelerin', 'Your words') + '</h3><ul class="tight">' + [
        I.fav ? tx('En sevdiğin:', 'Your favorite:') + ' <b>' + esc(I.fav.w) + '</b> · ' + tx(I.fav.n + ' kez', tx.n(I.fav.n, 'time')) : '',
        P.stats.bestWord ? tx('En çok puan getiren:', 'Top scorer:') + ' <b>' + esc(P.stats.bestWord.word) + '</b> · ' + fmt(P.stats.bestWord.points) : '',
        tx('En uzunu:', 'Longest:') + ' <b>' + esc(I.longest) + '</b> · ' + tx(I.longest.length + ' harf', I.longest.length + ' letters')
      ].filter(Boolean).map((x) => '<li>' + x + '</li>').join('') + '</ul>');
    el.onclick = (e) => { const li = e.target.closest('li[data-w]'); if (li) V.wordCard(li.dataset.w); };
  }
  const t = $('v2Titles');
  t.insertAdjacentHTML('beforebegin', '<button class="setrow" id="v2Me" type="button"><span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 20V11M10 20V5M15 20v-7M20 20V8"/></svg>' + tx('Senin oyunun', 'Your play style') + '</span></button>');
  $('v2Me').addEventListener('click', openMe);
  root.Kisisel = Object.assign({ paint, openMe, weekDone }, pure);
  paint();
})(typeof window !== 'undefined' ? window : globalThis);
