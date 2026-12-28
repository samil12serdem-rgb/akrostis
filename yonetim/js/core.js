/* Harfüzyon — çekirdek mantık (DOM yok). Tarayıcıda window.Core, Node'da globalThis.Core.
 * Veri: root.AKROSTIS_DATA = { tiers: { "1": "ev su ...", ..., "0": "..." }, mains: "kedi masa ...", related: { kedi: [...] } }
 *   tiers: nadirlik kademesi -> boşlukla ayrılmış kök kelimeler. 1 çok yaygın ... 10 çok nadir, 0 = frekansı bilinmiyor.
 * İngilizce veri (AKROSTIS_DATA_EN, lang: 'en') yüklenirse kurallar İngilizce olur: "house:fgq" kökün çekim kodlarını taşır (SUFFIX),
 * çekimli kelime kabul edilir ama kökü sayılır. Dil seçimi: js/dil.js.
 */
(function (root) {
  'use strict';

  // ---------- Türkçe harf işlemleri ----------
  let EN = false;                  // yüklenen sözlüğün dili (load)
  const loc = () => (EN ? 'en-US' : 'tr-TR');
  const lower = (s) => String(s).toLocaleLowerCase(loc());
  const upper = (s) => String(s).toLocaleUpperCase(loc());
  // Şapkalı harfleri düzleştir; birleşik nokta (i̇) gibi kalıntıları temizle.
  // İngilizcede aksanlar düşer (café → cafe); Türkçe klavyeyle yazılan ı da i sayılır.
  const normalize = (s) => EN
    ? lower(String(s).trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '')).replace(/ı/g, 'i')
    : lower(String(s).normalize('NFC').trim())
      .replace(/[âà]/g, 'a').replace(/[îì]/g, 'i').replace(/[ûù]/g, 'u')
      .replace(/̇/g, '');
  const LETTERS_RE = /^[abcçdefgğhıijklmnoöprsştuüvyz]+$/, LETTERS_EN = /^[a-z]+$/;
  const firstChar = (w) => (w ? w[0] : ''); // Türkçe harflerin hepsi tek UTF-16 birimi
  const isWord = (w) => (EN ? LETTERS_EN : LETTERS_RE).test(w);

  // ---------- Kurallar ----------
  const RULES = {
    // Puan — bkz. scoreWord ve docs/PUANLAMA.md
    rarityTable: [0, 10, 14, 20, 30, 45, 65, 90, 120, 160, 200], // kademe 1..10 → nadirlik puanı
    rarityTableEn: [0, 10, 20, 30, 45, 65, 90, 120, 120, 160, 160], // İngilizce daha cömert: orta kademeler bir basamak yukarıda, tavan 160 (sunucu: word_cap)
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
    hintMinLetters: 3,       // 2.0.3: ipucunda en az bu kadar harf açılır
    // 2.0.3: ipucu ve pas artık her kelimede yenilenmez, cüzdandan harcanır (js/meta.js START, PLUS).
    // Sonsuz oyunda bir oyunun puanı bu eşikleri geçince cüzdana eklenir; başka yerde ve günlük olarak verilmez.
    rewards: [{ at: 3000, hint: 1, pass: 0 }, { at: 30000, hint: 0, pass: 1 }, { at: 50000, hint: 1, pass: 1 }], // 2.0.4: ilk ipucu 10.000 yerine 3.000'de
    dailyLengths: [4, 4, 5, 5, 6, 6, 7, 8], // 2.0: günün oyunu 8 kelime, her kelimede bir altın harf
    wordBonusPerLetter: 15, // kelimenin tüm harflerini hatasız bitirince harf başına bonus
    maxStrikes: 3,
    lifeOnCleanWord: true,  // kusursuz kelime serisi can geri verir (en fazla maxStrikes)
    cleanWordsForLife: 3,   // kaç kusursuz kelimede 1 can
    // 2.0: aynı kelimeyi başka oyunlarda tekrar kullanınca nadirlik puanı düşer (Osman'ın kararı: kişisel düşüş).
    reuseStep: 0.1,         // her tekrar ilk nadirlik puanının %10'unu götürür
    reuseFloor: 1 / 3,      // ama ilk puanın üçte birinin altına inmez (150 → 50)
    timeoutCostsLife: true, // 2.0: süre dolunca oyun bitmez, 1 can gider (2.0.3: günlükte de)
    // Aşama 14: harf başına süre tablosu [bu tura kadar, saniye] — Osman'ın belirlediği değerler
    timeTable: [[2, 16], [5, 15], [7, 14], [9, 13], [11, 11], [19, 10], [Infinity, 8]],
    timeStart: 16,          // ilk tur harf başına süre (sn)
    hardLetterBonus: 0.6,   // az kelimeli harflere en fazla bu oranda ek süre
    typoGrace: true,        // sözlükteki bir kelimeye 1 harf uzaktaysa can yemez, öneri gösterilir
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

  const FORMS = new Map();         // İngilizce: çekimli biçim -> kök (houses -> house). Türkçede boş
  // İngilizce çekim kodları (scripts/en/s5_yaz.py ile aynı)
  const SUFFIX = {
    s: (w) => w + 's', e: (w) => w + 'es', i: (w) => w.slice(0, -1) + 'ies',
    d: (w) => w + 'ed', f: (w) => w + 'd', j: (w) => w.slice(0, -1) + 'ied', k: (w) => w + w.slice(-1) + 'ed',
    g: (w) => w + 'ing', h: (w) => w.slice(0, -1) + 'ing', l: (w) => w + w.slice(-1) + 'ing',
    r: (w) => w + 'er', q: (w) => w + 'r', u: (w) => w.slice(0, -1) + 'ier', v: (w) => w + w.slice(-1) + 'er',
    t: (w) => w + 'est', w: (w) => w + 'st', x: (w) => w.slice(0, -1) + 'iest', z: (w) => w + w.slice(-1) + 'est'
  };
  const HIDDEN = new Set();        // ekranda kendiliğinden gösterilmeyen kelimeler (scripts/gosterilmeyen.txt)
  const BLOCKED = new Set();       // küfür/argo/cinsellik: yazılsa da kabul edilmez (scripts/yasakli.txt)
  // Sözlükte olmayan ama açıkça küfür/cinsellik kökü taşıyan girişler (çekimli, uydurma yazımlar): hak yemez, kabul de edilmez
  const BLOCKED_STEM = /^(?:amc[ıi]k|amk|aq|siki[şsl]|sikt|sikey|sikim|orospu|yarr?a[kğ]|pezeven|kahpe|puşt|ibne|göt(?!ür)|piç|porno|taşş?a[kğ]|yavşa[kğ]|kaltak|sürtü[kğ]|gavat|kevaşe)/;

  function load(data) {
    REVERSE = null;
    EN = !!(data && data.lang === 'en');
    HARD = new Set(EN ? 'jkquvyz' : 'çöşüjvyz');
    DAILY_AVOID = new Set((EN ? AVOID_EN : AVOID_TR).split(' '));
    FORMS.clear(); DICT.clear(); RELATED.clear(); BY_LEN.clear(); RANK.clear(); LETTER_TIME.clear(); HIDDEN.clear(); BLOCKED.clear();
    for (const w of String((data && data.hidden) || '').split(/\s+/)) if (w) HIDDEN.add(normalize(w));
    for (const w of String((data && data.blocked) || '').split(/\s+/)) if (w) { BLOCKED.add(normalize(w)); HIDDEN.add(normalize(w)); }
    const tiers = (data && data.tiers) || {};
    // Önce yaygın kademeler: bir kelime iki kademede varsa küçük (yaygın) olan geçerli
    const order = Object.keys(tiers).map(Number).sort((a, b) => (a === 0) - (b === 0) || a - b);
    for (const t of order) {
      for (const raw of String(tiers[t]).split(/\s+/)) {
        if (EN) {
          // veri zaten temiz (küçük harf, a-z): 100 bin kelimede normalize pahalı
          const i = raw.indexOf(':'), r = i < 0 ? raw : raw.slice(0, i);
          if (!r || DICT.has(r)) continue;
          DICT.set(r, t);
          if (i > 0) for (const c of raw.slice(i + 1)) { const f = SUFFIX[c](r); if (!FORMS.has(f)) FORMS.set(f, r); }
          continue;
        }
        const w = normalize(raw);
        if (w && isWord(w) && !DICT.has(w)) DICT.set(w, t);
      }
    }
    for (const x of String((data && data.irregular) || '').split(' ')) {
      const [r, list] = x.split(':');
      if (list) for (const f of list.split(',')) FORMS.set(f, r);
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
    if (t === 0) return !EN && PRODUCTIVE_END.test(w) ? RULES.unknownDerivedRarity : RULES.unknownRarity;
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
  const LABELS_EN = ['treasure', 'very rare', 'rare', 'familiar', 'common'].map((name, i) => Object.assign({}, RARITY_LABELS[i], { name }));
  const rarityLabel = (r) => { const L = EN ? LABELS_EN : RARITY_LABELS; return L.find((x) => r >= x.min) || L[L.length - 1]; };

  // ---------- Puan ----------
  // Nadirlik ana puandır (dışbükey tablo: nadir kelime yaygının 10-20 katı).
  // Seri çarpanı sadece nadirlik + akrabaya uygulanır; hız küçük bir ektir. Altın harf hepsini ×2 yapar.
  const rarityPoints = (r) => (EN ? RULES.rarityTableEn : RULES.rarityTable)[Math.min(Math.max(Math.round(r), 1), 10)];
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
  const ALPHA_TR = 'abcçdefgğhıijklmnoöprsştuüvyz', ALPHA_EN = 'abcdefghijklmnopqrstuvwxyz';
  function nearestWord(w, letter, main, used) {
    if (w.length < 3) return null;
    let best = null, bestTier = 99;
    const ALPHA = EN ? ALPHA_EN : ALPHA_TR;
    const consider = (c) => {
      const r = keyOf(c);
      if (c[0] !== letter || r === main || (used && used.has(r)) || HIDDEN.has(r)) return;
      const t = DICT.get(r);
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
  // (Yalnız Türkçe; İngilizcede çekimli biçimler FORMS ile kabul edilir.)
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
    if (EN) return null;           // geçerli çekimler zaten kabul edilir (FORMS)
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
  const isBlocked = (w) => {
    if (BLOCKED.has(keyOf(w)) || BLOCKED.has(w)) return true;
    if (DICT.has(w) || FORMS.has(w)) return false;
    if (!EN) return BLOCKED_STEM.test(w);
    // sözlükte olmayan yasaklı kelimenin çekimi: hak yemez, kabul de edilmez
    const m = w.match(/^(.{3,}?)(?:s|es|ed|d|er|r|ers|rs|ing|y|ies)$/);
    return !!m && [m[1], m[1] + 'e', m[1] + 'y', m[1].replace(/(.)\1$/, '$1')].some((x) => BLOCKED.has(x));
  };

  const isHidden = (w) => HIDDEN.has(w); // oyunun kendiliğinden göstermediği kelime (ipucu, öneri, bot)

  /** Oyunda sayılan biçim: İngilizcede çekimli kelimenin kökü (kendisi sözlükteyse kendisi), Türkçede kelimenin kendisi */
  function keyOf(w) { return DICT.has(w) ? w : FORMS.get(w) || w; }

  // ---------- Doğrulama ----------
  // word: sayılan kelime (Defter, tekrar denetimi, sunucu). shown: oyuncunun yazdığı biçim (ekranda bu görünür).
  // strike: true → hata hakkı yer. Yazım/kural hataları (harf, tekrar, ana kelime) hak yemez.
  function validate(input, { letter, main, used }) {
    const w = normalize(input);
    if (!w) return { ok: false, reason: 'empty', strike: false };
    if (!isWord(w)) return { ok: false, reason: 'chars', strike: false, word: w };
    if (firstChar(w) !== letter) return { ok: false, reason: 'letter', strike: false, word: w };
    const key = keyOf(w);
    if (key === main) return { ok: false, reason: 'main', strike: false, word: w };
    if (used && used.has(key)) return { ok: false, reason: 'used', strike: false, word: w };
    if (w.length < 2) return { ok: false, reason: 'short', strike: false, word: w };
    if (isBlocked(w)) return { ok: false, reason: 'blocked', strike: false, word: w };
    if (!DICT.has(key)) {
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
    return { ok: true, word: key, shown: w, rarity: rarityOf(key), related: isRelated(main, key) };
  }

  // ---------- Zorluk ----------
  let HARD = new Set();            // load(): dile göre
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

  /** Sonsuz oyunda ana kelimelerin seviyesi (2.0.3): -1 yeni oyuncu, 0 normal, 1 usta. Süre, uzunluk ve puan kuralları herkese aynıdır;
   *  Günün Akrostişi ve Harf Odası'nda kullanılmaz (herkese aynı kelimeler). */
  const levelOf = (P) => (!P ? 0 : P.games < 10 && P.best < 3000 ? -1 : P.games >= 20 && P.best >= 10000 ? 1 : 0);
  /** seen: önceki oyunlarda çıkan ana kelimeler (yeniden eskiye). Uygun kelimelerin en çok yarısı elenir, böylece havuz hiç daralmaz. */
  function pickMain(round, rng = Math.random, recent = [], level = 0, seen = []) {
    const [lo, hi] = lengthRange(round);
    const recentSet = new Set(recent);
    const maxRank = rankLimit(round) * (level < 0 ? 0.6 : level > 0 ? 1.5 : 1);
    let pool = [];
    for (let L = lo; L <= hi; L++) {
      for (const w of BY_LEN.get(L) || []) if (!recentSet.has(w) && RANK.get(w) < maxRank) pool.push(w);
    }
    if (seen.length) {
      const inPool = new Set(pool), drop = new Set(), max = Math.floor(pool.length / 2);
      for (const w of seen) { if (drop.size >= max) break; if (inPool.has(w)) drop.add(w); }
      pool = pool.filter((w) => !drop.has(w));
    }
    // 6-8 harf kademesinde 7-8 harfliler ağır bassın (6 harflilerin yarısı elenir)
    if (hi >= 8) pool = pool.filter((w) => w.length > 6 || rng() < 0.5);
    if (pool.length < 20) {
      for (let L = lo; L <= hi; L++) for (const w of BY_LEN.get(L) || []) if (!recentSet.has(w) && !pool.includes(w)) pool.push(w);
    }
    if (!pool.length) pool = MAIN_WORDS.filter((w) => !recentSet.has(w));
    if (!pool.length) pool = MAIN_WORDS;
    const hardBias = Math.min(round * 0.2, 2.5) * (level < 0 ? 0.4 : level > 0 ? 1.4 : 1);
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
  let DAILY_AVOID = new Set();     // load(): dile göre
  const AVOID_TR = 'afet savaş kaza deprem yangın sel hastalık hasta mezar silah bomba kurşun kan yara ağrı acı kavga hapis cezaevi zehir virüs mikrop kanser tabut düşman ordu asker tank füze';
  const AVOID_EN = 'war battle crash quake earthquake fire flood disease sick illness grave weapon bomb bullet lead blood wound pain ache fight prison jail poison virus germ cancer coffin enemy army soldier tank missile gun rifle knife death dead die kill murder crime victim funeral corpse plague slave terror hurt injury tumor abuse';
  function dailyPlan(key) {
    const rng = rngFor((EN ? 'akrostis:en:' : 'akrostis:') + key);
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

  // ---------- İpucu (2.0.3) ----------
  // İpucu kelimesi en az 4 harflidir; en az 3 harfi açılır (uzun kelimede yarısı) ve yanında anlamca yakın 2-3 kelime gelir:
  //   KAL___ (defter, silgi, yazı)
  let REVERSE = null;                // akraba kelime → ana kelimeler
  const stemOf = (w) => w.slice(0, 4);
  const hintLetters = (len) => Math.min(len - 1, Math.max(RULES.hintMinLetters, Math.ceil(len / 2)));
  /** Açılan harflerin yerleri: ilk harf hep, gerisi kelimeye dağınık. Baştan sona sıralı açılmaz (ÇATA_ değil, Ç_T_L). */
  function hintMask(len, show, rng) {
    let best = null, bestRun = 99;
    for (let t = 0; t < 12; t++) {
      const rest = Array.from({ length: len - 1 }, (_, i) => i + 1), at = [0];
      while (at.length < show && rest.length) at.push(rest.splice(Math.floor(rng() * rest.length), 1)[0]);
      at.sort((a, b) => a - b);
      let run = 1, max = 1;
      for (let i = 1; i < at.length; i++) { run = at[i] === at[i - 1] + 1 ? run + 1 : 1; if (run > max) max = run; }
      if (max < bestRun) { best = at; bestRun = max; }
      if (max === 1) break;
    }
    return best;
  }
  /** Kelimeyi anlatan 2-3 yaygın kelime (kendisi, aynı kökten olanlar, `avoid` ve gizli kelimeler hariç) */
  function cluesFor(word, avoid, max = 3) {
    if (!REVERSE) {
      REVERSE = new Map();
      for (const [m, set] of RELATED) for (const w of set) { if (!REVERSE.has(w)) REVERSE.set(w, []); REVERSE.get(w).push(m); }
    }
    const parents = REVERSE.get(word) || [];
    // yakından uzağa: kendi akrabaları, kendisini akraba sayan ana kelimeler, onların diğer akrabaları
    const groups = [[...(RELATED.get(word) || [])], parents, parents.flatMap((m) => [...RELATED.get(m)])];
    const out = [], stems = new Set([stemOf(word)]);
    for (const g of groups) {
      const list = [...new Set(g)].filter((w) => { const t = DICT.get(w); return t >= 1 && t <= 5 && w.length >= 3 && w !== avoid && !HIDDEN.has(w) && !w.startsWith(word) && !word.startsWith(w); })
        .sort((a, b) => DICT.get(a) - DICT.get(b));
      for (const w of list) { if (out.length >= max) return out; if (!stems.has(stemOf(w))) { stems.add(stemOf(w)); out.push(w); } }
    }
    return out;
  }
  /** { word, related, show (açılan harf sayısı), at (açılan harflerin yerleri), clues } ya da null. Önce ana kelimenin akrabası, yoksa akrabası bilinen yaygın bir kelime. */
  /** given: bu oyunda verilen ipuçları; aynı kökten kelime de (topluluk → toplum) verilmez */
  function hintFor(main, letter, used, rng = Math.random, given = []) {
    const stems = new Set(given.map(stemOf));
    const ok = (w) => w[0] === letter && w !== main && !(used && used.has(w)) && w.length >= 4 && DICT.has(w) && !HIDDEN.has(w) && !stems.has(stemOf(w));
    const tier = (w) => DICT.get(w) || 11;                       // 0: derlemlerde yok, en sona
    const make = (word, related, clues) => ({ word, related, show: hintLetters(word.length), at: hintMask(word.length, hintLetters(word.length), rng), clues: clues || cluesFor(word, main) });
    const rel = [...(RELATED.get(main) || [])].filter(ok).sort((a, b) => tier(a) - tier(b));
    for (const w of rel) { if (tier(w) > 5) break; const c = cluesFor(w, main); if (c.length) return make(w, true, c); }
    // akraba yok (ya da çok nadir): anlatılabilen yaygın bir kelime. Hep aynısı çıkmasın diye rastgele denenir.
    const pool = MAIN_WORDS.filter((w) => ok(w) && w.length >= 5);
    for (let i = 0; i < 12 && pool.length; i++) {
      const w = pool.splice(Math.floor(rng() * pool.length), 1)[0], c = cluesFor(w, main);
      if (c.length >= 2) return make(w, false, c);
    }
    if (rel.length) return make(rel[0], true);
    let best = null;
    for (const [w, t] of DICT) if (t >= 1 && t <= 5 && ok(w) && (!best || t > DICT.get(best))) { best = w; if (t === 5) break; }
    return best ? make(best, false) : null;
  }

  const api = {
    lower, upper, normalize, firstChar, isWord, keyOf, FORMS, get lang() { return EN ? 'en' : 'tr'; }, RULES, DICT, RELATED, MAIN_WORDS,
    load, isRelated, isBlocked, isHidden, BLOCKED, nearestWord, rootOf, rarityOf, rarityLabel, rarityPoints, reusedPoints, comboMult, speedPoints, scoreWord, validate,
    dayKey, rngFor, dailyPlan, hintFor, hintLetters, cluesFor, goldIndex,
    hardCount, lengthRange, secondsPerLetter, baseSeconds, letterFactor, pickMain, levelOf, rankLimit, RANK
  };
  root.Core = api;
  const DATA = root.AKROSTIS_DATA || root.AKROSTIS_DATA_EN;
  if (DATA) load(DATA);
})(typeof window !== 'undefined' ? window : globalThis);
