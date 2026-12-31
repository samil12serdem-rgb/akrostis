/* Harfüzyon 2.0.2 — sağlam kayıt.
 * Oyunun kaydettiği her şey localStorage'a yazılır. Telefonda localStorage bazen yazamıyor ya da kaybolabiliyor
 * (22 Ara 2026: tanıtım ve bildirim penceresi tekrar geliyor, oda hakkı düşmüyor, hesap çıkıyordu). Bu yüzden:
 *   1) Yazma başarısız olursa değer bellekte tutulur: uygulama açıkken her şey doğru çalışır.
 *   2) Önemli anahtarlar (KEEP) telefonun kendi ayar deposuna da yazılır (@capacitor/preferences: iOS UserDefaults, Android SharedPreferences).
 *   3) Açılışta telefondaki kopya daha yeniyse geri yüklenir ve sayfa bir kez tazelenir.
 * Hangisinin yeni olduğunu sayaç (N) söyler: önemli bir anahtar her değiştiğinde ikisinde de artar.
 * Bütün betiklerden önce yüklenir. Web'de yalnız 1. madde çalışır.
 */
(function (root) {
  'use strict';
  const N = 'harfuzyon.depo.n';
  const PRE = 'hz.';
  const CARRY = 'hzdepo:';           // localStorage hiç yazamıyorsa değerler tazelemeden window.name ile geçer
  const KEEP = [
    'harfiyen.session', 'harfiyen.sound', 'akrostis.profile', 'akrostis.best',
    'harfuzyon.consent', 'harfuzyon.consent.words', 'harfuzyon.consent.asked', 'harfuzyon.telemetry', 'harfuzyon.device', 'harfuzyon.push.on', 'harfuzyon.push.asked', 'harfuzyon.review.asked',
    'harfuzyon.ads.room', 'harfuzyon.ads.endless', 'harfuzyon.ads.hint', 'harfuzyon.ann.seen', 'harfuzyon.sync.owner', 'harfuzyon.sync.base', 'harfuzyon.sync.rev',
    'harfiyen.pending', 'harfuzyon.plus', 'harfuzyon.plus.sent', 'harfuzyon.promo', 'harfuzyon.theme', 'harfuzyon.theme.asked', 'harfuzyon.hours', 'harfuzyon.save',
    'harfuzyon.lang', 'harfuzyon.lang.panel', 'harfuzyon.save.en'
  ];
  const keep = new Set(KEEP);

  /** ls: localStorage (null olabilir) · prefs: { get, set, remove } Promise'li telefon deposu (null olabilir) */
  function create(ls, prefs, onError) {
    const mem = new Map();           // yalnız localStorage'a yazılamayanlar (null: silindi)
    const read = (k) => { if (mem.has(k)) return mem.get(k); try { return ls ? ls.getItem(k) : null; } catch (e) { return null; } };
    const write = (k, v) => {
      try {
        if (!ls) throw new Error('localStorage yok');
        if (v == null) ls.removeItem(k); else ls.setItem(k, v);
        mem.delete(k);
        return true;
      } catch (e) {
        mem.set(k, v == null ? null : v);
        if (onError) onError('kayıt: ' + k + ' ' + String((e && (e.name || e.message)) || e).slice(0, 60));
        return false;
      }
    };
    let n = +read(N) || 0;
    // telefona yazma sırası: önce değerler, en son sayaç (yarıda kalırsa eski sayaç kalır, sonraki açılışta tamamlanır)
    const dirty = new Set();
    let busy = null;
    function flush() {
      if (!prefs || busy) return busy || Promise.resolve();
      busy = (async () => {
        while (dirty.size) {
          const keys = [...dirty]; dirty.clear();
          const upto = n;
          for (const k of keys) { const v = read(k); if (v == null) await prefs.remove(PRE + k); else await prefs.set(PRE + k, v); }
          await prefs.set(N, String(upto));
        }
      })().catch((e) => { if (onError) onError('telefon kaydı: ' + String((e && e.message) || e).slice(0, 80)); }).finally(() => { busy = null; });
      return busy;
    }
    function changed(k) {
      if (!keep.has(k)) return;
      write(N, String(++n));
      dirty.add(k);
      if (ready) flush();
    }
    let ready = !prefs;              // geri yükleme kontrolü bitmeden telefondaki kopyanın üstüne yazılmaz
    const api = {
      getItem: read,
      setItem(k, v) { v = String(v); const old = keep.has(k) ? read(k) : null; write(k, v); if (old !== v) changed(k); },
      removeItem(k) { const had = read(k) != null; write(k, null); if (had) changed(k); },
      /** window.name ile gelen değerler */
      seed(o) { for (const k in o) write(k, o[k]); n = +read(N) || 0; },
      /** Açılış: telefondaki kopya daha yeniyse {anahtar: değer} döner (çağıran sayfayı tazeler), değilse null. */
      async restore() {
        if (!prefs) return null;
        const start = n0;
        let pn = 0;
        try { pn = +(await prefs.get(N)) || 0; } catch (e) { ready = true; return null; }
        if (pn > start) {
          const out = {};
          for (const k of KEEP) out[k] = await prefs.get(PRE + k);
          out[N] = String(Math.max(pn, n) + 1);
          return out;
        }
        ready = true;
        if (pn < n) { KEEP.forEach((k) => dirty.add(k)); await flush(); }
        return null;
      },
      /** geri yükleme uygulanmadıysa normal akışa dön */
      go() { ready = true; KEEP.forEach((k) => dirty.add(k)); return flush(); },
      flush, get broken() { return mem.size > 0; }
    };
    if (!n && KEEP.some((k) => read(k) != null)) { n = 1; write(N, '1'); } // eski sürümden gelen: ilk açılışta hepsi kopyalanır
    const n0 = n;
    return api;
  }

  if (typeof module !== 'undefined' && module.exports) { module.exports = { create, KEEP, N, PRE }; return; }

  let ls = null; try { ls = root.localStorage; } catch (e) { /* kapalı */ }
  const CAP = root.Capacitor;
  const P = CAP && CAP.isNativePlatform && CAP.isNativePlatform() && CAP.Plugins ? CAP.Plugins.Preferences : null;
  const prefs = P ? {
    get: async (key) => { const r = await P.get({ key }); return r && r.value != null ? r.value : null; },
    set: (key, value) => P.set({ key, value }),
    remove: (key) => P.remove({ key })
  } : null;
  // Hatalar services.js'e kadar birikir, oradan panele gider
  const errors = [];
  const seen = new Set();
  const report = (m) => { if (seen.has(m) || seen.size > 5) return; seen.add(m); if (root.Depo && root.Depo.onError) root.Depo.onError(m); else errors.push(m); };

  let carried = null;
  try { if (String(root.name || '').indexOf(CARRY) === 0) { carried = JSON.parse(root.name.slice(CARRY.length)); root.name = ''; } } catch (e) { carried = null; }
  // taşınan değerler Depo kurulmadan yazılmalı: sayaç doğru okunsun
  const D = create(ls, prefs, report);
  root.Depo = D; D.errors = errors; D.onError = null;
  if (carried) { D.seed(carried); report('kayıt geri yüklendi'); if (prefs) D.go(); return; }
  if (!prefs) return;
  D.restore().then((o) => {
    if (!o) return;
    // oyun başladıysa bozma (olağan dışı yavaş açılış): bir sonraki açılışta geri yüklenir
    if (root.Game && root.Game.playing && root.Game.playing()) return;
    root.name = CARRY + JSON.stringify(o);
    root.location.reload();
  }).catch((e) => { report('geri yükleme: ' + String((e && e.message) || e).slice(0, 80)); D.go(); });
})(typeof window !== 'undefined' ? window : globalThis);
