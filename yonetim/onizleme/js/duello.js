/* Harfüzyon 2.1 · "Bunu geç" düellosu: aynı 5 kelime, herkes istediği zaman oynar, iki puan yan yana.
 * Kuran giriş yapar (supabase/v2-1.sql duel_*). Bağlantıya dokunan uygulamada ya da web'de girişsiz de oynar.
 * Kural: ilk oynayış sayılır; herkesin 1 ipucu ve 1 pası var, coin geçmez; uygulamadan çıkınca oyun o puanla biter.
 * Puan sıralamaya ve rekora girmez, toplam puana girer. Reklam yok. */
(function (root) {
  'use strict';
  const tx = root.tx, G = root.Game, V = root.V2;
  if (!G || !V) return;
  const { C, M, esc, fmt, toast, store } = G, O = G.O, WEB = !!root.WEB;
  const CFG = root.HARFIYEN_CONFIG || {}, LANG = root.Dil.lang;
  const ROUNDS = 5, KEY = 'harfuzyon.duello';   // girişsiz oynanan düellolar: { KOD: puan }
  const uid = () => (O && O.user && O.user() ? O.user().id : '');
  const enabled = !!(WEB ? CFG.duel && CFG.duel.url : O && O.enabled);
  const pts = (n) => tx(fmt(n) + ' puan', tx.n(n, 'point'));
  const nameOf = (n) => (!n || n === 'Oyuncu' ? tx('Oyuncu', 'Player') : n);

  /** Web'de hesap yok: yalnız iki düello çağrısı, herkese açık anahtarla */
  async function call(fn, args) {
    if (!WEB) return O.duel(fn, args);
    const r = await root.fetch(CFG.duel.url + '/rest/v1/rpc/duel_' + fn, { method: 'POST', headers: { apikey: CFG.duel.key, 'Content-Type': 'application/json' }, body: JSON.stringify(args || {}) });
    if (!r.ok) throw new Error('duel ' + r.status);
    return r.json();
  }
  const NET = tx('Bağlanılamadı. İnternetini kontrol edip tekrar dene.', 'Could not connect. Check your internet and try again.');

  /** Günün Akrostişi gibi tohumla seçilir: 4, 4, 5, 5, 6 harfli yaygın kelimeler */
  function mains(seed) { const p = C.dailyPlan('duello:' + seed); return p.words.slice(0, ROUNDS).map((word, i) => ({ word, gold: p.gold[i] })); }

  const done = () => store.get(KEY, {});
  const remember = (code, score) => { const d = done(); if (d[code] == null) { d[code] = score; const k = Object.keys(d); k.slice(0, Math.max(0, k.length - 50)).forEach((x) => delete d[x]); store.set(KEY, d); } return d[code]; };

  // ---------- oyna ----------
  function play(d) {
    V.closeAll();
    G.startRoom({
      duel: true, rounds: d.mains.length, mains: d.mains, seed: d.code,
      onEnd: async (res) => {
        G.toMenu();
        remember(d.code, res.score);
        G.ev('duel', { k: 'play', n: res.score, mine: !!d.mine });
        // toplam puana girer (rekor ve sıralama değişmez)
        if (O && uid() && res.score > 0) { O.submit(res.score, 'room', null, Math.max(1, +res.words || 0), res.list); await Promise.race([Promise.resolve(O.flush()).catch(() => {}), new Promise((r) => setTimeout(r, 4000))]); }   // davet kuralı önce puanı görmeli
        await finish(d, res.score, res.coin && res.coin.total);
      }
    });
  }
  async function finish(d, score, coin) {
    const el = V.layer('duEnd', tx('Düello', 'Duel'));
    V.open(el, '<div class="v2stack"><h2>' + tx('Bitti!', 'Done!') + '</h2><p class="sub">' + tx('Puanın gönderiliyor…', 'Sending your score…') + '</p></div>');
    try {
      const r = await call('finish', { p_code: d.code, p_score: score });
      if (!r) throw new Error('yok');
      const p = pend(); delete p[d.code]; store.set(PEND, p);
      result(r, true, coin);
      if (root.Davet) root.Davet.sync();
    } catch (e) {
      const p = pend(); p[d.code] = score; store.set(PEND, p);
      V.open(el, '<div class="v2stack"><h2>' + pts(score) + '</h2><p class="sub">' + tx('Puanın bu cihazda duruyor, henüz gönderilemedi. İnternetin gelince tekrar dene.', 'Your score is saved on this device but not sent yet. Try again when you are online.') + '</p><button class="primary center" type="button" data-retry>' + tx('Tekrar gönder', 'Send again') + '</button></div>');
      el.onclick = (ev) => { if (ev.target.closest('[data-retry]')) finish(d, score); };
    }
  }
  const PEND = 'harfuzyon.duelloBekleyen', pend = () => store.get(PEND, {});

  // ---------- sonuç: iki puan yan yana ----------
  function result(d, fresh, coin) {
    const el = V.layer('duEnd', tx('Düello', 'Duel'));
    const me = d.mine ? d.score : d.my_score != null ? d.my_score : done()[d.code];
    if (!d.mine && !uid()) { const g = (d.plays || []).find((p) => !p.name && p.score === me); if (g) g.me = true; }   // misafir kendini "Sen" görsün
    const others = (d.plays || []).filter((p) => !p.me);
    const rival = d.mine ? others[0] : { name: d.name, score: d.score };
    const has = rival && rival.score != null, diff = has ? me - rival.score : 0;
    const title = !has ? tx('Şimdi sıra arkadaşında', 'Now it\'s your friend\'s turn') : diff > 0 ? tx('Kazandın!', 'You won!') : diff < 0 ? tx('Bu sefer geçemedin', 'Not this time') : tx('Berabere!', 'It\'s a tie!');
    const side = (n, s, win) => '<div class="' + (win ? 'win' : '') + '"><span>' + esc(n) + '</span><b>' + (s == null ? '?' : fmt(s)) + '</b></div>';
    V.open(el, '<div class="v2stack duel"><h2>' + title + '</h2><div class="dvs">' + side(tx('Sen', 'You'), me, has && diff >= 0) + '<i>-</i>' + side(has || !d.mine ? nameOf(rival && rival.name) : tx('Arkadaşın', 'Friend'), has ? rival.score : null, has && diff <= 0) + '</div>' +
      (has && diff ? '<p class="sub center">' + tx(fmt(Math.abs(diff)) + ' puan fark', tx.n(Math.abs(diff), 'point') + ' apart') + '</p>' : !has ? '<p class="sub center">' + tx('Bağlantıyı gönder. Oynayınca sana haber gelir.', 'Send the link. You\'ll be notified when they play.') + '</p>' : '') +
      (coin ? '<p class="center dcoin">' + root.Coin.IC + '<b>+' + root.Coin.say(coin) + '</b></p>' : '') +
      (d.mine ? '<button class="primary center" type="button" data-share>' + tx('Arkadaşına gönder', 'Send to a friend') + '</button>'
        : WEB ? '<a class="primary center dget" href="' + esc(CFG.downloadUrl) + '">' + tx('Uygulamayı indir', 'Get the app') + '</a>' : '<button class="primary center" type="button" data-new>' + tx('Sen de meydan oku', 'Challenge back') + '</button>') +
      (d.mine && others.length > 1 || !d.mine && others.length ? '<h3>' + tx('Oynayanlar', 'Everyone who played') + '</h3><ol class="standings">' + (d.mine ? d.plays : [{ name: d.name, score: d.score }].concat(d.plays)).slice().sort((a, b) => b.score - a.score).map((p, i) => '<li class="' + (p.me ? 'me' : '') + '"><span>' + (i + 1) + '.</span><span class="grow">' + (p.me ? tx('Sen', 'You') : p.name ? esc(nameOf(p.name)) : tx('Misafir', 'Guest')) + '</span><b>' + fmt(p.score) + '</b></li>').join('') + '</ol>' : '') +
      '<button class="secondary center" type="button" data-menu>' + tx('Ana menü', 'Main menu') + '</button></div>');
    if (fresh && has) G.Sound.play(diff > 0 ? 'record' : 'over');
    el.onclick = (e) => {
      if (e.target.closest('[data-share]')) root.Paylas.duel({ code: d.code, score: d.score });
      else if (e.target.closest('[data-new]')) create(e.target.closest('[data-new]'));
      else if (e.target.closest('[data-menu]')) V.closeAll();
    };
  }

  // ---------- kur ----------
  async function create(btn) {
    if (!uid()) { openHome(); return; }
    if (btn) btn.disabled = true;
    try {
      const m = mains(Date.now() + ':' + Math.random());
      const code = await call('create', { p_mains: m, p_lang: LANG });
      ready({ code, mains: m, mine: true, lang: LANG });
    } catch (e) {
      toast(/siniri/.test(e.message) ? tx('Bugünlük 20 düello kurdun. Yarın yine kurabilirsin.', 'You made 20 duels today. You can make more tomorrow.') : NET);
    }
    if (btn) btn.disabled = false;
  }
  const RULE = () => '<ul class="drule"><li>' + tx('İkinize de aynı 5 kelime', 'The same 5 words for both of you') + '</li><li>' + tx('Herkese 1 ipucu, 1 pas, 3 can', '1 hint, 1 pass and 3 lives each') + '</li><li>' + tx('Tek hak: ilk puanın sayılır', 'One try: your first score counts') + '</li></ul>';
  function ready(d) {
    V.sheet('<h3>' + (d.mine ? tx('Önce sen oyna', 'You play first') : tx(esc(nameOf(d.name)) + ' ' + fmt(d.score) + ' puan yaptı', esc(nameOf(d.name)) + ' scored ' + fmt(d.score))) + '</h3>' + (d.mine ? '<p class="muted">' + tx('Puanın çıkınca bağlantıyı arkadaşına gönder.', 'When you have your score, send your friend the link.') + '</p>' : '<p class="muted">' + tx('Bunu geçebilir misin?', 'Can you beat it?') + '</p>') + RULE() +
      '<button class="primary center" type="button" data-go>' + tx('Başla', 'Start') + '</button><button class="opt plain" type="button" data-close>' + tx('Sonra', 'Later') + '</button>', (w, close) => {
      w.querySelector('[data-go]').addEventListener('click', () => { close(); play(d); });   // dokunma anında: klavye açılsın
    });
  }

  // ---------- bağlantıyla gel ----------
  async function join(code) {
    if (!enabled) return;
    if (G.playing()) { toast(tx('Oyunun bitince bağlantıya yeniden dokun.', 'Tap the link again when your game ends.')); return; }
    let d = null;
    try { d = await call('get', { p_code: code }); } catch (e) { toast(NET); return; }
    if (!d || (d.score == null && !d.mine)) { toast(tx('Bu düello bulunamadı ya da süresi doldu.', 'This duel was not found or has expired.')); return; }
    G.ev('duel', { k: 'open' });
    if (d.lang !== LANG) { other(d); return; }
    const wait = pend()[d.code];
    if (wait != null) { finish(d, wait); return; }
    if (d.mine ? d.score != null : d.my_score != null || done()[d.code] != null) { V.closeAll(); result(d); return; }
    ready(d);
  }
  /** Düello öbür dildeyse o dilin sitesinde oynanır; uygulamanın dili değişmez */
  function other(d) {
    const url = (d.lang === 'en' ? 'https://letter-fusion.web.app/' : 'https://harfuzyon.web.app/') + '?duello=' + d.code;
    V.sheet('<h3>' + tx('Bu düello İngilizce', 'This duel is in Turkish') + '</h3><p class="muted">' + tx('İngilizce kelimelerle, tarayıcıda oynanır.', 'It is played with Turkish words, in the browser.') + '</p><a class="primary center dget" href="' + url + '" target="_blank" rel="noopener">' + tx('Tarayıcıda oyna', 'Play in the browser') + '</a><button class="opt plain" type="button" data-close>' + tx('Kapat', 'Close') + '</button>');
  }

  // ---------- liste (Harf Odası → Bunu geç) ----------
  async function openHome() {
    const el = V.layer('duHome', tx('Meydan oku', 'Challenge'));
    const head = '<h2>' + tx('Meydan oku', 'Challenge') + '</h2><p class="sub">' + tx('Aynı anda çevrimiçi olmanız gerekmez. Sen oyna, bağlantıyı gönder, arkadaşın istediği zaman oynasın.', 'You don\'t need to be online together. Play, send the link, and your friend plays whenever they like.') + '</p>';
    if (!uid()) {
      V.open(el, '<div class="v2stack">' + head + '<div class="v2stack signin">' + G.signinButtons() + '</div></div>');
      G.bindSignin(el);
      const off = O.onChange(() => { off(); if (el.classList.contains('open') && uid()) openHome(); });
      return;
    }
    const html = (list) => '<div class="v2stack duel">' + head + RULE() + '<button class="primary center" type="button" data-new>' + tx('Yeni düello', 'New duel') + '</button>' + list + '</div>';
    V.open(el, html(''));
    el.onclick = (e) => {
      const n = e.target.closest('[data-new]'); if (n) { create(n); return; }
      const li = e.target.closest('[data-duel]'); if (li) join(li.dataset.duel);
    };
    let closed = false; el.onclose = () => { closed = true; };
    const l = await call('mine').catch(() => null);
    if (!l || !l.length || closed) return;
    V.open(el, html('<h3>' + tx('Düelloların', 'Your duels') + '</h3><ul class="hlist">' + l.map((d) => {
      const me = d.mine ? d.score : d.my_score, riv = d.mine ? d.top : d.score, w = riv == null ? '' : me > riv ? 'win' : me < riv ? 'lose' : 'tie';
      const who = d.mine ? (d.n ? tx(d.n + ' kişi oynadı', tx.n(d.n, 'player')) : tx('Bekleniyor', 'Waiting')) : nameOf(d.name);
      return '<li data-duel="' + esc(d.code) + '"><span class="hmed">' + V.ic('bolt') + '</span><span class="grow"><b>' + esc(who) + '</b><small>' + new Date(d.at).toLocaleDateString(root.Dil.loc, { day: 'numeric', month: 'long' }) + '</small></span><span class="hsc ' + w + '"><b>' + fmt(me) + ' - ' + (riv == null ? '?' : fmt(riv)) + '</b><small>' + (w === 'win' ? tx('kazandın', 'won') : w === 'lose' ? tx('geçildin', 'lost') : w ? tx('berabere', 'tie') : '') + '</small></span></li>';
    }).join('') + '</ul>'));
  }

  // web: harfuzyon.web.app/?duello=KOD
  if (WEB) { const m = /[?&]duello=([A-Za-z0-9]{6})(?:&|$)/.exec(root.location.search); if (m) setTimeout(() => join(m[1].toUpperCase()), 400); }
  root.Duello = { enabled, openHome, join, create, mains, result };
})(typeof window !== 'undefined' ? window : globalThis);
