// Harfüzyon — çevrim içi katman (Supabase). Harici kütüphane yok: Auth (PKCE) ve RPC için küçük bir fetch istemcisi.
// Yapılandırma js/config.js içinde: window.HARFIYEN_CONFIG = { supabaseUrl, supabaseKey }.
// Yapılandırma yoksa ya da ağ yoksa oyun çevrim dışı çalışmaya devam eder.
(function (root) {
  'use strict';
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
  const LS = (() => { try { return root.localStorage; } catch (e) { return null; } })();
  const get = (k, d) => { try { const v = LS && LS.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const set = (k, v) => { try { if (LS) { if (v == null) LS.removeItem(k); else LS.setItem(k, JSON.stringify(v)); } } catch (e) { /* yok say */ } };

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
    const full = (m.full_name || m.name || m.given_name || '').trim();
    if (!full) return 'Oyuncu';
    const parts = full.split(/\s+/);
    return parts.length > 1 ? parts[0].slice(0, 14) + ' ' + parts[parts.length - 1][0].toLocaleUpperCase('tr') + '.' : full.slice(0, 18);
  }
  function store(tok) {
    session = {
      access_token: tok.access_token, refresh_token: tok.refresh_token,
      expires_at: Date.now() + (tok.expires_in || 3600) * 1000,
      user: { id: tok.user.id, name: nameOf(tok.user), provider: (tok.user.app_metadata || {}).provider || '' }
    };
    set(S_KEY, session);
    emit();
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
    if (!verifier) return { error: 'Giriş yarıda kaldı, tekrar dene.' };
    try {
      store(await authFetch('/auth/v1/token?grant_type=pkce', { auth_code: code, code_verifier: verifier }));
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
    if (!r.ok) throw new Error((j && (j.message || j.hint)) || ('rpc ' + r.status));
    return j;
  }

  async function signOut() {
    const t = session && session.access_token;
    session = null; set(S_KEY, null); set(Q_KEY, null); emit();
    if (enabled && t) {
      try { await fetch(URL_ + '/auth/v1/logout', { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + t } }); } catch (e) { /* yok say */ }
    }
  }

  async function deleteAccount() {
    await rpc('delete_my_account');
    session = null; set(S_KEY, null); set(Q_KEY, null); emit();
  }

  // ---------- Skorlar: gönderilemeyen skor kuyrukta bekler, sonra tekrar denenir ----------
  function submit(score, mode, day, words) {
    if (!enabled || !user()) return;
    const q = get(Q_KEY, []);
    q.push({ p_score: score, p_mode: mode, p_day: day || null, p_words: words || 0, t: Date.now() });
    set(Q_KEY, q.slice(-20));
    flush();
  }
  let flushing = false;
  async function flush() {
    if (flushing || !enabled || !user()) return;
    flushing = true;
    try {
      let q = get(Q_KEY, []);
      while (q.length) {
        const it = q[0];
        if (Date.now() - it.t > 2 * 24 * 3600 * 1000) { q.shift(); set(Q_KEY, q); continue; } // çok eski: at
        try {
          await rpc('submit_score', { p_score: it.p_score, p_mode: it.p_mode, p_day: it.p_day, p_words: it.p_words });
        } catch (e) {
          if (/cok hizli|signin|offline|Failed to fetch|NetworkError|rpc 5/i.test(e.message)) break; // sonra tekrar
          // sunucu reddetti (sınır, gün): at
        }
        q = get(Q_KEY, []); q.shift(); set(Q_KEY, q);
      }
    } finally { flushing = false; }
  }

  async function leaderboard(kind) { return rpc('leaderboard', { p_kind: kind, p_limit: 50 }); }

  root.addEventListener && root.addEventListener('online', flush);
  root.Online = {
    enabled, native, user, signIn, signOut, deleteAccount, handleRedirect, submit, flush, leaderboard,
    onChange(f) { listeners.add(f); return () => listeners.delete(f); },
    onReturn(f) { returnListeners.add(f); return () => returnListeners.delete(f); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
