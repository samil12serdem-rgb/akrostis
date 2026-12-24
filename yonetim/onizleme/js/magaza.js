/*
 * Harfüzyon 2.0.3 · Harfüzyon+ satın alma (App Store / Google Play; @capgo/native-purchases)
 *
 * Yalnız config.js → plus.mode 'store' iken ve telefonda çalışır. Ürün mağazada satışta değilse
 * (onay bekliyor, ülkede yok, internet yok) Harfüzyon+ hiçbir yerde görünmez; ürün açılınca kendiliğinden gelir.
 *
 * Üyelik, mağaza hesabının (Apple / Google) kendi kaydından okunur: giriş yapmadan da satın alınabilir ve geri yüklenir.
 * Giriş yapılmışsa makbuz sunucuya da gönderilir (supabase/functions/verify-purchase); böylece sıralamadaki çerçeve
 * başkalarına da görünür. Sunucu makbuzu Apple / Google ile doğrular, telefonun sözüne güvenmez.
 */
(function (root) {
  'use strict';
  /** Mağazadan gelen kayıtlardan geçerli Harfüzyon+ satın alması. İade edilen ve bekleyen sayılmaz. */
  function pick(list, id) {
    return (list || []).filter((t) => t && t.productIdentifier === id && !t.revocationDate && (t.purchaseState == null || String(t.purchaseState) === '1'))
      .sort((a, b) => (Date.parse(a.purchaseDate) || 0) - (Date.parse(b.purchaseDate) || 0))[0] || null;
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
   * Ekranda hep TL yazar. Türkiye mağazasında tutar mağazanın kendi fiyatıdır.
   * Mağaza hesabı başka ülkedeyse (ya da deneme sürümü dolar döndürürse) Türkiye fiyatı yazılır ve öyle olduğu söylenir;
   * ödenecek tutarı mağazanın ödeme penceresi gösterir.
   */
  function priceOf(p, tl) {
    if (!p) return { now: '', was: '', note: '' };
    if (p.currencyCode === 'TRY' && p.price > 0) return { now: Number(p.price).toLocaleString('tr-TR', { minimumFractionDigits: p.price % 1 ? 2 : 0, maximumFractionDigits: 2 }) + ' TL', was: '', note: '' };
    return { now: tl, was: '', note: 'Türkiye fiyatıdır. Mağaza hesabın başka ülkedeyse ödeyeceğin tutar ödeme penceresinde yazar.' };
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { pick, reason, priceOf }; return; }

  const CFG = root.HARFIYEN_CONFIG || {}, PC = CFG.plus || {}, CAP = root.Capacitor;
  const native = !!(CAP && CAP.isNativePlatform && CAP.isNativePlatform());
  const P = native && CAP.Plugins && CAP.Plugins.NativePurchases;
  if (PC.mode !== 'store' || !P || !root.Plus || !root.Game) return;
  const G = root.Game, O = G.O, Plus = root.Plus, store = G.store;
  const ID = PC.product, platform = CAP.getPlatform(), SENT = 'harfuzyon.plus.sent';
  let product = null, loading = null;

  async function load() {
    if (product) return product;
    if (loading) return loading;
    loading = (async () => {
      try {
        const r = await P.getProducts({ productIdentifiers: [ID], productType: 'inapp' });
        product = (r && r.products || []).find((p) => (p.identifier === ID || p.planIdentifier === ID) && p.priceString) || null;
        if (product) Plus.refresh();
      } catch (e) { product = null; }
      loading = null;
      return product;
    })();
    return loading;
  }
  /** Mağaza kaydına bak; üyeliği aç ya da (iade edildiyse) kapat. Sorgu başarısızsa hiçbir şey değişmez. */
  async function check() {
    const r = await P.getPurchases({ productType: 'inapp', onlyCurrentEntitlements: true });
    const t = pick(r && r.purchases, ID);
    Plus.fromStore(t ? { since: Date.parse(t.purchaseDate) || Date.now() } : null);
    if (t) prove(t);
    return !!t;
  }
  /** Makbuzu hesaba bağla (bir hesap için bir kez). Olmazsa sonraki açılışta yeniden denenir. */
  async function prove(t) {
    const u = O && O.user(); if (!u || !O.verifyPurchase) return;
    const key = u.id + ':' + String(t.transactionId || '').slice(0, 80);
    if (store.get(SENT, '') === key) return;
    const proof = platform === 'ios' ? t.jwsRepresentation : (t.purchaseToken || t.transactionId);
    if (!proof) return;
    try { const r = await O.verifyPurchase(platform, proof); if (r && r.ok) { store.set(SENT, key); Plus.sync(); } } catch (e) { /* sonra yeniden */ }
  }
  const quiet = () => check().catch(() => false);

  root.PlusStore = {
    ready: () => !!product,
    price: () => priceOf(product, PC.price),
    /** true: açıldı · false: oyuncu vazgeçti ya da onay bekliyor (açıklaması gösterilir) */
    async buy() {
      const u = O && O.user();
      try {
        const o = { productIdentifier: ID, productType: 'inapp', quantity: 1 };
        if (u && /^[0-9a-f-]{36}$/i.test(u.id)) o.appAccountToken = u.id;
        const t = await P.purchaseProduct(o);
        if (pick([t], ID)) { Plus.fromStore({ since: Date.parse(t.purchaseDate) || Date.now() }); prove(t); return true; }
        return await check();
      } catch (e) {
        const w = reason(e);
        if (w === 'iptal') return false;
        if (w === 'bekliyor') { G.toast('Satın alma onay bekliyor. Onaylanınca kendiliğinden açılır.'); return false; }
        if (await quiet()) return true;                      // zaten alınmış
        throw e;
      }
    },
    async restore() { await P.restorePurchases(); return check(); }
  };
  try { P.addListener('transactionUpdated', quiet); } catch (e) { /* eski yapı */ }
  const wake = () => { load(); quiet(); };
  wake();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  if (O && O.onChange) O.onChange(quiet);
})(typeof window !== 'undefined' ? window : globalThis);
