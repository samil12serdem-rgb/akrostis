// Yorumdaki kelimeleri bulur, oyunun kendi kurallarıyla puanlar, cevap taslağı yazar. Hiçbir yere göndermez.
// Yönetim panelindeki "Puan hesapla" penceresi (admin.html) ve komut satırı aracı (video/yorum-puanla.mjs) kullanır. Deneme: node video/yorum-puanla.test.mjs
// puanla(yorum, harfler): videonun harflerine göre · puanla.serbest(yorum): harf yok, her kelime kendi puanıyla · puanla.taslak(sonuç, n): cevabın n. yazılışı
// Sonuç: puanla (taslak hazır) · sohbet (puan yok) · bak (emin değil, insan karar versin; varsa "oneri" taslağı)
/** C: sözlüğü yüklenmiş js/core.js */
export function kur(C) {
  // Yorumlarda sohbet olarak geçen kelimeler: tek başlarına "oynadı" saydırmaz
  const SOHBET = new Set(`kanka kanki kardeş kardeşim kral kralsın kolay kaç kim kimse kelime kelimeler kelimesi ki keşke kesin kadar kendi katılıyorum
  efsane efsanesin eline ellerine emeğine emeğinize en eğlenceli evet e et eğer da de daha değil diye dedi devam doğru dostum dün indirdim indiriyorum indir iyi iyiymiş için ile ise ilk istiyorum
  zaten zaman zor zormuş zekice ze z k d i oyun oyunu puan puanım puanı ne bu şu o bir çok güzel olmuş harika bence benim ben sen abi abla ya mı mi mu mü ve ama var yok android`.split(/\s+/));
  const kucuk = (s) => s.toLocaleLowerCase('tr-TR');
  // Türkçe harfsiz yazanlar: "ebemkusagi", "keskul" → sözlükteki en yaygın karşılığı
  const duz = (s) => s.replace(/[çğıöşüâîû]/g, (c) => 'cgiosuaiu'['çğıöşüâîû'.indexOf(c)]);
  const DUZ = new Map(), SOHBET_DUZ = new Set([...SOHBET].map(duz)), sira = (t) => (t === 0 ? 11 : t);
  for (const [w, t] of C.DICT) { const d = duz(w), e = DUZ.get(d); if (!e || sira(t) < sira(C.DICT.get(e))) DUZ.set(d, w); }
  const coz = (w) => { w = C.normalize(w); return C.DICT.has(w) ? w : DUZ.get(duz(w)) || w; };
  const sohbetMi = (w) => SOHBET.has(w) || SOHBET_DUZ.has(duz(w));

  const ayikla = (y) => y.normalize('NFC').replace(/@[\w.]+/g, ' ').replace(/#\S+/g, ' ').replace(/https?:\S+/g, ' ').replace(/['’]\p{L}+/gu, '');
  const satir = (h, v) => (v.ok ? { harf: h, kelime: v.word, puan: C.rarityPoints(v.rarity) }
    : { harf: h, kelime: v.word, puan: 0, neden: v.reason, oneri: v.suggestion, oneriPuan: v.suggestion ? C.rarityPoints(C.rarityOf(v.suggestion)) : 0 });

  function puanla(yorum, soru) {
    const harfler = [...kucuk(soru)], tek = harfler.length === 1, ana = tek ? '' : kucuk(soru);
    const temiz = ayikla(yorum);
    // "K: kuskus", "K- kuskus", "K kuskus": etiketli yazım kesin oyundur
    const etiketli = [...temiz.matchAll(/(?:^|[\s,;.])(\p{L})\s*[:=\-–—.)…]+\s*(\p{L}{2,})/gu)].filter((m) => harfler.includes(kucuk(m[1])) && kucuk(m[2])[0] === kucuk(m[1])).length;
    const soz = (temiz.match(/\p{L}+/gu) || []).filter((w) => w.length > 1).map(coz).filter((w) => w !== ana);
    const uygun = (w, h) => w[0] === h || (duz(w[0]) === duz(h) && !C.DICT.has(w));
    const say = (w) => etiketli > 0 || !sohbetMi(w);
    // Harflere sırayla kelime dağıt; sıra bozuksa kalan harfleri herhangi bir yerden tamamla
    const yer = Array(harfler.length).fill(null), kul = new Set();
    const dene = (ok) => { let i = 0; harfler.forEach((h, n) => { if (yer[n]) return; for (let j = ok === 'sira' ? i : 0; j < soz.length; j++) if (!kul.has(j) && uygun(soz[j], h) && say(soz[j])) { yer[n] = soz[j]; kul.add(j); i = j + 1; break; } }); };
    if (tek) { // tek harf: birden çok kelime yazdıysa en yüksek puanlısı sayılır
      const a = soz.filter((w) => uygun(w, harfler[0]) && say(w)), p = (w) => (C.DICT.has(w) && !C.isBlocked(w) ? C.rarityPoints(C.rarityOf(w)) : 0);
      if (a.length) { yer[0] = a.reduce((x, y) => (p(y) > p(x) ? y : x)); soz.forEach((w, j) => { if (a.includes(w)) kul.add(j); }); }
    } else { dene('sira'); dene('serbest'); }
    const gercek = yer.filter(Boolean).length;
    const dolgu = soz.filter((w, j) => !kul.has(j) && !sohbetMi(w)).length; // oyunla ilgisiz kelimeler
    const liste = /[,\n;/+\-–•]/.test(temiz.trim());

    if (!gercek) return { durum: 'sohbet', yorum };
    // Kelimeler harf sırasıyla art arda gelmişse, ardından ne yazarsa yazsın oyundur ("… = siz hesaplayın üşendim")
    const dizi = harfler.length > 2 && soz.some((_, i) => harfler.every((h, n) => soz[i + n] && uygun(soz[i + n], h) && say(soz[i + n])) && harfler.filter((h, n) => C.DICT.has(soz[i + n])).length > harfler.length / 2);
    const K = harfler.map((h, n) => {
      if (!yer[n]) return { harf: h, bos: true };
      return satir(h, C.validate(yer[n], { letter: h, main: ana, used: new Set(yer.slice(0, n).filter(Boolean)) }));
    });
    const gecerli = K.filter((k) => k.puan > 0), toplam = gecerli.reduce((a, k) => a + k.puan, 0);
    const kufur = K.some((k) => k.neden === 'blocked') || soz.some((w) => C.isBlocked(w));
    let durum = 'puanla';
    if (kufur) durum = 'bak';
    else if (dizi) durum = gecerli.length ? 'puanla' : 'bak';
    else if (tek ? soz.length - kul.size > 3 && !etiketli : !etiketli && (gercek < 2 || dolgu > gercek * 0.5 || (gercek < harfler.length && !liste && soz.length > gercek))) durum = 'bak';
    else if (!gecerli.length && !K.some((k) => k.oneri && k.neden === 'typo')) durum = 'bak';
    return { durum, yorum, tek, kelimeler: K, toplam, kufur, cevap: durum === 'puanla' ? taslak(K, toplam, tek) : undefined, oneri: !kufur && gecerli.length ? taslak(K, toplam, tek) : undefined };
  }
  const BUYUK = (s) => s.toLocaleUpperCase('tr-TR');
  /** v: aynı sonucun başka yazılışı (0-3) */
  function taslak(K, toplam, tek, v = 0) {
    const ok = K.filter((k) => k.puan), bos = K.filter((k) => k.bos), oneri = K.filter((k) => k.oneri), yok = K.filter((k) => !k.bos && !k.puan && !k.oneri);
    const bir = ok.length === 1, dokum = ok.map((k) => `${k.kelime} ${k.puan}`).join(' + ');
    const p = !ok.length ? [] : [[
      () => (tek ? `${ok[0].kelime}: ${toplam} puan${toplam >= 120 ? ', hazine bu!' : toplam >= 45 ? ', güzel!' : '.'}` : `${dokum}${bir ? '' : ` = ${toplam}`} puan${toplam >= 300 ? ', helal!' : '.'}`),
      () => (bir ? `${ok[0].kelime} sana ${toplam} puan getirdi, eline sağlık!` : `Toplam ${toplam} puan, eline sağlık! (${dokum})`),
      () => (bir ? `Harfüzyon'da ${ok[0].kelime} ${toplam} puan ediyor.` : `Harfüzyon'da bu ${toplam} puan ediyor: ${dokum}.`),
      () => (bir ? `${ok[0].kelime}, ${toplam} puan. Bunu geçecek var mı?` : `${dokum} = ${toplam} puan. Bunu geçecek var mı?`)
    ][v % 4]()];
    if (oneri.length) p.push(oneri.map((k) => `"${k.kelime}" sayılmadı, "${k.oneri}" yazsan ${k.oneriPuan} puan.`).join(' '));
    if (yok.length) p.push(yok.map((k) => `"${k.kelime}" sözlüğümüzde yok.`).join(' '));
    if (bos.length) p.push(`${bos.map((k) => BUYUK(k.harf)).join(' ve ')} boş kalmış, tamamla puanın artsın.`);
    if (!bos.length && !oneri.length && !yok.length && toplam < (tek ? 45 : 300) && v % 4 !== 3) p.push('Daha nadirini bulabilir misin?');
    return p.join(' ');
  }
  // Harf verilmeden: yazılan her kelime kendi puanıyla. Kelimelerin yanındaki sohbet sözleri ("bence", "kolay") sayılmaz.
  function serbest(yorum) {
    const hepsi = [...new Set((ayikla(yorum).match(/\p{L}+/gu) || []).filter((w) => w.length > 1).map(coz))], oz = hepsi.filter((w) => !sohbetMi(w));
    const K = (oz.length ? oz : hepsi).map((w) => satir(w[0], C.validate(w, { letter: w[0], main: '', used: new Set() })));
    const gecerli = K.filter((k) => k.puan), toplam = gecerli.reduce((a, k) => a + k.puan, 0), kufur = hepsi.some((w) => C.isBlocked(w)) || K.some((k) => k.neden === 'blocked');
    return { durum: K.length ? 'puanla' : 'sohbet', yorum, tek: K.length === 1, kelimeler: K, toplam, kufur, cevap: !kufur && K.length ? taslak(K, toplam, K.length === 1) : undefined };
  }
  puanla.serbest = serbest;
  puanla.taslak = (r, n) => (r.kelimeler && !r.kufur && r.kelimeler.some((k) => !k.bos) ? taslak(r.kelimeler, r.toplam, r.tek, n) : '');
  return puanla;
}
