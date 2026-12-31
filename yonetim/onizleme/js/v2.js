/* Harfüzyon 2.0 — yeni ekranlar: ilk açılış, unvanlar, oyuncu menüsü, profil, gizlediklerim, yeni Defter ve kelime kartı.
 * Oyunla window.Game üzerinden konuşur (js/game.js). Harf Odası ayrı: js/rooms.js.
 */
(function () {
  'use strict';
  const tx = (typeof window !== 'undefined' && window.tx) || Object.assign((tr) => tr, { n: (n, w) => n + ' ' + w });   // js/dil.js
  const Dil = window.Dil;
  const G = window.Game;
  if (!G) return;
  const { C, M, esc, fmt, toast } = G;
  const $ = (id) => document.getElementById(id);
  // 2.0 test sürümü: botlar, örnek veriler, "2.0 TEST" rozeti. Yayında config.js → release: true
  const TEST = !(window.HARFIYEN_CONFIG && window.HARFIYEN_CONFIG.release === true);
  const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const avatar = (src, name, cls) => '<span class="av' + (cls ? ' ' + cls : '') + '" aria-hidden="true">' +
    (src ? '<img src="' + esc(src) + '" alt="">' : esc(C.upper(String(name || '?').slice(0, 1)))) + '</span>';

  // ---------- simgeler (2.0.4): emoji yerine tek çizgi takımı ----------
  const ICONS = {
    user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c.8-4 3.8-6 7.5-6s6.7 2 7.5 6"/>',
    block: '<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>',
    flag: '<path d="M5.5 21V4M5.5 4.5h12l-2.5 4 2.5 4h-12"/>',
    bolt: '<path d="M13 2.5L5 13.5h6l-1 8 8-11h-6z"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5.2l3.4 2"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c5 5 5 12 0 17M12 3.5c-5 5-5 12 0 17"/>',
    bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15zM10 21h4"/>',
    book: '<path d="M4.5 5.5c3-1.2 5.5-.8 7.5 1 2-1.8 4.5-2.2 7.5-1v13c-3-1.2-5.5-.8-7.5 1-2-1.8-4.5-2.2-7.5-1zM12 6.5v13"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12h.01"/>',
    compass: '<circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
    film: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="M10.5 9.2l4 2.8-4 2.8z"/>',
    crown: '<path d="M4 8.5l4.2 3L12 5.5l3.8 6 4.2-3-1.6 9.5H5.6z"/>',
    news: '<path d="M4 10v4h3.5l7.5 4.5v-13L7.5 10zM18 9.5c1.3 1.5 1.3 3.5 0 5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    flame: '<path d="M12 3c.5 3.5 5.5 5.5 5.5 11a5.5 5.5 0 0 1-11 0c0-2 1-3.5 2.2-4.5.3 1.5 1 2.3 1.8 2.5C10.2 9 10.5 5.5 12 3z"/>'
  };
  const ic = (n) => '<svg class="hic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[n] + '</svg>';
  // Füzyon rozeti: üstünde sayı olmayan yıldızlı para. 🥈'deki "2", birinciye verilince "ikinci oldun" gibi okunuyordu.
  const coin = (k) => '<span class="coin ' + k + '" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 4.500l2.300 4.900 5.300.7-3.900 3.700 1 5.300-4.700-2.600-4.700 2.600 1-5.300-3.900-3.700 5.300-.7z" fill="currentColor"/></svg></span>';
  // Bildirimler emojiyle saklanır (telefona da öyle gider); uygulama içinde kendi simgemiz çizilir
  const N_IC = { '🔔': 'bell', '🏁': 'flag', '🔒': 'lock', '📣': 'news', '🧭': 'compass', '📖': 'book', '🎯': 'target', '🔥': 'flame', '📅': 'clock', '🔤': 'book' };
  const N_COIN = { '🥇': 'gold', '🥈': 'silver', '🥉': 'bronze' };
  const notifIcon = (e) => (N_COIN[e] ? coin(N_COIN[e]) : N_IC[e || '🔔'] ? ic(N_IC[e || '🔔']) : esc(e));
  // Boş ekran: küçük çizim, yazı ve tek düğme
  const emptyBox = (icon, text, btn) => '<div class="emptybox"><div class="eart" aria-hidden="true"><i></i><b>' + ic(icon) + '</b><i></i></div><p>' + text + '</p>' + (btn ? '<button class="primary" type="button" data-empty>' + btn + '</button>' : '') + '</div>';

  // ---------- katman (tam ekran) ----------
  const stack = [];
  function layer(id, title) {
    let el = $(id);
    if (!el) {
      el = h('<section class="v2layer" id="' + id + '" aria-label="' + esc(title) + '"><div class="panel"><button class="linkbtn back" type="button">' + tx('← Geri', '← Back') + '</button><div class="body"></div></div></section>');
      document.body.appendChild(el);
      el.querySelector('.back').addEventListener('click', () => close(el));
      swipe(el);
    }
    return el;
  }
  function open(el, html) {
    if (html != null) el.querySelector('.body').innerHTML = html;
    if (!stack.includes(el)) stack.push(el);
    if (el !== document.body.lastElementChild && !el.classList.contains('open')) document.body.appendChild(el);
    const again = el.classList.contains('open');
    if (!again) el.scrollTop = 0;
    // açılış bir sonraki karede (kayma animasyonu); arada kapatılırsa iptal edilir
    cancelAnimationFrame(el._raf);
    if (again) el.classList.add('open'); else el._raf = requestAnimationFrame(() => el.classList.add('open'));
    return el;
  }
  function close(el) {
    cancelAnimationFrame(el._raf);
    el.classList.remove('open');
    const i = stack.indexOf(el); if (i >= 0) stack.splice(i, 1);
    if (el.onclose) { const f = el.onclose; el.onclose = null; f(); }
  }
  function closeSheets() { document.querySelectorAll('.sheetwrap').forEach((w) => { w.classList.remove('open'); setTimeout(() => w.remove(), 260); }); }
  function closeAll() { closeSheets(); [...stack].forEach(close); }
  // Sağa kaydırarak geri: yön bir kez seçilir. Yatay seçildiyse sayfa dikey kaymaz (preventDefault),
  // iOS dokunuşu iptal ederse (touchcancel) katman yarıda asılı kalmaz, yerine oturur.
  function swipe(el) {
    let x0 = 0, y0 = 0, dx = 0, t0 = 0, vx = 0, lx = 0, lt = 0, mode = '', raf = 0;
    const paint = () => { raf = 0; el.style.transform = 'translateX(' + dx + 'px)'; };
    el.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1 || e.target.closest('input, textarea, .az, .noswipe')) { mode = 'off'; return; }
      x0 = lx = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = lt = Date.now(); dx = 0; vx = 0; mode = '';
    }, { passive: true });
    el.addEventListener('touchmove', (e) => {
      if (mode === 'off' || mode === 'v') return;
      if (e.touches.length !== 1) { end(true); return; }
      const x = e.touches[0].clientX, mx = x - x0, my = e.touches[0].clientY - y0;
      if (!mode) {
        if (Math.abs(mx) < 10 && Math.abs(my) < 10) return;
        // yön: belirgin sağa hareket yatay (geri), gerisi dikey (kaydırma)
        mode = mx > 0 && mx > Math.abs(my) * 1.5 ? 'h' : 'v';
        if (mode === 'v') return;
        el.style.transition = 'none';
        el.style.overflowY = 'hidden';
      }
      if (e.cancelable) e.preventDefault();
      const now = Date.now();
      if (now > lt) { vx = (x - lx) / (now - lt); lx = x; lt = now; }
      dx = Math.max(0, mx);
      if (!raf) raf = requestAnimationFrame(paint);
    }, { passive: false });
    function end(cancelled) {
      if (mode !== 'h') { mode = ''; return; }
      mode = '';
      cancelAnimationFrame(raf); raf = 0;
      el.style.overflowY = '';
      el.style.transition = '';
      const go = !cancelled && (dx > Math.min(110, el.clientWidth * 0.28) || (vx > 0.45 && dx > 30));
      if (go) { el.style.transform = ''; close(el); }
      else el.style.transform = '';
      dx = 0;
    }
    el.addEventListener('touchend', () => end(false));
    el.addEventListener('touchcancel', () => end(true));
  }

  // ---------- Sekmeler arası kaydırma: Sıralama ⟷ Füzyonla ⟷ Profil (alt barın sırası) ----------
  const TAB_ORDER = ['boardBtn', 'homeBtn', 'profileBtn'];
  function currentTab() {
    if (document.querySelector('.sheetwrap.open')) return null;
    if (!document.body.classList.contains('tabs')) return null;
    if (stack.length) return null;                     // üstte bir katman (Defter, profil, oda…) açık
    if (!$('boardScreen').classList.contains('hidden')) return 'boardBtn';
    if (!$('profileScreen').classList.contains('hidden')) return 'profileBtn';
    if (!$('startScreen').classList.contains('hidden')) return 'homeBtn';
    return null;
  }
  function tabSwipe() {
    let x0 = 0, y0 = 0, t0 = 0, on = false;
    document.addEventListener('touchstart', (e) => {
      on = false;
      if (e.touches.length !== 1 || e.target.closest('input, textarea, select, .az, .noswipe, .tabbar, .seg')) return;
      // yatay kayan bir şeritte (harf şeridi vb.) kaydırma onundur
      for (let n = e.target; n && n !== document.body; n = n.parentElement) if (n.scrollWidth > n.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return;
      if (!currentTab()) return;
      x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now(); on = true;
    }, { passive: true });
    document.addEventListener('touchend', (e) => {
      if (!on) return; on = false;
      const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0;
      if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.6 || Date.now() - t0 > 700) return;
      const cur = currentTab(); if (!cur) return;
      const i = TAB_ORDER.indexOf(cur) + (dx < 0 ? 1 : -1);   // sola kaydır → sağdaki sekme
      if (i < 0 || i >= TAB_ORDER.length) return;
      $(TAB_ORDER[i]).click();
    }, { passive: true });
  }

  // ---------- alttan açılan menü ----------
  function sheet(html, bind) {
    closeSheets(); // üst üste iki alt pencere açılmasın
    const wrap = h('<div class="sheetwrap" role="dialog" aria-modal="true"><div class="sheet"><span class="grab" aria-hidden="true"></span>' + html + '</div></div>');
    document.body.appendChild(wrap);
    requestAnimationFrame(() => wrap.classList.add('open'));
    const done = () => { wrap.classList.remove('open'); setTimeout(() => { wrap.remove(); document.dispatchEvent(new Event('hz:sheetclose')); }, 260); };
    wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('[data-close]')) done(); });
    if (bind) bind(wrap, done);
    return done;
  }

  // ---------- 1) İlk açılış: okuyarak değil yazarak öğrenme (2.1) ----------
  // Tek harf, tek kutu: oyuncu bir kelime yazar, puanını nadir olanın yanında görür, sonra ilk oyunu başlar.
  const ONB = tx({ l: 'z', w: 'zemheri', near: 'zeytin' }, { l: 'p', w: 'petrichor', near: 'paper' });
  function onboarding(force) {
    if (!M) return;
    if (!force && (M.profile.onboarded || M.profile.games > 0)) { if (!M.profile.onboarded) M.setOnboarded(); return; }
    if (!force) M.setOnboarded(); // bir kez: pencere açıkken uygulama kapatılsa da tekrar gelmez
    const L = C.upper(ONB.l), top = C.rarityPoints(C.DICT.get(ONB.w) || 10);
    const wrap = h('<div class="modal onb" role="dialog" aria-modal="true" aria-label="' + tx('Nasıl oynanır', 'How to play') + '"><div class="card"></div></div>');
    document.body.appendChild(wrap);
    const card = wrap.querySelector('.card'), end = () => { wrap.remove(); M.setOnboarded(); };
    const ask = () => {
      card.innerHTML = '<div class="demo"><i class="on">' + L + '</i></div><h3>' + tx(L + ' ile başlayan bir kelime yaz', 'Type a word that starts with ' + L) + '</h3>' +
        '<form><input type="text" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="go" maxlength="30" aria-label="' + tx('Kelimen', 'Your word') + '"><p class="onbmsg" role="status"></p><button class="primary" type="submit">' + tx('Yaz', 'Enter') + '</button></form>' +
        '<button class="linkbtn" type="button" data-skip>' + tx('Geç', 'Skip') + '</button>';
      const inp = card.querySelector('input'), msg = card.querySelector('.onbmsg');
      card.querySelector('form').addEventListener('submit', (e) => {
        e.preventDefault();
        const v = C.validate(inp.value, { letter: ONB.l, main: '', used: new Set() });
        if (v.ok) { G.ev('onb', { k: 'word', r: v.rarity }); inp.blur(); show(v.shown || v.word, v.rarity); return; }
        msg.textContent = v.reason === 'empty' ? tx('Aklına ilk gelen olsun, mesela ' + ONB.near, 'Any word will do, like ' + ONB.near) : v.reason === 'letter' ? tx(L + ' ile başlamalı', 'It must start with ' + L)
          : v.suggestion ? tx('Şöyle dene: ' + v.suggestion, 'Try this: ' + v.suggestion) : tx('Bu sözlükte yok, başka bir kelime dene', 'Not in the dictionary, try another word');
      });
      setTimeout(() => inp.focus({ preventScroll: true }), 250);
    };
    const show = (word, rarity) => {
      const p = C.rarityPoints(rarity), same = p >= top || word === ONB.w;
      card.innerHTML = '<div class="versus"><span' + (same ? ' class="vhi"' : '') + '>' + esc(word) + ' <b>+' + p + '</b></span>' + (same ? '' : '<span class="vhi">' + ONB.w + ' <b>+' + top + '</b></span>') + '</div>' +
        '<h3>' + (same ? tx('Harika, çok nadir bir kelime!', 'Wow, a very rare word!') : tx('Az bilinen kelime çok puan', 'Rarer words score more')) + '</h3>' +
        '<p>' + tx('Oyunda bir ana kelime gelir, her harfine böyle bir kelime yazarsın. Süre dolarsa 1 can gider, 3 canın var.', 'In the game you get a main word and type a word like this for each of its letters. If time runs out you lose a life. You have 3.') + '</p>' +
        '<button class="primary" type="button" data-go>' + (force ? tx('Tamam', 'OK') : tx('İlk oyunumu başlat', 'Start my first game')) + '</button>';
    };
    wrap.addEventListener('click', (e) => {
      if (e.target.closest('[data-skip]')) { G.ev('onb', { k: 'skip' }); end(); }
      if (e.target.closest('[data-go]')) { end(); if (!force) $('startBtn').click(); }   // dokunma anında: klavye açılır
    });
    ask();
  }

  // ---------- 2) Unvanlar ----------
  function openTitles() {
    if (!M) return;
    const P = M.profile, t = M.titleOf(P.xp);
    const row = ({ x, i }) => {
      const cls = i < t.index ? 'done' : i === t.index ? 'me' : 'next';
      return '<li class="' + cls + '"><span class="ic">' + x.icon + '</span><span class="nm">' + esc(x.name) + (i === t.index ? '<span class="you">' + tx('Sen', 'You') + '</span>' : '') +
        '</span><span class="th">' + (x.xp ? fmt(x.xp) : '0') + '</span></li>';
    };
    // 2.0.4: liste oyuncunun yerinden başlar (en üstte 10.000.000 vardı, kendini bulmak için sona kadar kaydırıyordu)
    const all = M.TITLES.map((x, i) => ({ x, i }));
    const ahead = all.slice(t.index).map(row).join(''), past = all.slice(0, t.index).reverse().map(row).join('');
    const el = layer('titlesLayer', tx('Unvanlar', 'Titles'));
    open(el, '<h2>' + tx('Unvanlar', 'Titles') + '</h2><p class="sub">' + tx('Bütün oyunlardaki puanların toplanır. Toplam arttıkça unvanın yükselir.', 'Points from every game add up. As your total grows, so does your title.') + '</p>' +
      '<div class="v2card tbig"><span class="ic">' + t.icon + '</span><span class="nm">' + esc(t.name) + '</span><span class="pts">' + tx('Toplam puan:', 'Total points:') + ' <b>' + fmt(P.xp) + '</b></span>' +
      '<div class="v2bar"><i style="width:' + (t.progress * 100).toFixed(1) + '%"></i></div>' +
      '<span class="pts">' + (t.next ? tx('<b>' + esc(t.next) + '</b> için ' + fmt(t.toNext) + ' puan kaldı', tx.n(t.toNext, 'point') + ' to <b>' + esc(t.next) + '</b>') : tx('En yüksek unvandasın!', 'You hold the highest title!')) + '</span></div>' +
      '<h3>' + tx('Unvan merdiveni', 'Title ladder') + '</h3><ol class="ladder">' + ahead + '</ol>' +
      (past ? '<h3>' + tx('Geçtiğin unvanlar', 'Titles you have passed') + '</h3><ol class="ladder">' + past + '</ol>' : ''));
  }

  // ---------- 3) Oyuncu menüsü: Profile git · Engelle · Bildir ----------
  // Engellemek = o oyuncuyu hiçbir yerde görmemek ve onunla aynı odada bulunmamak. Karşı tarafa bildirim gitmez.
  function blockPlayer(p) {
    M.hidePlayer(p.id, p.name);
    toast(tx(p.name + ' engellendi. Profil → Engellediğim oyuncular\'dan kaldırabilirsin.', p.name + ' is blocked. You can undo this in Profile → Blocked players.'));
    if (window.Rooms) window.Rooms.onBlock(p.id);
    if (p.onChange) p.onChange(); else G.renderBoard();
  }
  function playerSheet(p) {
    sheet('<div class="who">' + avatar(p.avatar, p.name) + '<div class="grow"><h3>' + esc(p.name) + '</h3><span class="muted">' + (p.score ? fmt(p.score) + ' ' + tx('puan', 'points') : '') + '</span></div></div>' +
      '<button class="opt" data-a="profile" type="button"><span class="ic">' + ic('user') + '</span><span>' + tx('Profile git', 'View profile') + '</span></button>' +
      '<button class="opt" data-a="block" type="button"><span class="ic">' + ic('block') + '</span><span>' + tx('Engelle', 'Block') + '<small>' + tx('Bu oyuncuyu görmezsin, aynı odaya düşmezsiniz. Ona bildirim gitmez.', 'You won\'t see this player or share a room with them. They won\'t be notified.') + '</small></span></button>' +
      '<button class="opt danger" data-a="report" type="button"><span class="ic">' + ic('flag') + '</span><span>' + tx('Bildir', 'Report') + '<small>' + tx('Uygunsuz ad, fotoğraf ya da hile şüphesi', 'Inappropriate name or photo, or suspected cheating') + '</small></span></button>' +
      '<button class="opt plain" data-close type="button">' + tx('Vazgeç', 'Cancel') + '</button>', (w, done) => {
      w.addEventListener('click', (e) => {
        const a = e.target.closest('[data-a]'); if (!a) return;
        done();
        if (a.dataset.a === 'profile') openProfile(p);
        if (a.dataset.a === 'block') blockPlayer(p);
        if (a.dataset.a === 'report') reportSheet(p);
      });
    });
  }
  function reportSheet(p) {
    const TR_REASON = { ad: 'Uygunsuz ad', foto: 'Uygunsuz fotoğraf', hile: 'Hile şüphesi' };   // panele hep Türkçe gider
    const reasons = [['ad', tx(TR_REASON.ad, 'Inappropriate name')], ['foto', tx(TR_REASON.foto, 'Inappropriate photo')], ['hile', tx(TR_REASON.hile, 'Suspected cheating')]];
    sheet('<h3>' + tx(esc(p.name) + ' adlı oyuncuyu bildir', 'Report ' + esc(p.name)) + '</h3><p class="muted">' + tx('Bildirimin ekibimize gider. İstersen oyuncuyu ayrıca engelleyebilirsin.', 'Your report goes to our team. You can also block the player.') + '</p>' +
      reasons.map(([k, n]) => '<button class="opt" data-r="' + k + '" type="button"><span>' + n + '</span></button>').join('') +
      '<label class="opt" style="font-weight:700"><input type="checkbox" id="repHide" style="width:20px;height:20px"> ' + tx('Bu oyuncuyu engelle', 'Block this player') + '</label>' +
      '<button class="opt plain" data-close type="button">' + tx('Vazgeç', 'Cancel') + '</button>', (w, done) => {
      w.addEventListener('click', (e) => {
        const r = e.target.closest('[data-r]'); if (!r) return;
        const block = w.querySelector('#repHide').checked;
        done();
        const fin = () => { toast(tx('Bildirdin, teşekkürler.', 'Reported, thank you.')); if (block) blockPlayer(p); };
        if (G.O && !String(p.id).startsWith('demo-') && !String(p.id).startsWith('bot-')) G.O.report(p.id, TR_REASON[r.dataset.r]).then(fin).catch(() => toast(tx('Bildirilemedi. İnternet bağlantını kontrol et.', 'Could not send the report. Check your internet connection.')));
        else { G.ev('report', { target: p.id, reason: r.dataset.r }); fin(); }
      });
    });
  }

  // ---------- 4) Başka oyuncunun profili (kelimeler hiçbir profilde görünmez; yalnız sahibinin Defter'inde) ----------
  function seeded(seed) { let x = 0; for (const ch of String(seed)) x = (x * 31 + ch.charCodeAt(0)) >>> 0; return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; }; }
  // Gerçek oyuncu (sunucu kimliği): genel profil sunucudan gelir (supabase/v2.sql public_profile)
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  function openProfile(p) {
    let d;
    if (!p.stats && UUID.test(String(p.id)) && G.O && G.O.publicProfile && !p._tried) {
      G.O.publicProfile(p.id).then((r) => {
        const next = Object.assign({}, p, { _tried: true });
        const n = (Dil.en && r && r.en) || r;   // puan, rekor ve kelime sayısı oynanan dilin
        if (r && r.name) next.stats = { xp: n.total || 0, best: n.best || 0, games: null, words: n.words || 0, plus: r.plus, badges: r.badges || { gold: 0, silver: 0, bronze: 0 } };
        const el = $('profLayer');
        if (el && el.classList.contains('open')) openProfile(next);
      });
    }
    if (p.stats) d = Object.assign({ name: p.name, avatar: p.avatar }, p.stats);
    else if (!TEST) {
      // yayında uydurma sayı gösterilmez: sunucudan gelene kadar boş, gelmezse söylenir
      d = { name: p.name, avatar: p.avatar, xp: 0, best: 0, games: null, words: 0, badges: { gold: 0, silver: 0, bronze: 0 }, pending: true };
    } else {
      const r = seeded(p.id);
      const xp = Math.round((p.score || 1000) * (4 + r() * 30));
      d = { name: p.name, avatar: p.avatar, xp, best: p.score || Math.round(r() * 5000), games: Math.round(5 + r() * 120),
        badges: { gold: Math.floor(r() * 6), silver: Math.floor(r() * 9), bronze: Math.floor(r() * 12) }, sample: true, plus: p.plus };
    }
    const t = M.titleOf(d.xp);
    const el = layer('profLayer', tx('Profil', 'Profile'));
    const blocked = M.isHidden(p.id);
    open(el, '<div class="pubprof v2stack"><div class="head">' + avatar(d.avatar, d.name, 'lg' + (d.plus || p.plus ? ' plusav' : '')) + '<span class="nm">' + esc(d.name) + (d.plus || p.plus ? G.plusMark : '') + '</span><span class="tt">' + t.icon + ' ' + esc(t.name) + '</span></div>' +
      '<div class="statgrid"><div><b>' + fmt(d.xp) + '</b>' + tx('toplam puan', 'total points') + '</div><div><b>' + fmt(d.best) + '</b>' + tx('rekor', 'record') + '</div>' + (d.games == null ? '<div><b>' + fmt(d.words || 0) + '</b>' + tx('kelime', 'words') + '</div>' : '<div><b>' + fmt(d.games) + '</b>' + tx('oyun', 'games') + '</div>') + '</div>' +
      '<h3>' + tx('Füzyon rozetleri', 'Fusion badges') + '</h3><div class="medals"><div class="medal">' + coin('gold') + '' + d.badges.gold + '</div><div class="medal">' + coin('silver') + '' + d.badges.silver + '</div><div class="medal">' + coin('bronze') + '' + d.badges.bronze + '</div></div>' +
      '<div class="v2btnrow"><button class="secondary" type="button" data-pa="block">' + (blocked ? tx('Engeli kaldır', 'Unblock') : ic('block') + tx('Engelle', 'Block')) + '</button><button class="secondary" type="button" data-pa="report" style="color:#B0223F">' + ic('flag') + tx('Bildir', 'Report') + '</button></div>' +
      (d.sample && TEST ? '<p class="testnote">' + tx('Test sürümü: bu oyuncunun ayrıntıları örnek veridir.', 'Test version: this player\'s details are sample data.') + '</p>' : '') +
      (d.pending ? '<p class="testnote">' + (p._tried || !UUID.test(String(p.id)) ? tx('Bu oyuncunun bilgileri şu an alınamadı.', 'This player\'s details could not be loaded right now.') : tx('Yükleniyor…', 'Loading…')) + '</p>' : '') + '</div>');
    el.onclick = (e) => {
      const a = e.target.closest('[data-pa]'); if (!a) return;
      if (a.dataset.pa === 'report') reportSheet(p);
      else if (M.isHidden(p.id)) { M.unhidePlayer(p.id); toast(tx('Engel kaldırıldı.', 'Unblocked.')); openProfile(p); G.renderBoard(); }
      else { blockPlayer(p); close(el); }
    };
  }

  // ---------- 5) Engellediğim oyuncular ----------
  function openHidden() {
    const el = layer('hiddenLayer', tx('Engellediğim oyuncular', 'Blocked players'));
    const paint = () => {
      const list = M.profile.hiddenPlayers;
      open(el, '<h2>' + tx('Engellediğim oyuncular', 'Blocked players') + '</h2><p class="sub">' + tx('Engellediğin oyuncuları sıralamada görmezsin, aynı Harf Odası\'na düşmezsiniz. Onlara bildirim gitmez.', 'You won\'t see blocked players on the leaderboard or share a Letter Room with them. They are not notified.') + '</p>' +
        (list.length ? '<ul class="hidlist">' + list.map((x) => '<li>' + avatar('', x.name, 'sm') + '<span>' + esc(x.name) + '</span><button class="minibtn" type="button" data-id="' + esc(x.id) + '">' + tx('Engeli kaldır', 'Unblock') + '</button></li>').join('') + '</ul>'
          : '<p class="empty">' + tx('Engellediğin oyuncu yok.', 'You haven\'t blocked anyone.') + '</p>'));
    };
    el.onclick = (e) => { const b = e.target.closest('[data-id]'); if (b) { M.unhidePlayer(b.dataset.id); toast(tx('Engel kaldırıldı.', 'Unblocked.')); paint(); G.renderBoard(); } };
    paint();
  }

  // ---------- Bildirimler (ana ekranda sağ üstteki zil) ----------
  const N_KEY = 'harfuzyon.notifs';
  const Notifs = {
    list() { return G.store.get(N_KEY, []); },
    // aynı odanın sonucu iki yoldan gelebilir (oda ekranı ve sunucu bildirimi): bir kez eklenir
    add(n) { const l = this.list(); if (n.room && l.some((x) => x.room === n.room)) return; l.unshift(Object.assign({ t: Date.now(), read: false }, n)); G.store.set(N_KEY, l.slice(0, 50)); this.sync(); },
    sync() { const d = $('notifDot'); if (d) d.hidden = !this.list().some((n) => !n.read); },
    open() {
      const l = this.list();
      const el = layer('notifLayer', tx('Bildirimler', 'Notifications'));
      open(el, '<h2>' + tx('Bildirimler', 'Notifications') + '</h2>' + (l.length ? '<ul class="nlist">' + l.map((n) => '<li class="' + (n.read ? '' : 'new') + (n.room || n.duel ? ' link' : '') + '"' + (n.room ? ' data-room="' + esc(n.room) + '"' : n.duel ? ' data-duel="' + esc(n.duel) + '"' : '') + '><span class="ic">' + notifIcon(n.icon) + '</span><span class="grow"><b>' + esc(n.title) + '</b>' +
        (n.text ? '<small>' + esc(n.text) + '</small>' : '') + '<small class="when">' + new Date(n.t).toLocaleString(Dil.loc, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) + '</small></span></li>').join('') + '</ul>'
        : emptyBox('bell', tx('Henüz bildirim yok. Harf Odası\'nda ilk üçe girince rozetin buraya düşer.', 'No notifications yet. When you finish in the top three in a Letter Room, your badge shows up here.'), window.Rooms ? tx('Harf Odası\'na gir', 'Go to Letter Room') : '')));
      el.onclick = (e) => { if (e.target.closest('[data-empty]')) { close(el); window.Rooms.openHome(); return; } const li = e.target.closest('[data-room]'); if (li && window.Rooms) window.Rooms.openHistoryItem(li.dataset.room, { home: true }); const du = e.target.closest('[data-duel]'); if (du && window.Duello) window.Duello.join(du.dataset.duel); };
      G.store.set(N_KEY, l.map((n) => Object.assign(n, { read: true })));
      this.sync();
    }
  };

  // ---------- 6) Yeni Defter ----------
  const LBL = [['yaygin', tx('yaygın', 'common')], ['bilinen', tx('bilinen', 'familiar')], ['nadir', tx('nadir', 'rare')], ['cok', tx('çok nadir', 'very rare')], ['hazine', tx('hazine', 'treasure')]];
  const ABC = [...Dil.abc].filter((l) => l !== 'ğ');
  const bk = { q: '', label: '', letter: '', sort: 'new', only: null };
  function bookRows() {
    const P = M.profile;
    let list = Object.entries(P.words).map(([w, r]) => {
      const uses = P.uses[w] || 1, full = C.rarityPoints(r);
      return { w, r, lab: C.rarityLabel(r), uses, now: C.reusedPoints(full, uses), full, t: (P.found[w] || {}).t || 0 };
    });
    if (bk.only) list = list.filter((x) => bk.only.includes(x.w));
    return list;
  }
  function openBook(opts) {
    if (!M) return;
    bk.only = opts && opts.only ? opts.only : null;
    bk.q = ''; bk.label = ''; bk.letter = '';   // eski süzgeç kalmasın: kelimeler kaybolmuş gibi görünüyordu
    const el = layer('bookLayer', tx('Defter', 'Word Book'));
    open(el, '');
    paintBook(el);
  }
  function paintBook(el) {
    const all = bookRows();
    const counts = {}; all.forEach((x) => { counts[x.lab.key] = (counts[x.lab.key] || 0) + 1; });
    let list = all;
    if (bk.label) list = list.filter((x) => x.lab.key === bk.label);
    if (bk.letter) list = list.filter((x) => x.w[0] === bk.letter);
    if (bk.q) { const q = C.normalize(bk.q); list = list.filter((x) => x.w.includes(q)); }
    const sorters = { new: (a, b) => b.t - a.t || b.r - a.r, value: (a, b) => b.now - a.now, uses: (a, b) => b.uses - a.uses, az: (a, b) => a.w.localeCompare(b.w, Dil.loc) };
    list.sort(sorters[bk.sort]);
    const letters = new Set(all.map((x) => x.w[0]));
    const P = M.profile;
    const body = el.querySelector('.body');
    const keepFocus = document.activeElement && document.activeElement.id === 'bkq';
    body.innerHTML = '<h2>' + (bk.only ? tx('Bu oyunun yeni kelimeleri', 'New words from this game') : tx('Defter', 'Word Book')) + '</h2>' +
      (bk.only ? '<p class="sub">' + tx(list.length + ' yeni kelime. Anlamına bakmak için dokun.', tx.n(list.length, 'new word') + '. Tap one to see what it means.') + ' <button class="linkbtn" type="button" data-all style="color:var(--honey)">' + tx('Tüm defter ›', 'Whole Word Book ›') + '</button></p>'
        : '<p class="sub">' + tx('<b>' + fmt(all.length) + '</b> kelimen var. Dokun, anlamını gör.', '<b>' + tx.n(all.length, 'word') + '</b> found. Tap one for its meaning.') + '</p>' +
        '<div class="bk-counts">' + LBL.map(([k, n]) => '<button type="button" data-lab="' + k + '" class="' + k + (bk.label === k ? ' on' : '') + '" aria-pressed="' + (bk.label === k) + '"' + (counts[k] ? '' : ' disabled') + '><b>' + fmt(counts[k] || 0) + '</b>' + n + '</button>').join('') + '</div>' +
        '<div class="bk-search"><input id="bkq" type="search" placeholder="' + tx('Kelime ara', 'Search words') + '" value="' + esc(bk.q) + '" autocomplete="off" autocapitalize="none" spellcheck="false" lang="' + Dil.lang + '">' +
        '<select id="bks" aria-label="' + tx('Sırala', 'Sort') + '"><option value="new">' + tx('Yeni', 'Newest') + '</option><option value="value">' + tx('Değerli', 'Most valuable') + '</option><option value="uses">' + tx('Çok kullanılan', 'Most used') + '</option><option value="az">A-Z</option></select></div>' +
        '<div class="az noswipe">' + ABC.map((l) => '<button type="button" data-l="' + l + '" class="' + (bk.letter === l ? 'on' : '') + '"' + (letters.has(l) ? '' : ' disabled') + '>' + C.upper(l) + '</button>').join('') + '</div>' +
        (bk.label || bk.letter ? '<div class="bk-now"><span>' + [bk.label ? LBL.find((x) => x[0] === bk.label)[1] : '', bk.letter ? C.upper(bk.letter) + tx(' harfi', '') : ''].filter(Boolean).join(' · ') + ': <b>' + fmt(list.length) + '</b></span><button type="button" data-clear>' + tx('Hepsini göster', 'Show all') + '</button></div>' : '')) +
      (list.length ? '<ul class="wlist">' + list.slice(0, 400).map((x) => '<li data-w="' + esc(x.w) + '"><span class="w">' + esc(x.w) + (G.store.get('harfuzyon.kasif', {})[Dil.w(x.w)] ? ' <span class="kic" title="' + tx('Kâşifi sensin', 'You discovered it') + '">' + ic('compass') + '</span>' : '') + '</span><span class="rb ' + x.lab.key + '">' + x.lab.name + '</span>' +
        '<span class="u">' + x.uses + '×</span><span class="v">' + x.now + '</span></li>').join('') + '</ul>' + (list.length > 400 ? '<p class="testnote">' + tx('İlk 400 kelime gösteriliyor; aramayla daralt.', 'Showing the first 400 words. Search to narrow it down.') + '</p>' : '')
        : '<p class="empty">' + (all.length ? tx('Bu filtrede kelime yok.', 'No words match this filter.') : tx('Henüz kelime yok. Oynadıkça bulduğun her kelime buraya yazılır.', 'No words yet. Every word you find while playing is saved here.')) + '</p>') +
      (bk.only ? '' : '<h3>' + tx('Rekorlar', 'Records') + '</h3><ul class="tight">' + [
        P.best ? tx('Oyun rekoru:', 'Best game:') + ' <b>' + fmt(P.best) + '</b>' : '',
        P.stats.bestWord ? tx('En yüksek puanlı kelime:', 'Highest-scoring word:') + ' <b>' + esc(P.stats.bestWord.word) + '</b> · ' + fmt(P.stats.bestWord.points) : '',
        P.stats.bestCombo ? tx('En uzun seri:', 'Longest streak:') + ' <b>' + P.stats.bestCombo + '</b>' : '',
        P.daily.best ? tx('En uzun günlük seri:', 'Longest daily streak:') + ' <b>' + tx(P.daily.best + ' gün', tx.n(P.daily.best, 'day')) + '</b>' : '',
        tx('Oyun:', 'Games:') + ' <b>' + fmt(P.games) + '</b> ' + tx('· Toplam puan:', '· Total points:') + ' <b>' + fmt(P.xp) + '</b>'
      ].filter(Boolean).map((x) => '<li>' + x + '</li>').join('') + '</ul>') +
      '<p class="testnote">' + tx('Sağdaki sayı kelimenin şu anki değeri: her tekrar kullanımda %10 düşer, ilk puanının üçte birinin altına inmez.', 'The number on the right is what the word is worth now. It drops 10% each time you reuse the word, but never below a third of its first value.') + '</p>';
    const sel = body.querySelector('#bks'); if (sel) sel.value = bk.sort;
    if (keepFocus) { const q = body.querySelector('#bkq'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
    if (!el.dataset.bound) {
      el.dataset.bound = '1';
      el.addEventListener('click', (e) => {
        const lab = e.target.closest('[data-lab]'); if (lab) { bk.label = bk.label === lab.dataset.lab ? '' : lab.dataset.lab; paintBook(el); return; }
        const l = e.target.closest('[data-l]'); if (l) { bk.letter = bk.letter === l.dataset.l ? '' : l.dataset.l; paintBook(el); return; }
        if (e.target.closest('[data-clear]')) { bk.label = ''; bk.letter = ''; paintBook(el); return; }
        if (e.target.closest('[data-all]')) { bk.only = null; paintBook(el); return; }
        const li = e.target.closest('li[data-w]'); if (li) wordCard(li.dataset.w);
      });
      el.addEventListener('input', (e) => { if (e.target.id === 'bkq') { bk.q = e.target.value; paintBook(el); } });
      el.addEventListener('change', (e) => { if (e.target.id === 'bks') { bk.sort = e.target.value; paintBook(el); } });
    }
  }

  // ---------- 7) Kelime kartı + anlam (Vikisözlük, CC BY-SA) ----------
  const MEAN_KEY = 'harfuzyon.means';
  const meanCache = G.store.get(MEAN_KEY, {});
  function cleanWiki(s) {
    // {{t|mimarlık|dil=tr}} → "(mimarlık)". "dil=tr" gibi ayarlar yazılmaz: "(dil=tr) Taşıtların…" diye görünüyordu.
    return s.replace(/\{\{t\|([^{}]*)\}\}/g, (_, a) => { const v = a.split('|').map((x) => x.trim()).filter((x) => x && !x.includes('=') && x !== 'tr'); return v.length ? '(' + v.join(', ') + ')' : ''; })
      .replace(/\{\{[^{}]*\}\}/g, '')
      .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, '$1')
      .replace(/'''?/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').replace(/^[\s;:,]+|[\s;:,]+$/g, '').trim();
  }
  function parseMeanings(wt) {
    const tr = wt.split(/\n==(?!=)/)[0].includes('==Türkçe==') ? wt.split(/\n==(?!=)/)[0] : (wt.match(/==Türkçe==[\s\S]*?(?=\n==[^=]|$)/) || [''])[0];
    const out = []; let pos = '';
    for (const line of tr.split('\n')) {
      const hm = line.match(/^===+\s*([^=]+?)\s*===+/); if (hm) { pos = hm[1]; continue; }
      if (/^#(?![*:])/.test(line) && !/^(Köken|Söyleniş|Çeviriler|Çekimleme)/.test(pos)) {
        const m = cleanWiki(line.replace(/^#+\s*/, ''));
        if (m.length > 1) out.push({ pos, m });
      }
    }
    return out.slice(0, 6);
  }
  // İngilizce: Wiktionary'nin hazır tanım ucu ({ en: [{ partOfSpeech, definitions: [{ definition: html }] }] })
  function parseEnglish(j) {
    const out = [];
    for (const e of (j && j.en) || []) for (const d of (e.definitions || []).slice(0, 3)) {
      const box = new DOMParser().parseFromString(String(d.definition || ''), 'text/html');
      box.querySelectorAll('style,script,ol,ul,dl').forEach((x) => x.remove());
      const m = box.body.textContent.replace(/\s+/g, ' ').trim();
      if (m.length > 1) out.push({ pos: e.partOfSpeech || '', m });
    }
    return out.slice(0, 6);
  }
  function fetchMeaning(w) {
    const key = Dil.w(w);
    const old = meanCache[key];   // eski kayıtlarda "(dil=tr)" kalmış olabilir
    if (old) { if (old.ms) old.ms.forEach((x) => { x.m = String(x.m).replace(/\([^()]*=[^()]*\)\s*/g, ''); }); return Promise.resolve(old); }
    const keep = (ms) => {
      meanCache[key] = { ms, at: Date.now() };
      const keys = Object.keys(meanCache); if (keys.length > 800) delete meanCache[keys[0]];
      G.store.set(MEAN_KEY, meanCache);
      return meanCache[key];
    };
    if (Dil.en) {
      return fetch('https://en.wiktionary.org/api/rest_v1/page/definition/' + encodeURIComponent(w))
        .then((r) => { if (r.ok) return r.json(); if (r.status === 404) return null; throw new Error('wiktionary ' + r.status); })
        .then((j) => keep(parseEnglish(j)));
    }
    const url = 'https://tr.wiktionary.org/w/api.php?action=parse&prop=wikitext&format=json&formatversion=2&origin=*&redirects=1&page=' + encodeURIComponent(w);
    return fetch(url).then((r) => r.json()).then((j) => {
      return keep(j && j.parse ? parseMeanings(j.parse.wikitext || '') : []);
    });
  }
  function tdkUrl(w) { return Dil.en ? 'https://en.wiktionary.org/wiki/' + encodeURIComponent(w) + '#English' : 'https://sozluk.gov.tr/?kelime=' + encodeURIComponent(w); }
  function openExternal(url) {
    const B = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Browser;
    if (B && window.Capacitor.isNativePlatform()) B.open({ url }); else window.open(url, '_blank', 'noopener');
  }
  function wordCard(w) {
    const P = M.profile, r = P.words[w];
    const lab = r != null ? C.rarityLabel(r) : null, uses = P.uses[w] || 0, full = r != null ? C.rarityPoints(r) : 0;
    const f = P.found[w];
    const kasif = G.store.get('harfuzyon.kasif', {});
    const fd = f && f.t ? new Date(f.t).toLocaleDateString(Dil.loc, { day: 'numeric', month: 'long', year: 'numeric' }) : '';
    sheet('<div class="wcard v2stack"><div class="v2row"><span class="big grow">' + esc(w) + '</span>' + (lab ? '<span class="rb ' + lab.key + '">' + lab.name + '</span>' : '') + '</div>' +
      '<div id="wmean"><div class="skel" style="width:90%"></div><div class="skel" style="width:70%;margin-top:8px"></div></div>' +
      '<div class="facts">' + (fd ? '<span>' + tx('İlk buldun:', 'First found:') + ' <b>' + fd + '</b>' + (f.main ? ' ' + tx('· ana kelime', '· main word') + ' <b>' + esc(C.upper(f.main)) + '</b>' : '') + '</span>' : '') +
      (lab ? '<span>' + tx('<b>' + uses + '</b> kez kullandın · bir dahakine <b>' + C.reusedPoints(full, uses) + '</b> nadirlik puanı verir (ilk seferde ' + full + ')', 'Used <b>' + tx.n(uses, 'time') + '</b> · next time it is worth <b>' + C.reusedPoints(full, uses) + '</b> rarity points (' + full + ' the first time)') + '</span>' : '') +
      (kasif[Dil.w(w)] ? '<span class="kasifrow">' + ic('compass') + ' <b>' + tx('Kâşifi sensin:', 'You discovered it:') + '</b> ' + tx('bu kelimeyi dünyada ilk sen buldun', 'you were the first in the world to find this word') + '</span>' : '') + '</div>' +
      '<div class="v2btnrow"><button class="secondary" type="button" data-tdk>' + tx('TDK\'da aç', 'Open in Wiktionary') + '</button><button class="secondary" type="button" data-bad>' + tx('Hata bildir', 'Report error') + '</button></div>' +
      '<button class="opt plain" data-close type="button">' + tx('Kapat', 'Close') + '</button></div>', (wrap) => {
      wrap.querySelector('[data-tdk]').addEventListener('click', () => openExternal(tdkUrl(w)));
      wrap.querySelector('[data-bad]').addEventListener('click', (e) => { G.ev('meaning_report', { w }); e.target.textContent = tx('Teşekkürler', 'Thank you'); e.target.disabled = true; });
      const box = wrap.querySelector('#wmean');
      box.addEventListener('click', (e) => { const b = e.target.closest('[data-more]'); if (b) { box.querySelectorAll('li[hidden]').forEach((x) => { x.hidden = false; }); b.remove(); } });
      fetchMeaning(w).then((d) => {
        box.innerHTML = d.ms.length
          ? '<ol class="means">' + d.ms.map((x, k) => '<li' + (k > 2 ? ' hidden' : '') + '>' + (x.pos ? '<span class="lb">' + esc(x.pos.toLocaleLowerCase(Dil.loc)) + '</span> ' : '') + esc(x.m) + '</li>').join('') + '</ol>' + (d.ms.length > 3 ? '<button class="moremean" type="button" data-more>' + tx('Devamı (' + (d.ms.length - 3) + ')', 'More (' + (d.ms.length - 3) + ')') + '</button>' : '') + '<p class="src">' + tx('Kaynak: Vikisözlük (CC BY-SA 4.0)', 'Source: Wiktionary (CC BY-SA 4.0)') + '</p>'
          : '<p class="muted">' + tx('Bu kelimenin anlamı Vikisözlük\'te yok. TDK\'da açıp bakabilirsin.', 'Wiktionary has no English definition for this word.') + '</p>';
      }).catch(() => { box.innerHTML = '<p class="muted">' + tx('Anlam yüklenemedi. İnternet bağlantını kontrol et ya da TDK\'da aç.', 'The meaning could not be loaded. Check your internet connection or open it in Wiktionary.') + '</p>'; });
    });
  }

  // ---------- Bağlantılar: ana ekran, profil, sekmeler ----------
  function wire() {
    // ana ekran: zil
    $('notifBtn').addEventListener('click', () => Notifs.open());
    tabSwipe();
    // açılışta Füzyonla sekmesi seçili görünsün
    if (!$('startScreen').classList.contains('hidden')) $('homeBtn').setAttribute('aria-current', 'page');
    Notifs.sync();
    // Sağ üstteki Defter düğmesi yeni Defter'i açar (eski panel yerine)
    const bb = $('bookBtn');
    const nb = bb.cloneNode(true); bb.replaceWith(nb);
    nb.addEventListener('click', () => { G.toMenu(); openBook(); });
    G.el.bookBtn = nb;
    $('endTitle').addEventListener('click', openTitles);
    $('endTitle').style.cursor = 'pointer';
    // diğer sekmeler açık katmanları kapatsın
    ['homeBtn', 'boardBtn', 'profileBtn', 'bookBtn'].forEach((id) => $(id).addEventListener('click', closeAll, true));
    // Profil: üstte profil kartı (ad ve fotoğraf düzenlenir), altında ayarlar.
    // 2.0.3: üstte dört kısa kart, altında açma/kapama ve iki satır, en altta küçük yasal bağlantılar
    $('meGrid').insertAdjacentHTML('afterbegin',
      '<button class="setrow" id="v2Titles" type="button"><span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="14" r="6"/><path d="M8.5 3.5 10.5 9M15.5 3.5 13.5 9M12 11.5l.9 1.8 2 .3-1.5 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.3z"/></svg>' + tx('Unvanlar', 'Titles') + '</span></button>');
    $('meGrid').insertAdjacentHTML('beforeend', '<button class="setrow" id="v2Book" type="button"><span>' + ic('book') + tx('Defter', 'Word Book') + '</span></button>');
    $('v2Book').addEventListener('click', () => openBook());
    $('helpBtn').insertAdjacentHTML('beforebegin',
      '<button class="setrow" id="v2Onb" type="button"><span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.6M12 17v.3"/></svg>' + tx('Nasıl oynanır', 'How to play') + '</span><span aria-hidden="true">›</span></button>');
    $('igLink').insertAdjacentHTML('afterend', '<button class="setrow" id="v2Hidden" type="button"><span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/></svg>' + tx('Engellediğim oyuncular', 'Blocked players') + '</span><span aria-hidden="true">›</span></button>');
    const legal = $('setLegal');
    $('v2Titles').addEventListener('click', openTitles);
    $('v2Hidden').addEventListener('click', openHidden);
    $('v2Onb').addEventListener('click', () => onboarding(true));
    // Reklam gizlilik seçenekleri: yalnız Google'ın istediği bölgelerde (AB vb.) görünür.
    legal.insertAdjacentHTML('beforeend', '<button id="v2AdPrivacy" type="button" hidden>' + tx('Reklam gizliliği', 'Ad privacy') + '</button>');
    $('v2AdPrivacy').addEventListener('click', () => window.Ads && window.Ads.privacyOptions && window.Ads.privacyOptions());
    // Reklam SDK'sı ilk reklamda başlar; o zamana kadar onay da sorulmamıştır. Profil her açıldığında bakılır.
    $('profileBtn').addEventListener('click', () => { const A = window.Ads; $('v2AdPrivacy').hidden = !(A && A.needsPrivacy && A.needsPrivacy()); });
    legal.insertAdjacentHTML('afterend', '<p class="testnote">' + tx('Harfüzyon', 'Letter Fusion') + ' ' + ((window.HARFIYEN_CONFIG || {}).version || '') + (TEST ? ' ' + tx('· test sürümü', '· test version') : '') + '</p>');
    if (TEST) document.body.insertAdjacentHTML('beforeend', '<span class="testbadge">2.0 TEST</span>');
    // Puanlama metni: yeni kurallar
    const ul = document.querySelector('#helpScreen ul.tight');
    if (ul) ul.innerHTML = '<li><b>' + tx('Süre biterse 1 canın gider', 'If time runs out, you lose a life') + '</b> ' + tx('ve sıradaki harfe geçilir. Harf başına 16 sn ile başlar, turlar ilerledikçe 10 sn\'ye iner, 20. turdan sonra hep 8 sn.', 'and move on to the next letter. You start with 16 seconds per letter. That drops to 10 as the rounds go on, and to 8 after round 20.') + '</li>' +
      '<li><b>' + tx('3 canın var.', 'You have 3 lives.') + '</b> ' + tx('Sözlükte olmayan (uydurma) kelime de 1 can götürür.', 'A made-up word that isn\'t in the dictionary also costs a life.') + '</li>' +
      '<li>' + tx('Yanlış harf, tekrar, ekli yazım ya da tek harflik yazım hatası can götürmez.', 'A wrong letter, a repeated word or a one-letter typo does not cost a life. Word forms count too: "houses" scores the same as "house", and you can use only one of them per game.') + '</li>' +
      '<li><b>' + tx('İpucu ve pas:', 'Hints and passes:') + '</b> ' + tx('2 ipucu ve 2 pasla başlarsın, bütün oyunlarda ortaktır ve kullanılmayan kalır. Sonsuz oyunda 3.000 puanda 1 ipucu, 30.000\'de 1 pas, 50.000\'de 1 ipucu ve 1 pas kazanırsın. Bitince düğmede coin fiyatı yazar: basınca oyun durmadan alınır (ipucu 60, pas 40 coin). Coin yetmezse', 'you start with 2 hints and 2 passes. They are shared by all games, and unused ones stay yours. In an endless game you earn 1 hint at 3,000 points, 1 pass at 30,000, and 1 hint and 1 pass at 50,000. When you run out, the button shows a coin price: tap it to buy one without stopping the game (hint 60, pass 40 coins). If you do not have enough coins, tap the') + ' <b>+</b> ' + tx('düğmesine bas: oyun durur, reklam izleyip ya da coin alıp kaldığın yerden sürdürürsün. Sonsuz oyunun sonunda istersen reklam izleyip sonraki sonsuz oyuna 1 ipucu eklersin (günde en çok 2). Coin\'le bir oyunda en çok 5 ipucu ve 5 pas alınır; Günün Akrostişi ve Harf Odası\'nda coin geçmez, orada herkes eşittir. Aynı harfte ikinci ipucu başka kelime verir. Kullanınca puan düşmez, kelime kusursuz sayılmaz.', 'button: the game pauses while you watch an ad or get coins, then continues. After an endless game you can also watch an ad to add 1 hint to the next one (up to 2 a day). Coins buy up to 5 hints and 5 passes per game. They do not work in the Daily Acrostic or Letter Rooms, where everyone plays on equal terms. A second hint on the same letter gives a different word. Using one costs no points, but the word no longer counts as perfect.') + '</li>' +
      '<li><b>' + tx('Aynı kelimeyi tekrar kullanırsan', 'If you reuse a word,') + '</b> ' + tx('nadirlik puanı her seferinde %10 düşer, ama ilk puanının üçte birinin altına inmez (150 → 135 → … → 50). Günün Akrostişi\'nde düşüş yok.', 'its rarity points drop 10% each time, but never below a third of the first value (150 → 135 → … → 50). There is no drop in the Daily Acrostic.') + '</li>' +
      '<li>' + tx('İpucu, kelimenin ilk harfini, aradan birkaç harfini ve onunla ilgili 2-3 kelimeyi gösterir.', 'A hint shows the first letter of a word, a few of its other letters and 2 or 3 related words.') + '</li>' +
      '<li><b>' + tx('Bir oyunu en çok 2 kez durdurabilirsin', 'You can pause a game up to 2 times') + '</b>' + tx('; dururken kelime görünmez. Durdurmadan uygulamadan çıkarsan ya da telefonla konuşursan oyun o anki puanınla biter. Harf Odası\'nda durdurma yoktur.', '; the word is hidden while paused. If you leave the app or take a call without pausing, the game ends with the score you have. Letter Rooms cannot be paused.') + '</li>';
    const dp = [...document.querySelectorAll('#helpScreen p')].find((p) => /Herkese aynı 5 kelime/.test(p.textContent));
    if (dp) dp.innerHTML = tx('Herkese aynı 8 kelime, her kelimede bir ✨ altın harf. İlk oyunun sayılır. Her 7 günlük seride 1 seri koruması kazanırsın.', 'The same 8 words for everyone, with one ✨ golden letter in each. Your first game counts. Every 7-day streak earns you 1 streak freeze.');
  }

  window.V2 = { ic, coin, emptyBox, openTitles, playerSheet, openProfile, openHidden, openBook, wordCard, onboarding, layer, open, close, closeAll, sheet, avatar, seeded, blockPlayer, Notifs, TEST };
  wire();
  // Giriş yapmış oyuncu yeni telefondaysa önce hesabındaki ilerleme gelsin: tanıtımı görmüşse bir daha gösterme
  setTimeout(() => {
    const u = G.O && G.O.user && G.O.user();
    const S = window.Sync;
    if (!u || !S || !S.now || G.store.get('harfuzyon.sync.owner', null) === u.id) { onboarding(false); return; }
    let shown = false;
    const go = () => { if (!shown) { shown = true; onboarding(false); } };
    const t = setTimeout(go, 5000);
    S.now().then(() => { clearTimeout(t); go(); }, () => { clearTimeout(t); go(); });
  }, 400);
})();
