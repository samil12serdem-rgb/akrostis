// Sunucu ayarları (Supabase). Publishable anahtar tarayıcıda kullanılmak için tasarlanmıştır;
// veriye erişimi RLS ve yalnızca giriş yapmış kullanıcıya açık fonksiyonlar sınırlar (supabase/schema.sql).
window.HARFIYEN_CONFIG = {
  version: '2.1.0',   // ekranda yazan sürüm; bildirim izni her sürümde bir kez sorulur
  supabaseUrl: 'https://bchqriqgzetjhrgqgdto.supabase.co',
  supabaseKey: 'sb_publishable_XamTWVL9NGIwH_g3oideNA_mmmps46n',
  // Yayın anahtarları (docs/YAYIN-EKSIKLER.md):
  //   release: true → test rozeti ve örnek veriler kalkar
  //   push          → uzak bildirim, platform platform. ios: açık (aps-environment ekli). android: google-services.json eklenmeden AÇMA (çöker)
  //   ads: true     → Google AdMob reklamları açılır (admob kimlikleri yoksa Google'ın test reklamları gelir)
  release: true,
  // Paylaşımlardaki indirme bağlantısı (web/ sürümüyle yayınlanır, scripts/build-web.mjs). Oda kodunu da taşır.
  downloadUrl: 'https://harfuzyon.web.app/indir.html',
  // Google Play herkese açılınca '' yap
  androidNote: 'Android: Google Play\'de yakında. Beta için Instagram\'da @harfuzyon hesabına DM at.',
  androidNoteEn: 'Android: coming soon to Google Play.',
  // Güncelleme penceresindeki "Güncelle" düğmesi (js/guncelle.js)
  updatePopup: false,   // "Harfüzyon yenilendi!" penceresi; true olunca canlı ayardaki sürüme göre çıkar
  stores: { ios: 'https://apps.apple.com/app/id6848346778', android: 'https://play.google.com/store/apps/details?id=app.harfuzyon.oyun' },
  push: { ios: true, android: false },
  ads: true,
  // Harfüzyon+ (js/plus.js). 'test': ekranlar çalışır, para çekilmez; `npm run www` bu hâldeyken mağaza paketi ÜRETMEZ.
  // 'off': gizli. 'store': gerçek satın alma (js/magaza.js); ürün mağazada satışta değilse kendiliğinden gizlenir.
  // 2.0.4: aylık abonelik (kendiliğinden yenilenir). product: App Store ve Play'deki abonelik ürünü.
  // lifetime: 2.0.3'te bir kez ödenen eski ürün. Artık satılmaz; alanın üyeliği süresiz sürer.
  plus: { mode: 'store', product: 'app.harfuzyon.oyun.plus.aylik', lifetime: 'app.harfuzyon.oyun.plus', price: '49 TL' },
  // 2.1: coin paketleri (js/coin.js, kurallar docs/COIN.md): mağazada "tüketilen" ürünler. Fiyat mağazadan, mağaza hesabının ülkesine
  // göre gelir; buradaki yalnız yedek Türkiye fiyatıdır. Türkiye 9 / 19 / 39 TL, diğer ülkeler 0,59 / 1,19 / 1,99 dolar (Brezilya, Meksika, Filipinler'de 800 coin elle).
  packs: [
    { id: 'app.harfuzyon.oyun.coin300', kind: 'coin', n: 300, price: '9 TL' },
    { id: 'app.harfuzyon.oyun.coin800', kind: 'coin', n: 800, price: '19 TL' },
    { id: 'app.harfuzyon.oyun.coin2000', kind: 'coin', n: 2000, price: '39 TL' }
  ],
  // 2.0.4'te satılan ipucu/pas paketleri: artık satılmaz. Ödenmiş ama yarım kalmış işlem yine teslim edilsin diye burada durur, silinmez.
  oldPacks: [
    { id: 'app.harfuzyon.oyun.ipucu5', kind: 'hint', n: 5 }, { id: 'app.harfuzyon.oyun.ipucu10', kind: 'hint', n: 10 },
    { id: 'app.harfuzyon.oyun.pas5', kind: 'pass', n: 5 }, { id: 'app.harfuzyon.oyun.pas10', kind: 'pass', n: 10 }
  ],
  // AdMob reklam birimleri (hesap pub-4185630693193680; uygulama kimlikleri Info.plist ve strings.xml'de).
  // release: false iken bu birimler test modunda istenir (isTesting), yani gerçek gösterim/gelir olmaz.
  admob: {
    ios: { rewarded: 'ca-app-pub-4185630693193680/2067365214', interstitial: 'ca-app-pub-4185630693193680/6078762410' },
    android: { rewarded: 'ca-app-pub-4185630693193680/1812214346', interstitial: 'ca-app-pub-4185630693193680/3783771566' }
  }
};
