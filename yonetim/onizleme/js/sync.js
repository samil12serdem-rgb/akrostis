/* Harfüzyon 2.0 — hesapla ilerleme eşitleme (supabase/v2-esitleme.sql).
 * Giriş yapmış oyuncunun Defter'i, toplam puanı, rozetleri, rekorları, Günün Akrostişi serisi, Harf Odası geçmişi,
 * kâşif kelimeleri ve engellediği oyuncular hesaba yazılır; aynı hesapla giriş yapılan her telefonda aynısı görünür.
 *
 * Toplam puan (2.0.3): tek kaynak sunucudur. Puan = sunucudaki toplam + gönderilmeyi bekleyen oyunlar + misafirken kazanılan.
 * Telefondaki sayı hiçbir zaman sunucudakine eklenmez; bu yüzden eşitleme kaç kez çalışırsa çalışsın puan katlanamaz.
 * Misafir puanı `guest` içinde telefon kimliğiyle durur ({kimlik: {xp, games}}); birleştirirken büyüğü alınır, toplanmaz.
 * 2.0.2 ve öncesinden kalan "sunucuda oyunu olmayan" puan `guest.eski` olur; bir kez hesaplanır, sonra hep sunucudaki geçerlidir.
 *
 * Diğer sayaçlar (rozet, kelime kullanımı, ipucu/pas, coin) üç yönlüdür: taban (bu cihazın son eşitlediği hâl), yerel, sunucu.
 * Sunucudakine yalnız tabandan sonra eklenen fark eklenir. Taban kayıpsa TOPLANMAZ, büyüğü alınır (2.0.2'de toplanıyor, katlanıyordu).
 * Sunucudaki kayıt elle onarıldıysa (`fix` büyükse) sayaçlar olduğu gibi sunucudan gelir: telefondaki şişmiş sayı geri dönmez.
 * Kümeler (Defter, geçmiş) birleşir, rekorlarda büyüğü kalır.
 *
 * Aynı cihazda başka hesapla giriş yapılırsa önceki hesabın ilerlemesi karışmaz: cihaz yeni hesabın ilerlemesine geçer.
 */
(function (root) {
  'use strict';

  const num = (x) => (typeof x === 'number' && isFinite(x) ? x : 0);
  const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
  const arr = (x) => (Array.isArray(x) ? x : []);
  // sayaç: sunucu + (yerel − taban)
  const add = (srv, loc, base) => num(srv) + Math.max(0, num(loc) - num(base));
  const sumGuest = (g, k, skip) => Object.entries(obj(g)).reduce((a, [id, x]) => a + (id === skip ? 0 : num(obj(x)[k])), 0);
  const EN_KEYS = ['xp', 'games', 'best', 'words', 'uses', 'found', 'goal', 'goals', 'guest', 'stats', 'daily'];   // js/meta.js BY_LANG
  const WALLET = ['hi', 'ho', 'pi', 'po'];   // ipucu/pas: kazanılan ve harcanan

  /** Tabandan yalnız sayaçların ve kümelerin izi tutulur (tam kopya değil: depolama yer kaplamasın). */
  function baseOf(d) {
    const p = obj(d && d.profile);
    return {
      games: num(p.games), wallet: Object.assign({}, obj(p.wallet)), boughtUse: Object.assign({}, obj(p.boughtUse)), coins: p.coins ? Object.assign({}, obj(p.coins)) : undefined, wt: num(obj(p.stats).wordsTyped), badges: Object.assign({}, obj(p.badges)),
      uses: Object.assign({}, obj(p.uses)), hidden: arr(p.hiddenPlayers).map((h) => h && h.id),
      en: p.en ? { games: num(p.en.games), wt: num(obj(p.en.stats).wordsTyped), uses: Object.assign({}, obj(p.en.uses)) } : undefined
    };
  }

  function mergeDaily(a, b) {
    a = obj(a); b = obj(b);
    // seri bilgisi son oynanan güne sahip olandan gelir
    const pick = String(a.last || '') >= String(b.last || '') ? a : b;
    const other = pick === a ? b : a;
    const results = Object.assign({}, obj(other.results), obj(pick.results));
    const keys = Object.keys(results).sort();
    while (keys.length > 60) delete results[keys.shift()];
    // coin'le alınan seri koruması (fb: kaç kez alındı) öbür kayıt daha yeni diye kaybolmasın
    const fb = Math.max(num(a.fb), num(b.fb)), freeze = num(other.fb) > num(pick.fb) ? Math.max(num(pick.freeze), num(other.freeze)) : num(pick.freeze);
    return Object.assign({ last: pick.last || null, streak: num(pick.streak), best: Math.max(num(a.best), num(b.best)), freeze, results }, fb ? { fb } : null);
  }

  function mergeGuest(loc, srv) {
    const a = obj(srv.guest), out = {};
    for (const [id, x] of [...Object.entries(a), ...Object.entries(obj(loc.guest))]) {
      if (id === 'eski' && a.eski) { out.eski = a.eski; continue; }   // onarılabilsin: sunucudaki geçerli
      const o = out[id] || { xp: 0, games: 0 };
      out[id] = { xp: Math.max(o.xp, num(obj(x).xp)), games: Math.max(o.games, num(obj(x).games)) };
    }
    return out;
  }

  /** stats: sunucunun saydığı { total, best, games } (yoksa null) · pend: gönderilmeyi bekleyen { points, games, best } */
  function mergeProfile(base, loc, srv, stats, pend) {
    loc = obj(loc); srv = obj(srv); pend = obj(pend);
    const has = Object.keys(srv).length > 0;
    const fixed = has && num(srv.fix) > num(loc.fix);
    const hasBase = !!base;
    const cnt = (s, l, b) => (!has ? num(l) : fixed ? num(s) : hasBase ? add(s, l, b) : Math.max(num(s), num(l)));
    base = obj(base);
    const out = Object.assign({}, srv, { v: 1 });
    out.fix = Math.max(num(srv.fix), num(loc.fix));
    out.guest = mergeGuest(loc, srv);
    out.games = cnt(srv.games, loc.games, base.games);
    if (stats && typeof stats.total === 'number') {
      const waiting = num(pend.points);
      if (!out.guest.eski) {
        const ref = has ? srv : loc;
        out.guest.eski = { xp: Math.max(0, num(ref.xp) - stats.total - waiting - sumGuest(ref.guest, 'xp', 'eski')), games: 0 };
      }
      out.xp = stats.total + waiting + sumGuest(out.guest, 'xp');
      if (typeof stats.games === 'number') out.games = stats.games + num(pend.games) + sumGuest(out.guest, 'games');
    } else out.xp = fixed ? num(srv.xp) : Math.max(num(srv.xp), num(loc.xp)); // sunucu toplamı alınamadı: sonraki eşitlemede düzelir
    out.best = Math.max(num(srv.best), num(loc.best), num(stats && stats.best), num(pend.best));
    // ipucu ve pas cüzdanı
    const sw = obj(srv.wallet), lw = obj(loc.wallet), bw0 = obj(base.wallet);
    out.wallet = {};
    for (const k of WALLET) out.wallet[k] = srv.wallet ? cnt(sw[k], lw[k], bw0[k]) : num(lw[k]);
    // satın alınan paketler işlem numarasıyla birleşir: ne kaybolur ne iki kez sayılır (parası ödenmiş hak).
    // 2.0.3 bu iki alanı tanımaz ama olduğu gibi geri yazar. Taban ondan kaldıysa harcanan toplanmaz, büyüğü alınır.
    out.tx = Object.assign({}, obj(srv.tx), obj(loc.tx));
    const sbu = obj(srv.boughtUse), lbu = obj(loc.boughtUse), bbu = base.boughtUse;
    out.boughtUse = {};
    for (const k of ['h', 'p']) out.boughtUse[k] = !srv.boughtUse ? num(lbu[k]) : fixed ? num(sbu[k]) : bbu ? add(sbu[k], lbu[k], bbu[k]) : Math.max(num(sbu[k]), num(lbu[k]));
    // 2.1 coin: sayaçlar boughtUse ile aynı kural (2.0.4 bu alanları tanımaz, olduğu gibi geri yazar; taban ondan kaldıysa büyüğü alınır).
    // Günün kaydı ve günlük giriş toplanmaz: aynı günün coin'i iki telefonda iki kez verilmesin.
    const sc = obj(srv.coins), lc = obj(loc.coins), bc = base.coins;
    out.coins = {};
    for (const k of ['i', 'o']) out.coins[k] = !srv.coins ? num(lc[k]) : fixed ? num(sc[k]) : bc ? add(sc[k], lc[k], bc[k]) : Math.max(num(sc[k]), num(lc[k]));
    const sd = obj(srv.coinDay), ld = obj(loc.coinDay);
    if (sd.day && sd.day === ld.day) {
      const a = obj(sd.c), b = obj(ld.c), c = {};
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) c[k] = Math.max(num(a[k]), num(b[k]));
      out.coinDay = { day: sd.day, pts: Math.max(num(sd.pts), num(ld.pts)), c };
    } else out.coinDay = String(sd.day || '') > String(ld.day || '') ? sd : ld;
    // haftanın görevleri: aynı haftada sayaçların büyüğü, bitenlerin birleşimi (aynı görev iki kez ödenmesin)
    const sk = obj(srv.coinWeek), lk = obj(loc.coinWeek);
    if (sk.week && sk.week === lk.week) {
      const a = obj(sk.c), b = obj(lk.c), c = {};
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) c[k] = Math.max(num(a[k]), num(b[k]));
      out.coinWeek = { week: sk.week, c, done: [...new Set([...arr(sk.done), ...arr(lk.done)])] };
    } else out.coinWeek = String(sk.week || '') > String(lk.week || '') ? sk : lk;
    const sl = obj(srv.login), ll = obj(loc.login);
    out.login = { last: String(sl.last || '') > String(ll.last || '') ? sl.last : ll.last || '', n: Math.max(num(sl.n), num(ll.n)) };
    out.skins = Object.assign({}, obj(srv.skins), obj(loc.skins));
    const su = obj(srv.plusUse), lu0 = obj(loc.plusUse);
    out.plusUse = String(su.period || '') === String(lu0.period || '')
      ? { period: su.period || lu0.period || '', h: Math.max(num(su.h), num(lu0.h)), p: Math.max(num(su.p), num(lu0.p)) }
      : String(su.period || '') > String(lu0.period || '') ? su : lu0;
    out.onboarded = !!(srv.onboarded || loc.onboarded);
    // Defter: birleşim, kademede büyüğü
    out.words = Object.assign({}, obj(srv.words));
    for (const [w, t] of Object.entries(obj(loc.words))) if (!(w in out.words) || t > out.words[w]) out.words[w] = t;
    // kullanım sayısı: sayaç
    const bu = obj(base.uses), lu = obj(loc.uses);
    out.uses = Object.assign({}, obj(srv.uses));
    if (!fixed) for (const w of Object.keys(lu)) out.uses[w] = cnt(out.uses[w], lu[w], bu[w]);
    // ilk bulunuş: en eski
    out.found = Object.assign({}, obj(srv.found));
    for (const [w, f] of Object.entries(obj(loc.found))) { const s = out.found[w]; if (!s || num(f && f.t) < num(s.t)) out.found[w] = f; }
    const bb = obj(base.badges), lb = obj(loc.badges), sb = obj(srv.badges);
    out.badges = { gold: cnt(sb.gold, lb.gold, bb.gold), silver: cnt(sb.silver, lb.silver, bb.silver), bronze: cnt(sb.bronze, lb.bronze, bb.bronze) };
    // rozetleri de sunucu sayar (oda bitince): telefondaki katlanmış sayı düzelir
    if (stats && stats.badges) out.badges = { gold: num(stats.badges.gold), silver: num(stats.badges.silver), bronze: num(stats.badges.bronze) };
    // engellenenler: sunucudakiler + bu cihazda eklenenler − bu cihazda kaldırılanlar
    const baseHidden = new Set(arr(base.hidden)), locHidden = new Map(arr(loc.hiddenPlayers).map((h) => [h.id, h]));
    const removed = [...baseHidden].filter((id) => !locHidden.has(id));
    const hid = new Map(arr(srv.hiddenPlayers).map((h) => [h.id, h]));
    for (const [id, h] of locHidden) if (!baseHidden.has(id)) hid.set(id, h);
    for (const id of removed) hid.delete(id);
    out.hiddenPlayers = [...hid.values()];
    const ss = obj(srv.stats), ls = obj(loc.stats);
    const bw = [ss.bestWord, ls.bestWord].filter(Boolean).sort((x, y) => num(y.points) - num(x.points))[0] || null;
    out.stats = { bestWord: bw, bestCombo: Math.max(num(ss.bestCombo), num(ls.bestCombo)), wordsTyped: cnt(ss.wordsTyped, ls.wordsTyped, base.wt) };
    out.daily = mergeDaily(srv.daily, loc.daily);
    // haftalık hedef: yeni haftanınki; aynı haftada ilk konulan. Tamamlanan haftalar birleşir (iki telefonda iki kez sayılmaz)
    out.goals = Object.assign({}, obj(srv.goals), obj(loc.goals));
    const g = [srv.goal, loc.goal].filter((x) => x && x.week).sort((a, b) => String(b.week).localeCompare(String(a.week)) || num(a.t) - num(b.t));
    out.goal = g[0] || null;
    // 2.0.4: İngilizce ilerleme (profile.en) aynı kurallarla, kendi sayaçlarıyla birleşir. 2.0.3 bu alanı olduğu gibi geri yazar.
    if (loc.en || srv.en) {
      const part = (p) => (p.en ? Object.assign({}, p.en, { fix: p.fix }) : {});
      const m = mergeProfile(base.en, part(loc), part(srv), obj(stats).en || null, pend.en);
      out.en = {};
      for (const k of EN_KEYS) out.en[k] = m[k];
    }
    return out;
  }

  /** d: { profile, rooms: [geçmiş], done: [oda kodları], kasif: {kelime: zaman} } */
  function merge(base, loc, srv, stats, pend) {
    loc = obj(loc); srv = obj(srv);
    const rooms = new Map();
    for (const e of [...arr(srv.rooms), ...arr(loc.rooms)]) if (e && e.id && !rooms.has(e.id)) rooms.set(e.id, e);
    const kasif = Object.assign({}, obj(srv.kasif));
    for (const [w, t] of Object.entries(obj(loc.kasif))) if (!kasif[w] || t < kasif[w]) kasif[w] = t;
    return {
      v: 1,
      profile: mergeProfile(base, loc.profile, srv.profile, stats, pend),
      rooms: [...rooms.values()].sort((a, b) => num(b.t) - num(a.t)).slice(0, 200),
      done: [...new Set([...arr(loc.done), ...arr(srv.done)])].slice(0, 100),
      kasif
    };
  }

  const pure = { merge, mergeProfile, mergeDaily, baseOf, sumGuest };
  if (typeof module !== 'undefined' && module.exports) { module.exports = pure; return; }
  root.Sync = pure;

  const G = root.Game, O = root.Online;
  if (!G || !G.M || !O || !O.enabled || !O.progressGet) return;
  const M = G.M, store = G.store;
  const K = { owner: 'harfuzyon.sync.owner', base: 'harfuzyon.sync.base', rev: 'harfuzyon.sync.rev', rooms: 'harfuzyon.roomHistory', done: 'harfuzyon.liveDone', kasif: 'harfuzyon.kasif' };

  const collect = () => ({ v: 1, profile: M.doc, rooms: store.get(K.rooms, []), done: store.get(K.done, []), kasif: store.get(K.kasif, {}) });
  function applyLocal(d) {
    M.replace(d.profile);
    store.set(K.rooms, d.rooms);
    store.set(K.done, d.done);
    store.set(K.kasif, d.kasif);
    try { if (!G.el.start.classList.contains('hidden')) G.renderStart(); } catch (e) { /* ekran yoksa */ }
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  let running = null, again = false;
  async function sync() {
    if (running) { again = true; return running; }
    running = (async () => {
      do {
        again = false;
        const u = O.user();
        if (!u || G.playing()) return;
        try { await once(u.id); } catch (e) { return; }
      } while (again);
    })().finally(() => { running = null; });
    return running;
  }
  // Sunucunun saydığı toplam puan ve rekor. Bu arada bir oyun gönderildiyse sayı iki kez sayılmasın diye yeniden sorulur.
  async function serverStats(uid) {
    await O.flush();
    for (let i = 0; i < 3; i++) {
      const before = O.pending(), st = await O.publicProfile(uid), pend = O.pending();
      if (!st) return { stats: null, pend };
      if (same(before, pend)) return { stats: { total: num(st.total), best: num(st.best), games: st.games, badges: st.badges, en: st.en || null }, pend };
    }
    return { stats: null, pend: O.pending() };
  }
  async function once(uid) {
    for (let i = 0; i < 4; i++) {
      const srv = await O.progressGet();
      if (!srv) return;                         // sunucuda eşitleme yok (SQL çalışmadı)
      const { stats, pend } = await serverStats(uid);
      if (G.playing() || !O.user() || O.user().id !== uid) return; // oyun sırasında profile dokunulmaz; oyun bitince tekrar
      const loc = collect();
      // sahip profilin içinde de yazar: ayrı anahtar kaybolsa da hesaplar karışmaz
      const owner = loc.profile.acc || store.get(K.owner, null);
      const room = G.roomPending ? { tr: G.roomPending('tr'), en: G.roomPending('en') } : { tr: 0, en: 0 };   // biten ama odası süren oyunun puanı henüz sunucuda değil
      const wait = Object.assign({}, pend, { points: num(pend.points) + room.tr, games: num(pend.games) + (room.tr ? 1 : 0) });
      wait.en = Object.assign({}, pend.en, { points: num(obj(pend.en).points) + room.en, games: num(obj(pend.en).games) + (room.en ? 1 : 0) });
      let next;
      if (owner && owner !== uid) {
        // bu cihazda başka hesap vardı: o hesabın ilerlemesi sunucusunda duruyor, cihaz bu hesaba geçer
        next = merge(null, {}, srv.data || { profile: { onboarded: true, guest: { eski: { xp: 0, games: 0 } } } }, stats, wait);
        next.profile.hiddenPlayers = next.profile.hiddenPlayers || [];
      } else {
        const base = owner === uid ? store.get(K.base, null) : null; // taban yoksa toplanmaz, büyüğü alınır
        next = merge(srv.data ? base : null, loc, srv.data || {}, stats, wait);
        next.profile.gid = loc.profile.gid;                          // misafir kimliği telefona aittir
      }
      next.profile.acc = uid;
      // yeni telefonda dil kendiliğinden İngilizce seçildiyse ama hesap Türkçe oynuyorsa Türkçeye dön ("eski oyuncu Türkçe kalır")
      const D = root.Dil, sp = obj(obj(srv.data).profile), back = !!(D && D.auto && D.en && num(sp.games) > 0 && !sp.en && !num(obj(loc.profile.en).games));
      // Değişmez: yerel = taban + bu cihazın farkı. Birleşmiş hâli yerele yazınca taban, üstüne birleştirdiğimiz
      // sunucu hâli olur; böylece çakışmada yeniden birleştirirken bu cihazın farkı iki kez eklenmez.
      if (!same(next, loc)) applyLocal(next);
      store.set(K.owner, uid);
      store.set(K.base, baseOf(srv.data || {}));
      const up = Object.assign({}, next, { profile: Object.assign({}, next.profile, { gid: undefined }) });
      if (back) { D.set('tr'); return; }
      if (srv.data && same(up, srv.data)) { store.set(K.base, baseOf(next)); return; }
      const put = await O.progressPut(up, srv.rev);
      if (put && put.ok) { store.set(K.base, baseOf(next)); store.set(K.rev, put.rev); return; }
      if (!put || !put.conflict) return;     // ağ sorunu: taban sunucu hâlinde kaldı, sonra tekrar
    }
  }

  // ne zaman: açılışta, girişte, her oyun bitince (ana menüye dönünce), arka plana geçerken, öne gelince
  let t = null;
  const soon = (ms) => { clearTimeout(t); t = setTimeout(sync, ms); };
  O.onChange((u) => { if (u) soon(800); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) sync(); else soon(1500); });
  const start = document.getElementById('startScreen');
  if (start && root.MutationObserver) {
    new MutationObserver(() => { if (!start.classList.contains('hidden')) soon(2500); })
      .observe(start, { attributes: true, attributeFilter: ['class'] });
  }
  soon(3000);
  root.Sync.now = sync;
})(typeof window !== 'undefined' ? window : globalThis);
