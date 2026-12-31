/*
 * Harfüzyon 2.1 · Oyun içi pencere: ipucu ya da pas bitti ve coin yetmiyor
 *
 * Coin yetiyorsa bu pencere hiç açılmaz: düğmede coin fiyatı yazar, basınca hemen alınır (js/game.js coinPrice).
 * Yetmiyorsa düğmedeki 0, "+" olur; basınca oyun durur ve burası açılır:
 *   reklam izle (1 ücretsiz, günde 2; üyeye reklamsız) · coin paketleri · Harfüzyon+
 * Kapanınca oyun kalan süreden sürer (js/game.js: openMarket / closeMarket).
 */
(function (root) {
  'use strict';
  const tx = (typeof window !== 'undefined' && window.tx) || Object.assign((tr) => tr, { n: (n, w) => n + ' ' + w });   // js/dil.js
  const G = root.Game, V = root.V2, Coin = root.Coin;
  if (!G || !V || !G.M || !Coin) { root.Market = { open() {}, enabled: () => false }; return; }
  const { M, fmt } = G, R = M.COIN;
  const NAME = { get hint() { return tx('ipucu', 'hint'); }, get pass() { return tx('pas', 'pass'); } };
  const IC = {
    ad: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 9.2v5.6l5-2.8z" fill="currentColor"/></svg>',
    crown: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 7.5l4.6 3.6L12 4.5l4.4 6.6L21 7.5l-1.7 9.6H4.7z"/><rect x="4.7" y="18.4" width="14.6" height="2.4" rx="1.2"/></svg>'
  };
  const member = () => !!(root.Plus && root.Plus.active());
  const adOk = () => !!(root.Ads && root.Ads.canReward && root.Ads.canReward());
  /** room: bu oyunda coin'le daha kaç tane alınabilir */
  const enabled = (room) => (Coin.packs().length > 0 && room > 0) || adOk();

  /** o: { kind, game: { left (kalan sn), room(kind), gain(kind) }, onClose } */
  function open(o) {
    const game = o.game, kind = o.kind || 'hint';
    let busy = false, wrap = null, shut = null, over = false;
    const leave = () => { if (over) return; over = true; document.removeEventListener('hz:wallet', paint); shut(); if (o.onClose) o.onClose(); };
    G.ev('market', { k: 'open', from: 'game' });
    // reklam verilemeyecekse (onay formu daha gösterilmedi) satırı kaldır
    if (root.Ads.loadReward) { const had = adOk(); Promise.resolve(root.Ads.loadReward()).then(() => { if (had && !adOk() && !busy) paint(); }); }

    function body() {
      const full = game.room(kind) <= 0, sell = full ? '' : Coin.packsHtml(), plus = root.Plus && !root.Plus.active() && root.Plus.enabled();
      return '<div class="mk" aria-busy="' + busy + '"><h3>' + (kind === 'hint' ? tx('İpucun bitti', 'No hints left') : tx('Pasın bitti', 'No passes left')) + '</h3>' +
        '<p class="mkstop"><i aria-hidden="true"></i>' + tx('Oyun durdu. Süren bekliyor:', 'Game paused. Time left:') + ' <b>' + tx(game.left + ' sn', game.left + ' s') + '</b></p>' +
        (full ? '' : '<p class="mkhave">' + Coin.IC + tx('<b>' + fmt(M.coins()) + '</b> coin\'in var, 1 ' + NAME[kind] + ' <b>' + R.price[kind] + '</b> coin', 'You have <b>' + fmt(M.coins()) + '</b>, 1 ' + NAME[kind] + ' costs <b>' + R.price[kind] + '</b>') + '</p>') +
        (adOk() ? '<button class="mkad" type="button" data-ad><span class="mi">' + (member() ? IC.crown : IC.ad) + '</span><span><b>' + (member() ? tx('Üyelik hakkın', 'Member bonus') : tx('Reklam izle', 'Watch an ad')) + '</b><small>' + tx('1 ' + NAME[kind] + ' kazan', 'Get 1 ' + NAME[kind]) + '</small></span><em>' + tx('Ücretsiz', 'Free') + '</em></button>' : '') + sell +
        (full ? '<p class="mkfull">' + tx('Bu oyunda coin\'le ' + M.BUY_PER_GAME + ' ' + NAME[kind] + ' aldın, bir oyundaki en yüksek sayı bu.', 'You have bought ' + M.BUY_PER_GAME + ' in this game, the most for one game.') + '</p>' : '') +
        (plus ? '<button class="mkplus" type="button" data-plus><span class="mi">' + IC.crown + '</span><span><b>' + tx('Harfüzyon+', 'Letter Fusion+') + '</b><small>' + tx('Her ay ' + fmt(R.plusMonth) + ' coin ve reklamsız oyun', fmt(R.plusMonth) + ' coins every month, no ads') + '</small></span><span aria-hidden="true">›</span></button>' : '') +
        '<button class="primary center" type="button" data-done>' + tx('Oyuna dön', 'Back to game') + '</button></div>';
    }
    function paint() { if (wrap && !over) wrap.querySelector('.mkbox').innerHTML = body(); }
    const wait = (on, btn) => { busy = on; if (!wrap) return; wrap.querySelector('.mk').setAttribute('aria-busy', String(on)); if (on && btn) btn.classList.add('load'); wrap.querySelectorAll('.mk button').forEach((b) => { b.disabled = on; }); };

    async function ad(btn) {
      wait(true, btn);
      const res = await root.Ads.rewardNow(() => !over && !document.hidden);
      busy = false;
      if (over) return;
      if (res === 'ok') { game.gain(kind); G.ev('market', { k: 'ad' }); G.Sound.play('hint'); G.toast(tx('1 ' + NAME[kind] + ' eklendi', '1 ' + NAME[kind] + ' added')); leave(); return; }
      if (res === 'skip') G.toast(tx('Reklam yarıda kaldı, hak eklenmedi.', 'The ad was not finished, so nothing was added.'));
      else if (res === 'none') G.toast(tx('Reklam şu an yüklenemedi, biraz sonra yeniden dene.', 'The ad could not load right now. Try again in a moment.'));
      paint();
    }
    function buy(btn) {
      wait(true, btn);
      Coin.pay(btn, wrap, (ok) => { busy = false; if (over) return; if (ok) { G.toast(tx('Coin\'lerin eklendi', 'Your coins were added')); leave(); } else paint(); });
    }
    // Harfüzyon+ ekranı üstte açılır; kapanınca bu pencereye dönülür, oyun hâlâ durur
    function plusScreen() {
      over = true; document.removeEventListener('hz:wallet', paint); shut();
      root.Plus.open('market');
      const el = document.getElementById('plusLayer');
      el.onclose = () => { if (root.Plus.active()) { if (o.onClose) o.onClose(); } else open(Object.assign({}, o)); };
    }

    shut = V.sheet('<div class="mkbox">' + body() + '</div>', (w) => {
      wrap = w;
      // ödeme ya da reklam sürerken pencere dışına dokunmak kapatmasın; kapanışı her yoldan leave() yönetir
      w.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        e.stopImmediatePropagation();
        if (busy) return;
        if (e.target === w) { leave(); return; }
        if (!b) return;
        if ('done' in b.dataset) leave();
        else if ('ad' in b.dataset) ad(b);
        else if (b.dataset.buy) buy(b);
        else if ('plus' in b.dataset) plusScreen();
      }, true);
    });
    document.addEventListener('hz:wallet', paint);
  }

  root.Market = { open, enabled };
})(typeof window !== 'undefined' ? window : globalThis);
