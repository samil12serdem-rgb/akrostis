/* Harfüzyon — kalıcı ilerleme (DOM yok): kelime defteri, XP/unvan, günün oyunu serisi, istatistik.
 * Tarayıcıda window.Meta, Node'da globalThis.Meta. Depolama hata verirse (gizli mod) bellekte çalışır.
 */
(function (root) {
  'use strict';

  const KEY = 'akrostis.profile';
  const BEST_KEY = 'akrostis.best'; // sonsuz oyun rekoru (eski sürümlerle aynı anahtar; save() günceller)

  // Unvan basamakları: toplam puan (XP) ile yükselir — uzun vadeli hedef
  const TITLES = [
    { xp: 0, name: 'Acemi' },
    { xp: 2000, name: 'Meraklı' },
    { xp: 8000, name: 'Kalem' },
    { xp: 25000, name: 'Söz Ustası' },
    { xp: 60000, name: 'Şair' },
    { xp: 120000, name: 'Divan Şairi' },
    { xp: 250000, name: 'Üstat' }
  ];
  // Günün oyunu derecesi (Spelling Bee merdiveni gibi): skora göre.
  // Ayar: 27 harfin hepsine hızlı, hatasız ama YAYGIN kelime ≈ 1.700 → en fazla 'Harika'.
  // 'Usta' ve 'Dahi' ancak nadir kelimelerle (çoğunlukla 'çok nadir' ≈ 4.000+).
  const DAILY_RANKS = [
    { min: 0, name: 'Isınma' },
    { min: 400, name: 'İyi' },
    { min: 900, name: 'Güzel' },
    { min: 1500, name: 'Harika' },
    { min: 2500, name: 'Usta' },
    { min: 3600, name: 'Dahi' }
  ];

  const titleOf = (xp) => {
    let i = 0;
    while (i + 1 < TITLES.length && xp >= TITLES[i + 1].xp) i++;
    const cur = TITLES[i], next = TITLES[i + 1] || null;
    const progress = next ? (xp - cur.xp) / (next.xp - cur.xp) : 1;
    return { index: i, name: cur.name, next: next && next.name, toNext: next ? next.xp - xp : 0, progress };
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
      stats: { bestWord: null, bestCombo: 0, wordsTyped: 0 },
      daily: { last: null, streak: 0, best: 0, freeze: 0, results: {} }
    };
  }

  function create(storage) {
    let mem = null;
    const read = () => {
      try {
        const raw = storage && storage.getItem(KEY);
        const p = raw ? JSON.parse(raw) : null;
        const f = fresh();
        if (p && p.v === 1) {
          Object.assign(f, p);
          f.stats = Object.assign(fresh().stats, p.stats);
          f.daily = Object.assign(fresh().daily, p.daily);
        }
        // Not: profil yokken 'akrostis.best' eski (Aşama 1-2) puan formülünden kalmadır; yeni puanla
        // karşılaştırılamaz (yaygın kelimeler şişiriyordu), bu yüzden taşınmaz. Profil varsa ikisi senkron.
        return f;
      } catch (e) { return mem || fresh(); }
    };
    let P = read();
    mem = P;
    const save = () => {
      mem = P;
      try {
        storage.setItem(KEY, JSON.stringify(P));
        storage.setItem(BEST_KEY, String(P.best));
      } catch (e) { /* gizli mod / kota: bellekte kalır */ }
    };

    return {
      get profile() { return P; },
      titleOf, dailyRankOf, TITLES, DAILY_RANKS,

      /** Defter: kelime ilk kez bulunduysa true. */
      addWord(word, rarity, points) {
        const isNew = !(word in P.words);
        if (isNew || rarity > P.words[word]) P.words[word] = rarity;
        P.stats.wordsTyped++;
        if (!P.stats.bestWord || points > P.stats.bestWord.points) P.stats.bestWord = { word, points };
        return isNew;
      },
      /** Oyun sonu: XP ve unvan değişimi. */
      endGame({ score, mode, bestCombo = 0 }) {
        const before = titleOf(P.xp);
        P.xp += Math.max(0, Math.round(score));
        P.games++;
        if (bestCombo > P.stats.bestCombo) P.stats.bestCombo = bestCombo;
        let newBest = false;
        if (mode === 'endless' && score > P.best) { P.best = score; newBest = score > 0; }
        const after = titleOf(P.xp);
        save();
        return { before, after, promoted: after.index > before.index, newBest };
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
        list.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'tr'));
        return { total: list.length, counts, top: list.slice(0, 200) };
      },
      save,
      reset() { P = fresh(); save(); }
    };
  }

  /** Paylaşım metni: harf başına kare. Kelimeler görünmez (başkasının oyununu bozmaz). */
  function shareText({ key, score, rank, streak, grid }) {
    const [y, m, d] = key.split('-').map(Number);
    const months = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
    const sq = { miss: '⬜', yaygin: '⬛', bilinen: '⬛', nadir: '🟦', cok: '🟦', hazine: '🟨' };
    const rows = grid.map((row) => row.map((c) => sq[c] || '⬜').join(''));
    return `Harfüzyon · ${d} ${months[m - 1]} ${y}\n${score.toLocaleString('tr-TR')} puan · ${rank}` +
      (streak > 1 ? ` · ${streak} gün seri` : '') + '\n' + rows.join('\n');
  }

  root.Meta = { create, titleOf, dailyRankOf, shareText, TITLES, DAILY_RANKS, dayNum };
})(typeof window !== 'undefined' ? window : globalThis);
