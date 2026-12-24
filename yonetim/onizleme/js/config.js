// Sunucu ayarları (Supabase). Publishable anahtar tarayıcıda kullanılmak için tasarlanmıştır;
// veriye erişimi RLS ve yalnızca giriş yapmış kullanıcıya açık fonksiyonlar sınırlar (supabase/schema.sql).
window.HARFIYEN_CONFIG = {
  supabaseUrl: 'https://bchqriqgzetjhrgqgdto.supabase.co',
  supabaseKey: 'sb_publishable_XamTWVL9NGIwH_g3oideNA_mmmps46n',
  // Yayın anahtarları (docs/YAYIN-EKSIKLER.md):
  //   release: true → test rozeti ve örnek veriler kalkar
  //   push          → uzak bildirim, platform platform. ios: açık (aps-environment ekli). android: google-services.json eklenmeden AÇMA (çöker)
  //   ads: true     → Google AdMob reklamları açılır (admob kimlikleri yoksa Google'ın test reklamları gelir)
  release: true,
  // Paylaşımlardaki indirme bağlantısı (indir.html, akrostis sitesinde canlı). Oda kodunu da taşır.
  downloadUrl: 'https://samil12serdem-rgb.github.io/akrostis/indir.html',
  // Google Play herkese açılınca '' yap
  androidNote: 'Android: Google Play\'de yakında. Beta için Instagram\'da @harfuzyon hesabına DM at.',
  // Güncelleme penceresindeki "Güncelle" düğmesi (js/guncelle.js)
  updatePopup: false,   // "Harfüzyon yenilendi!" penceresi; true olunca canlı ayardaki sürüme göre çıkar
  stores: { ios: 'https://apps.apple.com/tr/app/id6848346778', android: 'https://play.google.com/store/apps/details?id=app.harfuzyon.oyun' },
  push: { ios: true, android: false },
  ads: true,
  // Harfüzyon+ (js/plus.js). 'test': ekranlar çalışır, para çekilmez; `npm run www` bu hâldeyken mağaza paketi ÜRETMEZ.
  // 'off': gizli. 'store': gerçek satın alma (js/magaza.js); ürün mağazada satışta değilse kendiliğinden gizlenir.
  // Tek seferlik satın alma: bir kez ödenir, üyelik süresizdir (aylık 5 ipucu + 5 pas yine ayda bir yenilenir).
  // was: üstü çizili fiyat; yalnız test kipinde gösterilir, yayında mağazanın gerçek indirimi varsa oradan gelir.
  // product: App Store Connect'te tüketilmeyen, Play'de tek seferlik ürünün kimliği.
  plus: { mode: 'store', product: 'app.harfuzyon.oyun.plus', price: '249 TL', was: '300 TL' },
  // AdMob reklam birimleri (hesap pub-4185630693193680; uygulama kimlikleri Info.plist ve strings.xml'de).
  // release: false iken bu birimler test modunda istenir (isTesting), yani gerçek gösterim/gelir olmaz.
  admob: {
    ios: { rewarded: 'ca-app-pub-4185630693193680/2067365214', interstitial: 'ca-app-pub-4185630693193680/6078762410' },
    android: { rewarded: 'ca-app-pub-4185630693193680/1812214346', interstitial: 'ca-app-pub-4185630693193680/3783771566' }
  }
};
