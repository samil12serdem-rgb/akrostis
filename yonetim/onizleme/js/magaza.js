/*
 * Harfüzyon 2.0.4 · Mağaza (App Store / Google Play; @capgo/native-purchases)
 *
 * Üç tür ürün:
 *   - Harfüzyon+ aylık abonelik (config.js → plus.product), kendiliğinden yenilenir
 *   - Harfüzyon+ eski tek seferlik ürün (plus.lifetime): artık satılmaz, alanın üyeliği süresiz sürer
 *   - Coin paketleri (config.js → packs): tüketilen ürünler. 2.0.4'ün ipucu/pas paketleri (oldPacks) satılmaz, yarım kalan işlemi teslim edilir
 *
 * Yalnız config.js → plus.mode 'store' iken ve telefonda çalışır. Ürün mağazada satışta değilse
 * (onay bekliyor, ülkede yok, internet yok) hiçbir yerde görünmez; ürün açılınca kendiliğinden gelir.
 *
 * Üyelik, mağaza hesabının (Apple / Google) kendi kaydından okunur: giriş yapmadan da satın alınabilir ve geri yüklenir.
 * Giriş yapılmışsa makbuz sunucuya da gönderilir (supabase/functions/verify-purchase); böylece sıralamadaki çerçeve
 * başkalarına da görünür. Sunucu makbuzu Apple / Google ile doğrular, telefonun sözüne güvenmez.
 *
 * Paket hiç kaybolmasın: işlem mağazada "bitti" diye ancak hak cüzdana yazıldıktan sonra işaretlenir
 * (autoFinishTransactions: false). Arada uygulama kapanırsa mağaza işlemi sonraki açılışta yeniden verir.
 */
(function (root) {
  'use strict';
  const tx = (typeof window !== 'undefined' && window.tx) || Object.assign((tr) => tr, { n: (n, w) => n + ' ' + w });   // js/dil.js
  const DAY = 864e5;
  /**
   * Mağaza hesabı Türkiye'de mi. front: mağazanın bildirdiği ülke · sandbox: TestFlight ya da deneme.
   * Denemede mağaza ülkesi de yanlış (USA) gelebildiği için telefonun saat dilimine bakılır; yayında yalnız mağazaya güvenilir.
   */
  const inTurkey = ({ front, sandbox, zone }) => /^(TR|TUR)$/i.test(front || '') || (!!sandbox && /^((Europe|Asia)\/Istanbul|Turkey)$/.test(zone || ''));
  const valid = (t) => !!t && !t.revocationDate && (t.purchaseState == null || String(t.purchaseState) === '1');
  /** Mağazadan gelen kayıtlardan geçerli satın alma (ilk alınan). İade edilen ve bekleyen sayılmaz. */
  function pick(list, id) {
    return (list || []).filter((t) => valid(t) && t.productIdentifier === id)
      .sort((a, b) => (Date.parse(a.purchaseDate) || 0) - (Date.parse(b.purchaseDate) || 0))[0] || null;
  }
  /**
   * Süren abonelik: { t, since, until } ya da null.
   * iPhone bitiş tarihini verir. Ödeme sorunu sürerken (ek süre) tarih geçse de Apple aboneliği açık sayar: bir gün daha tanınır.
   * Android tarihi vermez, yalnız süren aboneliği listeler: 3 gün geçerli sayılır, her açılışta yeniden bakılır.
   */
  function pickSub(list, id, now) {
    let best = null;
    for (const t of list || []) {
      if (!valid(t) || t.productIdentifier !== id || t.isUpgraded) continue;
      const end = Date.parse(t.expirationDate) || 0;
      const until = !end ? now + 3 * DAY : end > now ? end : t.subscriptionState === 'inGracePeriod' ? now + DAY : 0;
      if (until && (!best || until > best.until)) best = { t, since: Date.parse(t.originalPurchaseDate) || Date.parse(t.purchaseDate) || now, until };
    }
    return best;
  }
  /** Mağaza hesabındaki üyelik: önce süresiz olan, yoksa abonelik */
  function membership(list, ids, now) {
    const life = pick(list, ids.lifetime);
    if (life) return { kind: 'life', t: life, since: Date.parse(life.purchaseDate) || now, until: 0 };
    const s = pickSub(list, ids.product, now);
    return s ? Object.assign({ kind: 'sub' }, s) : null;
  }
  /** Satın alma hatası: 'iptal' | 'bekliyor' | 'var' | 'hata' */
  function reason(e) {
    const s = String((e && e.code) || '') + ' ' + String((e && e.message) || '');
    if (/cancel/i.test(s)) return 'iptal';
    if (/pending/i.test(s)) return 'bekliyor';
    if (/ALREADY_OWNED/i.test(s)) return 'var';
    return 'hata';
  }
  /**
   * Yazılar oyunun dilinde, tutar mağazanın gerçekten çekeceği tutardır: Türkiye hesabında TL, başka ülkede oranın parası.
   * TestFlight Türk hesabına dolar fiyatı verebiliyor (yayındaki uygulamada olmaz). O zaman Türkçe oyunda config.js'teki
   * TL fiyatı yazar, İngilizce oyunda mağazanın verdiği dolar kalır (Şamil, 28-29 Aralık 2026). tr: Türkiye hesabı ve oyun Türkçe.
   * fallback: mağaza fiyat yazısı vermezse config.js'teki Türkiye fiyatı; öyle olduğu da söylenir.
   */
  function priceOf(p, fallback, tr) {
    if (!p) return { now: '', was: '', note: '' };
    if (tr && p.currencyCode !== 'TRY') return { now: fallback, was: '', note: '' };
    if (p.currencyCode === 'TRY' && p.price > 0) { const n = (loc) => Number(p.price).toLocaleString(loc, { minimumFractionDigits: p.price % 1 ? 2 : 0, maximumFractionDigits: 2 }); return { now: tx(n('tr-TR') + ' TL', '₺' + n('en-US')), was: '', note: '' }; }
    if (p.priceString) return { now: p.priceString, was: '', note: '' };
    return { now: fallback, was: '', note: tx('Türkiye fiyatıdır. Mağaza hesabın başka ülkedeyse ödeyeceğin tutar ödeme penceresinde yazar.', 'This is the price in Türkiye. If your store account is in another country, the payment window shows the amount you will pay.') };
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { pick, pickSub, membership, reason, priceOf, inTurkey }; return; }

  const CFG = root.HARFIYEN_CONFIG || {}, PC = CFG.plus || {}, PACKS = CFG.packs || [], OLD = CFG.oldPacks || [], CAP = root.Capacitor;
  const native = !!(CAP && CAP.isNativePlatform && CAP.isNativePlatform());
  const P = native && CAP.Plugins && CAP.Plugins.NativePurchases;
  if (PC.mode !== 'store' || !P || !root.Plus || !root.Game) return;
  const G = root.Game, O = G.O, M = G.M, Plus = root.Plus, store = G.store;
  const ID = PC.product, platform = CAP.getPlatform(), SENT = 'harfuzyon.plus.sent', QUEUE = 'harfuzyon.packs.proof';
  const packOf = (id) => PACKS.find((p) => p.id === id) || OLD.find((p) => p.id === id);
  let product = null, packs = {}, loading = null, turkey = false;   // turkey: bu açılışta öğrenilir, saklanmaz
  Promise.resolve().then(() => P.configure({ autoFinishTransactions: false })).catch(() => { /* eski yapı: capacitor.config.json'daki ayar geçerli */ });

  const find = (r, id) => (r && r.products || []).find((p) => (p.identifier === id || p.planIdentifier === id) && p.priceString) || null;
  async function load() {
    if (product && Object.keys(packs).length === PACKS.length) return;
    if (loading) return loading;
    loading = (async () => {
      const had = !!product, n = Object.keys(packs).length;
      // iki liste ayrı istenir: biri açılmamışsa öbürü yine gelsin
      try { product = find(await P.getProducts({ productIdentifiers: [ID], productType: 'subs' }), ID) || product; } catch (e) { /* sonra */ }
      try { const r = await P.getProducts({ productIdentifiers: PACKS.map((p) => p.id), productType: 'inapp' }); for (const k of PACKS) { const p = find(r, k.id); if (p) packs[k.id] = p; } } catch (e) { /* sonra */ }
      loading = null;
      if (had !== !!product || n !== Object.keys(packs).length) Plus.refresh();
    })();
    return loading;
  }
  const opts = (o) => { const u = O && O.user(); if (u && /^[0-9a-f-]{36}$/i.test(u.id)) o.appAccountToken = u.id; return o; };
  const proofOf = (t) => (platform === 'ios' ? t.jwsRepresentation : t.purchaseToken || t.transactionId);
  const finish = (t) => (platform === 'android' && packOf(t.productIdentifier) ? P.consumePurchase({ purchaseToken: t.purchaseToken || t.transactionId }) : P.finishTransaction({ transactionId: String(t.transactionId || t.purchaseToken) }))
    .catch(() => { /* sonraki açılışta yeniden denenir */ });

  // ---------- Harfüzyon+ ----------
  function apply(m) { Plus.fromStore(m ? { kind: m.kind, since: m.since, until: m.until, willCancel: m.t.willCancel === true } : null); if (m) prove(m); }
  /** Mağaza kaydına bak; üyeliği aç ya da (bittiyse, iade edildiyse) kapat. Sorgu başarısızsa hiçbir şey değişmez. */
  async function check() {
    const r = await P.getPurchases({ onlyCurrentEntitlements: true });
    const m = membership(r && r.purchases, PC, Date.now());
    apply(m);
    return !!m;
  }
  /** Makbuzu hesaba bağla. Her yenileme yeni makbuzdur; Android'de jeton değişmediği için günde bir yinelenir. */
  async function prove(m) {
    const u = O && O.user(); if (!u || !O.verifyPurchase) return;
    const t = m.t, key = u.id + ':' + String(t.transactionId || '').slice(0, 80) + (m.kind === 'sub' && platform === 'android' ? ':' + new Date().toISOString().slice(0, 10) : '');
    if (store.get(SENT, '') === key) return;
    const proof = proofOf(t); if (!proof) return;
    try { const r = await O.verifyPurchase(platform, proof, t.productIdentifier); if (r && r.ok) { store.set(SENT, key); Plus.sync(); } } catch (e) { /* sonra yeniden */ }
  }

  // ---------- Coin paketleri ----------
  /** Hakkı cüzdana yazar, sonra işlemi mağazada kapatır. → bu çağrıda yeni hak eklendi mi */
  async function deliver(t) {
    const k = packOf(t.productIdentifier); if (!k || !M || !valid(t)) return false;
    const added = M.addPack(platform + ':' + String(t.transactionId || t.purchaseToken).slice(0, 160), k.kind, k.n);
    if (added) {
      const proof = proofOf(t); if (proof) store.set(QUEUE, [...store.get(QUEUE, []), { p: proof, id: k.id }].slice(-20));
      G.ev('pack', { k: k.id });
      document.dispatchEvent(new Event('hz:wallet'));
    }
    await finish(t);
    sendProofs();
    return added;
  }
  /** Yarım kalan işlemler: paketse hakkı ver, değilse yalnız kapat (üyelik check ile açılır) */
  async function sweep() {
    let n = 0;
    try {
      const r = await P.getUnfinishedTransactions();
      for (const t of (r && r.transactions) || []) { if (packOf(t.productIdentifier)) { if (await deliver(t)) n++; } else if (valid(t)) await finish(t); }
    } catch (e) { /* eski yapı ya da mağaza kapalı */ }
    return n;
  }
  let sending = false;
  /** Paket makbuzları panelde satış olarak görünsün (hak bunu beklemez) */
  async function sendProofs() {
    if (sending || !O || !O.user() || !O.verifyPurchase) return;
    sending = true;
    try {
      for (let q = store.get(QUEUE, []); q.length; q = store.get(QUEUE, [])) {
        const r = await O.verifyPurchase(platform, q[0].p, q[0].id);
        if (!r || !r.ok) break;
        store.set(QUEUE, store.get(QUEUE, []).slice(1));
      }
    } catch (e) { /* sonra */ } finally { sending = false; }
  }

  const quiet = () => check().catch(() => false);
  root.PlusStore = {
    ready: () => !!product,
    price: () => priceOf(product, PC.price, turkey && !root.Dil.en),
    /** true: açıldı · false: oyuncu vazgeçti ya da onay bekliyor (açıklaması gösterilir) */
    async buy() {
      try {
        const o = opts({ productIdentifier: ID, productType: 'subs', quantity: 1 });
        if (platform === 'android') { o.planIdentifier = product.identifier; if (product.offerToken) o.offerToken = product.offerToken; }
        const t = await P.purchaseProduct(o), m = membership([t], PC, Date.now());
        if (m) { apply(m); await finish(t); return true; }
        return await check();
      } catch (e) {
        const w = reason(e);
        if (w === 'iptal') return false;
        if (w === 'bekliyor') { G.toast(tx('Satın alma onay bekliyor. Onaylanınca kendiliğinden açılır.', 'Your purchase is waiting for approval. It turns on by itself once approved.')); return false; }
        if (await quiet()) return true;                      // zaten alınmış
        throw e;
      }
    },
    async restore() { await P.restorePurchases(); await sweep(); return check(); },
    manage: () => P.manageSubscriptions(),
    /** Satışta olan paketler: [{ id, kind, n, price }] */
    packs: () => PACKS.filter((k) => packs[k.id]).map((k) => { const p = priceOf(packs[k.id], k.price, turkey && !root.Dil.en); return { id: k.id, kind: k.kind, n: k.n, price: p.now, amount: packs[k.id].price, note: p.note }; }),
    /** true: hak eklendi · false: vazgeçildi ya da onay bekliyor */
    async buyPack(id) {
      try {
        const t = await P.purchaseProduct(opts({ productIdentifier: id, productType: 'inapp', quantity: 1, autoAcknowledgePurchases: false }));
        return (await deliver(t)) || (await sweep()) > 0;
      } catch (e) {
        const w = reason(e);
        if (w === 'iptal') return false;
        if (w === 'bekliyor') { G.toast(tx('Satın alma onay bekliyor. Onaylanınca coin\'lerin kendiliğinden eklenir.', 'Your purchase is waiting for approval. Your coins are added by themselves once approved.')); return false; }
        if ((await sweep()) > 0) return true;                // önceki işlem yarım kalmış
        throw e;
      }
    }
  };
  try { P.addListener('transactionUpdated', async () => { await quiet(); if (await sweep()) G.toast(tx('Satın aldığın haklar eklendi.', 'Your purchase has been added.')); }); } catch (e) { /* eski yapı */ }
  /** TestFlight mı (yalnız iPhone söyler) */
  const isSandbox = () => (platform !== 'ios' ? Promise.resolve(false) : Promise.resolve().then(() => P.getAppTransaction())
    .then((r) => /^(Sandbox|Xcode)$/.test((r && r.appTransaction && r.appTransaction.environment) || '')).catch(() => false));
  /** Mağaza hesabı Türkiye'de mi (yalnız fiyat yazısı için) */
  async function country() {
    let front = ''; try { front = (await P.getStorefront()).countryCode || ''; } catch (e) { /* ülke bilinmiyor: mağazanın fiyatı yazar */ }
    const zone = root.Dil.zone, was = turkey;
    // deneme mi diye yalnız sonucu değiştirebilecekken sorulur
    turkey = inTurkey({ front }) || (inTurkey({ sandbox: true, zone }) && await isSandbox());
    if (was !== turkey) Plus.refresh();
  }
  const wake = () => { country(); load(); quiet().then(sweep).then(sendProofs); };
  wake();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  if (O && O.onChange) O.onChange(() => { quiet(); sendProofs(); });
})(typeof window !== 'undefined' ? window : globalThis);
