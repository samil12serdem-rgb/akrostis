/* Harfüzyon — index.html'deki sabit yazıların İngilizcesi. Yalnız İngilizce oynanırken yüklenir (index.html), oyun kurulmadan önce çalışır.
 * Yeni bir sabit yazı eklenince karşılığı buraya yazılır; tests/ekran-dili.test.mjs eksik kalanı söyler. Boş karşılık yazıyı siler.
 */
(function (root) {
  'use strict';
  const T = {
    'Harfüzyon: Kelime Oyunu': 'Letter Fusion: Word Game',
    'Harfüzyon oyunu': 'Letter Fusion game',
    'Oyunu durdur': 'Pause the game', 'Tur': 'Round', 'Ses efektleri': 'Sound effects', 'Puan': 'Points', 'Skor': 'Score',
    'Seri çarpanı': 'Streak multiplier', 'Kalan can: 3': 'Lives left: 3', 'Kalan süre': 'Time left', 'Ana kelime': 'Main word',
    'Kelime': 'Word', 'Gönder': 'Submit', 'İpucu': 'Hint', 'Pas geç': 'Pass', 'Pas': 'Pass', 'Bildirimler': 'Notifications', 'Defter': 'Word Book',
    'Her harfle başlayan bir kelime yaz.': 'Type a word for every letter.',
    'Kelime ne kadar nadirse o kadar çok puan alırsın.': 'The rarer the word, the more you score.',
    'Kaldığın yerden devam et': 'Continue where you left off', 'Yükleniyor…': 'Loading…',
    'Harf Odası': 'Letter Room', 'Arkadaşınla oyna': 'Play with friends',
    'Günün Akrostişi': 'Daily Acrostic', 'Herkese aynı 8 kelime': '8 words a day', 'YENİ': 'NEW',
    'Acemi': 'Newcomer', '0 puan': '0 points',
    'Oyun dosyaları yüklenemedi.': 'The game files could not be loaded. Open',
    "'i klasördeki diğer dosyalarla birlikte Chrome, Edge, Firefox ya da Safari'de aç (dosyaya çift tıkla).": ' together with the other files in its folder, in Chrome, Edge, Firefox or Safari (double-click the file).',
    'Tekrar oyna': 'Play again', 'Sonucu paylaş': 'Share result', 'Ana menü': 'Main menu', 'Oyunun özeti': 'Game summary',
    '← Geri': '← Back', 'Puanlama': 'Scoring', 'Kelime puanı formülü': 'Word score formula',
    '(nadirlik': '(rarity', 'akraba': 'related', 'hız)': 'speed)', 'seri': 'streak', 'altın harf': 'golden letter',
    'Nadirlik': 'Rarity',
    'Asıl puan. Kelime ne kadar az kullanılıyorsa o kadar çok: 10 ile 200 arası.': 'Your main source of points. The less common the word, the more it is worth: from 10 to 160.',
    'Akraba kelime +30': 'Related word +30',
    'Ana kelimeyle anlamca bağlıysa.': 'When its meaning is linked to the main word. For',
    'KAŞIK': 'SPOON', 'için çatal, kepçe.': ': fork, ladle.',
    "Hız +20'ye kadar": 'Speed up to +20', 'İlk 3 saniyede tam, sonra azalır.': 'Full points in the first 3 seconds, then it drops.',
    "Seri ×2'ye kadar": 'Streak up to ×2',
    'Her doğru kelime çarpanı 0,1 artırır. Pas ya da uydurma kelime sıfırlar.': 'Every correct word raises the multiplier by 0.1. A pass or a made-up word resets it.',
    'Altın harf ×2': 'Golden letter ×2', 'İşaretli harfe yazdığın kelimenin puanı ikiye katlanır.': 'The word you type for the marked letter scores double.',
    'Kusursuz kelime +15/harf': 'Perfect word +15/letter',
    'Kelimeyi hatasız, passız, ipucusuz bitir. Art arda 3 kusursuz kelime 1 can geri verir.': 'Finish the main word with no mistakes, passes or hints. 3 perfect words in a row give back a life.',
    'Süre ve canlar': 'Time and lives', 'Süre biterse 1 canın gider.': 'If time runs out, you lose a life.',
    "Harf başına 16 sn ile başlar, turlar ilerledikçe 10 sn'ye iner, 20. turdan sonra hep 8 sn. Kalan süre çubuğun üstünde geri sayar. Kelimeler de kademe kademe uzar (en fazla 8 harf). Zor harflerde (J, Ü, I) biraz daha uzun.":
      'You start with 16 seconds per letter. That drops to 10 as the rounds go on, and to 8 after round 20. Main words get longer too (up to 8 letters). Hard letters give you a little more time.',
    '3 canın var.': 'You have 3 lives.', 'Sözlükte olmayan (uydurma) kelime 1 can götürür.': 'A made-up word that is not in the dictionary costs a life.',
    'Yanlış harf, tekrar, ekli yazım ya da tek harflik yazım hatası can götürmez.': 'A wrong letter, a repeated word or a one-letter typo does not cost a life.',
    '2 ipucu ve 2 pasla başlarsın': 'You start with 2 hints and 2 passes',
    ', puan düşmez. Sonsuz oyunda yüksek puanla yenisini kazanırsın. Pas seriyi sıfırlar; ipucu ya da pas kullanılan kelime kusursuz sayılmaz.':
      '; using them costs no points. You earn more with high scores in endless games. A pass resets your streak, and a word with a hint or a pass is not perfect.',
    'Nadirlik tablosu': 'Rarity table',
    'Sıklıklar ~290 milyon kelimelik 6 Türkçe derlemden (altyazı, haber, Vikipedi, web). Akrabalık: Türkçe WordNet (KeNet).':
      'Rarity is based on how often words appear in large English text collections (subtitles, books, news, web). Related words: Open English WordNet.',
    'Günün Akrostişi ve sıralama': 'Daily Acrostic and leaderboard',
    'Herkese aynı 8 kelime. İlk oyunun sayılır. Her 7 günlük seride 1 seri koruması kazanırsın. Sıralama toplam puanı değil,':
      'The same 8 words for everyone. Your first game counts. Every 7-day streak earns you 1 streak freeze. Leaderboards rank your',
    'rekor puanını': 'best score', 'sıralar.': ', not your total.',
    'Unvan': 'Title', 'En nadir kelimelerin': 'Your rarest words', 'Rekorlar': 'Records',
    'Menü': 'Menu', 'Sıralama': 'Leaderboard', 'Füzyonla!': 'Play!', 'Profil': 'Profile',
    'Oyun durdu': 'Game paused', 'Devam et': 'Continue', 'Ana menüye dön': 'Main menu', 'Oyunu bitir': 'End game',
    'Süren bekliyor. Oyunu durdurmadan uygulamadan çıkarsan oyun biter ve puanın kaydedilir.':
      'Your time is on hold. If you leave the app without pausing, the game ends and your score is saved.',
    'Sıralama türü': 'Leaderboard type', 'Son 24 saat': 'Last 24 hours', 'Genel': 'All time', 'Sıralama gizli': 'Leaderboard hidden',
    'Son 24 saat:': 'Last 24 hours:', 'her oyuncunun son 24 saatte oynadığı en yüksek tek oyun; 24 saat dolunca o oyun listeden düşer.':
      "each player's best single game of the last 24 hours; a game drops off once 24 hours have passed.",
    'Genel:': 'All time:', 'bütün oyunlarda kazandığın puanların toplamı.': 'the total points you have earned in all games.',
    'Günün Akrostişi:': 'Daily Acrostic:', 'bugünkü ilk oyunun.': 'your first game today.',
    'Profil bölümleri': 'Profile sections', 'Oyuncu': 'Player', 'Ayarlar': 'Settings',
    'Giriş yapınca sıralamayı görürsün. Adın Google ya da Apple hesabından gelir (ad ve soyadının baş harfi); sonra profilden adını ve fotoğrafını değiştirebilirsin.':
      'Sign in to see the leaderboard. Your name comes from your Google or Apple account (first name and last initial). You can change your name and photo in your profile later.',
    'İpucu ve pas': 'Hints and passes', 'Al': 'Get', 'Haftalık hedef': 'Weekly goal', 'Tema': 'Theme',
    "Bizi Instagram'da takip et": 'Follow us on Instagram', "Instagram'da takip et": 'Follow on Instagram',
    'Çıkış yap': 'Sign out', 'Hesabımı sil': 'Delete my account', 'Gizlilik ve KVKK': 'Privacy', 'Koşullar': 'Terms', 'Kaynaklar': 'Credits',
    'Profili düzenle': 'Edit profile', 'Galeriden seç': 'Choose from gallery', 'Fotoğraf çek': 'Take a photo', 'Fotoğrafı kaldır': 'Remove photo',
    'Görünen ad': 'Display name', 'Kaydet': 'Save', 'Vazgeç': 'Cancel', 'Fotoğrafı ayarla': 'Adjust photo', 'Kullan': 'Use',
    'Sürükleyerek kaydır, iki parmakla büyüt': 'Drag to move, pinch to zoom', 'Yakınlaştır': 'Zoom',
    'Oyuncuyu bildir': 'Report player', 'Bildir ve gizle': 'Report and hide',
    'Hesabın silinsin mi?': 'Delete your account?',
    'Profilin ve sıralamadaki tüm skorların kalıcı olarak silinir. Bu işlem geri alınamaz. Bu cihazdaki defterin ve rekorun kalır.':
      'Your profile and all your leaderboard scores are deleted for good. This cannot be undone. The Word Book and record on this device stay.',
    'Evet, hesabımı sil': 'Yes, delete my account'
  };
  const LINKS = { 'gizlilik.html': 'privacy.html', 'kosullar.html': 'terms.html', 'kaynaklar.html': 'credits.html', 'hesap-silme.html': 'delete-account.html' };
  const ATTRS = ['aria-label', 'title', 'placeholder', 'alt'];
  if (typeof module !== 'undefined' && module.exports) { module.exports = { T, LINKS, ATTRS }; return; }

  const D = root.document, key = (s) => s.trim().replace(/\s+/g, ' ');
  D.title = T['Harfüzyon: Kelime Oyunu'];
  const walk = D.createTreeWalker(D.body, 4);   // yalnız metin düğümleri
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const en = T[key(n.data)]; if (en === undefined || /^(SCRIPT|STYLE)$/.test(n.parentNode.nodeName)) continue;
    const m = n.data.match(/^(\s*)[\s\S]*?(\s*)$/);
    n.data = (/^[:;,]/.test(en) ? '' : m[1]) + en + m[2];
  }
  D.querySelectorAll(ATTRS.map((a) => '[' + a + ']').join()).forEach((e) => ATTRS.forEach((a) => { const v = e.getAttribute(a); if (v && T[key(v)] !== undefined) e.setAttribute(a, T[key(v)]); }));
  D.querySelectorAll('a[href]').forEach((a) => { const [f, h] = a.getAttribute('href').split('#'); if (LINKS[f]) a.setAttribute('href', LINKS[f] + (h ? '#' + h : '')); });
  D.querySelectorAll('.brand.banner img').forEach((i) => { i.src = 'icons/en/logo.webp?v=29'; });
  const w = D.getElementById('word'); if (w) w.lang = 'en';
})(typeof window !== 'undefined' ? window : globalThis);
