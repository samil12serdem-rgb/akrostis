/*
 * Harfüzyon 2.0.3 · Güncelleme penceresi
 * Mağazadaki son sürüm panelden yazılır (app_config.update = {"ios":"2.0.4","android":"2.0.4","notes":["…"]}).
 * Telefondaki sürüm daha eskiyse uygulama açılınca pencere çıkar: günde bir kez, "Sonra" denebilir.
 * Pencere bu dosyayla geldiği için 2.0.2 ve öncesinde görünmez.
 */
(function (root) {
  'use strict';
  const nums = (v) => (/^\d+(\.\d+){1,3}$/.test(String(v || '')) ? String(v).split('.').map(Number) : null);
  /** a sürümü b'den yeni mi? Bozuk değer: hayır (yanlışlıkla pencere çıkmasın) */
  function newer(a, b) {
    const x = nums(a), y = nums(b);
    if (!x || !y) return false;
    for (let i = 0; i < 4; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0; }
    return false;
  }
  /** Panel ayarı → gösterilecek bilgi; güncelleme yoksa null */
  function pick(cfg, platform, current) {
    const v = cfg && cfg[platform];
    if (!newer(v, current)) return null;
    return { version: String(v), notes: (Array.isArray(cfg.notes) ? cfg.notes : []).map((n) => String(n).trim().slice(0, 60)).filter(Boolean).slice(0, 4) };
  }
  const pure = { newer, pick };
  if (typeof module !== 'undefined' && module.exports) { module.exports = pure; return; }

  const G = root.Game, V = root.V2, S = root.Services, D = root.document, cfg = root.HARFIYEN_CONFIG || {}, Cap = root.Capacitor;
  if (!G || !V || !S) return;
  const KEY = 'harfuzyon.update.day';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function show(u, platform) {
    const url = (cfg.stores || {})[platform]; if (!url) return;
    V.sheet('<div class="upd"><div class="tiles" aria-hidden="true">' + [...'YENİ'].map((c) => '<i>' + c + '</i>').join('') + '</div>' +
      '<h3>Harfüzyon yenilendi!</h3><p class="muted">' + esc(u.version) + ' sürümü hazır' + (u.notes.length ? '. Seni bekleyenler:' : ': yeni özellikler ve düzeltmeler seni bekliyor.') + '</p>' +
      (u.notes.length ? '<ul>' + u.notes.map((n) => '<li>' + esc(n) + '</li>').join('') + '</ul>' : '') +
      '<a class="primary center" href="' + esc(url) + '" target="_blank" rel="noopener" data-close>Güncelle</a><button class="opt plain" type="button" data-close>Sonra</button></div>');
  }

  // 2.0.3: kullanıcı kararıyla kapalı (config.js → updatePopup)
  if (cfg.updatePopup && Cap && Cap.isNativePlatform && Cap.isNativePlatform()) {
    const platform = Cap.getPlatform(), App = Cap.Plugins && Cap.Plugins.App;
    let current = '', since = Date.now(), shown = false;
    if (App) App.getInfo().then((i) => { current = i.version; }).catch(() => {});
    // Test kipinde (mağaza paketi bu hâlde üretilemez) pencere örnek bilgiyle görünür
    const sample = (cfg.plus || {}).mode === 'test' ? { ios: '2.0.4', android: '2.0.4', notes: ['🎨 Kendi temanı seç', '🎯 Haftalık hedefler', '🏆 Rekorunu kartla paylaş', '🚪 Arkadaşını linkle odaya çağır'] } : null;
    const visible = (q) => [...D.querySelectorAll(q)].some((e) => e.getClientRects().length);
    // Yalnız uygulama yeni açıldığında ve ana ekran boştayken; oyunu, odayı ya da başka pencereyi bölmez
    const free = () => !D.hidden && !G.playing() && visible('#startScreen') && !visible('.sheetwrap, .modal, .v2layer.open');
    function tick() {
      if (!current || Date.now() - since > 30000 || !free()) return;
      const today = G.C.dayKey(), real = pick(S.live('update'), platform, current);
      if (real ? G.store.get(KEY, '') === today : !sample || shown) return;   // örnek: her açılışta bir kez
      const u = real || pick(sample, platform, current); if (!u) return;
      if (real) G.store.set(KEY, today); shown = true;
      show(u, platform);
    }
    setTimeout(() => setInterval(tick, 600), 2200);   // önce canlı ayarlar gelsin
    D.addEventListener('visibilitychange', () => { if (!D.hidden) since = Date.now(); });
  }
  root.Guncelle = Object.assign({ show }, pure);
})(typeof window !== 'undefined' ? window : globalThis);
