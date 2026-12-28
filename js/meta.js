/* Harfüzyon — kalıcı ilerleme (DOM yok): kelime defteri, XP/unvan, günün oyunu serisi, istatistik.
 * Tarayıcıda window.Meta, Node'da globalThis.Meta. Depolama hata verirse (gizli mod) bellekte çalışır.
 */
(function (root) {
  'use strict';
  const tx = (typeof window !== 'undefined' && window.tx) || Object.assign((tr) => tr, { n: (n, w) => n + ' ' + w });   // js/dil.js

  const KEY = 'akrostis.profile';
  const BEST_KEY = 'akrostis.best'; // sonsuz oyun rekoru (eski sürümlerle aynı anahtar; save() günceller)

  // Unvan basamakları: toplam puan (XP) ile yükselir — uzun vadeli hedef
  // 2.0: 12 basamak. Toplam puan = bütün oyunlarda (sonsuz, günlük, Harf Odası) kazandığın puanların toplamı.
  // Eşikler (Osman, 21 Ara 2026): Edip 1 milyon, Divan Şairi 2 milyon, Üstat 5 milyon, Efsane 10 milyon. Bir oyun ≈ 500-1.500 puan.
  const TITLES = [
    { xp: 0, name: tx('Acemi', 'Newcomer'), icon: '🌱' },
    { xp: 5000, name: tx('Meraklı', 'Curious Mind'), icon: '🔎' },
    { xp: 20000, name: tx('Heveskâr', 'Enthusiast'), icon: '✏️' },
    { xp: 50000, name: tx('Kalem', 'Scribbler'), icon: '🖋️' },
    { xp: 100000, name: tx('Kâtip', 'Scribe'), icon: '📜' },
    { xp: 200000, name: tx('Söz Ustası', 'Wordsmith'), icon: '💬' },
    { xp: 350000, name: tx('Hattat', 'Calligrapher'), icon: '🖌️' },
    { xp: 600000, name: tx('Şair', 'Poet'), icon: '🪶' },
    { xp: 1000000, name: tx('Edip', 'Novelist'), icon: '📚' },
    { xp: 2000000, name: tx('Divan Şairi', 'Bard'), icon: '🏛️' },
    { xp: 5000000, name: tx('Üstat', 'Grand Master'), icon: '🎓' },
    { xp: 10000000, name: tx('Harfüzyon Efsanesi', 'Letter Fusion Legend'), icon: '👑' }
  ];
  // Günün oyunu derecesi (Spelling Bee merdiveni gibi): skora göre.
  // Ayar: 27 harfin hepsine hızlı, hatasız ama YAYGIN kelime ≈ 1.700 → en fazla 'Harika'.
  // 'Usta' ve 'Dahi' ancak nadir kelimelerle (çoğunlukla 'çok nadir' ≈ 4.000+).
  // 2.0: günlük oyun 8 kelime (45 harf) ve her kelimede ×2 → eşikler ~1,9 kat (eski: 400/900/1500/2500/3600)
  const DAILY_RANKS = [
    { min: 0, name: tx('Isınma', 'Warm-up') },
    { min: 750, name: tx('İyi', 'Good') },
    { min: 1700, name: tx('Güzel', 'Great') },
    { min: 2850, name: tx('Harika', 'Amazing') },
    { min: 4750, name: tx('Usta', 'Master') },
    { min: 6800, name: tx('Dahi', 'Genius') }
  ];

  const titleOf = (xp) => {
    let i = 0;
    while (i + 1 < TITLES.length && xp >= TITLES[i + 1].xp) i++;
    const cur = TITLES[i], next = TITLES[i + 1] || null;
    const progress = next ? (xp - cur.xp) / (next.xp - cur.xp) : 1;
    return { index: i, name: cur.name, icon: cur.icon, next: next && next.name, toNext: next ? next.xp - xp : 0, progress };
  };
  const dailyRankOf = (score) => {
    let i = 0;
    while (i + 1 < DAILY_RANKS.length && score >= DAILY_RANKS[i + 1].min) i++;
    const next = DAILY_RANKS[i + 1] || null;
    return { index: i, name: DAILY_RANKS[i].name, next: next && next.name, toNext: next ? next.min - score : 0 };
  };

  // 'YYYY-MM-DD' arası gün farkı (yaz saatinden etkilenmesin diye UTC öğlen)
  const dayNum = (key) => { const [y, m, d] = key.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d, 12) / 864e5); };

  function fresh() {
    return {
      v: 1, xp: 0, games: 0, best: 0,
      words: {},                        // kelime → en yüksek nadirlik kademesi (defter)
      uses: {},                         // 2.0: kelime → kaç oyunda kullanıldı (kişisel düşüş)
      found: {},                        // 2.0: kelime → { t: ilk bulunuş, main: ana kelime }
      badges: { gold: 0, silver: 0, bronze: 0 }, // 2.0: Harf Odası Füzyon rozetleri
      hiddenPlayers: [],                // 2.0: { id, name } — yalnız bu cihazda gizlenenler
      goal: null, goals: {},            // 2.0.3: haftalık hedef { week, t, k, l, n } ve tamamlanan haftalar { hafta: tür }
      onboarded: false,
      wallet: { hi: 0, ho: 0, pi: 0, po: 0 },   // 2.0.3: ipucu/pas (i: kazanılan, o: harcanan); herkes START hakkıyla başlar
      plusUse: { period: '', h: 0, p: 0 },       // 2.0.3: Harfüzyon+ aylık haklarından bu dönem harcanan
      tx: {},                                    // 2.0.4: satın alınan ipucu/pas paketleri { işlem no: ['h' | 'p', adet, zaman] }
      boughtUse: { h: 0, p: 0 },                 // 2.0.4: satın alınanlardan harcanan (yalnız sonsuz oyunda geçer)
      guest: {},                                 // 2.0.3: hesapsızken kazanılan puan { telefon kimliği: { xp, games } }
      stats: { bestWord: null, bestCombo: 0, wordsTyped: 0 },
      daily: { last: null, streak: 0, best: 0, freeze: 0, results: {} }
    };
  }

  // 2.0.4: dile göre ayrı ilerleme. Türkçe alanlar profilin kendisinde (eski sürümlerle aynı yer), İngilizce olanlar profile.en içinde.
  // Kalanlar ortaktır: ipucu/pas, satın alınanlar, Harfüzyon+ hakları, rozetler, engellenenler.
  const BY_LANG = ['xp', 'games', 'best', 'words', 'uses', 'found', 'goal', 'goals', 'guest', 'stats', 'daily'];
  const freshPart = () => { const f = fresh(), o = {}; for (const k of BY_LANG) o[k] = f[k]; return o; };
  const normPart = (p) => {
    const o = Object.assign(freshPart(), p);
    o.stats = Object.assign(fresh().stats, o.stats); o.daily = Object.assign(fresh().daily, o.daily); o.goals = Object.assign({}, o.goals);
    return o;
  };

  // 2.0.3: herkese bir kez 2 ipucu + 2 pas; Harfüzyon+ üyesine her ay ayrıca 10 + 10 (2.0.4; birikmez)
  const START = { hint: 2, pass: 2 };
  const PLUS = { hint: 10, pass: 10 };
  const BUY_PER_GAME = 5;   // satın alınan haktan bir oyunda en çok bu kadar kullanılır (her tür için)

  function create(storage, lang) {
    const other = lang && lang !== 'tr' ? lang : '';
    let mem = null;
    const read = () => {
      try {
        const raw = storage && storage.getItem(KEY);
        return norm(raw ? JSON.parse(raw) : null);
      } catch (e) { return mem || fresh(); }
    };
    // eksik alanları tamamla (eski sürüm profili ya da başka cihazdan gelen profil)
    const norm = (p) => {
      {
        const f = fresh();
        if (p && p.v === 1) {
          Object.assign(f, p);
          f.stats = Object.assign(fresh().stats, p.stats);
          f.daily = Object.assign(fresh().daily, p.daily);
          f.badges = Object.assign(fresh().badges, p.badges);
          // 2.0 göçü: önceki sürümlerde bulunmuş kelimeler bir kez kullanılmış sayılır (kişisel düşüş buradan başlar)
          if (!p.uses) { f.uses = {}; for (const w in f.words) f.uses[w] = 1; }
          if (!p.found) f.found = {};
          f.goals = Object.assign({}, p.goals);
          if (!Array.isArray(p.hiddenPlayers)) f.hiddenPlayers = [];
          f.wallet = Object.assign(fresh().wallet, p.wallet);
          f.plusUse = Object.assign(fresh().plusUse, p.plusUse);
          f.tx = Object.assign({}, p.tx);
          f.boughtUse = Object.assign(fresh().boughtUse, p.boughtUse);
          if (p.en) f.en = normPart(p.en);
          if (!p.guest) f.guest = undefined;     // 2.0.2'den gelen profil: adoptGuest() karar verir
        }
        // Not: profil yokken 'akrostis.best' eski (Aşama 1-2) puan formülünden kalmadır; yeni puanla
        // karşılaştırılamaz (yaygın kelimeler şişiriyordu), bu yüzden taşınmaz. Profil varsa ikisi senkron.
        return f;
      }
    };
    // D: kaydedilen profilin tamamı · P: oynanan dilin gördüğü hâli (Türkçede ikisi aynı nesne)
    const view = (d) => {
      if (!other) return d;
      if (!d[other]) d[other] = freshPart();
      return new Proxy(d, {
        get: (t, k) => (BY_LANG.includes(k) ? t[other][k] : t[k]),
        set: (t, k, v) => { (BY_LANG.includes(k) ? t[other] : t)[k] = v; return true; }
      });
    };
    let D = read(), P = view(D);
    mem = D;
    const save = () => {
      mem = D;
      try {
        storage.setItem(KEY, JSON.stringify(D));
        storage.setItem(BEST_KEY, String(D.best));
      } catch (e) { /* gizli mod / kota: bellekte kalır */ }
    };

    const gid = () => (P.gid = P.gid || 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
    const credit = (xp, games) => { P.guest = P.guest || {}; const g = P.guest[gid()] || { xp: 0, games: 0 }; P.guest[P.gid] = { xp: g.xp + xp, games: g.games + games }; };
    const guestXp = () => Object.values(P.guest || {}).reduce((a, g) => a + ((g && g.xp) || 0), 0);

    return {
      get profile() { return P; },
      /** Bütün diller (hesap eşitleme bunu yazar) */
      get doc() { return D; },
      START, PLUS, BUY_PER_GAME,
      /** Açılışta bir kez: eski profildeki puan hesapsız mı kazanılmış? (hesaba hiç bağlanmadıysa evet) */
      adoptGuest(never) { if (D.guest) return; D.guest = {}; if (never && D.xp > 0) D.guest[gid()] = { xp: D.xp, games: D.games }; save(); },
      /** Sunucuya yazılamayan (çok eski kalmış) oyunun puanı kaybolmasın */
      credit(xp, l) {
        xp = Math.max(0, Math.round(xp));
        const T = (l || 'tr') === 'tr' ? D : (D[l] = D[l] || freshPart()), id = gid();   // puan hangi dilde kazanıldıysa oraya
        T.guest = T.guest || {}; const g = T.guest[id] || { xp: 0, games: 0 };
        T.guest[id] = { xp: g.xp + xp, games: g.games }; save();
      },
      /** Sunucunun saydığı toplam geldi: puan = sunucu + bekleyen + hesapsız kazanılan */
      setServerTotal(total, waiting) {
        const exact = P.guest && P.guest.eski;   // ilk eşitleme yapılmadan yalnız yükseltilir
        const xp = total + (waiting || 0) + guestXp();
        const next = exact ? xp : Math.max(P.xp, xp);
        if (next === P.xp) return false;
        P.xp = next; save(); return true;
      },
      /** İpucu/pas bakiyesi. period: Harfüzyon+ dönemi ('' = üye değil) */
      wallet(period) {
        const w = P.wallet, u = period && P.plusUse.period === period ? P.plusUse : { h: 0, p: 0 };
        const own = { hint: Math.max(0, START.hint + w.hi - w.ho), pass: Math.max(0, START.pass + w.pi - w.po) };
        const plus = period ? { hint: Math.max(0, PLUS.hint - u.h), pass: Math.max(0, PLUS.pass - u.p) } : { hint: 0, pass: 0 };
        return { hint: own.hint + plus.hint, pass: own.pass + plus.pass, own, plus };
      },
      /** kind: 'hint' | 'pass'. Önce ay sonunda yenilenecek Harfüzyon+ hakkı harcanır. */
      spend(kind, period) {
        const b = this.wallet(period), k = kind === 'hint' ? 'h' : 'p';
        if (b[kind] <= 0) return false;
        if (b.plus[kind] > 0) { if (P.plusUse.period !== period) P.plusUse = { period, h: 0, p: 0 }; P.plusUse[k]++; }
        else P.wallet[k + 'o']++;
        save(); return true;
      },
      /** 2.0.4: satın alınan ve henüz kullanılmayan ipucu/pas */
      bought() {
        const sum = (k) => Object.values(P.tx).reduce((a, x) => a + (Array.isArray(x) && x[0] === k ? x[1] : 0), 0);
        return { hint: Math.max(0, sum('h') - P.boughtUse.h), pass: Math.max(0, sum('p') - P.boughtUse.p) };
      },
      spendBought(kind) { if (this.bought()[kind] <= 0) return false; P.boughtUse[kind === 'hint' ? 'h' : 'p']++; save(); return true; },
      /** Doğrulanmış satın alma. İşlem numarasıyla yazılır: aynı satın alma iki kez eklenmez, iki telefon birleşince kaybolmaz */
      addPack(tx, kind, n) {
        if (!tx || !(n > 0) || P.tx[tx]) return false;
        P.tx[tx] = [kind === 'hint' ? 'h' : 'p', n, Date.now()];
        save(); return true;
      },
      earn({ hint = 0, pass = 0 }) { P.wallet.hi += hint; P.wallet.pi += pass; save(); },
      titleOf, dailyRankOf, TITLES, DAILY_RANKS,

      /** 2.0: bu kelime önceki oyunlarda kaç kez kullanıldı (kişisel düşüş için) */
      usesOf(word) { return P.uses[word] || 0; },
      /** Defter: kelime ilk kez bulunduysa true. */
      addWord(word, rarity, points, main) {
        const isNew = !(word in P.words);
        if (isNew || rarity > P.words[word]) P.words[word] = rarity;
        P.uses[word] = (P.uses[word] || 0) + 1;
        if (isNew) P.found[word] = { t: Date.now(), main: main || '' };
        P.stats.wordsTyped++;
        if (!P.stats.bestWord || points > P.stats.bestWord.points) P.stats.bestWord = { word, points };
        return isNew;
      },
      /** Haftalık hedef tamamlandı: hafta bir kez işlenir, puanı toplam puana girer (oyun sayısı ve rekor değişmez) */
      goalDone(week, kind, points, guest) {
        if (P.goals[week]) return false;
        P.goals[week] = kind; P.xp += points;
        if (guest) credit(points, 0);
        save(); return true;
      },
      /** Oyun sonu: XP ve unvan değişimi. */
      endGame({ score, mode, bestCombo = 0, guest = false, counted = true }) {
        const before = titleOf(P.xp);
        const gain = counted ? Math.max(0, Math.round(score)) : 0;   // Günün Akrostişi'nin tekrarı puan eklemez
        P.xp += gain;
        P.games++;
        if (guest) credit(gain, 1);
        if (bestCombo > P.stats.bestCombo) P.stats.bestCombo = bestCombo;
        let newBest = false;
        if (mode === 'endless' && score > P.best) { P.best = score; newBest = score > 0; }
        const after = titleOf(P.xp);
        save();
        return { before, after, promoted: after.index > before.index, newBest, gain };
      },
      /** Günün oyununun durumu (bugün oynandı mı, geçerli seri). */
      dailyStatus(today) {
        const d = P.daily;
        const played = d.results[today] || null;
        let streak = d.streak;
        if (d.last) {
          const gap = dayNum(today) - dayNum(d.last);
          if (gap > 2 || (gap === 2 && d.freeze < 1)) streak = 0; // seri koptu (koruma yoksa)
        }
        return { played, streak, best: d.best, freeze: d.freeze };
      },
      /** Günün oyunu bitti: ilk sonuç sayılır. Seri: dün oynandıysa +1, bir gün atlandıysa koruma harcanır. */
      recordDaily(today, result) {
        const d = P.daily;
        if (d.results[today]) return { counted: false, streak: d.streak, usedFreeze: false, earnedFreeze: false };
        let usedFreeze = false, earnedFreeze = false;
        const gap = d.last ? dayNum(today) - dayNum(d.last) : null;
        if (gap === 1) d.streak++;
        else if (gap === 2 && d.freeze > 0) { d.freeze--; usedFreeze = true; d.streak++; }
        else if (gap === 0) { /* aynı gün */ }
        else d.streak = 1;
        if (d.streak > 0 && d.streak % 7 === 0 && d.freeze < 1) { d.freeze = 1; earnedFreeze = true; }
        d.last = today;
        if (d.streak > d.best) d.best = d.streak;
        d.results[today] = result;
        // eski sonuçları buda (son 60 gün)
        const keys = Object.keys(d.results).sort();
        while (keys.length > 60) delete d.results[keys.shift()];
        save();
        return { counted: true, streak: d.streak, usedFreeze, earnedFreeze };
      },
      /** Defter özeti: nadirlik adına göre sayılar ve en nadir kelimeler. */
      collection(labelOf) {
        const counts = {};
        const list = Object.entries(P.words);
        for (const [, r] of list) { const k = labelOf(r).key; counts[k] = (counts[k] || 0) + 1; }
        list.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], other || 'tr'));
        return { total: list.length, counts, top: list.slice(0, 200) };
      },
      /** 2.0: Harf Odası rozeti */
      addBadge(kind) { if (kind in P.badges) { P.badges[kind]++; save(); } },
      /** 2.0: puanı (ör. Harf Odası) toplam puana ekle; unvan değişimini döndürür */
      addPoints(score) {
        const before = titleOf(P.xp);
        P.xp += Math.max(0, Math.round(score));
        const after = titleOf(P.xp);
        save();
        return { before, after, promoted: after.index > before.index };
      },
      /** 2.0: gizle / göster (yalnız bu cihazda) */
      isHidden(id) { return P.hiddenPlayers.some((h) => h.id === id); },
      hidePlayer(id, name) { if (!P.hiddenPlayers.some((h) => h.id === id)) { P.hiddenPlayers.push({ id, name, t: Date.now() }); save(); } },
      unhidePlayer(id) { P.hiddenPlayers = P.hiddenPlayers.filter((h) => h.id !== id); save(); },
      setOnboarded() { P.onboarded = true; save(); },
      /** 2.0: hesap eşitleme (js/sync.js) birleştirilmiş profili yazar */
      replace(p) { D = norm(JSON.parse(JSON.stringify(p))); P = view(D); save(); },
      save,
      reset() { D = fresh(); P = view(D); save(); }
    };
  }

  root.Meta = { BY_LANG, create, titleOf, dailyRankOf, TITLES, DAILY_RANKS, dayNum };
})(typeof window !== 'undefined' ? window : globalThis);
