/* Harfüzyon 2.0.4 — oyunun dili ('tr' ya da 'en'). Sözlük, kurallar, tarih/sayı yazımı ve kayıtlar buna bakar.
 *
 * Kural (Şamil, 29 Aralık 2026): Türkiye ve Azerbaycan'da indiren Harfüzyon'u Türkçe, başka ülkede indiren Letter Fusion'ı İngilizce oynar.
 *   Oyuncu dilini DEĞİŞTİREMEZ. Yalnız yönetici panelden çevirir (supabase/v2-dil-panel.sql); her şey o dile geçer.
 *   Ülke ilk açılışta telefonun saat diliminden anlaşılır ve saklanır (yolculukta değişmez). Daha önce oynamış oyuncu Türkçe kalır.
 * Dil değişince sayfa yeniden yüklenir. Aynı anda yalnız bir dilin sözlüğü bellektedir.
 *
 * Satın alma sayfaları da oyunun dilindedir (Şamil, 29 Aralık 2026; önceki "mağaza ülkesinin dili" kuralı bırakıldı). Fiyat: js/magaza.js priceOf.
 *
 * Dile göre ayrı: puan, rekor, Günün Akrostişi, Defter, hedef, yarım kalan oyun (js/meta.js BY_LANG ve k()).
 * Ortak: hesap, ipucu/pas, Harfüzyon+, engellenenler, ses, tema.
 *
 * Web sürümünde dil sabittir: harfuzyon.web.app hep Türkçe, letter-fusion.web.app hep İngilizce (WEB_LANG, scripts/build-web.mjs).
 */
(function (root) {
  'use strict';
  const KEY = 'harfuzyon.lang', PANEL = 'harfuzyon.lang.panel';   // ilk açılışta bulunan dil · panelden verilen dil
  const LANGS = ['tr', 'en'];
  const DATA = { tr: ['data/dict.js', 'data/mains.js', 'data/related.js'], en: ['data/dict-en.js'] };

  const trZone = (zone) => !zone || /^((Europe|Asia)\/Istanbul|Turkey|Asia\/Baku)$/.test(zone);
  /** panel: yöneticinin verdiği dil · saved: { l } ya da null · played: bu telefonda daha önce oynandı mı · zone: saat dilimi · url: ?lang= (deneme) */
  function choose({ panel, saved, played, zone, url, site }) {
    if (LANGS.includes(site)) return site;   // web: her adresin tek dili var
    if (LANGS.includes(url)) return url;
    if (LANGS.includes(panel)) return panel;
    // t: 2.0.4 deneme paketlerinde (26-30) elle yapılmış seçim; artık geçmez
    if (saved && !saved.t && LANGS.includes(saved.l)) return saved.l;
    // saat dilimi okunamazsa Türkçe (bugünkü oyuncuların çoğu Türkiye'de)
    return played || trZone(zone) ? 'tr' : 'en';
  }

  if (typeof module !== 'undefined' && module.exports) { module.exports = { choose, DATA }; return; }
  const S = root.Depo;
  const read = (k) => { try { return JSON.parse(S.getItem(k)); } catch (e) { return null; } };
  const url = ((root.location && root.location.search || '').match(/[?&]lang=(\w+)/) || [])[1];
  const saved = read(KEY);
  let played = false; try { played = !!(S.getItem('akrostis.profile') || S.getItem('harfiyen.session')); } catch (e) { /* kapalı */ }
  let zone = ''; try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { /* bilinmiyor */ }
  const ask = { saved, played, zone, url, site: root.WEB_LANG }, auto = choose(ask);
  const lang = choose(Object.assign({ panel: S.getItem(PANEL) }, ask));
  if (!root.WEB_LANG && !url && (!saved || saved.t)) S.setItem(KEY, JSON.stringify({ l: auto }));
  const en = lang === 'en';
  root.Dil = {
    lang, en, zone, data: DATA[lang],
    loc: en ? 'en-US' : 'tr-TR',
    abc: en ? 'abcdefghijklmnopqrstuvwxyz' : 'abcçdefgğhıijklmnoöprsştuüvyz',
    /** dile göre ayrı tutulan kayıt anahtarı (Türkçe eski adıyla kalır) */
    k: (key) => (en ? key + '.en' : key),
    /** iki dilin kelimelerini aynı kümede tutan yerler için (kâşif, anlam önbelleği) */
    w: (word) => (en ? 'en:' + word : word),
    /** Yöneticinin panelden verdiği dil ('tr' | 'en' | null). Oyunun dili değişecekse before() çağrılır, sayfa tazelenir ve true döner. */
    fromPanel(l, before) {
      const next = LANGS.includes(l) ? l : '';
      if (root.WEB_LANG || url || next === (S.getItem(PANEL) || '')) return false;
      if (next) S.setItem(PANEL, next); else S.removeItem(PANEL);
      if ((next || auto) === lang) return false;
      // telefon hiç kayıt tutamıyorsa sayfa dönüp durmasın: bir açılışta aynı dil için bir kez tazelenir
      try { if (root.sessionStorage.getItem(PANEL) === next + '.') return false; root.sessionStorage.setItem(PANEL, next + '.'); } catch (e) { return false; }
      if (before) before();
      root.location.reload();
      return true;
    }
  };
  root.document.documentElement.lang = lang;
  /** Ekran yazısı: tx('Türkçe', 'English'). tx.n(2, 'hint') → "2 hints" (yalnız İngilizce metinlerde) */
  root.tx = (tr, e) => (en ? e : tr);
  root.tx.n = (n, one, many) => Number(n).toLocaleString('en-US') + ' ' + (Number(n) === 1 ? one : many || one + 's');
})(typeof window !== 'undefined' ? window : globalThis);
