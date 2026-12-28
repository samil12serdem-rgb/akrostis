/* Harfüzyon 2.0 — kullanım verisi (DOM yok). Tarayıcıda window.Events, Node'da globalThis.Events.
 * Her kelime denemesi, oyun başı/sonu, sözlük önerisi ve oda sonucu bir olay olarak kaydedilir.
 * Test sürümünde olaylar yalnız bu cihazda tutulur (admin.html buradan okur). Sunucuya gönderme
 * supabase/v2.sql çalıştırılıp Osman onaylayınca açılacak (flush, Online katmanı üzerinden).
 * Kişisel veri yok: ad, e-posta, konum tutulmaz; yalnız oyun içi veri ve rastgele cihaz kimliği.
 */
(function (root) {
  'use strict';
  const KEY = 'harfuzyon.events';
  const DEV = 'harfuzyon.device';
  const MAX = 5000; // cihazda tutulan en fazla olay (eskiler atılır)

  function create(storage, opts) {
    const o = opts || {};
    const get = (k, d) => { try { const v = storage && storage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
    const set = (k, v) => { try { if (storage) storage.setItem(k, JSON.stringify(v)); } catch (e) { /* depolama dolu: sessiz */ } };
    let device = get(DEV, null);
    if (!device) {
      device = 'd-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      set(DEV, device);
    }
    let buf = get(KEY, []);
    if (!Array.isArray(buf)) buf = [];
    let dirty = false, timer = 0;
    const persist = () => { dirty = false; clearTimeout(timer); timer = 0; set(KEY, buf.slice(-MAX)); };
    const enabled = () => get('harfuzyon.telemetry', false) === true; // 2.0: yalnız girişte onay veren oyuncudan

    return {
      device,
      get enabled() { return enabled(); },
      setEnabled(v) { set('harfuzyon.telemetry', !!v); },
      /** type: 'word' | 'game_start' | 'game_end' | 'suggest' | 'room_end' | 'open' */
      log(type, data) {
        if (!enabled()) return;
        buf.push(Object.assign({ type, t: Date.now(), dev: device, v: o.version || '' }, data || {}));
        if (buf.length > MAX * 1.2) buf = buf.slice(-MAX);
        if (!dirty) { dirty = true; timer = setTimeout(persist, 800); }
      },
      flush: persist,
      all() { if (dirty) persist(); return buf.slice(); },
      clear() { buf = []; persist(); }
    };
  }

  /** Admin paneli özetleri: olay listesinden sayımlar (sunucudaki SQL görünümlerinin aynısı) */
  function summarize(list, now) {
    const t0 = now || Date.now(), day = 864e5;
    const words = new Map(), rejected = new Map(), suggest = new Map(), players = new Map();
    let games = 0, gamesToday = 0, rounds = 0, ends = { time: 0, lives: 0, daily: 0, room: 0, quit: 0 };
    const activeDays = new Map(); // gün → Set(cihaz)
    for (const e of list) {
      const d0 = new Date(e.t), dk = d0.getFullYear() + '-' + String(d0.getMonth() + 1).padStart(2, '0') + '-' + String(d0.getDate()).padStart(2, '0');
      if (!activeDays.has(dk)) activeDays.set(dk, new Set());
      activeDays.get(dk).add(e.dev);
      if (e.type === 'word') {
        if (e.ok) {
          const w = words.get(e.w) || { w: e.w, n: 0, users: new Set(), tier: e.r, pts: 0 };
          w.n++; w.users.add(e.uid || e.dev); w.pts += e.p || 0; words.set(e.w, w);
        } else if (e.why === 'unknown' || e.why === 'typo' || e.why === 'inflected') {
          const w = rejected.get(e.w) || { w: e.w, n: 0, users: new Set(), why: e.why };
          w.n++; w.users.add(e.uid || e.dev); rejected.set(e.w, w);
        }
      } else if (e.type === 'suggest') {
        const w = suggest.get(e.w) || { w: e.w, n: 0, users: new Set() };
        w.n++; w.users.add(e.uid || e.dev); suggest.set(e.w, w);
      } else if (e.type === 'game_end') {
        games++; if (t0 - e.t < day) gamesToday++;
        rounds += e.round || 0;
        if (e.why in ends) ends[e.why]++;
        const p = players.get(e.uid || e.dev) || { id: e.uid || e.dev, games: 0, best: 0, total: 0 };
        p.games++; p.best = Math.max(p.best, e.score || 0); p.total += e.score || 0; players.set(p.id, p);
      }
    }
    const byUsers = (a, b) => b.users.size - a.users.size || b.n - a.n;
    const fin = (m) => [...m.values()].map((x) => Object.assign({}, x, { users: x.users.size }));
    const days = [...activeDays.keys()].sort();
    return {
      games, gamesToday, avgRound: games ? rounds / games : 0, ends,
      dau: days.slice(-14).map((d) => ({ day: d, users: activeDays.get(d).size })),
      topWords: fin(words).sort((a, b) => b.users - a.users || b.n - a.n),
      rareButCommon: fin(words).filter((w) => w.tier >= 5).sort((a, b) => b.users - a.users || b.n - a.n),
      rejected: [...rejected.values()].sort(byUsers).map((x) => Object.assign({}, x, { users: x.users.size })),
      suggestions: [...suggest.values()].sort(byUsers).map((x) => Object.assign({}, x, { users: x.users.size })),
      players: [...players.values()].sort((a, b) => b.best - a.best)
    };
  }

  root.Events = { create, summarize };
})(typeof window !== 'undefined' ? window : globalThis);
