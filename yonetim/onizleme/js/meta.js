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
      goal: null, goals: {},            // goals: haftalık 5.000 puanı alınan haftalar { hafta: tür }. goal: 2.0.3-2.0.4'ün tek hedefi; 2.1 kullanmaz, eski telefon için saklar
      onboarded: false,
      wallet: { hi: 0, ho: 0, pi: 0, po: 0 },   // 2.0.3: ipucu/pas (i: kazanılan, o: harcanan); herkes START hakkıyla başlar
      plusUse: { period: '', h: 0, p: 0 },       // 2.0.3: Harfüzyon+ aylık haklarından bu dönem harcanan
      tx: {},                                    // 2.0.4: satın alınan ipucu/pas paketleri { işlem no: ['h' | 'p', adet, zaman] }
      boughtUse: { h: 0, p: 0 },                 // 2.0.4: satın alınanlardan harcanan (yalnız sonsuz oyunda geçer)
      coins: { i: 0, o: 0 },                     // 2.1: kazanılan ve harcanan coin (satın alınan ve üyelikle gelen tx'te: ['c', adet, zaman])
      coinDay: { day: '', pts: 0, c: {} },       // 2.1: bugünkü puan ve oda derecesi sayısı
      coinWeek: { week: '', c: {}, done: [] },   // 2.1: haftanın görevleri: sayaçlar ve bitenler
      login: { last: '', n: 0 },                 // 2.1: günlük giriş coin'i
      skins: {},                                 // 2.1: coin'le alınan taş tasarımları { ad: zaman }
      guest: {},                                 // 2.0.3: hesapsızken kazanılan puan { telefon kimliği: { xp, games } }
      stats: { bestWord: null, bestCombo: 0, wordsTyped: 0 },
      daily: { last: null, streak: 0, best: 0, freeze: 0, results: {} }
    };
  }

  // 2.0.4: dile göre ayrı ilerleme. Türkçe alanlar profilin kendisinde (eski sürümlerle aynı yer), İngilizce olanlar profile.en içinde.
  // Kalanlar ortaktır: ipucu/pas, coin, satın alınanlar, rozetler, engellenenler.
  const BY_LANG = ['xp', 'games', 'best', 'words', 'uses', 'found', 'goal', 'goals', 'guest', 'stats', 'daily'];
  const freshPart = () => { const f = fresh(), o = {}; for (const k of BY_LANG) o[k] = f[k]; return o; };
  const normPart = (p) => {
    const o = Object.assign(freshPart(), p);
    o.stats = Object.assign(fresh().stats, o.stats); o.daily = Object.assign(fresh().daily, o.daily); o.goals = Object.assign({}, o.goals);
    return o;
  };

  const START = { hint: 2, pass: 2 };   // herkes bir kez 2 ipucu + 2 pasla başlar
  const BUY_PER_GAME = 5;   // coin'le (ve eskiden parayla) alınan haktan bir oyunda en çok bu kadar kullanılır (her tür için)

  // 2.1: coin. Kurallar ve gerekçeleri: docs/COIN.md. Sayılar değişirse oradaki tablo da değişir.
  const COIN = {
    start: 100,                                   // herkese bir kez (eski oyunculara da)
    price: { hint: 60, pass: 40, freeze: 150 }, invite: 150,   // freeze: seri koruması
    login: [10, 10, 15, 15, 20, 20, 50],          // günlük giriş; gün kaçırınca başa dönmez, 7'den sonra yeniden başlar
    per: 100, dayMax: 50,                         // her 100 puan 1 coin, günde en çok 50 (bütün oyunlar)
    allTasks: 80,                                 // haftanın 5 görevi de bitince ayrıca (görevlerin kendi coin'i TASKS'ta)
    title: 100,                                   // yeni unvan
    badge: { gold: 20, silver: 10, bronze: 5 }, badgeMax: 3,   // Harf Odası derecesi, günde en çok 3 kez
    plusMonth: 2000, plusLogin: 2                 // Harfüzyon+: her ay en büyük coin paketi kadar coin, günlük giriş coin'i 2 kat
  };
  // Haftanın görevleri: her satırdan biri, haftaya göre (herkese aynı; art arda iki hafta en az iki görev değişir, 8 haftada bir başa döner). k: ne sayılır, n: kaç, c: coin.
  // Haftada 4-5 gün oynayan hepsini bitirebilsin diye seçildi; zor olan daha çok coin verir.
  const TASKS = [
    [{ k: 'daily', n: 5, c: 70 }],
    [{ k: 'games', n: 12, c: 40 }, { k: 'words', n: 150, c: 40 }],
    [{ k: 'pts', n: 8000, c: 50 }],
    [{ k: 'fresh', n: 25, c: 50 }, { k: 'long', n: 12, c: 50 }],
    [{ k: 'rare', n: 12, c: 60 }, { k: 'perf', n: 8, c: 60 }]
  ];
  const weekDay = (day) => (dayNum(day) + 2) % 7;   // pazartesi 0 … pazar 6
  /** Günün haftası: pazartesisi, 'YYYY-MM-DD' */
  const weekOf = (day) => new Date((dayNum(day) - weekDay(day) - 1) * 864e5 + 432e5).toISOString().slice(0, 10);
  const tasksOf = (day) => { let w = 3 * (dayNum(day) + 2 - weekDay(day)) / 7; return TASKS.map((l) => { const x = l[w % l.length]; w = Math.floor(w / l.length); return x; }); };
  const LETTER = { hint: 'h', pass: 'p', coin: 'c' };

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
          f.coins = Object.assign(fresh().coins, p.coins);
          f.coinDay = Object.assign(fresh().coinDay, p.coinDay);
          f.coinWeek = Object.assign(fresh().coinWeek, p.coinWeek);
          f.login = Object.assign(fresh().login, p.login);
          f.skins = Object.assign({}, p.skins);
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
      START, BUY_PER_GAME, COIN,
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
      /** Oyunda kazanılan ipucu/pas (her oyunda geçer) */
      wallet() { const w = P.wallet; return { hint: Math.max(0, START.hint + w.hi - w.ho), pass: Math.max(0, START.pass + w.pi - w.po) }; },
      spend(kind) { if (this.wallet()[kind] <= 0) return false; P.wallet[LETTER[kind] + 'o']++; save(); return true; },
      /** 2.0.4: satın alınan ve henüz kullanılmayan ipucu/pas */
      bought() {
        const sum = (k) => Object.values(P.tx).reduce((a, x) => a + (Array.isArray(x) && x[0] === k ? x[1] : 0), 0);
        return { hint: Math.max(0, sum('h') - P.boughtUse.h), pass: Math.max(0, sum('p') - P.boughtUse.p) };
      },
      spendBought(kind) { if (this.bought()[kind] <= 0) return false; P.boughtUse[kind === 'hint' ? 'h' : 'p']++; save(); return true; },
      /** Doğrulanmış satın alma. İşlem numarasıyla yazılır: aynı satın alma iki kez eklenmez, iki telefon birleşince kaybolmaz */
      addPack(tx, kind, n) {
        if (!tx || !(n > 0) || P.tx[tx]) return false;
        P.tx[tx] = [LETTER[kind] || 'p', n, Date.now()];
        save(); return true;
      },

      // ---------- coin ----------
      coins() { return Math.max(0, COIN.start + P.coins.i - P.coins.o + Object.values(P.tx).reduce((a, x) => a + (Array.isArray(x) && x[0] === 'c' ? x[1] : 0), 0)); },
      addCoins(n) { if (n > 0) { P.coins.i += Math.round(n); save(); } return this.coins(); },
      spendCoins(n) { if (!(n > 0) || this.coins() < n) return false; P.coins.o += Math.round(n); save(); return true; },
      /** Bugünün kaydı; gün değişince sıfırdan başlar */
      coinToday(day) { if (P.coinDay.day !== day) P.coinDay = { day, pts: 0, c: {} }; return P.coinDay; },
      /** Bu haftanın kaydı; pazartesi sıfırdan başlar */
      thisWeek(day) { const week = weekOf(day); if (P.coinWeek.week !== week) P.coinWeek = { week, c: {}, done: [] }; return P.coinWeek; },
      /** Haftanın görevleri ve ilerlemesi: [{ k, n, c, have, done }] */
      tasks(day) { const t = this.thisWeek(day); return tasksOf(day).map((x) => ({ k: x.k, n: x.n, c: x.c, have: Math.min(x.n, t.c[x.k] || 0), done: t.done.includes(x.k) })); },
      /** Günlük giriş: { step: bugünkü kutu (0-6), coin, ready } */
      loginState(day, plus) { const i = P.login.n % COIN.login.length, ready = (P.login.last || '') < day, step = ready ? i : (P.login.n + COIN.login.length - 1) % COIN.login.length; return { step, ready, coin: COIN.login[step] * (plus ? COIN.plusLogin : 1) }; },
      claimLogin(day, plus) { const s = this.loginState(day, plus); if (!s.ready) return 0; P.login = { last: day, n: P.login.n + 1 }; P.coins.i += s.coin; save(); return s.coin; },
      /** Oyun sürerken: bu puan şimdi bitse kaç coin eder (hiçbir şey yazmaz) */
      coinPreview(day, score) { const p = P.coinDay.day === day ? P.coinDay.pts : 0, n = (x) => Math.min(COIN.dayMax, Math.floor(x / COIN.per)); return n(p + Math.max(0, Math.round(score || 0))) - n(p); },
      /** Oyun bitti. g: { score, daily, words, rare, long, perf, fresh, promoted } → { points, tasks: [ad], all: beşi de bitti, bonus, total } */
      coinGame(day, g) {
        const t = this.coinToday(day), w = this.thisWeek(day), c = w.c, plusN = (k, n) => { if (n > 0) c[k] = (c[k] || 0) + n; };
        const before = Math.min(COIN.dayMax, Math.floor(t.pts / COIN.per));
        t.pts += Math.max(0, Math.round(g.score || 0));
        const points = Math.min(COIN.dayMax, Math.floor(t.pts / COIN.per)) - before;
        if (g.words > 0) plusN('games', 1);
        plusN('pts', Math.round(g.score || 0));
        for (const k of ['words', 'rare', 'long', 'perf', 'fresh']) plusN(k, g[k]);
        if (g.daily) plusN('daily', 1);
        const list = tasksOf(day), fin = list.filter((x) => !w.done.includes(x.k) && (c[x.k] || 0) >= x.n), done = fin.map((x) => x.k);
        w.done = w.done.concat(done);
        const all = done.length > 0 && list.every((x) => w.done.includes(x.k));
        const bonus = g.promoted ? COIN.title : 0;
        const total = points + fin.reduce((a, x) => a + x.c, 0) + (all ? COIN.allTasks : 0) + bonus;
        P.coins.i += total; save();
        return { points, tasks: done, all, bonus, total };
      },
      /** Harf Odası derecesi: günde en çok 3 kez */
      coinBadge(day, kind) { const c = this.coinToday(day).c, n = COIN.badge[kind] || 0; if (!n || (c.badge || 0) >= COIN.badgeMax) return 0; c.badge = (c.badge || 0) + 1; P.coins.i += n; save(); return n; },
      /** Seri koruması: aynı anda en çok 1 tane durur */
      buyFreeze() { const d = P.daily; if (d.freeze >= 1 || !this.spendCoins(COIN.price.freeze)) return false; d.freeze = 1; d.fb = (d.fb || 0) + 1; save(); return true; },
      buySkin(id, price) { if (P.skins[id] || !this.spendCoins(price)) return false; P.skins[id] = Date.now(); save(); return true; },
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
      /** Haftanın görevleri tamamlandı: hafta bir kez işlenir, puanı toplam puana girer (oyun sayısı ve rekor değişmez) */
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

  root.Meta = { BY_LANG, COIN, TASKS, tasksOf, weekOf, weekDay, create, titleOf, dailyRankOf, TITLES, DAILY_RANKS, dayNum };
})(typeof window !== 'undefined' ? window : globalThis);
