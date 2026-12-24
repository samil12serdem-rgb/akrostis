/* Harfüzyon 2.0 — yeni ekranlar: ilk açılış, unvanlar, oyuncu menüsü, profil, gizlediklerim, yeni Defter ve kelime kartı.
 * Oyunla window.Game üzerinden konuşur (js/game.js). Harf Odası ayrı: js/rooms.js.
 */
(function () {
  'use strict';
  const G = window.Game;
  if (!G) return;
  const { C, M, esc, fmt, toast } = G;
  const $ = (id) => document.getElementById(id);
  // 2.0 test sürümü: botlar, örnek veriler, "2.0 TEST" rozeti. Yayında config.js → release: true
  const TEST = !(window.HARFIYEN_CONFIG && window.HARFIYEN_CONFIG.release === true);
  const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const avatar = (src, name, cls) => '<span class="av' + (cls ? ' ' + cls : '') + '" aria-hidden="true">' +
    (src ? '<img src="' + esc(src) + '" alt="">' : esc(C.upper(String(name || '?').slice(0, 1)))) + '</span>';

  // ---------- katman (tam ekran) ----------
  const stack = [];
  function layer(id, title) {
    let el = $(id);
    if (!el) {
      el = h('<section class="v2layer" id="' + id + '" aria-label="' + esc(title) + '"><div class="panel"><button class="linkbtn back" type="button">← Geri</button><div class="body"></div></div></section>');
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

  // ---------- 1) İlk açılış: nasıl oynanır (3 adım) ----------
  const ONB = [
    { art: '<div class="demo"><i>K</i><i>U</i><i>R</i><i>S</i></div>', t: 'Bir ana kelime gelir', p: 'Her turda ekranda bir ana kelime çıkar. Harfleri sırayla yanar.' },
    { art: '<div class="demo"><i class="on">K</i><i>U</i><i>R</i><i>S</i></div>', t: 'Her harfe bir kelime yaz', p: 'Yanan harfle başlayan bir kelime yaz: <b>K</b> için kalem, kehribar… Süre dolarsa 1 hakkın gider; 3 hakkın var.' },
    { art: '<div class="versus"><span>zeytin <b>+10</b></span><span class="vhi">zemheri <b>+160</b></span></div>', t: 'Nadir kelime = çok puan', p: 'İkisi de <b>Z</b> ile başlar ama az kullanılan kelime çok daha değerli. Ana kelimeyle akraba kelime ve ✨ altın harf ekstra kazandırır. Aynı kelimeyi tekrar kullandıkça puanı biraz düşer: hep yenisini ara!' }
  ];
  function onboarding(force) {
    if (!M) return;
    if (!force && (M.profile.onboarded || M.profile.games > 0)) { if (!M.profile.onboarded) M.setOnboarded(); return; }
    if (!force) M.setOnboarded(); // bir kez: pencere açıkken uygulama kapatılsa da tekrar gelmez
    let i = 0;
    const wrap = h('<div class="modal onb" role="dialog" aria-modal="true" aria-label="Nasıl oynanır"><div class="card"></div></div>');
    document.body.appendChild(wrap);
    const paint = () => {
      const s = ONB[i];
      wrap.querySelector('.card').innerHTML = s.art + '<h3>' + s.t + '</h3><p>' + s.p + '</p>' +
        '<div class="dots">' + ONB.map((_, k) => '<span class="' + (k === i ? 'on' : '') + '"></span>').join('') + '</div>' +
        '<button class="primary" type="button" data-next>' + (i < ONB.length - 1 ? 'İleri' : 'Hadi başlayalım') + '</button>' +
        (i < ONB.length - 1 ? '<button class="linkbtn" type="button" data-skip>Geç</button>' : '');
    };
    const end = () => { wrap.remove(); M.setOnboarded(); };
    wrap.addEventListener('click', (e) => {
      if (e.target.closest('[data-next]')) { if (i < ONB.length - 1) { i++; paint(); } else end(); }
      if (e.target.closest('[data-skip]')) end();
    });
    paint();
  }

  // ---------- 2) Unvanlar ----------
  function openTitles() {
    if (!M) return;
    const P = M.profile, t = M.titleOf(P.xp);
    const rows = M.TITLES.map((x, i) => ({ x, i })).reverse().map(({ x, i }) => {
      const cls = i < t.index ? 'done' : i === t.index ? 'me' : 'next';
      return '<li class="' + cls + '"><span class="ic">' + x.icon + '</span><span class="nm">' + esc(x.name) + (i === t.index ? '<span class="you">Sen</span>' : '') +
        '</span><span class="th">' + (x.xp ? fmt(x.xp) : '0') + '</span></li>';
    }).join('');
    const el = layer('titlesLayer', 'Unvanlar');
    open(el, '<h2>Unvanlar</h2><p class="sub">Sonsuz oyunda, Günün Akrostişi\'nde ve Harf Odası\'nda kazandığın her puan toplam puanına eklenir. Toplam puanın arttıkça unvanın yükselir.</p>' +
      '<div class="v2card tbig"><span class="ic">' + t.icon + '</span><span class="nm">' + esc(t.name) + '</span><span class="pts">Toplam puan: <b>' + fmt(P.xp) + '</b></span>' +
      '<div class="v2bar"><i style="width:' + (t.progress * 100).toFixed(1) + '%"></i></div>' +
      '<span class="pts">' + (t.next ? '<b>' + esc(t.next) + '</b> için ' + fmt(t.toNext) + ' puan kaldı' : 'En yüksek unvandasın!') + '</span></div>' +
      '<h3>Unvan merdiveni</h3><ol class="ladder">' + rows + '</ol>');
  }

  // ---------- 3) Oyuncu menüsü: Profile git · Engelle · Bildir ----------
  // Engellemek = o oyuncuyu hiçbir yerde görmemek ve onunla aynı odada bulunmamak. Karşı tarafa bildirim gitmez.
  function blockPlayer(p) {
    M.hidePlayer(p.id, p.name);
    toast(p.name + ' engellendi. Profil → Engellediğim oyuncular\'dan kaldırabilirsin.');
    if (window.Rooms) window.Rooms.onBlock(p.id);
    if (p.onChange) p.onChange(); else G.renderBoard();
  }
  function playerSheet(p) {
    sheet('<div class="who">' + avatar(p.avatar, p.name) + '<div class="grow"><h3>' + esc(p.name) + '</h3><span class="muted">' + (p.score ? fmt(p.score) + ' puan' : '') + '</span></div></div>' +
      '<button class="opt" data-a="profile" type="button"><span class="ic">👤</span><span>Profile git</span></button>' +
      '<button class="opt" data-a="block" type="button"><span class="ic">⛔</span><span>Engelle<small>Bu oyuncuyu görmezsin, aynı odaya düşmezsiniz. Ona bildirim gitmez.</small></span></button>' +
      '<button class="opt danger" data-a="report" type="button"><span class="ic">🚩</span><span>Bildir<small>Uygunsuz ad, fotoğraf ya da hile şüphesi</small></span></button>' +
      '<button class="opt plain" data-close type="button">Vazgeç</button>', (w, done) => {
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
    const reasons = [['ad', 'Uygunsuz ad'], ['foto', 'Uygunsuz fotoğraf'], ['hile', 'Hile şüphesi']];
    sheet('<h3>' + esc(p.name) + ' adlı oyuncuyu bildir</h3><p class="muted">Bildirimin ekibimize gider. İstersen oyuncuyu ayrıca engelleyebilirsin.</p>' +
      reasons.map(([k, n]) => '<button class="opt" data-r="' + k + '" type="button"><span>' + n + '</span></button>').join('') +
      '<label class="opt" style="font-weight:700"><input type="checkbox" id="repHide" style="width:20px;height:20px"> Bu oyuncuyu engelle</label>' +
      '<button class="opt plain" data-close type="button">Vazgeç</button>', (w, done) => {
      w.addEventListener('click', (e) => {
        const r = e.target.closest('[data-r]'); if (!r) return;
        const block = w.querySelector('#repHide').checked;
        done();
        const fin = () => { toast('Bildirdin, teşekkürler.'); if (block) blockPlayer(p); };
        if (G.O && !String(p.id).startsWith('demo-') && !String(p.id).startsWith('bot-')) G.O.report(p.id, r.textContent).then(fin).catch(() => toast('Bildirilemedi. İnternet bağlantını kontrol et.'));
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
        if (r && r.name) next.stats = { xp: r.total || 0, best: r.best || 0, games: null, words: r.words || 0, plus: r.plus, badges: r.badges || { gold: 0, silver: 0, bronze: 0 } };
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
    const el = layer('profLayer', 'Profil');
    const blocked = M.isHidden(p.id);
    open(el, '<div class="pubprof v2stack"><div class="head">' + avatar(d.avatar, d.name, 'lg' + (d.plus || p.plus ? ' plusav' : '')) + '<span class="nm">' + esc(d.name) + (d.plus || p.plus ? '<em class="ptag">+</em>' : '') + '</span><span class="tt">' + t.icon + ' ' + esc(t.name) + '</span></div>' +
      '<div class="statgrid"><div><b>' + fmt(d.xp) + '</b>toplam puan</div><div><b>' + fmt(d.best) + '</b>rekor</div>' + (d.games == null ? '<div><b>' + fmt(d.words || 0) + '</b>kelime</div>' : '<div><b>' + fmt(d.games) + '</b>oyun</div>') + '</div>' +
      '<h3>Füzyon rozetleri</h3><div class="medals"><div class="medal g"><i>🥇</i>' + d.badges.gold + '</div><div class="medal s"><i>🥈</i>' + d.badges.silver + '</div><div class="medal b"><i>🥉</i>' + d.badges.bronze + '</div></div>' +
      '<div class="v2btnrow"><button class="secondary" type="button" data-pa="block">' + (blocked ? 'Engeli kaldır' : '⛔ Engelle') + '</button><button class="secondary" type="button" data-pa="report" style="color:#B0223F">🚩 Bildir</button></div>' +
      (d.sample && TEST ? '<p class="testnote">Test sürümü: bu oyuncunun ayrıntıları örnek veridir.</p>' : '') +
      (d.pending ? '<p class="testnote">' + (p._tried || !UUID.test(String(p.id)) ? 'Bu oyuncunun bilgileri şu an alınamadı.' : 'Yükleniyor…') + '</p>' : '') + '</div>');
    el.onclick = (e) => {
      const a = e.target.closest('[data-pa]'); if (!a) return;
      if (a.dataset.pa === 'report') reportSheet(p);
      else if (M.isHidden(p.id)) { M.unhidePlayer(p.id); toast('Engel kaldırıldı.'); openProfile(p); G.renderBoard(); }
      else { blockPlayer(p); close(el); }
    };
  }

  // ---------- 5) Engellediğim oyuncular ----------
  function openHidden() {
    const el = layer('hiddenLayer', 'Engellediğim oyuncular');
    const paint = () => {
      const list = M.profile.hiddenPlayers;
      open(el, '<h2>Engellediğim oyuncular</h2><p class="sub">Engellediğin oyuncuları sıralamada görmezsin, aynı Harf Odası\'na düşmezsiniz. Onlara bildirim gitmez.</p>' +
        (list.length ? '<ul class="hidlist">' + list.map((x) => '<li>' + avatar('', x.name, 'sm') + '<span>' + esc(x.name) + '</span><button class="minibtn" type="button" data-id="' + esc(x.id) + '">Engeli kaldır</button></li>').join('') + '</ul>'
          : '<p class="empty">Engellediğin oyuncu yok.</p>'));
    };
    el.onclick = (e) => { const b = e.target.closest('[data-id]'); if (b) { M.unhidePlayer(b.dataset.id); toast('Engel kaldırıldı.'); paint(); G.renderBoard(); } };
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
      const el = layer('notifLayer', 'Bildirimler');
      open(el, '<h2>Bildirimler</h2>' + (l.length ? '<ul class="nlist">' + l.map((n) => '<li class="' + (n.read ? '' : 'new') + (n.room ? ' link' : '') + '"' + (n.room ? ' data-room="' + esc(n.room) + '"' : '') + '><span class="ic">' + (n.icon || '🔔') + '</span><span class="grow"><b>' + esc(n.title) + '</b>' +
        (n.text ? '<small>' + esc(n.text) + '</small>' : '') + '<small class="when">' + new Date(n.t).toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) + '</small></span></li>').join('') + '</ul>'
        : '<p class="empty">Henüz bildirim yok. Harf Odası\'nda ilk üçe girince rozetin buraya düşer.</p>'));
      el.onclick = (e) => { const li = e.target.closest('[data-room]'); if (li && window.Rooms) window.Rooms.openHistoryItem(li.dataset.room, { home: true }); };
      G.store.set(N_KEY, l.map((n) => Object.assign(n, { read: true })));
      this.sync();
    }
  };

  // ---------- 6) Yeni Defter ----------
  const LBL = [['yaygin', 'yaygın'], ['bilinen', 'bilinen'], ['nadir', 'nadir'], ['cok', 'çok nadir'], ['hazine', 'hazine']];
  const ABC = [...'abcçdefghıijklmnoöprsştuüvyz'];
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
    const el = layer('bookLayer', 'Defter');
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
    const sorters = { new: (a, b) => b.t - a.t || b.r - a.r, value: (a, b) => b.now - a.now, uses: (a, b) => b.uses - a.uses, az: (a, b) => a.w.localeCompare(b.w, 'tr') };
    list.sort(sorters[bk.sort]);
    const letters = new Set(all.map((x) => x.w[0]));
    const P = M.profile;
    const body = el.querySelector('.body');
    const keepFocus = document.activeElement && document.activeElement.id === 'bkq';
    body.innerHTML = '<h2>' + (bk.only ? 'Bu oyunun yeni kelimeleri' : 'Defter') + '</h2>' +
      (bk.only ? '<p class="sub">' + list.length + ' yeni kelime. Anlamına bakmak için dokun. <button class="linkbtn" type="button" data-all style="color:var(--honey)">Tüm defter ›</button></p>'
        : '<p class="sub">Bugüne kadar <b>' + fmt(all.length) + '</b> farklı kelime buldun. Anlamına bakmak için kelimeye dokun.</p>' +
        '<div class="bk-counts">' + LBL.map(([k, n]) => '<button type="button" data-lab="' + k + '" class="' + (bk.label === k ? 'on' : '') + '"><b>' + fmt(counts[k] || 0) + '</b>' + n + '</button>').join('') + '</div>' +
        '<div class="bk-search"><input id="bkq" type="search" placeholder="Kelime ara" value="' + esc(bk.q) + '" autocomplete="off" autocapitalize="none" spellcheck="false" lang="tr">' +
        '<select id="bks" aria-label="Sırala"><option value="new">Yeni</option><option value="value">Değerli</option><option value="uses">Çok kullanılan</option><option value="az">A-Z</option></select></div>' +
        '<div class="az noswipe">' + ABC.map((l) => '<button type="button" data-l="' + l + '" class="' + (bk.letter === l ? 'on' : '') + '"' + (letters.has(l) ? '' : ' disabled') + '>' + C.upper(l) + '</button>').join('') + '</div>') +
      (list.length ? '<ul class="wlist">' + list.slice(0, 400).map((x) => '<li data-w="' + esc(x.w) + '"><span class="w">' + esc(x.w) + (G.store.get('harfuzyon.kasif', {})[x.w] ? ' <span title="Kâşifi sensin">🧭</span>' : '') + '</span><span class="rb ' + x.lab.key + '">' + x.lab.name + '</span>' +
        '<span class="u">' + x.uses + '×</span><span class="v">' + x.now + '</span></li>').join('') + '</ul>' + (list.length > 400 ? '<p class="testnote">İlk 400 kelime gösteriliyor; aramayla daralt.</p>' : '')
        : '<p class="empty">' + (all.length ? 'Bu filtrede kelime yok.' : 'Henüz kelime yok. Oynadıkça bulduğun her kelime buraya yazılır.') + '</p>') +
      (bk.only ? '' : '<h3>Rekorlar</h3><ul class="tight">' + [
        P.best ? 'Oyun rekoru: <b>' + fmt(P.best) + '</b>' : '',
        P.stats.bestWord ? 'En yüksek puanlı kelime: <b>' + esc(P.stats.bestWord.word) + '</b> · ' + fmt(P.stats.bestWord.points) : '',
        P.stats.bestCombo ? 'En uzun seri: <b>' + P.stats.bestCombo + '</b>' : '',
        P.daily.best ? 'En uzun günlük seri: <b>' + P.daily.best + ' gün</b>' : '',
        'Oyun: <b>' + fmt(P.games) + '</b> · Toplam puan: <b>' + fmt(P.xp) + '</b>'
      ].filter(Boolean).map((x) => '<li>' + x + '</li>').join('') + '</ul>') +
      '<p class="testnote">Sağdaki sayı kelimenin şu anki değeri: her tekrar kullanımda %10 düşer, ilk puanının üçte birinin altına inmez.</p>';
    const sel = body.querySelector('#bks'); if (sel) sel.value = bk.sort;
    if (keepFocus) { const q = body.querySelector('#bkq'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
    if (!el.dataset.bound) {
      el.dataset.bound = '1';
      el.addEventListener('click', (e) => {
        const lab = e.target.closest('[data-lab]'); if (lab) { bk.label = bk.label === lab.dataset.lab ? '' : lab.dataset.lab; paintBook(el); return; }
        const l = e.target.closest('[data-l]'); if (l) { bk.letter = bk.letter === l.dataset.l ? '' : l.dataset.l; paintBook(el); return; }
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
    return s.replace(/\{\{t\|([^|}]+)[^}]*\}\}/g, '($1)')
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
  function fetchMeaning(w) {
    if (meanCache[w]) return Promise.resolve(meanCache[w]);
    const url = 'https://tr.wiktionary.org/w/api.php?action=parse&prop=wikitext&format=json&formatversion=2&origin=*&redirects=1&page=' + encodeURIComponent(w);
    return fetch(url).then((r) => r.json()).then((j) => {
      const ms = j && j.parse ? parseMeanings(j.parse.wikitext || '') : [];
      meanCache[w] = { ms, at: Date.now() };
      const keys = Object.keys(meanCache); if (keys.length > 800) delete meanCache[keys[0]];
      G.store.set(MEAN_KEY, meanCache);
      return meanCache[w];
    });
  }
  function tdkUrl(w) { return 'https://sozluk.gov.tr/?kelime=' + encodeURIComponent(w); }
  function openExternal(url) {
    const B = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Browser;
    if (B && window.Capacitor.isNativePlatform()) B.open({ url }); else window.open(url, '_blank', 'noopener');
  }
  function wordCard(w) {
    const P = M.profile, r = P.words[w];
    const lab = r != null ? C.rarityLabel(r) : null, uses = P.uses[w] || 0, full = r != null ? C.rarityPoints(r) : 0;
    const f = P.found[w];
    const kasif = G.store.get('harfuzyon.kasif', {});
    const fd = f && f.t ? new Date(f.t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
    sheet('<div class="wcard v2stack"><div class="v2row"><span class="big grow">' + esc(w) + '</span>' + (lab ? '<span class="rb ' + lab.key + '">' + lab.name + '</span>' : '') + '</div>' +
      '<div id="wmean"><div class="skel" style="width:90%"></div><div class="skel" style="width:70%;margin-top:8px"></div></div>' +
      '<div class="facts">' + (fd ? '<span>İlk buldun: <b>' + fd + '</b>' + (f.main ? ' · ana kelime <b>' + esc(C.upper(f.main)) + '</b>' : '') + '</span>' : '') +
      (lab ? '<span><b>' + uses + '</b> kez kullandın · bir dahakine <b>' + C.reusedPoints(full, uses) + '</b> nadirlik puanı verir (ilk seferde ' + full + ')</span>' : '') +
      (kasif[w] ? '<span class="kasifrow">🧭 <b>Kâşifi sensin:</b> bu kelimeyi dünyada ilk sen buldun</span>' : '') + '</div>' +
      '<div class="v2btnrow"><button class="secondary" type="button" data-tdk>TDK\'da aç</button><button class="secondary" type="button" data-bad>Anlam yanlış/eksik</button></div>' +
      '<button class="opt plain" data-close type="button">Kapat</button></div>', (wrap) => {
      wrap.querySelector('[data-tdk]').addEventListener('click', () => openExternal(tdkUrl(w)));
      wrap.querySelector('[data-bad]').addEventListener('click', (e) => { G.ev('meaning_report', { w }); e.target.textContent = 'Teşekkürler'; e.target.disabled = true; });
      const box = wrap.querySelector('#wmean');
      fetchMeaning(w).then((d) => {
        box.innerHTML = d.ms.length
          ? '<ol class="means">' + d.ms.map((x) => '<li>' + (x.pos ? '<span class="lb">' + esc(x.pos.toLocaleLowerCase('tr')) + '</span> ' : '') + esc(x.m) + '</li>').join('') + '</ol><p class="src">Kaynak: Vikisözlük (CC BY-SA 4.0)</p>'
          : '<p class="muted">Bu kelimenin anlamı Vikisözlük\'te yok. TDK\'da açıp bakabilirsin.</p>';
      }).catch(() => { box.innerHTML = '<p class="muted">Anlam yüklenemedi. İnternet bağlantını kontrol et ya da TDK\'da aç.</p>'; });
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
    $('setGrid').insertAdjacentHTML('afterbegin',
      '<button class="setrow" id="v2Titles" type="button"><span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="14" r="6"/><path d="M8.5 3.5 10.5 9M15.5 3.5 13.5 9M12 11.5l.9 1.8 2 .3-1.5 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.3z"/></svg>Unvanlar</span></button>' +
      '<button class="setrow" id="v2Onb" type="button"><span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.6M12 17v.3"/></svg>Nasıl oynanır</span></button>');
    $('igLink').insertAdjacentHTML('afterend', '<button class="setrow" id="v2Hidden" type="button"><span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/></svg>Engellediğim oyuncular</span><span aria-hidden="true">›</span></button>');
    const legal = $('setLegal');
    $('v2Titles').addEventListener('click', openTitles);
    $('v2Hidden').addEventListener('click', openHidden);
    $('v2Onb').addEventListener('click', () => onboarding(true));
    // Reklam gizlilik seçenekleri: yalnız Google'ın istediği bölgelerde (AB vb.) görünür.
    legal.insertAdjacentHTML('beforeend', '<button id="v2AdPrivacy" type="button" hidden>Reklam gizliliği</button>');
    $('v2AdPrivacy').addEventListener('click', () => window.Ads && window.Ads.privacyOptions && window.Ads.privacyOptions());
    // Reklam SDK'sı ilk reklamda başlar; o zamana kadar onay da sorulmamıştır. Profil her açıldığında bakılır.
    $('profileBtn').addEventListener('click', () => { const A = window.Ads; $('v2AdPrivacy').hidden = !(A && A.needsPrivacy && A.needsPrivacy()); });
    legal.insertAdjacentHTML('afterend', '<p class="testnote">Harfüzyon 2.0.3' + (TEST ? ' · test sürümü' : '') + '</p>');
    if (TEST) document.body.insertAdjacentHTML('beforeend', '<span class="testbadge">2.0 TEST</span>');
    // Puanlama metni: yeni kurallar
    const ul = document.querySelector('#helpScreen ul.tight');
    if (ul) ul.innerHTML = '<li><b>Süre biterse 1 hakkın gider</b> ve sıradaki harfe geçilir. Harf başına 16 sn ile başlar, turlar ilerledikçe 10 sn\'ye iner, 20. turdan sonra hep 8 sn.</li>' +
      '<li><b>3 hakkın var.</b> Sözlükte olmayan (uydurma) kelime de 1 hak götürür.</li>' +
      '<li>Yanlış harf, tekrar, ekli yazım ya da tek harflik yazım hatası hak götürmez.</li>' +
      '<li><b>İpucu ve pas:</b> 2 ipucu ve 2 pasla başlarsın, bütün oyunlarda ortaktır ve kullanılmayan kalır. Sonsuz oyunda 10.000 puanda 1 ipucu, 30.000\'de 1 pas, 50.000\'de 1 ipucu ve 1 pas kazanırsın. Sonsuz oyunun sonunda istersen reklam izleyip sonraki sonsuz oyuna 1 ipucu eklersin (günde 2). Aynı harfte ikinci ipucu başka kelime verir. Kullanınca puan düşmez, kelime kusursuz sayılmaz.</li>' +
      '<li><b>Aynı kelimeyi tekrar kullanırsan</b> nadirlik puanı her seferinde %10 düşer, ama ilk puanının üçte birinin altına inmez (150 → 135 → … → 50). Günün Akrostişi\'nde düşüş yok.</li>' +
      '<li>İpucu, kelimenin en az ilk 3 harfini ve onunla ilgili 2-3 kelimeyi gösterir.</li>' +
      '<li><b>Oyunu en çok 2 kez durdurabilirsin.</b> Uygulamadan da en çok 2 kez çıkıp kaldığın yerden devam edebilirsin; üçüncü çıkışta oyun o anki puanınla biter.</li>';
    const dp = [...document.querySelectorAll('#helpScreen p')].find((p) => /Herkese aynı 5 kelime/.test(p.textContent));
    if (dp) dp.innerHTML = 'Herkese aynı 8 kelime, her kelimede bir ✨ altın harf. İlk oyunun sayılır. Her 7 günlük seride 1 seri koruması kazanırsın.';
  }

  window.V2 = { openTitles, playerSheet, openProfile, openHidden, openBook, wordCard, onboarding, layer, open, close, closeAll, sheet, avatar, seeded, blockPlayer, Notifs, TEST };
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
