/*
 * Harfüzyon 2.0.3 · Tema (arka plan + harf taşı)
 * Oyuncu iki rengi serbestçe seçer; seçim yalnız telefonda durur. Diğer tonlar seçilen renkten hesaplanır.
 * Erken yüklenir (js/depo.js'ten hemen sonra): ekran ilk boyanırken doğru renkle gelsin.
 * İlk oyundan sonraki ilk "Başla" / "Günün Akrostişi" dokunuşunda bir kez sorulur, geçilebilir
 * (2.0.4: yeni oyuncu önce oyunu görsün; ilk oyundan önce sorulmaz).
 */
(function (root) {
  'use strict';
  const tx = (typeof window !== 'undefined' && window.tx) || Object.assign((tr) => tr, { n: (n, w) => n + ' ' + w });   // js/dil.js
  const KEY = 'harfuzyon.theme', ASKED = 'harfuzyon.theme.asked';
  const DEF = { bg: [280, 0.63, 0.45], tile: [37, 0.74, 0.87] };   // seçicinin başlangıç noktası (klasik renkler)
  const NIGHT = '#1D0D38';

  // ---------- renk hesabı (DOM yok, test edilebilir) ----------
  function rgb(h, s, l) {
    const a = s * Math.min(l, 1 - l), f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
    return [f(0), f(8), f(4)];
  }
  const hex = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const CREAM = [255, 244, 226], INK = [43, 23, 72];
  const ok = (c) => Array.isArray(c) && c.length === 3 && c.every((n) => typeof n === 'number' && isFinite(n));
  /** Bozuk ya da eski kayıt klasik sayılır */
  const clean = (v) => ({ bg: v && ok(v.bg) ? v.bg : null, tile: v && ok(v.tile) ? v.tile : null });

  /** Arka plandaki yazılar krem: seçilen renk, krem yazının okunacağı en açık tona göre koyulaştırılır */
  function bgTone([h, s, l]) {
    s *= 1 - 0.45 * Math.max(0, 2 * l - 1);          // beyaza yakın seçim → daha soluk ton
    let lo = 0, hi = 1;
    for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (lum(rgb(h, s, m)) > 0.13) hi = m; else lo = m; }
    return [h, s, lo * Math.pow(l, 0.6)];
  }
  /** Seçim → CSS değişkenleri */
  function vars(v) {
    const out = {};
    if (v.bg) {
      const [h, s, l] = bgTone(v.bg), c = (k, sat = 1) => hex(rgb(h, s * sat, l * k)), hs = (L, sat = 1) => hex(rgb(h, s * sat, L));
      out['--night'] = c(0.42); out['--bar-a'] = c(0.72);
      out['--grad'] = 'radial-gradient(120% 80% at 50% 38%, ' + c(1) + ' 0%, ' + c(0.78) + ' 34%, ' + c(0.58) + ' 66%, ' + c(0.42) + ' 100%)';
      out['--ring'] = 'rgba(' + rgb(h, s, 0.72).join(', ') + ', .08)';
      out['--lock'] = hs(0.68, 0.4);
      out['--fl-a'] = hs(0.66, 0.9); out['--fl-b'] = hs(0.5, 0.9); out['--fl-e'] = hs(0.3, 0.9);
    }
    if (v.tile) {
      const [h, s, l] = v.tile, b = rgb(h, s, l);
      out['--tile-a'] = hex(rgb(h, s, l + (1 - l) * 0.35)); out['--tile-b'] = hex(b); out['--tile-e'] = hex(rgb(h, s * 0.8, l * 0.62));
      out['--tile-t'] = hex(contrast(b, INK) >= contrast(b, CREAM) ? INK : CREAM);
    }
    return out;
  }

  const pure = { DEF, rgb, hex, contrast, clean, bgTone, vars, CREAM, INK };
  if (typeof module !== 'undefined' && module.exports) { module.exports = pure; return; }

  const D = root.document, H = D.documentElement;
  const NAMES = Object.keys(vars(DEF));
  function apply(v) {
    const o = vars(v);
    for (const n of NAMES) if (o[n]) H.style.setProperty(n, o[n]); else H.style.removeProperty(n);
    H.toggleAttribute('data-bg', !!v.bg); H.toggleAttribute('data-tile', !!v.tile);
    const m = D.querySelector('meta[name="theme-color"]'); if (m) m.content = o['--night'] || NIGHT;
  }
  const saved = () => { try { return clean(JSON.parse(root.localStorage.getItem(KEY))); } catch (e) { return clean(null); } };
  apply(saved());

  D.addEventListener('DOMContentLoaded', () => {
    const G = root.Game, V = root.V2;
    if (!G || !V || !G.M) return;
    const { M, C, store } = G;
    const $ = (id) => D.getElementById(id);

    /** then: ilk oyunda, seçimden sonra başlatılacak iş (yoksa Profil'den açılmıştır) */
    function open(then) {
      const el = V.layer('temaLayer', tx('Tema', 'Theme'));
      let v = clean(store.get(KEY, null)), part = 'bg', raf = 0;
      store.set(ASKED, true);
      V.open(el, '<div class="thead"><h2>' + (then ? tx('Temanı seç', 'Choose your theme') : tx('Tema', 'Theme')) + '</h2>' + (then ? '<button type="button" data-skip>' + tx('Geç ›', 'Skip ›') + '</button>' : '') + '</div>' +
        '<div class="tprev" aria-hidden="true">' + [...tx('HARF', 'WORD')].map((c, i) => (i === 2 ? '<i class="on">' : '<i>') + c + '</i>').join('') + '</div>' +
        '<div class="tseg" role="group" aria-label="' + tx('Neyin rengi', 'Color of what') + '"><button type="button" data-p="bg">' + tx('Arka plan', 'Background') + '</button><button type="button" data-p="tile">' + tx('Harf taşları', 'Letter tiles') + '</button></div>' +
        '<div class="plane noswipe" id="plane" role="slider" tabindex="0" aria-label="' + tx('Renk. Sağ ve sol ok rengi, yukarı ve aşağı ok açıklığı değiştirir', 'Color. Left and right arrows change the hue, up and down arrows change the lightness') + '"><i></i></div>' +
        '<label class="satrow"><span>' + tx('Canlılık', 'Vividness') + '</span><input type="range" id="sat" min="0" max="100" aria-label="' + tx('Canlılık', 'Vividness') + '"></label>' +
        '<button class="primary center" type="button" data-save>' + (then ? tx('Kaydet ve oyna', 'Save and play') : tx('Kaydet', 'Save')) + '</button>' +
        '<div class="trow"><button class="linkbtn" type="button" data-def>' + tx('Klasik renklere dön', 'Back to classic colors') + '</button>' + '</div>' +
        (then ? '<p class="fine">' + tx('Sonra Profil → Tema\'dan değiştirebilirsin.', 'You can change it later in Profile → Theme.') + '</p>' : ''));
      const plane = el.querySelector('#plane'), dot = plane.firstChild, sat = el.querySelector('#sat');
      const cur = () => v[part] || DEF[part];
      function paint() {
        const [h, s, l] = cur(), S = Math.round(s * 100);
        plane.style.setProperty('--hues', [0, 60, 120, 180, 240, 300, 360].map((x) => 'hsl(' + x + ',' + S + '%,50%)').join(','));
        dot.style.left = h / 3.6 + '%'; dot.style.top = (1 - l) * 100 + '%'; dot.style.background = hex(rgb(h, s, l));
        sat.value = S; sat.style.setProperty('--sat', 'hsl(' + h + ',0%,50%),hsl(' + h + ',100%,50%)');
        plane.setAttribute('aria-valuenow', Math.round(h)); plane.setAttribute('aria-valuemin', 0); plane.setAttribute('aria-valuemax', 360);
        plane.setAttribute('aria-valuetext', tx('renk ' + Math.round(h) + ', açıklık yüzde ' + Math.round(l * 100), 'hue ' + Math.round(h) + ', lightness ' + Math.round(l * 100) + ' percent'));
        el.querySelectorAll('[data-p]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.p === part));
        apply(v);
      }
      const later = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (el.classList.contains('open')) paint(); }); };
      const lim = (x, a, b) => Math.max(a, Math.min(b, x));
      const set = (h, s, l) => { v = Object.assign({}, v, { [part]: [lim(h, 0, 360), lim(s, 0, 1), lim(l, 0, 1)] }); later(); };
      const at = (e) => { const r = plane.getBoundingClientRect(); set((e.clientX - r.left) / r.width * 360, cur()[1], 1 - (e.clientY - r.top) / r.height); };
      let down = false;
      plane.addEventListener('pointerdown', (e) => { down = true; try { plane.setPointerCapture(e.pointerId); } catch (x) { /* yok say */ } at(e); });
      plane.addEventListener('pointermove', (e) => { if (down) at(e); });
      for (const n of ['pointerup', 'pointercancel']) plane.addEventListener(n, () => { down = false; });
      plane.addEventListener('keydown', (e) => {
        const k = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, 0.03], ArrowDown: [0, -0.03] }[e.key]; if (!k) return;
        e.preventDefault(); const [h, s, l] = cur(); set(h + k[0], s, l + k[1]);
      });
      sat.addEventListener('input', () => { const [h, , l] = cur(); set(h, sat.value / 100, l); });
      el.onclose = () => { cancelAnimationFrame(raf); el.onclick = null; apply(saved()); };   // kaydetmeden çıkıldıysa eski renkler
      el.onclick = (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.p) { part = b.dataset.p; paint(); }
        else if ('def' in b.dataset) { v = clean(null); paint(); }
        else if ('save' in b.dataset || 'skip' in b.dataset) {
          if ('save' in b.dataset) store.set(KEY, v);
          V.close(el);
          if (then) then(); else G.toast(tx('Teman kaydedildi.', 'Theme saved.'));
        }
      };
      paint();
    }

    // İlk oyundan sonra bir kez sor (güncelleyen ve yeni indiren herkese)
    D.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('#startBtn, #dailyBtn');
      if (!b || b.disabled || store.get(ASKED, false) || !(M.profile.games > 0)) return;
      if (b.id === 'dailyBtn' && M.dailyStatus(C.dayKey()).played) return;
      e.preventDefault(); e.stopPropagation();
      open(() => b.click());
    }, true);
    const btn = $('temaBtn');
    if (btn) btn.addEventListener('click', () => open());
    root.Tema = Object.assign({ open }, pure);
  });
})(typeof window !== 'undefined' ? window : globalThis);
