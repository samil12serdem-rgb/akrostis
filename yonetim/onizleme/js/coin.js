/*
 * Harfüzyon 2.1 · Coin (kurallar ve sayıların gerekçesi: docs/COIN.md; hesap: js/meta.js COIN)
 *
 * Kazanılır: günlük giriş, puan, haftanın 5 görevi, yeni unvan, Harf Odası derecesi, Harfüzyon+ (her ay), davet.
 * Harcanır: sonsuz oyunda ipucu ve pas (js/game.js, düğmeye basınca), taş tasarımı, seri koruması (Günün Akrostişi penceresi).
 * Gerçek parayla da alınır (config.js → packs, js/magaza.js). Paraya çevrilemez, başkasına aktarılamaz, şansa bağlı kutu yok.
 *
 * Bu dosya ekranlardır. İki ayrı sayfa var, içerikleri karışmaz (Şamil, 31 Aralık 2026):
 *   Haftanın görevleri (sol üstteki çubuk): yalnız görevler · Coin (sağ üstteki bakiye): günlük giriş, coin al, taş tasarımları.
 * Ayrıca günlük giriş penceresi, "Nasıl coin kazanırım?" penceresi ve bitiş ekranındaki satır.
 * Web sürümünde yoktur (window.Coin tanımsızsa oyun coin'siz çalışır).
 */
(function (root) {
  'use strict';
  const tx = (typeof window !== 'undefined' && window.tx) || Object.assign((tr) => tr, { n: (n, w) => n + ' ' + w });   // js/dil.js
  // Taş tasarımları: yalnız görünüş, puana etkisi yok. Çizimleri css/v2.css → html[data-skin]
  const SKINS = [
    { id: 'seker', price: 200, name: tx('Şeker', 'Candy') },
    { id: 'ahsap', price: 300, name: tx('Ahşap', 'Wood') },
    { id: 'cini', price: 450, name: tx('Çini', 'Ceramic') },
    { id: 'gece', price: 600, name: tx('Gece', 'Night') },
    { id: 'mermer', price: 750, name: tx('Mermer', 'Marble') },
    { id: 'neon', price: 900, name: tx('Neon', 'Neon') },
    { id: 'gokkusagi', price: 1200, name: tx('Gökkuşağı', 'Rainbow') },
    { id: 'altin', price: 1500, name: tx('Altın', 'Gold') }
  ];
  if (typeof module !== 'undefined' && module.exports) { module.exports = { SKINS }; return; }
  const G = root.Game, V = root.V2;
  if (!G || !V || !G.M) return;
  const { M, C, esc, fmt, store } = G, R = M.COIN;
  const CFG = root.HARFIYEN_CONFIG || {}, test = (CFG.plus || {}).mode === 'test';
  const $ = (id) => document.getElementById(id);
  const IC = '<svg class="coinic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="10" fill="#B36A06"/><circle cx="12" cy="11.5" r="10" fill="#F9B92E"/><circle cx="12" cy="11.5" r="7.6" fill="#FFD66B"/><path d="' + tx('M8.9 7.5v8M15.1 7.5v8M8.9 11.5h6.2', 'M9.6 7.5v8h5.4') + '" stroke="#A65B00" stroke-width="2.3" stroke-linecap="round" fill="none"/></svg>';
  const say = (n) => tx(fmt(n) + ' coin', fmt(n) + (n === 1 ? ' coin' : ' coins'));
  const today = () => C.dayKey(), plus = () => !!(root.Plus && root.Plus.active());
  const changed = () => document.dispatchEvent(new Event('hz:wallet'));

  // ---------- görev yazıları ----------
  const TASK = {
    daily: (n) => tx('Günün Akrostişi\'ni ' + n + ' gün oyna', 'Play the Daily Acrostic on ' + tx.n(n, 'day')),
    games: (n) => tx(n + ' oyun oyna', 'Play ' + tx.n(n, 'game')),
    pts: (n) => tx('Toplam ' + fmt(n) + ' puan yap', 'Score ' + tx.n(n, 'point') + ' in total'),
    words: (n) => tx(n + ' kelime yaz', 'Type ' + tx.n(n, 'word')),
    rare: (n) => tx(n + ' nadir kelime yaz', 'Type ' + tx.n(n, 'rare word')),
    perf: (n) => tx(n + ' kelimeyi kusursuz bitir', 'Finish ' + tx.n(n, 'perfect word')),
    long: (n) => tx('8 harf ve üstü ' + n + ' kelime yaz', 'Type ' + tx.n(n, 'word') + ' with 8 or more letters'),
    fresh: (n) => tx('Deftere ' + n + ' yeni kelime ekle', 'Add ' + tx.n(n, 'new word') + ' to your Word Book')
  };

  const weekSum = () => M.tasks(today()).reduce((a, t) => a + t.c, R.allTasks);

  // ---------- satın alma ----------
  /** Satıştaki paketler. Test kipinde config.js'teki yedek fiyatlarla görünür, para çekilmez. */
  const packs = () => (test ? (CFG.packs || []).map((p) => Object.assign({ note: '' }, p)) : root.PlusStore ? root.PlusStore.packs() : []).filter((p) => p.kind === 'coin');
  const unit = (p) => (p.amount || parseFloat(String(p.price).replace(/\./g, '').replace(',', '.'))) / p.n;
  /** Tanesi gerçekten en ucuz olan ("En uygun" yalnız ona yazılır) */
  function best(all) { const s = all.slice().sort((a, b) => unit(a) - unit(b)); return s.length > 1 && unit(s[0]) < unit(s[1]) ? s[0].id : ''; }
  function buyPack(id) {
    if (!test) return root.PlusStore.buyPack(id);
    const p = CFG.packs.find((x) => x.id === id);
    return new Promise((ok) => setTimeout(() => { M.addPack('test:' + Date.now(), 'coin', p.n); changed(); ok(true); }, 1200));
  }
  /** Paketin büyüğü gözle de belli olsun: 1, 3 ya da 6 coin'lik yığın */
  const pile = (n) => { const k = n < 500 ? 1 : n < 1500 ? 3 : 6; return '<span class="pile p' + k + '" aria-hidden="true">' + IC.repeat(k) + '</span>'; };
  function packsHtml() {
    const all = packs(), b = best(all);
    return all.length ? '<div class="cpacks">' + all.map((p) => '<button type="button" data-buy="' + esc(p.id) + '"' + (p.id === b ? ' class="ten"' : '') + '>' + (p.id === b ? '<span class="mkbest">' + tx('En uygun', 'Best value') + '</span>' : '') + pile(p.n) + '<b>' + fmt(p.n) + '</b><small>' + tx(Math.floor(p.n / R.price.hint) + ' ipuculuk', 'worth ' + tx.n(Math.floor(p.n / R.price.hint), 'hint')) + '</small><span class="mkprice">' + esc(p.price) + '</span></button>').join('') + '</div>' : '';
  }
  /** Düğmeye basınca: ödeme sürerken düğmeler kilitli, bitince then(eklendi mi) */
  async function pay(btn, box, then) {
    if (box.dataset.busy) return;
    box.dataset.busy = '1'; btn.classList.add('load');
    let ok = false;
    try { ok = await buyPack(btn.dataset.buy); } catch (e) { G.toast(tx('Satın alma tamamlanamadı. Ücret alınmadıysa tekrar dene.', 'The purchase could not be completed. If you were not charged, try again.')); }
    delete box.dataset.busy;
    if (ok) G.Sound.play('hint');
    then(ok);
  }

  // ---------- taş tasarımı ----------
  const SKIN = 'harfuzyon.skin';
  const skin = () => { const s = store.get(SKIN, ''); return s && M.profile.skins[s] ? s : ''; };
  function applySkin() { const s = skin(); if (s) document.documentElement.dataset.skin = s; else delete document.documentElement.dataset.skin; }

  // ---------- günlük giriş ----------
  function ladder(s) {
    return '<div class="cdays">' + R.login.map((n, i) => '<span class="' + (i < s.step || (i === s.step && !s.ready) ? 'got' : i === s.step ? 'now' : '') + '"><small>' + tx((i + 1) + '. gün', 'Day ' + (i + 1)) + '</small>' + (i < s.step || (i === s.step && !s.ready) ? '<i>✓</i>' : IC) + '<b>' + n * (plus() ? R.plusLogin : 1) + '</b></span>').join('') + '</div>';
  }
  let asking = false;
  const homeOpen = () => !document.hidden && !G.playing() && !G.el.start.classList.contains('hidden') && !document.querySelector('.sheetwrap, .v2layer.open, .modal.onb');
  /** Bugünün coin'ini yazar; still(): beklerken oyuncu ekrandan ayrıldıysa yazma */
  async function claim(still) {
    // önce hesapla eşitle: öbür telefonda bugün alındıysa ikinci kez verilmez (internet yoksa en çok 4 sn beklenir)
    if (G.O && G.O.user && G.O.user() && root.Sync && root.Sync.now) await Promise.race([Promise.resolve(root.Sync.now()).catch(() => {}), new Promise((r) => setTimeout(r, 4000))]);
    if (!still()) return 0;
    const n = M.claimLogin(today(), plus());
    if (n) { G.ev('coin', { k: 'login', n }); changed(); G.Sound.play('record'); }
    return n;
  }
  /** Ana menüde günde bir kez. Pencere açılınca coin yazılmıştır, kapatan da kaybetmez. */
  async function daily() {
    if (asking || !(M.profile.games > 0) || !homeOpen() || !M.loginState(today()).ready) return;
    asking = true;
    const n = await claim(homeOpen);
    asking = false;
    if (!n) return;
    const s = M.loginState(today(), plus()), t = M.tasks(today()).filter((x) => !x.done);
    V.sheet('<div class="cday"><h3>' + tx('Günlük coin\'in', 'Your daily coins') + '</h3><p class="cbig">' + IC + '<b>+' + n + '</b></p>' + ladder(s) +
      '<p class="muted">' + (plus() ? tx('Harfüzyon+ ile 2 kat. ', 'Doubled with Letter Fusion+. ') : '') + tx('Yarın yine gel. Bir gün kaçırırsan kaldığın kutudan devam edersin.', 'Come back tomorrow. If you miss a day, you carry on from the same box.') + '</p>' +
      '<button class="primary center" type="button" data-close>' + tx('Tamam', 'OK') + '</button>' + (t.length ? '<button class="opt plain" type="button" data-tasks>' + tx('Haftanın görevlerini gör', 'See this week\'s tasks') + '</button>' : '') + '</div>', (w, done) => {
      const b = w.querySelector('[data-tasks]'); if (b) b.addEventListener('click', () => { done(); openTasks('daily'); });
    });
  }

  // ---------- Coin sayfası: günlük giriş, coin al, taş tasarımları ----------
  const CROWN = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 7.5l4.6 3.6L12 4.5l4.4 6.6L21 7.5l-1.7 9.6H4.7z"/><rect x="4.7" y="18.4" width="14.6" height="2.4" rx="1.2"/></svg>';
  let look = null;   // vitrinde denenen tasarım
  function open(from) {
    G.ev('coin', { k: 'open', from });
    look = skin();
    const el = V.layer('coinLayer', tx('Coin', 'Coins'));
    V.open(el, body());
    el.onclick = (e) => {
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      if (b.dataset.buy) pay(b, el, (ok) => { if (ok) G.toast(tx('Coin\'lerin eklendi', 'Your coins were added')); repaint(); });
      else if ('look' in b.dataset) show(b.dataset.look);
      else if ('use' in b.dataset) use();
      else if ('ways' in b.dataset) ways();
      else if ('plus' in b.dataset) goPlus();
      else if ('login' in b.dataset) { b.disabled = true; claim(() => isOpen('coinLayer')).then((n) => { if (n) G.toast('+' + say(n)); repaint(); }); }
    };
  }
  const isOpen = (id) => { const el = $(id); return !!el && el.classList.contains('open'); };
  function repaint() {
    [['coinLayer', body], ['tasksLayer', tasksBody]].forEach(([id, html]) => { if (!isOpen(id) || $(id).dataset.busy) return; const el = $(id), y = el.scrollTop; el.querySelector('.body').innerHTML = html(); el.scrollTop = y; });
  }
  function goPlus() { root.Plus.open('coin'); $('plusLayer').onclose = () => repaint(); }
  /** Tasarıma dokununca önce vitrinde görünür; almak ya da kullanmak ayrı düğme, yanlışlıkla coin gitmez */
  function show(id) {
    look = id; repaint();
    const st = $('coinLayer').querySelector('.cstage');
    if (st.getBoundingClientRect().top < 60) st.scrollIntoView({ block: 'center', behavior: 'smooth' });
    pulse(st, 'pop');
  }
  function use() {
    const s = SKINS.find((x) => x.id === look);
    if (s && !M.profile.skins[look]) {
      if (M.coins() < s.price) { ways(); return; }
      if (!M.buySkin(look, s.price)) return;
      spent(s.price, 'skin:' + look); G.Sound.play('record');
    }
    store.set(SKIN, look); applySkin(); repaint();
    pulse($('coinLayer').querySelector('.cstage'), 'pop');
  }
  function shop() {
    const cur = skin(), have = M.coins(), all = [{ id: '', price: 0, name: tx('Klasik', 'Classic') }].concat(SKINS), x = all.find((s) => s.id === look) || all[0];
    const own = (s) => !s.id || !!M.profile.skins[s.id], lack = x.price - have;
    const act = x.id === cur ? '<button type="button" class="on" disabled>✓ ' + tx('Kullanıyorsun', 'In use') + '</button>'
      : own(x) ? '<button type="button" data-use>' + tx('Kullan', 'Use') + '</button>'
      : lack <= 0 ? '<button type="button" data-use>' + IC + tx(fmt(x.price) + ' coin\'e al', 'Get for ' + fmt(x.price)) + '</button>'
      : '<button type="button" class="lack" data-ways>' + tx(say(lack) + ' daha lazım', say(lack) + ' to go') + '</button>';
    return '<div class="cshop"><div class="cstage"><div class="cword" aria-hidden="true">' + [...tx('HARF', 'WORD')].map((c) => '<span class="tile" data-look="' + x.id + '">' + c + '</span>').join('') + '</div>' +
      '<div class="cact"><b>' + x.name + '</b>' + act + '</div></div><div class="cskins">' + all.map((s) =>
        '<button type="button" data-look="' + s.id + '" aria-pressed="' + (s.id === x.id) + '"><span class="tile" data-look="' + s.id + '" aria-hidden="true">' + tx('H', 'L') + '</span><b>' + s.name + '</b><small' + (s.id === cur ? ' class="on">✓ ' + tx('Kullanılıyor', 'In use') : own(s) ? '>' + tx('Senin', 'Yours') : '>' + IC + fmt(s.price)) + '</small></button>').join('') + '</div></div>';
  }
  function body() {
    const s = M.loginState(today(), plus()), have = M.coins(), b = M.bought();
    const sell = packsHtml(), note = (packs().find((p) => p.note) || {}).note, k = plus() ? R.plusLogin : 1;
    return '<div class="coinpage v2stack"><div class="cbal" aria-label="' + say(have) + '">' + IC + '<b>' + fmt(have) + '</b></div><h2>' + tx('Coin', 'Coins') + '</h2>' +
      '<p class="sub">' + tx('İpucu, pas ve taş tasarımı almak için.', 'For hints, passes and tile designs.') + (b.hint + b.pass > 0 ? '<br>' + tx('Satın aldıklarından ' + fmt(b.hint) + ' ipucu, ' + fmt(b.pass) + ' pas duruyor.', 'Still yours from earlier packs: ' + tx.n(b.hint, 'hint') + ', ' + tx.n(b.pass, 'pass', 'passes') + '.') : '') + '</p>' +
      '<div class="v2card"><b class="ct">' + tx('Günlük giriş', 'Daily login') + (s.ready ? '' : '<small>' + tx('Yarın +' + R.login[(s.step + 1) % R.login.length] * k, '+' + R.login[(s.step + 1) % R.login.length] * k + ' tomorrow') + '</small>') + '</b>' + ladder(s) + (s.ready ? '<button class="cget" type="button" data-login>' + tx('Bugünkü ' + s.coin + ' coin\'i al', 'Get today\'s ' + tx.n(s.coin, 'coin')) + '</button>' : '') + '</div>' +
      (sell ? '<h3>' + tx('Coin al', 'Buy coins') + '</h3>' + sell + (test || note ? '<p class="cfine">' + (test ? tx('Test sürümü: para çekilmez.', 'Test version: nothing is charged.') : esc(note)) + '</p>' : '') : '') +
      '<h3>' + tx('Taş tasarımları', 'Tile designs') + '</h3>' + shop() +
      '<button class="cways" type="button" data-ways>' + tx('Nasıl coin kazanırım?', 'How do I earn coins?') + '</button></div>';
  }
  /** Coin kazanmanın bütün yolları tek pencerede; ok işareti olanlar ilgili sayfaya götürür */
  function ways() {
    const go = { tasks: () => openTasks('ways'), invite: () => root.Davet.open(), plus: goPlus }, invite = root.Davet && G.O && G.O.enabled, member = root.Plus && !root.Plus.active() && root.Plus.enabled();
    const row = (t, d, n, k) => '<' + (k ? 'button type="button" data-go="' + k + '"' : 'div') + ' class="opt"><span class="grow">' + t + '<small>' + d + '</small></span><em>' + IC + n + '</em><i aria-hidden="true">' + (k ? '›' : '') + '</i></' + (k ? 'button' : 'div') + '>';
    V.sheet('<h3>' + tx('Nasıl coin kazanırım?', 'How do I earn coins?') + '</h3><div class="cwayl">' +
      row(tx('Oyna', 'Play'), tx('Her ' + R.per + ' puan 1 coin, günde en çok ' + R.dayMax, '1 coin for every ' + R.per + ' points, up to ' + R.dayMax + ' a day'), R.dayMax) +
      row(tx('Haftanın görevleri', 'Weekly tasks'), tx('Beş görev, her pazartesi yenilenir', 'Five tasks, new ones every Monday'), weekSum(), 'tasks') +
      row(tx('Günlük giriş', 'Daily login'), tx('Yedi günün toplamı', 'Total for seven days'), R.login.reduce((a, n) => a + n, 0) * (plus() ? R.plusLogin : 1)) +
      row(tx('Yeni unvan', 'New title'), tx('Toplam puanın arttıkça', 'As your total points grow'), R.title) +
      row(tx('Harf Odası', 'Letter Room'), tx('Birinciye ' + R.badge.gold + ', ikinciye ' + R.badge.silver + ', üçüncüye ' + R.badge.bronze, '1st ' + R.badge.gold + ', 2nd ' + R.badge.silver + ', 3rd ' + R.badge.bronze), R.badge.gold) +
      (invite ? row(tx('Arkadaşını davet et', 'Invite a friend'), tx('İlk oyununu bitirince ikinize de', 'For both of you after their first game'), R.invite, 'invite') : '') +
      (member ? row(tx('Harfüzyon+', 'Letter Fusion+'), tx('Her ay, reklamsız oyunla birlikte', 'Every month, with no ads'), fmt(R.plusMonth), 'plus') : '') + '</div>', (w, done) => {
      w.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) { done(); go[b.dataset.go](); } });
    });
  }

  // ---------- Haftanın görevleri: kendi sayfası, içinde yalnız görevler ----------
  const TIC = {
    daily: '<rect x="4" y="5.5" width="16" height="14.5" rx="3"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>', games: '<path d="M8 5.5v13l10.5-6.5z"/>', words: '<path d="M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19z"/>',
    pts: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/>', rare: '<path d="M7 4.5h10l4 5.5-9 10-9-10zM3 10h18"/>', perf: '<path d="M5 12.5l4.5 4.5L19 7"/>',
    long: '<path d="M3 12h18M6.5 8L3 12l3.5 4M17.5 8l3.5 4-3.5 4"/>', fresh: '<path d="M6 3.5h12v17H6zM12 8.5v7M8.5 12h7"/>'
  };
  function openTasks(from) {
    G.ev('coin', { k: 'tasks', from });
    V.open(V.layer('tasksLayer', tx('Haftanın görevleri', 'Weekly tasks')), tasksBody());
  }
  function tasksBody() {
    const T = M.tasks(today()), left = 7 - root.Meta.weekDay(today()), n = T.filter((t) => t.done).length, all = n === T.length;
    const pts = !M.profile.goals[root.Meta.weekOf(today())] && root.Kisisel ? root.Kisisel.GOAL_POINTS : 0;   // eski sürümde bu hafta alındıysa puan yeniden verilmez
    return '<div class="taskpage v2stack"><h2>' + tx('Haftanın görevleri', 'Weekly tasks') + '</h2><p class="sub">' + (left === 1 ? tx('Son gün. Yenileri yarın gelir.', 'Last day. New ones arrive tomorrow.') : tx(left + ' gün kaldı. Yenileri pazartesi gelir.', left + ' days left. New ones arrive on Monday.')) + '</p>' +
      '<div class="tprize' + (all ? ' done' : '') + '"><span><b>' + (all ? tx('Beşi de tamam!', 'All five done!') : tx('Beşini de bitir', 'Finish all five')) + '</b><em>' + IC + '+' + R.allTasks + '</em>' + (pts || all ? '<em>' + tx('+' + fmt(root.Kisisel.GOAL_POINTS) + ' puan', '+' + tx.n(root.Kisisel.GOAL_POINTS, 'point')) + '</em>' : '') + '</span><span class="tpips" role="img" aria-label="' + tx(T.length + ' görevden ' + n + ' tamam', n + ' of ' + T.length + ' done') + '">' + T.map((t, i) => '<i' + (i < n ? ' class="on"' : '') + '></i>').join('') + '</span></div>' +
      '<ul class="ctasks">' + T.slice().sort((a, b) => a.done - b.done).map((t) => '<li class="v2card' + (t.done ? ' done' : '') + '"><span class="tic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (t.done ? TIC.perf : TIC[t.k]) + '</svg></span>' +
        '<span class="grow"><b>' + TASK[t.k](t.n) + '</b><span class="ctn"><i class="cbar"><i style="width:' + Math.round((t.done ? 1 : t.have / t.n) * 100) + '%"></i></i><small>' + fmt(t.done ? t.n : t.have) + '/' + fmt(t.n) + '</small></span></span><em>' + IC + t.c + '</em></li>').join('') + '</ul></div>';
  }

  // ---------- seri koruması: Günün Akrostişi oynandıktan sonraki pencerede (js/game.js) ----------
  function freezeRow() {
    const d = M.dailyStatus(today()), ok = d.freeze > 0, lack = R.price.freeze - M.coins();
    return '<div class="cfreeze"><span><b>' + tx('Seri koruması', 'Streak freeze') + '</b><small>' + (ok ? tx('Bir gün kaçırırsan serin bozulmaz.', 'Miss a day and your streak survives.') : lack > 0 ? tx('Bir gün kaçırsan da serin sürer. ' + say(lack) + ' daha lazım.', 'Miss a day, keep your streak. ' + say(lack) + ' to go.') : tx('Bir gün kaçırsan da serin sürer.', 'Miss a day, keep your streak.')) + '</small></span>' +
      (ok ? '<em>✓ ' + tx('Hazır', 'Ready') + '</em>' : '<button type="button" data-freeze' + (lack > 0 ? ' disabled' : '') + '>' + IC + R.price.freeze + '</button>') + '</div>';
  }
  function bindFreeze(w) {
    w.addEventListener('click', (e) => { if (!e.target.closest('[data-freeze]') || !M.buyFreeze()) return; spent(R.price.freeze, 'freeze'); G.Sound.play('hint'); w.querySelector('.cfreeze').outerHTML = freezeRow(); });
  }

  // ---------- oyundan gelenler ----------
  /** Oyun bitti (js/game.js gameOver). room: bitiş ekranı yok, kısa yazıyla söylenir */
  function afterGame(g, room) {
    const r = M.coinGame(today(), g);
    if (r.total) { G.ev('coin', { k: 'game', n: r.total, pts: r.points, t: r.tasks.join(',') }); changed(); if (room) G.toast('+' + say(r.total)); }
    return r;
  }
  function paintEnd(r) {
    let b = $('endCoin');
    if (!r) { if (b) b.hidden = true; return; }
    if (!b) { b = document.createElement('button'); b.id = 'endCoin'; b.type = 'button'; b.className = 'endcoin'; b.addEventListener('click', () => open('end')); $('endWord').insertAdjacentElement('afterend', b); }
    b.hidden = false;
    const have = M.coins(), why = r.all ? tx('Haftanın 5 görevi de tamam', 'All 5 weekly tasks done') : r.tasks.length ? tx(r.tasks.length + ' görev tamam', tx.n(r.tasks.length, 'task') + ' done') : '';
    // Kazanılan ve yeni bakiye bir arada; coin kazanılmadıysa yalnız bakiye
    b.innerHTML = IC + (r.total ? '<b>+' + fmt(r.total) + '</b>' + (why ? '<span>' + why + '</span>' : '') + '<em></em>' : '<b class="all"></b><span>' + tx('coin\'in var', have === 1 ? 'coin' : 'coins') + '</span>');
    b.setAttribute('aria-label', (r.total ? '+' + say(r.total) + ', ' + (why ? why + ', ' : '') : '') + tx('bakiye ', 'balance ') + say(have));
    const n = b.querySelector('em, .all'); n.textContent = fmt(have - r.total);
    if (r.total) setTimeout(() => { fx.roll(n, have - r.total, have); pulse(b, 'up'); }, 700);
  }
  function badge(kind) { const n = M.coinBadge(today(), kind); if (n) { G.ev('coin', { k: 'badge', n }); changed(); } }
  function spent(n, what) { G.ev('coin', { k: 'spend', n, for: what }); changed(); }

  /** Harfüzyon+: üyeliğin her ayı bir kez. İşlem adı döneme bağlı, iki telefonda ya da yeniden açılışta tekrar verilmez. */
  function monthly() {
    if (!root.Plus || !root.Plus.active()) return;
    if (M.addPack('plus:' + root.Plus.period(), 'coin', R.plusMonth)) { G.toast(tx('Harfüzyon+: ' + fmt(R.plusMonth) + ' coin eklendi', 'Letter Fusion+: ' + fmt(R.plusMonth) + ' coins added')); changed(); }
  }

  // ---------- oyun içindeki bakiye ----------
  // Üst sıranın ortasında (klavye açık ve ekran küçükse süre çubuğunun üstünde). Yanındaki yeşil sayı bu oyunda birikendir,
  // oyun bitince eklenir. Yalnız sonsuz oyunda: ötekilerde coin geçmez, boşuna umut vermesin.
  const fx = G.fx;
  let bar = null, barN = null, barE = 0;
  function gameBar(on, score, from) {
    if (!bar) {
      if (!on) return;
      bar = document.createElement('span'); bar.id = 'gameCoin'; bar.className = 'gcoin'; bar.innerHTML = IC + '<b></b><em></em>';
      $('roundLabel').after(bar);
    }
    bar.hidden = !on;
    document.body.classList.toggle('hascoin', on);
    if (!on) { barN = null; barE = 0; return; }
    const have = M.coins(), e = M.coinPreview(today(), score), b = bar.querySelector('b'), em = bar.querySelector('em');
    if (barN === null) fx.roll(b, have, have); else if (have !== barN) fx.roll(b, barN, have);
    const put = () => { em.textContent = e ? '+' + e : ''; };
    if (barN !== null && e > barE && from) fx.fly(IC, from, bar, Math.min(3, e - barE), () => { if (barE !== e) return; put(); pulse(bar, 'up'); }); else if (e !== barE || barN === null) put();
    barN = have; barE = e;
    bar.setAttribute('aria-label', say(have) + (e ? ', ' + tx('bu oyunda +' + e, '+' + e + ' this game') : ''));
  }
  const pulse = (n, c) => { n.classList.remove(c); void n.offsetWidth; n.classList.add(c); };
  /** Coin'le ipucu ya da pas alındı: coin bakiyeden düğmeye uçar, bakiye düşer, düğmede ✓ çıkar */
  function bought(n, btn) {
    G.Sound.play('coin');
    if (bar && !bar.hidden) { fx.fly(IC, bar, btn, 4); const r = bar.getBoundingClientRect(); fx.float('−' + n, { x: r.left - 26, y: r.top + r.height / 2 + 16 }, 'cost'); pulse(bar, 'down'); }
    pulse(btn, 'got'); setTimeout(() => btn.classList.remove('got'), 1100);
  }

  // ---------- ana menüdeki düğme ----------
  const chip = document.createElement('button');
  chip.type = 'button'; chip.id = 'coinTop'; chip.className = 'cointop';
  chip.innerHTML = IC + '<b></b><i aria-hidden="true"></i>';
  $('hi').after(chip);
  chip.addEventListener('click', () => open('home'));
  let seen = null;   // oyuncunun ana menüde en son gördüğü sayı: artış, ekrana dönünce gözünün önünde akar
  function paintChip() {
    const have = M.coins(), b = chip.querySelector('b');
    chip.setAttribute('aria-label', say(have));
    if (seen === null) { b.textContent = fmt(have); seen = have; return; }
    if (have === seen || !homeOpen()) return;
    const from = seen; seen = have;
    if (have > from) fx.fly(IC, null, chip, Math.min(6, Math.max(2, Math.round((have - from) / 10))), () => { fx.roll(b, from, M.coins()); pulse(chip, 'up'); });
    else fx.roll(b, from, have);
  }
  function paint() {
    paintChip();
    repaint();
  }
  document.addEventListener('hz:wallet', paint);
  new MutationObserver(() => { if (!G.el.start.classList.contains('hidden')) { setTimeout(paint, 250); setTimeout(daily, 900); } }).observe(G.el.start, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('hz:sheetclose', () => { paintChip(); setTimeout(daily, 500); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { monthly(); setTimeout(daily, 1200); } });
  applySkin(); paint();
  setTimeout(() => { monthly(); daily(); }, 2500);

  root.Coin = { SKINS, IC, open, openTasks, freezeRow, bindFreeze, packs, packsHtml, pay, afterGame, paintEnd, gameBar, bought, badge, spent, paint, monthly, say };
  if (root.Kisisel) root.Kisisel.paint();   // görev çubuğu bu dosyayı bekler
})(typeof window !== 'undefined' ? window : globalThis);
