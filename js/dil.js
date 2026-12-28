/* Harfüzyon 2.0.4 — oyunun dili ('tr' ya da 'en'). Sözlük, kurallar, tarih/sayı yazımı ve kayıtlar buna bakar.
 *
 * İlk açılış (Şamil, 28 Aralık 2026): Türkiye ve Azerbaycan'da Türkçe, başka her yerde İngilizce; telefonun dili fark etmez, soru sorulmaz.
 *   Ülke telefonun saat diliminden anlaşılır. Daha önce oynamış oyuncu Türkçe kalır.
 * Sonradan Ayarlar'dan (ya da başka dildeki odaya girerken) onayla değişir, bir takvim ayında en çok 2 kez.
 * Dil değişince sayfa yeniden yüklenir. Aynı anda yalnız bir dilin sözlüğü bellektedir.
 *
 * Dile göre ayrı: puan, rekor, Günün Akrostişi, Defter, hedef, yarım kalan oyun (js/meta.js BY_LANG ve k()).
 * Ortak: hesap, ipucu/pas, Harfüzyon+, engellenenler, ses, tema.
 *
 * READY: İngilizce ekranlar ve sunucu hazır olana kadar false. O zamana kadar herkes Türkçe oynar, Ayarlar'da seçim çıkmaz;
 * denemek için adresin sonuna ?lang=en eklenir (kaydedilmez).
 */
(function (root) {
  'use strict';
  const KEY = 'harfuzyon.lang';
  const READY = false || root.WEB === true;   // web sürümünde (js/web.js) İngilizce açık: giriş ve sunucu yok
  const LANGS = ['tr', 'en'];
  const DATA = { tr: ['data/dict.js', 'data/mains.js', 'data/related.js'], en: ['data/dict-en.js'] };

  /** saved: { l, t } ya da null · played: bu telefonda daha önce oynandı mı · zone: saat dilimi · url: ?lang= */
  function choose({ ready, saved, played, zone, url }) {
    if (LANGS.includes(url)) return url;
    if (!ready) return 'tr';
    if (saved && LANGS.includes(saved.l)) return saved.l;
    // saat dilimi okunamazsa Türkçe (bugünkü oyuncuların çoğu Türkiye'de)
    return played || !zone || /^((Europe|Asia)\/Istanbul|Turkey|Asia\/Baku)$/.test(zone) ? 'tr' : 'en';
  }

  /** Bu takvim ayında yapılmış dil değişiklikleri. times: değişiklik anları (bozuk ya da ileri tarihli kayıt sayılmaz) */
  const MAX = 2;
  const thisMonth = (times, now) => { const d = new Date(now), from = new Date(d.getFullYear(), d.getMonth(), 1).getTime(); return (Array.isArray(times) ? times : []).filter((x) => x >= from && x <= now); };

  if (typeof module !== 'undefined' && module.exports) { module.exports = { choose, thisMonth, MAX, DATA }; return; }
  const S = root.Depo;
  const read = (k) => { try { return JSON.parse(S.getItem(k)); } catch (e) { return null; } };
  const url = ((root.location && root.location.search || '').match(/[?&]lang=(\w+)/) || [])[1];
  const saved = read(KEY);
  let played = false; try { played = !!(S.getItem('akrostis.profile') || S.getItem('harfiyen.session')); } catch (e) { /* kapalı */ }
  let zone = ''; try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { /* bilinmiyor */ }
  const lang = choose({ ready: READY, saved, played, zone, url });
  // ilk seçim yazılır: sonraki açılışta "daha önce oynamış" sayılıp Türkçeye dönmesin, yolculukta değişmesin
  if (READY && !url && !saved) S.setItem(KEY, JSON.stringify({ l: lang }));
  const en = lang === 'en';
  root.Dil = {
    lang, en, ready: READY, data: DATA[lang],
    loc: en ? 'en-US' : 'tr-TR',
    abc: en ? 'abcdefghijklmnopqrstuvwxyz' : 'abcçdefgğhıijklmnoöprsştuüvyz',
    /** dile göre ayrı tutulan kayıt anahtarı (Türkçe eski adıyla kalır) */
    k: (key) => (en ? key + '.en' : key),
    /** iki dilin kelimelerini aynı kümede tutan yerler için (kâşif, anlam önbelleği) */
    w: (word) => (en ? 'en:' + word : word),
    /** bu ay kaç kez daha değişebilir */
    left: () => MAX - thisMonth((read(KEY) || {}).t, Date.now()).length,
    /** Oyuncunun seçimi; çağıran önce sorar. Değiştiyse sayfa tazelenir ve true döner. */
    set(l) {
      if (!READY || !LANGS.includes(l) || l === lang) return false;
      const now = Date.now(), t = thisMonth((read(KEY) || {}).t, now);
      if (t.length >= MAX) return false;
      S.setItem(KEY, JSON.stringify({ l, t: [...t, now] }));
      // adreste ?lang= varsa seçimin önüne geçerdi: onsuz açılır
      if (url) root.location.replace(root.location.pathname); else root.location.reload();
      return true;
    }
  };
  root.document.documentElement.lang = lang;
  /** Ekran yazısı: tx('Türkçe', 'English'). tx.n(2, 'hint') → "2 hints" (yalnız İngilizce metinlerde) */
  root.tx = (tr, e) => (en ? e : tr);
  root.tx.n = (n, one, many) => Number(n).toLocaleString('en-US') + ' ' + (Number(n) === 1 ? one : many || one + 's');
})(typeof window !== 'undefined' ? window : globalThis);
