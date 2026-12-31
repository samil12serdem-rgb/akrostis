// Harfüzyon — çevrim içi katman (Supabase). Harici kütüphane yok: Auth (PKCE) ve RPC için küçük bir fetch istemcisi.
// Yapılandırma js/config.js içinde: window.HARFIYEN_CONFIG = { supabaseUrl, supabaseKey }.
// Yapılandırma yoksa ya da ağ yoksa oyun çevrim dışı çalışmaya devam eder.
(function (root) {
  'use strict';
  const tx = (typeof window !== 'undefined' && window.tx) || Object.assign((tr) => tr, { n: (n, w) => n + ' ' + w });   // js/dil.js
  const CFG = root.HARFIYEN_CONFIG || {};
  const URL_ = (CFG.supabaseUrl || '').replace(/\/+$/, '');
  const KEY = CFG.supabaseKey || '';
  // ?test: otomatik testler sunucuya dokunmaz (demo moduna düşer)
  const testMode = !!(root.location && /[?&]test(?:[=&]|$)/.test(root.location.search));
  // file:// üzerinden giriş yönlendirmesi çalışmaz; testler de HARFIYEN_OFFLINE ile sunucuyu kapatır
  const local = !!(root.location && root.location.protocol === 'file:');
  const enabled = !!(URL_ && KEY && !testMode && !local && !root.HARFIYEN_OFFLINE && root.fetch && root.crypto && root.crypto.subtle);
  // Mobil uygulama (Capacitor): giriş sistem tarayıcısında açılır, dönüş özel şemayla (app.harfuzyon.oyun://auth) gelir.
  const CAP = root.Capacitor;
  const native = !!(CAP && CAP.isNativePlatform && CAP.isNativePlatform());
  const NATIVE_REDIRECT = CFG.nativeRedirect || 'app.harfuzyon.oyun://auth';
  const plugin = (n) => (CAP && CAP.Plugins && CAP.Plugins[n]) || null;
  const LS = root.Depo || (() => { try { return root.localStorage; } catch (e) { return null; } })();
  const get = (k, d) => { try { const v = LS && LS.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const set = (k, v) => { try { if (LS) { if (v == null) LS.removeItem(k); else LS.setItem(k, JSON.stringify(v)); } } catch (e) { /* yok say */ } };

  // Oynanan dil. Türkçe çağrılar eskisi gibi gider; İngilizcede p_lang eklenir. Sunucu dilleri henüz bilmiyorsa (404) yalnız
  // İngilizce çağrılar durur, puan kuyrukta bekler (docs/INGILIZCE-PLAN.md, 4. adım).
  const LANG = (root.Dil && root.Dil.lang) || 'tr', LOC = (root.Dil && root.Dil.loc) || 'tr-TR';
  const withLang = (args, l) => ((l || LANG) === 'tr' ? args : Object.assign({}, args, { p_lang: l || LANG }));
  // Adı olmayan ya da gizli oyuncuyu sunucu 'Oyuncu' diye yollar
  const nameIn = (n) => (LANG === 'en' && n === 'Oyuncu' ? 'Player' : n);
  const S_KEY = 'harfiyen.session', V_KEY = 'harfiyen.pkce', Q_KEY = 'harfiyen.pending';
  let session = get(S_KEY, null);   // { access_token, refresh_token, expires_at, user: { id, name, provider } }
  const listeners = new Set();
  const emit = () => listeners.forEach((f) => { try { f(user()); } catch (e) { /* yok say */ } });

  function user() { return session && session.user ? session.user : null; }
  // Telefon çerçeveli demoda oyun bir iframe içinde: Google/Apple iframe içinde açılmaz, üst pencere yönlenir.
  function navWindow() {
    try { if (root.top !== root && root.top.location.origin === root.location.origin) return root.top; } catch (e) { /* farklı köken */ }
    return root;
  }
  function redirectUrl() {
    if (native) return NATIVE_REDIRECT;
    if (CFG.redirectUrl) return CFG.redirectUrl;
    const w = navWindow();
    return w.location.origin + w.location.pathname;
  }

  // ---------- PKCE ----------
  const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  function randomVerifier() { const a = new Uint8Array(48); root.crypto.getRandomValues(a); return b64url(a); }
  async function challenge(v) { return b64url(await root.crypto.subtle.digest('SHA-256', new TextEncoder().encode(v))); }

  async function signIn(provider) {
    if (!enabled) throw new Error('offline');
    if (provider !== 'google' && provider !== 'apple') throw new Error('provider');
    if (provider === 'apple' && native && plugin('AppleSignIn') && !false) {
      const r = await signInAppleNative();
      if (r !== 'fallback') return;
      // yerel pencere açılamadı: tarayıcıyla giriş (giriş hiçbir durumda kapanmasın)
    }
    const verifier = randomVerifier();
    set(V_KEY, verifier);
    const q = new URLSearchParams({
      provider, redirect_to: redirectUrl(),
      code_challenge: await challenge(verifier), code_challenge_method: 's256'
    });
    const url = URL_ + '/auth/v1/authorize?' + q.toString();
    const browser = native && plugin('Browser');
    if (browser) { await browser.open({ url, presentationStyle: 'popover' }); return; }
    navWindow().location.assign(url);
  }

  async function authFetch(path, body) {
    const r = await fetch(URL_ + path, {
      method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error_description || j.msg || j.message || ('auth ' + r.status));
    return j;
  }

  function nameOf(u) {
    const m = (u && u.user_metadata) || {};
    // Apple bazen adı BÜYÜK HARFLE verir: "OSMAN ERDEM" → "Osman Erdem"
    const full = (m.full_name || m.name || m.given_name || '').trim().split(/\s+/)
      .map((w) => (w === w.toLocaleUpperCase(LOC) && w.length > 1 ? w[0] + w.slice(1).toLocaleLowerCase(LOC) : w)).join(' ');
    if (!full) return tx('Oyuncu', 'Player');
    const parts = full.split(/\s+/);
    return parts.length > 1 ? parts[0].slice(0, 14) + ' ' + parts[parts.length - 1][0].toLocaleUpperCase(LOC) + '.' : full.slice(0, 18);
  }
  function store(tok) {
    session = {
      access_token: tok.access_token, refresh_token: tok.refresh_token,
      expires_at: Date.now() + (tok.expires_in || 3600) * 1000,
      user: Object.assign({ id: tok.user.id, name: nameOf(tok.user), provider: (tok.user.app_metadata || {}).provider || '' },
        // sunucudaki profil (kullanıcının kendi koyduğu ad ve fotoğraf) yenilemede korunur
        session && session.user && session.user.id === tok.user.id && session.user.fromServer
          ? { name: session.user.name, avatar: session.user.avatar, nameChanges: session.user.nameChanges, fromServer: true } : {})
    };
    set(S_KEY, session);
    emit();
  }

  // ---------- Aşama 17: iPhone'da Apple ile giriş uygulamanın içinde (tarayıcı açılmaz) ----------
  // Apple'ın kimlik belirteci Supabase'e verilir (grant_type=id_token). Apple adı yalnızca ilk girişte verir;
  // geldiyse kullanıcı verisine yazılır, sunucu profili "Oyuncu" ise bu adı alır.
  const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  async function signInAppleNative() {
    const raw = randomVerifier();
    const hashed = hex(await root.crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw)));
    let res;
    try { res = await plugin('AppleSignIn').authorize({ nonce: hashed }); }
    catch (e) {
      const m = String((e && (e.code || e.message)) || '');
      if (/cancel|1001/i.test(m)) { returnListeners.forEach((f) => { try { f(null); } catch (x) { /* yok say */ } }); return 'cancel'; }
      try { console.warn('Apple yerel giriş açılamadı, tarayıcıya geçiliyor:', e && e.message); } catch (x) { /* yok say */ }
      return 'fallback';
    }
    let out;
    try {
      const tok = await authFetch('/auth/v1/token?grant_type=id_token', { provider: 'apple', id_token: res.identityToken, nonce: raw });
      const full = [res.givenName, res.familyName].filter(Boolean).join(' ').trim();
      if (full) {
        tok.user.user_metadata = Object.assign({}, tok.user.user_metadata, { full_name: full });
        try {
          await fetch(URL_ + '/auth/v1/user', { method: 'PUT', headers: { apikey: KEY, Authorization: 'Bearer ' + tok.access_token, 'Content-Type': 'application/json' },
            body: JSON.stringify({ data: { full_name: full, given_name: res.givenName || '', family_name: res.familyName || '' } }) });
        } catch (e) { /* ad sonra da gelebilir */ }
      }
      store(tok);
      await refreshProfile();
      flush();
      out = { ok: true };
    } catch (e) { out = { error: e.message }; }
    returnListeners.forEach((f) => { try { f(out); } catch (x) { /* yok say */ } });
  }

  // Giriş dönüşü: ?code=… (PKCE). Web'de adres çubuğundan temizlenir; uygulamada özel şemalı adresle gelir.
  function readReturn(href) {
    let u; try { u = new URL(href); } catch (e) { return null; }
    const p = new URLSearchParams(u.search + (u.hash ? '&' + u.hash.slice(1) : ''));
    const code = p.get('code');
    const err = p.get('error_description') || p.get('error');
    return code || err ? { u, code, err } : null;
  }
  async function exchange(code, err) {
    if (err) return { error: err };
    const verifier = get(V_KEY, null);
    set(V_KEY, null);
    if (!verifier) return { error: tx('Giriş yarıda kaldı, tekrar dene.', 'Sign-in was not completed. Try again.') };
    try {
      store(await authFetch('/auth/v1/token?grant_type=pkce', { auth_code: code, code_verifier: verifier }));
      await refreshProfile();
      flush();
      return { ok: true };
    } catch (e) { return { error: e.message }; }
  }
  async function handleRedirect() {
    if (!enabled || native) return null;
    const r = readReturn(root.location.href);
    if (!r) return null;
    const u = r.u;
    ['code', 'error', 'error_code', 'error_description'].forEach((k) => u.searchParams.delete(k));
    root.history.replaceState(null, '', u.pathname + (u.search || '') + u.hash);
    return exchange(r.code, r.err);
  }
  // Uygulamada dönüş: işletim sistemi özel şemalı adresi uygulamaya verir
  const returnListeners = new Set();
  if (enabled && native && plugin('App')) {
    plugin('App').addListener('appUrlOpen', async (ev) => {
      if (!ev || !ev.url || ev.url.indexOf(NATIVE_REDIRECT) !== 0) return;
      const r = readReturn(ev.url);
      if (!r) return;
      try { const b = plugin('Browser'); b && await b.close(); } catch (e) { /* zaten kapalı */ }
      const res = await exchange(r.code, r.err);
      returnListeners.forEach((f) => { try { f(res); } catch (e) { /* yok say */ } });
    });
  }

  async function token() {
    if (!session) return null;
    if (Date.now() < session.expires_at - 60000) return session.access_token;
    try {
      const tok = await authFetch('/auth/v1/token?grant_type=refresh_token', { refresh_token: session.refresh_token });
      store(tok);
      return session.access_token;
    } catch (e) {
      if (/invalid|not found|revoked|expired/i.test(e.message)) { session = null; set(S_KEY, null); emit(); }
      return null;
    }
  }

  async function rpc(fn, args) {
    if (!enabled) throw new Error('offline');
    const t = await token();
    if (!t) throw new Error('signin');
    const r = await fetch(URL_ + '/rest/v1/rpc/' + fn, {
      method: 'POST',
      headers: { apikey: KEY, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' },
      body: JSON.stringify(args || {})
    });
    const j = await r.json().catch(() => null);
    if (!r.ok) { const e = new Error((j && (j.message || j.hint)) || ('rpc ' + r.status)); e.status = r.status; throw e; }
    return j;
  }

  async function signOut() {
    await Promise.race([flush().catch(() => {}), new Promise((ok) => setTimeout(ok, 2500))]); // bekleyen puanlar önce gitsin
    const t = session && session.access_token;
    session = null; set(S_KEY, null); emit();   // gönderilemeyenler kuyrukta kalır, aynı hesapla girince gider
    if (enabled && t) {
      try { await fetch(URL_ + '/auth/v1/logout', { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + t } }); } catch (e) { /* yok say */ }
    }
  }

  // ---------- Aşama 17: profil (ad, fotoğraf), bildir ----------
  function applyProfile(p) {
    if (!p || !session || !session.user) return;
    session.user = Object.assign({}, session.user, {
      name: nameIn(p.display_name) || session.user.name, avatar: p.avatar || null, nameChanges: p.name_changes || [], fromServer: true
    });
    set(S_KEY, session);
    emit();
  }
  async function refreshProfile() {
    if (!enabled || !session) return null;
    try { const p = await rpc('my_profile'); applyProfile(p); return p; } catch (e) { return null; }
  }
  async function setName(name) { const p = await rpc('set_display_name', { p_name: name }); applyProfile(p); return p; }
  const avatarUrl = (path) => (path ? URL_ + '/storage/v1/object/public/avatars/' + path : '');
  async function storageReq(method, body) {
    const t = await token();
    if (!t) throw new Error('signin');
    const headers = { apikey: KEY, Authorization: 'Bearer ' + t, 'x-upsert': 'true', 'cache-control': '3600' };
    if (body) headers['Content-Type'] = 'image/jpeg';
    const r = await fetch(URL_ + '/storage/v1/object/avatars/' + user().id + '/avatar.jpg', { method, headers, body });
    if (!r.ok && !(method === 'DELETE' && (r.status === 404 || r.status === 400))) throw new Error('storage ' + r.status);
  }
  async function setAvatar(blob) {
    if (!enabled) throw new Error('offline');
    await storageReq('POST', blob);
    const p = await rpc('set_avatar', { p_path: user().id + '/avatar.jpg?v=' + Date.now() });
    applyProfile(p);
    return p;
  }
  async function removeAvatar() {
    await storageReq('DELETE');
    const p = await rpc('set_avatar', { p_path: null });
    applyProfile(p);
    return p;
  }
  async function report(pid, reason) { return rpc('report_user', { p_target: pid, p_reason: reason || null }); }

  async function deleteAccount() {
    try { await storageReq('DELETE'); } catch (e) { /* fotoğraf yoksa */ }
    await rpc('delete_my_account');
    session = null; set(S_KEY, null); set(Q_KEY, null); emit();
  }

  // ---------- Skorlar: gönderilemeyen skor kuyrukta bekler, sonra tekrar denenir ----------
  // list: oyunda kabul edilen kelimeler. 2.0 sunucusu (submit_game) puanın üst sınırını bunların nadirliğinden hesaplar.
  function submit(score, mode, day, words, list) {
    if (!enabled || !user()) return;
    const q = get(Q_KEY, []);
    const l = Array.isArray(list) ? list.slice(0, 500) : null;
    q.push(withLang({ p_score: score, p_mode: mode, p_day: day || null, p_words: l ? l.length : words || 0, p_list: l, t: Date.now(), uid: user().id }));
    set(Q_KEY, q.slice(-100));
    flush();
  }
  /** Haftalık hedef ödülü: sunucu hesap başına haftada bir kez sayar (supabase/v2-hedef.sql). Puan, oyun puanları gibi kuyrukta bekler. */
  function submitGoal(week, points) {
    if (!enabled || !user()) return;
    const q = get(Q_KEY, []);
    if (q.some((x) => x.p_goal === week && langOf(x) === LANG && mine(x))) return;
    q.push(withLang({ p_goal: week, p_score: points, t: Date.now(), uid: user().id }));
    set(Q_KEY, q.slice(-100));
    flush();
  }
  const missing = new Set(); // sunucuda henüz olmayan isteğe bağlı fonksiyonlar
  let flushing = null;
  const totalListeners = new Set(), lostListeners = new Set();
  const KEEP_DAYS = 14;
  const langOf = (it) => it.p_lang || 'tr';
  const mine = (it) => !it.uid || (user() && it.uid === user().id);
  /** Sunucuya henüz gitmemiş oyunların toplamı (yalnız bu hesabın) */
  function pending() {
    const all = user() ? get(Q_KEY, []).filter(mine) : [], en = all.filter((x) => langOf(x) === 'en');
    const r = count(all.filter((x) => langOf(x) === 'tr'));
    if (en.length) r.en = count(en);
    return r;
  }
  function count(q) {
    return { points: q.reduce((a, x) => a + (x.p_score || 0), 0), games: q.filter((x) => !x.p_goal).length, best: q.reduce((a, x) => (x.p_mode === 'endless' ? Math.max(a, x.p_score || 0) : a), 0) };
  }
  // Ağ hatası mı? iOS "Load failed" der, Chrome "Failed to fetch": metne değil türe bakılır (2.0.2'de iPhone'da internetsiz oyunun puanı siliniyordu)
  const retryable = (e) => e instanceof TypeError || e.status >= 500 || e.status === 401 || e.status === 408 || e.status === 429 || /cok hizli|signin|offline/i.test(e.message);
  function flush() {
    if (!enabled || !user()) return Promise.resolve();
    if (!flushing) flushing = flushAll().finally(() => { flushing = null; });
    return flushing;
  }
  async function flushAll() {
    const drop = (it) => { const q = get(Q_KEY, []), i = q.findIndex((x) => x.t === it.t && x.p_score === it.p_score); if (i >= 0) { q.splice(i, 1); set(Q_KEY, q); } };
    const lost = (it) => lostListeners.forEach((f) => { try { f(it.p_score || 0, langOf(it)); } catch (x) { /* yok say */ } });
    for (let it; (it = get(Q_KEY, []).find((x) => mine(x) && !(x.p_goal && missing.has(fnOf('claim_goal', x))) && !(x.p_lang && !x.p_goal && missing.has('submit_game@lang'))));) {
      if (Date.now() - it.t > KEEP_DAYS * 864e5) { drop(it); lost(it); continue; } // çok eski: sıralamaya girmez, puanı oyuncuda kalır
      let r = null;
      try {
        if (it.p_goal) r = await optional('claim_goal', withLang({ p_week: it.p_goal }, langOf(it)));
        else if (it.p_lang) r = await optional('submit_game', withLang({ p_score: it.p_score, p_mode: it.p_mode, p_day: it.p_day, p_list: it.p_list || [] }, langOf(it)));
        else if (it.p_list && !missing.has('submit_game')) {
          try { r = await optional('submit_game', { p_score: it.p_score, p_mode: it.p_mode, p_day: it.p_day, p_list: it.p_list }); } catch (e) { if (!missing.has('submit_game')) throw e; }
        }
        if (!r && !it.p_lang) r = await rpc('submit_score', { p_score: it.p_score, p_mode: it.p_mode, p_day: it.p_day, p_words: it.p_words });
      } catch (e) {
        if (it.p_goal ? missing.has(fnOf('claim_goal', it)) : it.p_lang && missing.has('submit_game@lang')) continue;   // sunucu henüz bilmiyor: puan kuyrukta bekler
        if (retryable(e)) return;                       // sonra tekrar
        drop(it);                                       // sunucu reddetti (sınır, gün)
        if (/gecersiz gun/.test(e.message)) lost(it);   // günü geçmiş Günün Akrostişi: puanı oyuncuda kalır
        continue;
      }
      drop(it);
      // sunucudaki toplam puan (başka cihazda oynanan oyunlar dahil)
      if (r && typeof r.total === 'number') totalListeners.forEach((f) => { try { f(r.total, langOf(it)); } catch (x) { /* yok say */ } });
    }
  }

  // İngilizcede günün listesi telefonun gününe göre sorulur (Asya ve Amerika'da gün Türkiye'den farklı değişir)
  async function leaderboard(kind) {
    const a = withLang({ p_kind: kind, p_limit: 30 });
    if (a.p_lang && kind === 'daily' && root.Core) a.p_day = root.Core.dayKey();
    const list = await rpc('leaderboard', a);
    if (Array.isArray(list)) list.forEach((r) => { r.display_name = nameIn(r.display_name); });
    return list;
  }
  // 2.0 Kâşif: kelimeyi dünyada ilk bulan sen misin? (supabase/v2.sql claim_discovery). true/false; sunucuda yoksa null
  async function claimDiscovery(word) {
    if (!user()) return null;
    try { return (await rpc('claim_discovery', withLang({ p_word: word }))) === true; } catch (e) { return null; }
  }

  // ---------- 2.0 servisleri (supabase/v2-servisler.sql) ----------
  // Girişsiz de çalışan çağrı: oturum varsa onunla, yoksa yayımlanabilir anahtarla (anon rolü)
  async function rpcAny(fn, args) {
    if (!enabled) throw new Error('offline');
    const t = await token();
    // girişsiz: yalnız apikey (yayımlanabilir anahtar JWT değildir, Authorization'a konmaz)
    const headers = { apikey: KEY, 'Content-Type': 'application/json' };
    if (t) headers.Authorization = 'Bearer ' + t;
    const r = await fetch(URL_ + '/rest/v1/rpc/' + fn, {
      method: 'POST',
      headers,
      body: JSON.stringify(args || {})
    });
    const j = await r.json().catch(() => null);
    if (!r.ok) { const e = new Error((j && (j.message || j.hint)) || ('rpc ' + r.status)); e.status = r.status; throw e; }
    return j;
  }
  // Sunucuda fonksiyon yoksa (SQL henüz çalışmadı) bir daha denememek için
  const fnOf = (fn, args) => (args && args.p_lang ? fn + '@lang' : fn);
  async function optional(fn, args, anyUser) {
    if (missing.has(fnOf(fn, args))) return null;
    try { return await (anyUser ? rpcAny(fn, args) : rpc(fn, args)); } catch (e) {
      if (e.status === 404 || /could not find|does not exist|PGRST202/i.test(e.message)) missing.add(fnOf(fn, args));
      throw e;
    }
  }
  /** Telefon bildirim jetonu (APNs/FCM) kaydı; çıkışta silinir */
  async function registerPush(tok, platform, device) {
    if (!user()) return null;
    return optional('register_push', withLang({ p_token: tok, p_platform: platform, p_device: device || null }));
  }
  async function unregisterPush(tok) { try { return await optional('unregister_push', { p_token: tok }, true); } catch (e) { return null; } }
  /** Kullanım verisi (kelime olayları) toplu gönderim; giriş yapmış ve onay vermiş oyuncudan, hesabıyla birlikte */
  async function logEvents(device, events) { return optional('log_events', { p_device: device, p_events: events }, true); }
  /** Harfüzyon motoru: yöneticinin onayladığı nadirlik/sözlük değişiklikleri (sürüm numarasından sonrası) */
  async function dictOverrides(since) { return optional('dict_overrides_since', withLang({ p_version: since || 0 }), true); }
  /** Sunucudaki okunmamış bildirimler (oda sonucu, duyuru) → 🔔 */
  async function myNotifications() { if (!user()) return []; try { return (await optional('my_notifications', {})) || []; } catch (e) { return []; } }
  /** Canlı ayarlar (admin paneli → Uygulama ayarları). Girişsiz de okunur. */
  async function appConfig() { try { return await optional('app_config', {}, true); } catch (e) { return null; } }
  /** Başka oyuncunun genel profili (toplam puan, rekor, rozet; kelimeler gösterilmez) */
  /** Harfüzyon+ üyeliğim (supabase/v2-0-3.sql). Sunucuda yoksa ya da internet yoksa null */
  async function myPlus() { if (!user()) return null; try { return await optional('my_plus', {}); } catch (e) { return null; } }
  /** Yöneticinin panelden verdiği dil: 'tr' | 'en' | null (verilmemiş) · undefined: öğrenilemedi, bir şey değişmesin */
  async function myLang() { if (!user()) return undefined; try { const r = await optional('my_lang', {}); return r ? r.set : undefined; } catch (e) { return undefined; } }
  /** Satın alma makbuzunu hesaba bağlar (supabase/functions/verify-purchase) */
  async function verifyPurchase(platform, proof, product) {
    const t = await token(); if (!enabled || !t) return null;
    const r = await fetch(URL_ + '/functions/v1/verify-purchase', { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify({ platform, proof, product }) });
    return r.ok ? r.json() : null;
  }
  /** Kelimelerim hesabımla saklansın onayı (supabase/v2-0-3.sql): true kaydeder, null yalnız sorar. Sunucuda yoksa null */
  async function wordsConsent(ok) { if (!user()) return null; try { return await optional('words_consent', { p_ok: ok === true ? true : null }); } catch (e) { return null; } }
  async function publicProfile(id) { if (!user()) return null; try { const r = await optional('public_profile', { p_id: id }); if (r) r.name = nameIn(r.name); return r; } catch (e) { return null; } }
  /** Harf Odası (supabase/v2-odalar.sql): room('state', {...}) → room_state. Giriş gerekir. */
  const ROOM_LANG = new Set(['create', 'again', 'join', 'list']);   // odanın dili olan çağrılar (supabase/v2-dil.sql)
  async function room(fn, args) {
    const r = await rpc('room_' + fn, ROOM_LANG.has(fn) ? withLang(args) : args);
    if (fn === 'state' && r && r.players) r.players.forEach((p) => { p.name = nameIn(p.name); });
    return r;
  }
  /** 2.1 (supabase/v2-1.sql): düello girişsiz de okunur ve oynanır; davet giriş ister */
  const duel = (fn, args) => optional('duel_' + fn, args, fn === 'get' || fn === 'finish');
  const invite = (fn, args) => optional('invite_' + fn, args);
  /** Hesapla ilerleme eşitleme (supabase/v2-esitleme.sql). Sunucuda yoksa null. */
  async function progressGet() { if (!user()) return null; try { return await optional('progress_get', {}); } catch (e) { return null; } }
  async function progressPut(data, rev) { if (!user()) return null; try { return await optional('progress_put', { p_data: data, p_rev: rev }); } catch (e) { return null; } }
  /** "Sözlükte olmalı" önerisi */
  async function suggestWord(w) { try { return await optional('suggest_word', withLang({ p_word: w }), true); } catch (e) { return null; } }

  root.addEventListener && root.addEventListener('online', flush);
  root.Online = {
    enabled, native, user, signIn, signOut, deleteAccount, handleRedirect, submit, flush, leaderboard, claimDiscovery,
    refreshProfile, setName, setAvatar, removeAvatar, avatarUrl, report,
    submitGoal, room, duel, invite, progressGet, progressPut, registerPush, unregisterPush, logEvents, dictOverrides, suggestWord, myNotifications, publicProfile, myPlus, myLang, verifyPurchase, wordsConsent, appConfig, onTotal(f) { totalListeners.add(f); }, onLost(f) { lostListeners.add(f); }, pending,
    appleNative: !!(native && plugin('AppleSignIn')),
    onChange(f) { listeners.add(f); return () => listeners.delete(f); },
    onReturn(f) { returnListeners.add(f); return () => returnListeners.delete(f); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
