/* Harfüzyon 2.0.3 · Paylaşım kartları: rekor, günün sonucu ve oda daveti. Üç şablon telefonda çizilir, hiçbir yere yüklenmez.
 * Kartla birlikte giden yazıda indirme bağlantısı vardır (config.downloadUrl). */
(function (root) {
  'use strict';
  const tx = (typeof window !== 'undefined' && window.tx) || Object.assign((tr) => tr, { n: (n, w) => n + ' ' + w });   // js/dil.js
  const D = root.document;
  const cfg = root.HARFIYEN_CONFIG || {};
  const num = (n) => Number(n || 0).toLocaleString(((root.Dil && root.Dil.loc) || 'tr-TR'));
  const page = /indir\.html$/.test(cfg.downloadUrl || '');   // oda kodunu yalnız kendi sayfamız taşır, mağaza bağlantısı taşımaz
  const link = (code, kind) => (cfg.downloadUrl || '') + (page ? [tx('', '?lang=en'), code && (kind || 'oda') + '=' + encodeURIComponent(code)].filter(Boolean).join('&').replace(/^(oda|duello|davet)=/, '?$1=') : '');
  const tail = (cta, code, kind) => '\n\n' + cta + ': ' + link(code, kind) + (cfg.androidNote ? '\n' + tx(cfg.androidNote, cfg.androidNoteEn) : '');
  /** Bağlantıdan ya da uygulama adresinden oda kodu: ...://oda?kod=ABC123 */
  function roomFrom(url) {
    const m = /^app\.harfuzyon\.oyun:\/\/oda\/?\?kod=([A-Za-z0-9]{6})(?:[&#]|$)/.exec(String(url || ''));
    return m ? m[1].toUpperCase() : '';
  }
  /** Oda, düello ya da davet: app.harfuzyon.oyun://duello?kod=ABC123 */
  function from(url) {
    const m = /^app\.harfuzyon\.oyun:\/\/(oda|duello|davet)\/?\?kod=([A-Za-z0-9]{6})(?:[&#]|$)/.exec(String(url || ''));
    return m ? { kind: m[1], code: m[2].toUpperCase() } : null;
  }
  const TEXT = {
    duel: (d) => tx('⚔️ Harfüzyon\'da aynı 5 kelimeyle ' + num(d.score) + ' puan yaptım. Bunu geç!', '⚔️ I scored ' + num(d.score) + ' in Letter Fusion with 5 words. Beat this!') + tail(tx('Hemen oyna', 'Play now'), d.code, 'duello'),
    invite: (d) => tx('🎁 Harfüzyon\'a davetlisin! İlk oyununu bitirince ikimize de 150 coin.\nDavet kodum: ' + d.code, '🎁 Come play Letter Fusion! Finish your first game and we both get 150 coins.\nMy invite code: ' + d.code) + tail(tx('İndir', 'Get it'), d.code, 'davet'),
    record: (d) => tx('🏆 Harfüzyon\'da rekorum ' + num(d.score) + ' puan!' + (d.rare ? ' En nadir kelimem: ' + d.rare + '.' : '') + ' Geçebilir misin?', '🏆 My Letter Fusion record is ' + tx.n(d.score, 'point') + '!' + (d.rare ? ' My rarest word: ' + d.rare + '.' : '') + ' Can you beat it?') + tail(tx('Uygulamayı indir', root.WEB ? 'Play here' : 'Get the app')),
    room: (d) => tx('🎮 Harfüzyon\'da Harf Odası kurdum, gel oynayalım!\nOda kodu: ' + d.code + (page ? '' : '\nUygulamada Harf Odası → Oda ara\'ya bu kodu yaz.'), '🎮 I made a Letter Room in Letter Fusion, come play!\nRoom code: ' + d.code + (page ? '' : '\nIn the app, open Letter Room → Find a room and type this code.')) + tail(page ? tx('Odaya gir ya da uygulamayı indir', 'Join the room or get the app') : tx('Uygulamayı indir', root.WEB ? 'Play here' : 'Get the app'), d.code),
    daily: (d) => tx('📅 Harfüzyon\'da Günün Akrostişi: ' + num(d.score) + ' puan (', '📅 Letter Fusion Daily Acrostic: ' + tx.n(d.score, 'point') + ' (') + d.rank + ')\n' + squares(d.grid) + '\n' + facts(d).map((x) => x.join(' ')).join(' · ') + '\n' + tx('Geçebilir misin?', 'Can you beat it?') + tail(tx('Uygulamayı indir', root.WEB ? 'Play here' : 'Get the app'))
  };
  /** Günün sonucunun herkesin anlayacağı özeti: yazılan kelime, nadir kelime, gün serisi */
  function facts(d) {
    const all = [].concat(...d.grid), found = all.filter((k) => k !== 'miss').length, rare = all.filter((k) => /^(nadir|cok|hazine)$/.test(k)).length;
    const f = [[found + '/' + all.length, tx('kelime yazdım', 'words typed')]];
    if (rare) f.push([String(rare), tx('nadir kelime', rare === 1 ? 'rare word' : 'rare words')]);
    if (d.streak > 1) f.push([String(d.streak), tx('gün seri', 'day streak')]);
    return f;
  }
  /** 2.0.4: her kelime bir satır, her harf bir kare. Kelimeleri ele vermez, yalnız ne kadar nadir yazıldığını gösterir. */
  const SQUARE = { miss: '⬜', yaygin: '🟨', bilinen: '🟧', nadir: '🟪', cok: '🟦', hazine: '💎' };
  function squares(grid) { return grid.map((r) => r.map((k) => SQUARE[k] || SQUARE.miss).join('')).join('\n'); }
  const pure = { link, roomFrom, from, TEXT };
  if (!D) { root.Paylas = pure; return; }

  const W = 1080, H = 1350;
  const STYLES = [
    { id: 'gece', name: tx('Gece', 'Night'), bg: ['#4A1578', '#1D0D38'], ink: '#FFF6E6', soft: 'rgba(255,246,230,.75)', big: '#FF8A3D', tile: ['#FFF6E6', '#D9B98A', '#4E0A63'], chip: 'rgba(255,255,255,.13)', foot: '#FB5801', footInk: '#FFFFFF' },
    { id: 'ates', name: tx('Ateş', 'Fire'), bg: ['#FF9A4D', '#D93F00'], ink: '#FFFFFF', soft: 'rgba(255,255,255,.9)', big: '#FFFFFF', tile: ['#8611A2', '#4E0A63', '#FFFFFF'], chip: 'rgba(122,30,0,.28)', foot: '#FFF6E6', footInk: '#7A2800' },
    { id: 'krem', name: tx('Krem', 'Cream'), bg: ['#FFF8EA', '#F5D9AC'], ink: '#4E0A63', soft: 'rgba(43,23,72,.75)', big: '#FB5801', tile: ['#FF7E36', '#B33C00', '#FFFFFF'], chip: 'rgba(255,255,255,.75)', foot: '#8611A2', footInk: '#FFFFFF' }
  ];
  const font = (c, px, w) => { c.font = (w || 800) + ' ' + px + 'px Grandstander, sans-serif'; };
  function text(c, s, x, y, px, color, max, w) {
    let n = px; font(c, n, w);
    while (max && n > 24 && c.measureText(s).width > max) { n -= 4; font(c, n, w); }
    c.fillStyle = color; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s, x, y);
  }
  function box(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function tile(c, ch, x, y, s, st, rot) {
    c.save(); c.translate(x, y); c.rotate(rot || 0);
    c.fillStyle = st.tile[1]; box(c, -s / 2, -s / 2 + s * .09, s, s, s * .22); c.fill();
    c.fillStyle = st.tile[0]; box(c, -s / 2, -s / 2, s, s, s * .22); c.fill();
    text(c, ch, 0, s * .05, s * .62, st.tile[2]);
    c.restore();
  }
  // Harf taşları yan yana; sayıdaki nokta taş olmaz, taşların arasında küçük bir nokta olarak durur
  function row(c, word, y, max, st, tilt, big) {
    const a = [...word], wide = (ch) => (ch === '.' || ch === ',' ? .34 : ch === ' ' ? .5 : 1.12);
    const n = a.reduce((t, ch) => t + wide(ch), 0), s = Math.min(big || 170, max / n);
    let x = W / 2 - s * n / 2;
    a.forEach((ch, i) => {
      const w = wide(ch) * s;
      if (ch === '.' || ch === ',') { c.fillStyle = st.big; c.beginPath(); c.arc(x + w / 2, y + s * .42, s * .09, 0, 7); c.fill(); }
      else if (ch !== ' ') tile(c, ch, x + w / 2, y, s, st, tilt ? (i % 2 ? .06 : -.06) : 0);
      x += w;
    });
  }
  function backdrop(c, st, kind) {
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, st.bg[0]); g.addColorStop(1, st.bg[1]); c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.save(); c.globalAlpha = .12;
    if (st.id === 'gece') { c.strokeStyle = '#fff'; c.lineWidth = 6; [230, 400, 580, 770].forEach((r) => { c.beginPath(); c.arc(W / 2, 640, r, 0, 7); c.stroke(); }); }
    else if (st.id === 'ates') { c.fillStyle = '#fff'; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; c.beginPath(); c.moveTo(W / 2, 640); c.arc(W / 2, 640, 1300, a, a + Math.PI / 12); c.fill(); } }
    else { c.globalAlpha = 1; const pale = { tile: ['#FCE6C4', '#EBCB9B', '#EDC48C'] }; [['H', 90, 270], ['F', 990, 260], ['Z', 90, 1075], [tx('Ü', 'W'), 990, 1070]].slice(0, kind === 'daily' ? 2 : 4).forEach(([ch, x, y], i) => tile(c, ch, x, y, 96, pale, i % 2 ? .3 : -.3)); }
    c.restore();
  }
  function draw(cv, st, kind, d) {
    cv.width = W; cv.height = H;
    const c = cv.getContext('2d');
    backdrop(c, st, kind);
    row(c, tx('HARFÜZYON', 'LETTER FUSION'), 150, 860, st, true);
    if (kind === 'record') {
      text(c, tx('Rekorum', 'My record'), W / 2, 400, 84, st.ink);
      if (st.id === 'krem') row(c, num(d.score), 630, 960, st, false, 210); else text(c, num(d.score), W / 2, 640, 270, st.big, 940, 900);
      text(c, tx('puan', 'points'), W / 2, d.rare ? 818 : 835, 76, st.ink);
      if (d.rare) text(c, tx('En nadir kelimem:', 'My rarest word:') + ' ' + d.rare, W / 2, 924, 60, st.ink, 900);
      text(c, tx('Geçebilir misin?', 'Can you beat it?'), W / 2, d.rare ? 1030 : 980, d.rare ? 64 : 72, st.soft, 900);
    } else if (kind === 'duel') {
      text(c, tx('Bunu geç!', 'Beat this!'), W / 2, 400, 120, st.ink, 940, 900);
      if (st.id === 'krem') row(c, num(d.score), 640, 960, st, false, 210); else text(c, num(d.score), W / 2, 650, 270, st.big, 940, 900);
      text(c, tx('puan', 'points'), W / 2, 830, 76, st.ink);
      text(c, tx('Aynı 5 kelime, istediğin zaman', 'Same 5 words, any time'), W / 2, 985, 58, st.soft, 900);
    } else if (kind === 'invite') {
      text(c, tx('Davetlisin!', 'You’re invited!'), W / 2, 390, 100, st.ink, 940);
      text(c, tx('Davet kodu', 'Invite code'), W / 2, 520, 56, st.soft);
      row(c, d.code, 690, 960, st);
      text(c, tx('İlk oyununu bitir', 'Finish your first game'), W / 2, 880, 58, st.ink, 900);
      text(c, tx('ikimize de 150 coin', 'and we both get 150 coins'), W / 2, 965, 58, st.ink, 900);
    } else if (kind === 'room') {
      text(c, tx('Harf Odası’na gel!', 'Join my Letter Room!'), W / 2, 390, 92, st.ink, 940);
      text(c, tx('Oda kodu', 'Room code'), W / 2, 520, 56, st.soft);
      row(c, d.code, 690, 960, st);
      text(c, tx(d.rounds + ' tur · en çok ' + d.max + ' kişi', d.rounds + ' rounds · up to ' + d.max + ' players'), W / 2, 880, 58, st.ink, 900);
      text(c, tx('Aynı kelimeler, aynı anda', 'Same words, same time'), W / 2, 985, 56, st.soft, 900);
    } else {
      const [y, m, day] = d.key.split('-').map(Number);
      text(c, tx('Günün Akrostişi', 'Daily Acrostic'), W / 2, 330, 84, st.ink, 900);
      text(c, new Date(y, m - 1, day).toLocaleDateString(((root.Dil && root.Dil.loc) || 'tr-TR'), { day: 'numeric', month: 'long' }), W / 2, 415, 50, st.soft);
      text(c, num(d.score), W / 2, 590, 230, st.big, 900, 900);
      text(c, d.rank, W / 2, 755, 76, st.ink, 900);
      const f = facts(d), bw = 280, gap = 20, x0 = W / 2 - (f.length * (bw + gap) - gap) / 2;
      f.forEach(([v, l], k) => {
        const x = x0 + k * (bw + gap);
        c.fillStyle = st.chip; box(c, x, 855, bw, 190, 34); c.fill();
        text(c, v, x + bw / 2, 930, 78, st.ink, bw - 30, 900); text(c, l, x + bw / 2, 1003, 38, st.soft, bw - 24);
      });
    }
    c.fillStyle = st.foot; box(c, 110, 1140, 860, 130, 65); c.fill();
    text(c, tx('Harfüzyon’u indir, sen de oyna', root.WEB ? 'Play Letter Fusion too' : 'Get Letter Fusion and play too'), W / 2, 1209, 52, st.footInk, 780);
  }
  const blobOf = (cv) => new Promise((ok) => cv.toBlob((b) => ok(b), 'image/png'));
  const b64 = (b) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(b); });
  async function copy(s) {
    try { await navigator.clipboard.writeText(s); return true; } catch (e) { /* eski WebView */ }
    const t = D.createElement('textarea'); t.value = s; t.style.cssText = 'position:fixed;opacity:0'; D.body.appendChild(t); t.select();
    let ok = false; try { ok = D.execCommand('copy'); } catch (e) { /* yok */ }
    t.remove(); return ok;
  }
  /** Kart + yazı. iPhone: sistemin paylaşım menüsü. Android WebView'de navigator.share yok: Capacitor Share. Hiçbiri yoksa yazı kopyalanır. */
  async function send(file, txt) {
    const quit = (e) => /abort|cancel/i.test((e && (e.name + ' ' + e.message)) || '');
    if (navigator.share) {
      const full = { files: [file], text: txt };
      try { await navigator.share(file && navigator.canShare && navigator.canShare({ files: [file] }) ? full : { text: txt }); return 'ok'; } catch (e) { if (quit(e)) return 'quit'; }
    }
    const P = root.Capacitor && root.Capacitor.isNativePlatform && root.Capacitor.isNativePlatform() ? root.Capacitor.Plugins || {} : {};
    if (P.Share) {
      let files;
      try { if (P.Filesystem) files = [(await P.Filesystem.writeFile({ path: 'harfuzyon-kart.png', data: await b64(file), directory: 'CACHE' })).uri]; } catch (e) { files = undefined; }
      try { await P.Share.share(files ? { text: txt, files } : { text: txt }); return 'ok'; } catch (e) { if (quit(e)) return 'quit'; }
    }
    return (await copy(txt)) ? 'copied' : 'fail';
  }

  const KEY = 'harfuzyon.kart';
  async function openShare(kind, d) {
    const G = root.Game, V = root.V2;
    const txt = TEXT[kind](d);
    let cur = STYLES.findIndex((s) => s.id === G.store.get(KEY, 'gece')); if (cur < 0) cur = 0;
    const title = { record: tx('Rekorunu paylaş', 'Share your record'), room: tx('Odana davet et', 'Invite to your room'), daily: tx('Sonucunu paylaş', 'Share your result'), duel: tx('Meydan oku', 'Send your challenge'), invite: tx('Arkadaşını davet et', 'Invite a friend') }[kind];
    try { await Promise.all([D.fonts.load('800 80px Grandstander', 'Aa'), D.fonts.load('800 80px Grandstander', 'ğşİ')]); } catch (e) { /* sistem yazısıyla çizilir */ }
    V.sheet('<h3>' + title + '</h3><div class="shcards" role="group" aria-label="' + tx('Kart seç', 'Choose a card') + '">' +
      STYLES.map((s, i) => '<button type="button" data-st="' + i + '" aria-label="' + s.name + tx(' kart', ' card') + '" aria-pressed="' + (i === cur) + '"><canvas></canvas></button>').join('') + '</div>' +
      '<div class="shbtns"><button class="primary" type="button" data-send disabled>' + tx('Paylaş', 'Share') + '</button><button class="secondary" type="button" data-copy>' + (kind === 'room' || kind === 'invite' ? tx('Davet bağlantısını kopyala', 'Copy invite link') : tx('Yazıyı ve bağlantıyı kopyala', 'Copy text and link')) + '</button></div>', (w, done) => {
      const files = [], go = w.querySelector('[data-send]');
      // Dosyalar önceden hazırlanır: iPhone paylaşım menüsünü ancak dokunuşun hemen ardından açar
      [...w.querySelectorAll('canvas')].forEach((cv, i) => { draw(cv, STYLES[i], kind, d); blobOf(cv).then((b) => { files[i] = b && new File([b], 'harfuzyon.png', { type: 'image/png' }); go.disabled = !files[cur]; }); });
      w.addEventListener('click', async (e) => {
        const s = e.target.closest('[data-st]');
        if (s) { cur = +s.dataset.st; G.store.set(KEY, STYLES[cur].id); w.querySelectorAll('[data-st]').forEach((x, i) => x.setAttribute('aria-pressed', String(i === cur))); go.disabled = !files[cur]; return; }
        if (e.target.closest('[data-copy]')) { G.toast((await copy(txt)) ? tx('Kopyalandı.', 'Copied.') : tx('Kopyalanamadı.', 'Could not copy.')); return; }
        if (!e.target.closest('[data-send]') || go.disabled) return;
        go.disabled = true;
        const r = await send(files[cur], txt);
        go.disabled = false;
        if (r === 'copied') G.toast(tx('Yazı kopyalandı, istediğin yere yapıştır.', 'Text copied. Paste it anywhere you like.'));
        else if (r === 'fail') G.toast(tx('Paylaşım açılamadı.', 'Could not open sharing.'));
        if (r === 'ok' || r === 'copied') { G.ev('share', { k: kind, s: STYLES[cur].id }); done(); }
      });
    });
  }
  root.Paylas = Object.assign(pure, { record: (score, rare) => openShare('record', { score, rare: rare || '' }), daily: (d) => openShare('daily', d), room: (r) => openShare('room', r), duel: (d) => openShare('duel', d), invite: (code) => openShare('invite', { code }) });
})(typeof window !== 'undefined' ? window : globalThis);
