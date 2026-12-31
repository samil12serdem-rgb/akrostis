/* Harfüzyon 2.1 · Davet ödülü: arkadaşın ilk oyununu bitirince ikinize de coin (COIN.invite, en çok 20 arkadaş).
 * Kod bağlantıyla (indir.html?davet=KOD) ya da elle gelir. Kuralı sunucu tutar (supabase/v2-1.sql invite_*); coin burada,
 * davetin numarasıyla bir kez yazılır: iki telefonda ya da yeniden açılışta ikinci kez verilmez. */
(function (root) {
  'use strict';
  const tx = root.tx, G = root.Game, V = root.V2;
  if (!G || !V || root.WEB) return;
  const { M, esc, toast, store } = G, O = G.O, KEY = 'harfuzyon.davet', N = M.COIN.invite, MAX = 20;
  const user = () => (O && O.user ? O.user() : null);
  let me = null, busy = null, at = 0;

  const SAY = {
    ok: tx('Davet tamam! ' + N + ' coin ikinize de eklendi.', 'Invite complete! ' + N + ' coins for both of you.'),
    play: tx('Kod kaydedildi. Bir oyun bitir, coin\'ler gelsin.', 'Code saved. Finish a game to get the coins.'),
    none: tx('Bu kod bulunamadı.', 'This code was not found.'), self: tx('Bu senin kodun. Arkadaşınınkini yaz.', 'That is your own code. Type your friend\'s.'),
    used: tx('Daha önce bir davet kodu kullandın.', 'You have already used an invite code.'), old: tx('Davet kodu yalnız yeni oyuncular için.', 'Invite codes are for new players only.'),
    full: tx('Arkadaşın davet sınırına ulaşmış.', 'Your friend has reached the invite limit.')
  };
  /** Bekleyen kodu dener, davetlerimi okur, eksik coin'i yazar */
  function sync(loud) {
    if (!user()) return Promise.resolve(null);
    if (!busy) busy = run(loud).catch(() => null).finally(() => { busy = null; });
    return busy;
  }
  async function run(loud) {
    let r = null;
    const code = store.get(KEY, '');
    if (code) {
      r = await O.invite('claim', { p_code: code, p_lang: root.Dil.lang });
      if (r && r !== 'play') store.del(KEY);
      if (loud && r && r !== 'ok') toast(SAY[r] || SAY.none);
    }
    me = await O.invite('me'); at = Date.now();
    let n = 0;
    ((me && me.ids) || []).forEach((id) => { if (M.addPack('davet:' + id, 'coin', N)) n++; });
    if (n) { toast(tx('Davet ödülü: +' + n * N + ' coin', 'Invite reward: +' + n * N + ' coins')); G.ev('coin', { k: 'invite', n: n * N }); document.dispatchEvent(new Event('hz:wallet')); }
    return r;
  }
  /** Bağlantıyla ya da elle gelen kod */
  function take(code) {
    store.set(KEY, String(code).toUpperCase());
    if (!user()) { toast(tx('Davet kodun kaydedildi. Giriş yapıp bir oyun bitirince ' + N + ' coin gelir.', 'Invite code saved. Sign in and finish a game to get ' + N + ' coins.')); return Promise.resolve('play'); }
    return sync(true);
  }

  async function open() {
    const el = V.layer('daHome', tx('Arkadaşını davet et', 'Invite a friend'));
    const head = '<h2>' + tx('Arkadaşını davet et', 'Invite a friend') + '</h2><p class="sub">' + tx('Arkadaşın ilk oyununu bitirince sana ' + N + ', ona ' + N + ' coin.', 'When your friend finishes their first game, you get ' + N + ' coins and they get ' + N + '.') + '</p>';
    if (!user()) {
      V.open(el, '<div class="v2stack">' + head + '<div class="v2stack signin">' + G.signinButtons() + '</div></div>');
      G.bindSignin(el);
      const off = O.onChange(() => { off(); if (el.classList.contains('open') && user()) open(); });
      return;
    }
    const paint = () => V.open(el, '<div class="v2stack invite">' + head + (me ? '<p class="icode">' + esc(me.code) + '</p><button class="primary center" type="button" data-share>' + tx('Bağlantıyı gönder', 'Send the link') + '</button>' +
      '<p class="sub center">' + (me.joined ? tx(me.joined + ' arkadaşın katıldı, en çok ' + MAX, tx.n(me.joined, 'friend') + ' joined, up to ' + MAX) : tx('En çok ' + MAX + ' arkadaş', 'Up to ' + MAX + ' friends')) + '</p>' +
      (me.can ? '<form class="v2card iform"><label for="inCode">' + tx('Sana kod geldiyse yaz', 'Got a code? Type it here') + '</label><span><input id="inCode" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" value="' + esc(store.get(KEY, '')) + '"><button class="secondary" type="submit">' + tx('Kullan', 'Use') + '</button></span></form>' : '')
      : '<p class="sub">' + tx('Yükleniyor…', 'Loading…') + '</p>') + '</div>');
    paint();
    el.onclick = (e) => { if (e.target.closest('[data-share]') && me) root.Paylas.invite(me.code); };
    el.onsubmit = async (e) => {
      e.preventDefault();
      const c = e.target.querySelector('input').value.trim().toUpperCase();
      if (!/^[A-Z0-9]{6}$/.test(c)) { toast(tx('Kod 6 harf ya da rakamdan oluşur.', 'The code has 6 letters or digits.')); return; }
      await take(c); paint();
    };
    let closed = false; el.onclose = () => { closed = true; };
    await sync();
    if (closed) return;
    if (me) paint(); else V.open(el, '<div class="v2stack">' + head + '<p class="sub">' + tx('Kod yüklenemedi. İnternetini kontrol edip yeniden aç.', 'Could not load your code. Check your internet and open this again.') + '</p></div>');
  }

  // Oyun bitince: bekleyen kod varsa hemen, yoksa en çok 10 dakikada bir
  document.addEventListener('hz:gameend', () => { if (store.get(KEY, '') || Date.now() - at > 6e5) setTimeout(sync, 6000); });   // önce puan sunucuya gitsin
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - at > 6e5) sync(); });
  if (O && O.onChange) O.onChange((u) => { if (u) { at = 0; sync(); } else me = null; });
  setTimeout(sync, 4000);
  root.Davet = { open, take, sync };
})(typeof window !== 'undefined' ? window : globalThis);
