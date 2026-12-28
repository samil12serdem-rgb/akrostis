// Sunucu ayarları (Supabase). Publishable anahtar tarayıcıda kullanılmak için tasarlanmıştır;
// veriye erişimi RLS ve yalnızca giriş yapmış kullanıcıya açık fonksiyonlar sınırlar (supabase/schema.sql).
window.HARFIYEN_CONFIG = {
  version: '2.0.4',   // ekranda yazan sürüm; bildirim izni her sürümde bir kez sorulur
  supabaseUrl: '',
  supabaseKey: '',
  // Yayın anahtarları (docs/YAYIN-EKSIKLER.md):
  //   release: true → test rozeti ve örnek veriler kalkar
  //   push          → uzak bildirim, platform platform. ios: açık (aps-environment ekli). android: google-services.json eklenmeden AÇMA (çöker)
  //   ads: true     → Google AdMob reklamları açılır (admob kimlikleri yoksa Google'ın test reklamları gelir)
  release: true,
  // Paylaşımlardaki indirme bağlantısı (indir.html, akrostis sitesinde canlı). Oda kodunu da taşır.
  downloadUrl: 'https://samil12serdem-rgb.github.io/akrostis/indir.html',
  // Google Play herkese açılınca '' yap
  androidNote: 'Android: Google Play\'de yakında. Beta için Instagram\'da @harfuzyon hesabına DM at.',
  androidNoteEn: 'Android: coming soon to Google Play.',
  // Güncelleme penceresindeki "Güncelle" düğmesi (js/guncelle.js)
  updatePopup: false,   // "Harfüzyon yenilendi!" penceresi; true olunca canlı ayardaki sürüme göre çıkar
  stores: { ios: 'https://apps.apple.com/tr/app/id6848346778', android: 'https://play.google.com/store/apps/details?id=app.harfuzyon.oyun' },
  push: { ios: true, android: false },
  ads: true,
  // Harfüzyon+ (js/plus.js). 'test': ekranlar çalışır, para çekilmez; `npm run www` bu hâldeyken mağaza paketi ÜRETMEZ.
  // 'off': gizli. 'store': gerçek satın alma (js/magaza.js); ürün mağazada satışta değilse kendiliğinden gizlenir.
  // 2.0.4: aylık abonelik (kendiliğinden yenilenir). product: App Store ve Play'deki abonelik ürünü.
  // lifetime: 2.0.3'te bir kez ödenen eski ürün. Artık satılmaz; alanın üyeliği süresiz sürer.
  plus: { mode: 'store', product: 'app.harfuzyon.oyun.plus.aylik', lifetime: 'app.harfuzyon.oyun.plus', price: '49 TL' },
  // İpucu ve pas paketleri (js/market.js): mağazada "tüketilen" ürünler. Fiyat mağazadan, mağaza hesabının ülkesine göre gelir;
  // buradaki yalnız yedek Türkiye fiyatıdır. Türkiye 9 / 15 TL, diğer ülkeler 0,59 / 0,99 dolar (App Store Connect ve Play'de girilir).
  packs: [
    { id: 'app.harfuzyon.oyun.ipucu5', kind: 'hint', n: 5, price: '9 TL' },
    { id: 'app.harfuzyon.oyun.ipucu10', kind: 'hint', n: 10, price: '15 TL' },
    { id: 'app.harfuzyon.oyun.pas5', kind: 'pass', n: 5, price: '9 TL' },
    { id: 'app.harfuzyon.oyun.pas10', kind: 'pass', n: 10, price: '15 TL' }
  ],
  // AdMob reklam birimleri (hesap pub-4185630693193680; uygulama kimlikleri Info.plist ve strings.xml'de).
  // release: false iken bu birimler test modunda istenir (isTesting), yani gerçek gösterim/gelir olmaz.
  admob: {
    ios: { rewarded: 'ca-app-pub-4185630693193680/2067365214', interstitial: 'ca-app-pub-4185630693193680/6078762410' },
    android: { rewarded: 'ca-app-pub-4185630693193680/1812214346', interstitial: 'ca-app-pub-4185630693193680/3783771566' }
  }
};

// ---- scripts/build-web.mjs ekledi: web sürümü ----
Object.assign(window.HARFIYEN_CONFIG, { ads: false, admob: null, packs: [], push: { ios: false, android: false }, enApp: false });
window.HARFIYEN_CONFIG.plus.mode = 'off';
if (window.Dil && Dil.en && !window.HARFIYEN_CONFIG.enApp) Object.assign(window.HARFIYEN_CONFIG, { downloadUrl: 'https://samil12serdem-rgb.github.io/akrostis/?lang=en', androidNote: '' });
