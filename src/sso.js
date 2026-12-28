'use strict';
/* Synapse as the school's sign-in provider: OpenID Connect, authorization-code flow only.
   Apps get a signed statement of who the person is. Each app still decides what that person may do in it. */
const crypto = require('node:crypto');
const { generateKeyPair, exportJWK, importJWK, SignJWT, jwtVerify } = require('jose');
const { rows, one } = require('./db');
const { sha256, token, equal, seal, open } = require('./crypto');
const { allowed } = require('./state');
const limit = require('./limit');

async function ensureSigningKey(config, db) {
  const cur = await one(db, 'SELECT private_enc FROM signing_keys LIMIT 1');
  if (cur) { if (!open(config.key, 'signing', cur.private_enc)) throw new Error('APP_KEY does not match this database. Restore the original APP_KEY.'); return false; }
  const { publicKey, privateKey } = await generateKeyPair('RS256', { modulusLength: 2048, extractable: true });
  const kid = token(8);
  await rows(db, 'INSERT INTO signing_keys (kid, private_enc, public_jwk) VALUES (?,?,?)', [kid, seal(config.key, 'signing', await exportJWK(privateKey)), JSON.stringify({ ...await exportJWK(publicKey), kid, alg: 'RS256', use: 'sig' })]);
  return true;
}

function mount(app, config, pool, sessions) {
  const iss = config.baseUrl;
  let keys;
  const loadKeys = () => (keys ??= (async () => {
    const k = await one(pool, 'SELECT * FROM signing_keys ORDER BY created_at DESC LIMIT 1');
    if (!k) throw new Error('No signing key. Run npm run migrate.');
    const pub = JSON.parse(k.public_jwk);
    return { kid: k.kid, jwk: pub, priv: await importJWK(open(config.key, 'signing', k.private_enc), 'RS256'), pub: await importJWK(pub, 'RS256') };
  })().catch(e => { keys = null; throw e; }));

  app.get('/.well-known/openid-configuration', (req, res) => res.set('Cache-Control', 'public, max-age=3600').json({
    issuer: iss, authorization_endpoint: iss + '/oauth/authorize', token_endpoint: iss + '/oauth/token', userinfo_endpoint: iss + '/oauth/userinfo', jwks_uri: iss + '/oauth/jwks',
    response_types_supported: ['code'], grant_types_supported: ['authorization_code'], subject_types_supported: ['public'], id_token_signing_alg_values_supported: ['RS256'],
    scopes_supported: ['openid', 'email', 'profile'], token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post'], code_challenge_methods_supported: ['S256'],
    claims_supported: ['sub', 'email', 'email_verified', 'name', 'picture', 'role', 'job_title'],
  }));
  app.get('/oauth/jwks', async (req, res) => res.set('Cache-Control', 'public, max-age=3600').json({ keys: [(await loadKeys()).jwk] }));

  app.get('/oauth/authorize', async (req, res) => {
    const q = Object.fromEntries(Object.entries(req.query).filter(([, v]) => typeof v === 'string'));
    const c = await one(pool, 'SELECT c.*, a.roles, a.active, a.name FROM oauth_clients c JOIN apps a ON a.id = c.app_id WHERE c.client_id = ?', [q.client_id || '']);
    // Before the client and address are confirmed, never redirect: that would make Synapse an open redirector.
    if (!c || !c.active) return res.status(400).type('text').send('This app is not registered with Synapse.');
    if (q.redirect_uri !== c.redirect_uri) return res.status(400).type('text').send('The return address does not match the one registered for ' + c.name + '.');
    const back = p => { const u = new URL(c.redirect_uri); for (const [k, v] of Object.entries({ ...p, state: q.state })) if (v) u.searchParams.set(k, v); return res.redirect(303, u.href); };
    if (q.response_type !== 'code') return back({ error: 'unsupported_response_type' });
    if (!(q.scope || '').split(' ').includes('openid')) return back({ error: 'invalid_scope' });
    if (q.code_challenge && q.code_challenge_method !== 'S256') return back({ error: 'invalid_request' });
    if ((q.nonce || '').length > 255 || (q.code_challenge || '').length > 128) return back({ error: 'invalid_request' });
    const user = await sessions.read(req);
    if (!user) return q.prompt === 'none' ? back({ error: 'login_required' }) : res.redirect(303, '/login?next=' + encodeURIComponent(req.originalUrl));
    if (!allowed(c, user)) return back({ error: 'access_denied' });
    const code = token();
    await rows(pool, 'DELETE FROM oauth_codes WHERE expires_at < UTC_TIMESTAMP()');
    await rows(pool, 'INSERT INTO oauth_codes (code_hash, client_id, user_id, redirect_uri, nonce, challenge, auth_time, expires_at) VALUES (?,?,?,?,?,?,?, UTC_TIMESTAMP() + INTERVAL 60 SECOND)', [sha256(code), c.client_id, user.id, c.redirect_uri, q.nonce || '', q.code_challenge || '', user.auth_time]);
    await rows(pool, 'INSERT INTO audit (user_id, action, detail) VALUES (?, ?, ?)', [user.id, 'sso', c.app_id]);
    back({ code, iss });
  });

  const claims = u => ({ email: u.email, email_verified: true, name: u.name, ...(u.picture ? { picture: u.picture } : {}), role: u.role, job_title: u.title });
  app.post('/oauth/token', limit(120, 6e4), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const b = req.body || {}, fail = (s, e) => res.status(s).json({ error: e });
    let id = b.client_id, secret = b.client_secret;
    const basic = /^Basic (.+)$/i.exec(req.headers.authorization || '');
    if (basic) { try { [id, secret] = Buffer.from(basic[1], 'base64').toString('utf8').split(/:(.*)/s).map(decodeURIComponent); } catch { return fail(401, 'invalid_client'); } }
    const c = typeof id === 'string' && await one(pool, 'SELECT * FROM oauth_clients WHERE client_id = ?', [id]);
    if (!c || !equal(sha256(secret || ''), c.secret_hash)) return fail(401, 'invalid_client');
    if (b.grant_type !== 'authorization_code') return fail(400, 'unsupported_grant_type');
    const hash = sha256(b.code || ''), code = await one(pool, 'SELECT *, expires_at > UTC_TIMESTAMP() AS fresh FROM oauth_codes WHERE code_hash = ?', [hash]);
    // Deleting first makes the code single-use even when two requests arrive together.
    const used = await rows(pool, 'DELETE FROM oauth_codes WHERE code_hash = ? AND client_id = ?', [hash, c.client_id]);
    if (!code || !used.affectedRows || !code.fresh || code.redirect_uri !== b.redirect_uri) return fail(400, 'invalid_grant');
    if (code.challenge && !equal(crypto.createHash('sha256').update(String(b.code_verifier || '')).digest('base64url'), code.challenge)) return fail(400, 'invalid_grant');
    const u = await one(pool, "SELECT * FROM users WHERE id = ? AND status = 'active'", [code.user_id]);
    if (!u) return fail(400, 'invalid_grant');
    const k = await loadKeys(), sign = (body, aud, typ) => new SignJWT(body).setProtectedHeader({ alg: 'RS256', kid: k.kid, typ }).setIssuer(iss).setSubject(u.id).setAudience(aud).setIssuedAt().setExpirationTime('5m').sign(k.priv);
    res.json({ token_type: 'Bearer', expires_in: 300, scope: 'openid email profile', access_token: await sign({ client_id: c.client_id }, iss + '/oauth/userinfo', 'at+jwt'), id_token: await sign({ ...claims(u), ...(code.nonce ? { nonce: code.nonce } : {}), auth_time: code.auth_time }, c.client_id, 'JWT') });
  });

  app.all('/oauth/userinfo', async (req, res) => {
    const m = /^Bearer (.+)$/i.exec(req.headers.authorization || ''), k = await loadKeys();
    const p = m && await jwtVerify(m[1], k.pub, { issuer: iss, audience: iss + '/oauth/userinfo', typ: 'at+jwt' }).catch(() => null);
    const u = p && await one(pool, "SELECT * FROM users WHERE id = ? AND status = 'active'", [p.payload.sub]);
    if (!u) return res.status(401).set('WWW-Authenticate', 'Bearer error="invalid_token"').json({ error: 'invalid_token' });
    res.set('Cache-Control', 'no-store').json({ sub: u.id, ...claims(u) });
  });

  // The tiles link to the app itself and ping here, so that opening one is still recorded.
  app.post('/go/:app', async (req, res) => {
    const user = await sessions.read(req);
    const a = user && await one(pool, 'SELECT * FROM apps WHERE id = ? AND active = 1', [req.params.app]);
    if (a && allowed(a, user)) await rows(pool, 'INSERT INTO audit (user_id, action, detail) VALUES (?, ?, ?)', [user.id, 'open', a.id]);
    res.status(204).end();
  });

  // Opening an app tile: straight into the app when it supports Synapse sign-in, otherwise to its own front page.
  app.get('/go/:app', async (req, res) => {
    const user = await sessions.read(req);
    if (!user) return res.redirect(303, '/login?next=' + encodeURIComponent('/go/' + req.params.app));
    const a = await one(pool, 'SELECT a.*, c.client_id FROM apps a LEFT JOIN oauth_clients c ON c.app_id = a.id WHERE a.id = ? AND a.active = 1', [req.params.app]);
    if (!a || !allowed(a, user)) return res.redirect(303, '/');
    await rows(pool, 'INSERT INTO audit (user_id, action, detail) VALUES (?, ?, ?)', [user.id, 'open', a.id]);
    res.redirect(303, a.client_id && a.sso_url ? a.sso_url : a.url);
  });
}
module.exports = { ensureSigningKey, mount };
