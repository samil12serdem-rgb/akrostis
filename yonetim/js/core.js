/* Harfüzyon — çekirdek mantık (DOM yok). Tarayıcıda window.Core, Node'da globalThis.Core.
 * Veri: root.AKROSTIS_DATA = { tiers: { "1": "ev su ...", ..., "0": "..." }, mains: "kedi masa ...", related: { kedi: [...] } }
 *   tiers: nadirlik kademesi -> boşlukla ayrılmış kök kelimeler. 1 çok yaygın ... 10 çok nadir, 0 = frekansı bilinmiyor.
 */
(function (root) {
  'use strict';

  // ---------- Türkçe harf işlemleri ----------
  const lower = (s) => String(s).toLocaleLowerCase('tr-TR');
  const upper = (s) => String(s).toLocaleUpperCase('tr-TR');
  // Şapkalı harfleri düzleştir; birleşik nokta (i̇) gibi kalıntıları temizle.
  const normalize = (s) =>
    lower(String(s).normalize('NFC').trim())
      .replace(/[âà]/g, 'a').replace(/[îì]/g, 'i').replace(/[ûù]/g, 'u')
      .replace(/̇/g, '');
  const LETTERS_RE = /^[abcçdefgğhıijklmnoöprsştuüvyz]+$/;
  const firstChar = (w) => (w ? w[0] : ''); // Türkçe harflerin hepsi tek UTF-16 birimi
  const isTurkishWord = (w) => LETTERS_RE.test(w);

  // ---------- Kurallar ----------
  const RULES = {
    // Puan — bkz. scoreWord ve docs/PUANLAMA.md
    rarityTable: [0, 10, 14, 20, 30, 45, 65, 90, 120, 160, 200], // kademe 1..10 → nadirlik puanı
    unknownRarity: 8,        // derlemlerde hiç geçmeyen sözlük kelimesi
    unknownDerivedRarity: 5, // …ama fiilden kolay türetilmiş (-ma, -ış) ise
    relatedBonus: 30,        // ana kelimeyle anlam ilişkisi (KeNet / eş anlamlılar)
    speedMax: 20,            // en hızlı cevapta hız puanı
    speedGrace: 3,           // bu süreye kadar tam hız puanı (sn)
    speedWindow: 12,         // sonra bu sürede sıfıra iner (sn)
    comboStep: 0.1,
    comboCap: 10,            // seri çarpanı en fazla ×2
    goldMult: 2,             // altın harf
    goldChance: 0.4,         // 2. turdan itibaren bir kelimede altın harf olma olasılığı
    hintsPerWord: 1,         // Aşama 17: her ana kelimede 1 ücretsiz ipucu (puan düşmez)
    dailyLengths: [4, 4, 5, 5, 6, 6, 7, 8], // 2.0: günün oyunu 8 kelime, her kelimede bir altın harf
    passesPerWord: 1,        // Aşama 17: her ana kelimede 1 ücretsiz pas (puan düşmez, seri sıfırlanır)
    wordBonusPerLetter: 15, // kelimenin tüm harflerini hatasız bitirince harf başına bonus
    maxStrikes: 3,
    lifeOnCleanWord: true,  // kusursuz kelime serisi hak geri verir (en fazla maxStrikes)
    cleanWordsForLife: 3,   // kaç kusursuz kelimede 1 hak
    // 2.0: aynı kelimeyi başka oyunlarda tekrar kullanınca nadirlik puanı düşer (Osman'ın kararı: kişisel düşüş).
    reuseStep: 0.1,         // her tekrar ilk nadirlik puanının %10'unu götürür
    reuseFloor: 1 / 3,      // ama ilk puanın üçte birinin altına inmez (150 → 50)
    timeoutCostsLife: true, // 2.0: süre dolunca oyun bitmez, 1 hak gider (günlükte hak gitmez, harf boş kalır)
    // Aşama 14: harf başına süre tablosu [bu tura kadar, saniye] — Osman'ın belirlediği değerler
    timeTable: [[2, 16], [5, 15], [7, 14], [9, 13], [11, 11], [19, 10], [Infinity, 8]],
    timeStart: 16,          // ilk tur harf başına süre (sn)
    hardLetterBonus: 0.6,   // az kelimeli harflere en fazla bu oranda ek süre
    typoGrace: true,        // sözlükteki bir kelimeye 1 harf uzaktaysa hak yemez, öneri gösterilir
    minMainLen: 3,
    maxMainLen: 8
  };

  // ---------- Veri ----------
  const DICT = new Map();          // kelime -> kademe (0..10)
  let MAIN_WORDS = [];
  const RELATED = new Map();       // ana kelime -> Set(kelime)
  const BY_LEN = new Map();        // uzunluk -> ana kelimeler (sıklık sırasıyla)
  const RANK = new Map();          // ana kelime -> sıklık sırası (0 en yaygın)
  const LETTER_TIME = new Map();   // baş harf -> süre çarpanı (1 … 1+hardLetterBonus)

  const HIDDEN = new Set();        // ekranda kendiliğinden gösterilmeyen kelimeler (scripts/gosterilmeyen.txt)
  const BLOCKED = new Set();       // küfür/argo/cinsellik: yazılsa da kabul edilmez (scripts/yasakli.txt)
  // Sözlükte olmayan ama açıkça küfür/cinsellik kökü taşıyan girişler (çekimli, uydurma yazımlar): hak yemez, kabul de edilmez
  const BLOCKED_STEM = /^(?:amc[ıi]k|amk|aq|siki[şsl]|sikt|sikey|sikim|orospu|yarr?a[kğ]|pezeven|kahpe|puşt|ibne|göt(?!ür)|piç|porno|taşş?a[kğ]|yavşa[kğ]|kaltak|sürtü[kğ]|gavat|kevaşe)/;

  function load(data) {
    DICT.clear(); RELATED.clear(); BY_LEN.clear(); RANK.clear(); LETTER_TIME.clear(); HIDDEN.clear(); BLOCKED.clear();
    for (const w of String((data && data.hidden) || '').split(/\s+/)) if (w) HIDDEN.add(normalize(w));
    for (const w of String((data && data.blocked) || '').split(/\s+/)) if (w) { BLOCKED.add(normalize(w)); HIDDEN.add(normalize(w)); }
    const tiers = (data && data.tiers) || {};
    // Önce yaygın kademeler: bir kelime iki kademede varsa küçük (yaygın) olan geçerli
    const order = Object.keys(tiers).map(Number).sort((a, b) => (a === 0) - (b === 0) || a - b);
    for (const t of order) {
      for (const raw of String(tiers[t]).split(/\s+/)) {
        const w = normalize(raw);
        if (w && isTurkishWord(w) && !DICT.has(w)) DICT.set(w, t);
      }
    }
    MAIN_WORDS = String((data && data.mains) || '').split(/\s+/).map(normalize)
      .filter((w) => w && !w.includes('ğ') && DICT.has(w) && !HIDDEN.has(w) &&
        w.length >= RULES.minMainLen && w.length <= RULES.maxMainLen);
    MAIN_WORDS = [...new Set(MAIN_WORDS)];
    MAIN_WORDS.forEach((w, i) => RANK.set(w, i));
    // Harf zorluğu: o harfle başlayan yaygın (kademe 1-5) kelime sayısı azsa süre uzar
    const cnt = new Map();
    for (const [w, t] of DICT) if (t >= 1 && t <= 5) cnt.set(w[0], (cnt.get(w[0]) || 0) + 1);
    const avg = [...cnt.values()].reduce((a, b) => a + b, 0) / Math.max(cnt.size, 1);
    for (const [l, n] of cnt) {
      LETTER_TIME.set(l, Math.min(1 + RULES.hardLetterBonus, Math.max(1, Math.pow(avg / n, 0.35))));
    }
    for (const w of MAIN_WORDS) {
      if (!BY_LEN.has(w.length)) BY_LEN.set(w.length, []);
      BY_LEN.get(w.length).push(w);
    }
    const rel = (data && data.related) || {};
    for (const [k, list] of Object.entries(rel)) {
      const key = normalize(k);
      const arr = Array.isArray(list) ? list : String(list).split(/\s+/);
      const set = new Set(arr.map(normalize).filter((w) => w && w !== key));
      if (set.size) RELATED.set(key, set);
    }
    api.MAIN_WORDS = MAIN_WORDS;
    return { words: DICT.size, mains: MAIN_WORDS.length, related: RELATED.size };
  }

  const isRelated = (main, w) => {
    const s = RELATED.get(main);
    return !!(s && s.has(w));
  };
  // Kademe 0 = sözlükte var ama 6 derlemin hiçbirinde (~290 milyon kelime) geçmiyor: tanım gereği nadir.
  // İstisna: fiilden kolayca türetilen -ma/-me/-ış/-iş… biçimleri (tanıtış, salçalama) orta kademe sayılır,
  // yoksa her fiile ek getirerek bedava "nadir" puan toplanırdı.
  const PRODUCTIVE_END = /(?:m[ae]|[ıiuü]ş|[ıiuü]m|l[ae]t)$/;
  const rarityOf = (w) => {
    const t = DICT.get(w);
    if (t === undefined) return null;
    if (t === 0) return PRODUCTIVE_END.test(w) ? RULES.unknownDerivedRarity : RULES.unknownRarity;
    return Math.min(Math.max(t, 1), 10);
  };
  // Nadirlik adı (arayüz ve defter için)
  const RARITY_LABELS = [
    { min: 9, key: 'hazine', name: 'hazine' },
    { min: 7, key: 'cok', name: 'çok nadir' },
    { min: 5, key: 'nadir', name: 'nadir' },
    { min: 3, key: 'bilinen', name: 'bilinen' },
    { min: 1, key: 'yaygin', name: 'yaygın' }
  ];
  const rarityLabel = (r) => RARITY_LABELS.find((x) => r >= x.min) || RARITY_LABELS[RARITY_LABELS.length - 1];

  // ---------- Puan ----------
  // Nadirlik ana puandır (dışbükey tablo: nadir kelime yaygının 10-20 katı).
  // Seri çarpanı sadece nadirlik + akrabaya uygulanır; hız küçük bir ektir. Altın harf hepsini ×2 yapar.
  const rarityPoints = (r) => RULES.rarityTable[Math.min(Math.max(Math.round(r), 1), 10)];
  const comboMult = (streak) => 1 + RULES.comboStep * Math.min(Math.max(streak, 0), RULES.comboCap);
  const speedPoints = (sec) => {
    const x = 1 - Math.max(0, sec - RULES.speedGrace) / RULES.speedWindow;
    return Math.round(RULES.speedMax * Math.min(1, Math.max(0, x)));
  };
  // 2.0: kişisel düşüş. uses = bu kelimeyi önceki oyunlarda kaç kez kullandığın (0 = ilk kez).
  const reusedPoints = (base, uses) => {
    const n = Math.max(0, uses | 0);
    if (!n) return base;
    const floor = Math.max(1, Math.round(base * RULES.reuseFloor));
    return Math.max(floor, base - Math.round(base * RULES.reuseStep) * n);
  };
  function scoreWord({ rarity, related, seconds, streak, gold = false, uses = 0 }) {
    const full = rarityPoints(rarity);
    const r = reusedPoints(full, uses);
    const b = related ? RULES.relatedBonus : 0;
    const s = speedPoints(seconds);
    const m = comboMult(streak);
    const g = gold ? RULES.goldMult : 1;
    return { rarity: r, rarityFull: full, related: b, speed: s, mult: m, gold: g, total: Math.round(((r + b) * m + s) * g) };
  }

  // ---------- Yazım hatası yakını ----------
  // w'ye tek düzenleme (silme, ekleme, değiştirme, yer değiştirme) uzaklıktaki sözlük kelimesi.
  // Baş harf korunur (aynı harfle başlamalı). En yaygın (kademesi en küçük) aday döner.
  const ALPHA = 'abcçdefgğhıijklmnoöprsştuüvyz';
  function nearestWord(w, letter, main, used) {
    if (w.length < 3) return null;
    let best = null, bestTier = 99;
    const consider = (c) => {
      if (c[0] !== letter || c === main || (used && used.has(c)) || HIDDEN.has(c)) return;
      const t = DICT.get(c);
      if (t === undefined) return;
      const rank = t === 0 ? 11 : t;
      if (rank < bestTier) { best = c; bestTier = rank; }
    };
    for (let i = 0; i < w.length; i++) {
      consider(w.slice(0, i) + w.slice(i + 1));                                    // silme
      if (i < w.length - 1) consider(w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2)); // yer değiştirme
      for (const ch of ALPHA) {
        if (ch !== w[i]) consider(w.slice(0, i) + ch + w.slice(i + 1));            // değiştirme
        consider(w.slice(0, i) + ch + w.slice(i));                                 // ekleme
      }
    }
    for (const ch of ALPHA) consider(w + ch);
    return best;
  }

  // ---------- Çekimli form → kök ----------
  // Puan verilmez ama hak da yenmez: oyuncuya kökü yazması söylenir. Kuyruk Türkçe çekim eki
  // kalıbına uymalı (uydurma kelimeler hak yemeye devam etsin diye).
  const NOUN_TAIL = new RegExp('^(?:l[ae]r)?(?:[ıiuü]m[ıiuü]z|[ıiuü]n[ıiuü]z|s[ıiuü]|[ıiuü]m|[ıiuü]n|[ıiuü]|m|n|l[ae]r[ıi])?' +
    '(?:n?d[ae]n|n?t[ae]n|n?d[ae]|n?t[ae]|[yn]?[ae]|[yn]?[ıiuü]|n[ıiuü]n|[ıiuü]n|y?l[ae]|c[ae]|ç[ae]|d[ae]ki|t[ae]ki|ki)?' +
    '(?:d[ıiuü]r|t[ıiuü]r|y?d[ıiuü]|y?m[ıiuü]ş|s[ıiuü]n|y[ıiuü]m|y[ıiuü]z|s[ıiuü]n[ıiuü]z)?$');
  const VERB_TAIL = new RegExp('^(?:[ıiuü]?yor|m[ıiuü]yor|m[ae]l[ıi]|y?[ae]m[ae]z|y?[ae]m[ae]|d[ıiuü]|t[ıiuü]|y?[ae]c[ae][kğ]|[ae]r|[ıiuü]r|r|m[ıiuü]ş|y?[ae]bil[ıiuü]r|' +
    'm[ae]z|m[ae]d[ıiuü]|m[ae]y[ıiuü]p|m[ae]|y?[ıiuü]p|y?[ae]n|m[ae]k|y?[ae]l[ıi]m|s[ae]|y?[ae])' +
    '(?:d[ıiuü]|t[ıiuü]|m[ıiuü]ş|s[ae])?' +
    '(?:[ıiuü]?m|y[ıiuü]m|s[ıiuü]n|[ıiuü]z|y[ıiuü]z|s[ıiuü]n[ıiuü]z|l[ae]r|n[ıiuü]z|k|n)?$');
  // Sıfat-fiil + iyelik/hâl: olduğunu, yaptığım, geleceğini, gelen(ler)i
  const PART_TAIL = new RegExp('^(?:d[ıiuü][kğ]|t[ıiuü][kğ]|y?[ae]c[ae][kğ]|y?[ae]n(?:l[ae]r)?)' +
    '(?:[ıiuü]m[ıiuü]z|[ıiuü]n[ıiuü]z|l[ae]r[ıi]|[ıiuü]m|[ıiuü]n|[ıiuü])?' +
    '(?:n?d[ae]n|n?d[ae]|[yn]?[ae]|[yn]?[ıiuü]|n[ıiuü]n|y?l[ae])?$');
  const SOFT = { b: 'p', c: 'ç', d: 't', ğ: 'k', g: 'k' };
  // Önce isim kökü (en uzun), yoksa fiil (mastar) aranır: ağaçlar → ağaç (ağaçlamak değil)
  function rootOf(w) {
    let verb = null;
    for (let L = w.length - 1; L >= 2; L--) {
      const p = w.slice(0, L), tail = w.slice(L);
      if (tail.length > 10) break;
      const soft = SOFT[p[L - 1]] ? p.slice(0, -1) + SOFT[p[L - 1]] : null;
      if (NOUN_TAIL.test(tail)) {
        if (DICT.has(p)) return p;
        if (soft && DICT.has(soft)) return soft;
      }
      if (!verb && (VERB_TAIL.test(tail) || PART_TAIL.test(tail))) {
        const stems = soft ? [p, soft] : [p];
        // -yor önünde a/e daralır: isti-yor → iste-mek, söylü-yor → söyle-mek
        if (/^yor/.test(tail) && /[ıiuü]$/.test(p)) stems.push(p.slice(0, -1) + 'a', p.slice(0, -1) + 'e');
        for (const stem of stems) {
          for (const inf of [stem + 'mak', stem + 'mek']) if (!verb && DICT.has(inf)) verb = inf;
        }
      }
    }
    return verb;
  }

  // ---------- Yasaklı kelimeler ----------
  const isBlocked = (w) => BLOCKED.has(w) || (!DICT.has(w) && BLOCKED_STEM.test(w));

  // ---------- Doğrulama ----------
  // strike: true → hata hakkı yer. Yazım/kural hataları (harf, tekrar, ana kelime) hak yemez.
  function validate(input, { letter, main, used }) {
    const w = normalize(input);
    if (!w) return { ok: false, reason: 'empty', strike: false };
    if (!isTurkishWord(w)) return { ok: false, reason: 'chars', strike: false, word: w };
    if (firstChar(w) !== letter) return { ok: false, reason: 'letter', strike: false, word: w };
    if (w === main) return { ok: false, reason: 'main', strike: false, word: w };
    if (used && used.has(w)) return { ok: false, reason: 'used', strike: false, word: w };
    if (w.length < 2) return { ok: false, reason: 'short', strike: false, word: w };
    if (isBlocked(w)) return { ok: false, reason: 'blocked', strike: false, word: w };
    if (!DICT.has(w)) {
      const root = rootOf(w);
      if (root && BLOCKED.has(root)) return { ok: false, reason: 'blocked', strike: false, word: w };
      const near = RULES.typoGrace ? nearestWord(w, letter, main, used) : null;
      // İkisi de varsa: yazım adayı belirgin şekilde daha yaygınsa onu öner (kalme → kalem, 'kal' değil)
      const tierOf = (x) => { const t = DICT.get(x); return t === 0 ? 11 : t; };
      if (near && (!root || tierOf(near) + 1 < tierOf(root))) {
        return { ok: false, reason: 'typo', strike: false, word: w, suggestion: near };
      }
      if (root) return { ok: false, reason: 'inflected', strike: false, word: w, suggestion: root };
      return { ok: false, reason: 'unknown', strike: true, word: w };
    }
    return { ok: true, word: w, rarity: rarityOf(w), related: isRelated(main, w) };
  }

  // ---------- Zorluk ----------
  const HARD = new Set([...'çöşüjvyz']);
  const hardCount = (w) => { let n = 0; for (const c of w) if (HARD.has(c)) n++; return n; };
  // Tur numarasına (0'dan) göre ana kelime uzunluk aralığı. Aşama 12: her turda değil, kademe kademe uzar;
  // en uzun 7-8 harf (süre de kısaldığı için daha uzunu insan için yorucu).
  //   1-4. tur: 3-4 harf · 5-9: 4-5 · 10-15: 5-6 · 16-22: 5-7 · 23. turdan sonra: 6-8 (çoğu 7-8)
  const LENGTH_STEPS = [[4, [3, 4]], [9, [4, 5]], [15, [5, 6]], [22, [5, 7]], [Infinity, [6, 8]]];
  const lengthRange = (round) => LENGTH_STEPS.find(([until]) => Math.max(0, round) < until)[1];
  // Harf başına süre (sn), Osman'ın belirlediği tablo (Aşama 14): tur → saniye.
  //   1-2: 16 · 3-5: 15 · 6-7: 14 · 8-9: 13 · 10-11: 11 · 12-19: 10 · 20. turdan sonra hep 8
  // Az kelimeli harflerde (J, Ü…) üstüne ek süre gelir (letterFactor). 0,5 sn'ye yuvarlanır.
  const baseSeconds = (round) => {
    const tur = Math.max(0, round) + 1;
    const row = RULES.timeTable.find(([until]) => tur <= until);
    return row ? row[1] : RULES.timeTable[RULES.timeTable.length - 1][1];
  };
  const letterFactor = (letter) => LETTER_TIME.get(letter) || 1;
  const secondsPerLetter = (round, letter) => Math.round(baseSeconds(round) * letterFactor(letter) * 2) / 2;

  // Ana kelimeler sıklığa göre sıralı gelir. İlk turlarda sadece en yaygınlar sorulur,
  // havuz tur ilerledikçe genişler (az bilinen kelimeler ancak ileride çıkar).
  const rankLimit = (round) => 600 + 250 * Math.max(0, round);

  function pickMain(round, rng = Math.random, recent = []) {
    const [lo, hi] = lengthRange(round);
    const recentSet = new Set(recent);
    const maxRank = rankLimit(round);
    let pool = [];
    for (let L = lo; L <= hi; L++) {
      for (const w of BY_LEN.get(L) || []) if (!recentSet.has(w) && RANK.get(w) < maxRank) pool.push(w);
    }
    // 6-8 harf kademesinde 7-8 harfliler ağır bassın (6 harflilerin yarısı elenir)
    if (hi >= 8) pool = pool.filter((w) => w.length > 6 || rng() < 0.5);
    if (pool.length < 20) {
      for (let L = lo; L <= hi; L++) for (const w of BY_LEN.get(L) || []) if (!recentSet.has(w) && !pool.includes(w)) pool.push(w);
    }
    if (!pool.length) pool = MAIN_WORDS.filter((w) => !recentSet.has(w));
    if (!pool.length) pool = MAIN_WORDS;
    const hardBias = Math.min(round * 0.2, 2.5);
    let total = 0;
    const weights = pool.map((w) => { const x = 1 + hardCount(w) * hardBias; total += x; return x; });
    let x = rng() * total;
    for (let i = 0; i < pool.length; i++) { x -= weights[i]; if (x < 0) return pool[i]; }
    return pool[pool.length - 1];
  }

  // ---------- Tohumlu rastgelelik ve günün oyunu ----------
  const hash = (str) => { let h = 2166136261; for (const c of str) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  function rngFor(seed) { // mulberry32
    let a = typeof seed === 'number' ? seed >>> 0 : hash(String(seed));
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (d = new Date()) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  // Herkese aynı: tarih tohumuyla 5 yaygın ana kelime ve altın harf yerleri
  // 2.0: herkesin günü bu kelimelerle açılmasın (Günün Akrostişi neşeli kalsın); admin paneli ileride elle değiştirebilecek
  const DAILY_AVOID = new Set('afet savaş kaza deprem yangın sel hastalık hasta mezar silah bomba kurşun kan yara ağrı acı kavga hapis cezaevi zehir virüs mikrop kanser tabut düşman ordu asker tank füze'.split(' '));
  function dailyPlan(key) {
    const rng = rngFor('akrostis:' + key);
    const words = [], gold = [];
    for (const L of RULES.dailyLengths) {
      const pool = (BY_LEN.get(L) || []).filter((w) => RANK.get(w) < 1500 && !words.includes(w) && !DAILY_AVOID.has(w));
      const w = pool.length ? pool[Math.floor(rng() * pool.length)] : (BY_LEN.get(L) || MAIN_WORDS)[0];
      words.push(w);
      gold.push(Math.floor(rng() * w.length)); // 2.0: her kelimede bir ×2
    }
    return { key, words, gold };
  }
  // Sonsuz oyunda altın harf: ilk turda yok, sonra goldChance olasılıkla bir harf
  const goldIndex = (round, word, rng = Math.random) =>
    round >= 1 && rng() < RULES.goldChance ? Math.floor(rng() * word.length) : -1;

  // İpucu: önce ana kelimenin akrabası, yoksa bilinen ama sıradan olmayan (kademe 3-5) bir kelime.
  function hintFor(main, letter, used) {
    const ok = (w) => w[0] === letter && w !== main && !(used && used.has(w)) && w.length >= 3 && DICT.has(w) && !HIDDEN.has(w);
    const rel = [...(RELATED.get(main) || [])].filter(ok);
    if (rel.length) {
      rel.sort((a, b) => (DICT.get(a) || 11) - (DICT.get(b) || 11));
      return { word: rel[0], related: true };
    }
    let best = null;
    for (const [w, t] of DICT) {
      if (t >= 3 && t <= 5 && ok(w) && (!best || t > DICT.get(best))) { best = w; if (t === 5) break; }
    }
    return best ? { word: best, related: false } : null;
  }

  const api = {
    lower, upper, normalize, firstChar, isTurkishWord, RULES, DICT, RELATED, MAIN_WORDS,
    load, isRelated, isBlocked, BLOCKED, nearestWord, rootOf, rarityOf, rarityLabel, rarityPoints, reusedPoints, comboMult, speedPoints, scoreWord, validate,
    dayKey, rngFor, dailyPlan, hintFor, goldIndex,
    hardCount, lengthRange, secondsPerLetter, baseSeconds, letterFactor, pickMain, rankLimit, RANK
  };
  root.Core = api;
  if (root.AKROSTIS_DATA) load(root.AKROSTIS_DATA);
})(typeof window !== 'undefined' ? window : globalThis);
