// Sunucu ayarları (Supabase). Publishable anahtar tarayıcıda kullanılmak için tasarlanmıştır;
// veriye erişimi RLS ve yalnızca giriş yapmış kullanıcıya açık fonksiyonlar sınırlar (supabase/schema.sql).
window.HARFIYEN_CONFIG = {
  supabaseUrl: 'https://bchqriqgzetjhrgqgdto.supabase.co',
  supabaseKey: 'sb_publishable_XamTWVL9NGIwH_g3oideNA_mmmps46n',
  // Yayın anahtarları (docs/YAYIN-EKSIKLER.md):
  //   release: true → test rozeti ve örnek veriler kalkar
  //   push: true    → uzak bildirim (APNs/FCM) açılır; Apple anahtarı ve Firebase dosyası eklenmeden AÇMA (Android çöker)
  //   ads: true     → Google AdMob reklamları açılır (admob kimlikleri yoksa Google'ın test reklamları gelir)
  release: true,
  push: false,
  ads: true,
  // AdMob reklam birimleri (hesap pub-4185630693193680; uygulama kimlikleri Info.plist ve strings.xml'de).
  // release: false iken bu birimler test modunda istenir (isTesting), yani gerçek gösterim/gelir olmaz.
  admob: {
    ios: { rewarded: 'ca-app-pub-4185630693193680/2067365214', interstitial: 'ca-app-pub-4185630693193680/6078762410' },
    android: { rewarded: 'ca-app-pub-4185630693193680/1812214346', interstitial: 'ca-app-pub-4185630693193680/3783771566' }
  }
};
