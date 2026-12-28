'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createRemoteJWKSet, jwtVerify } = require('jose');
const { start } = require('./helper');
let s; before(async () => { s = await start('auth'); }); after(() => s.stop());

const person = (local, x = {}) => ({ sub: 'sub-' + local, email: local + '@pribadidepok.sch.id', email_verified: true, hd: 'pribadidepok.sch.id', name: 'Name ' + local, ...x });
async function google(c, profile, path = '/auth/google') {
  const go = await c('GET', path), q = new URL(go.location).searchParams;
  s.google.profile = profile; s.google.nonce = q.get('nonce');
  return { q, r: await c('GET', '/auth/google/callback?code=x&state=' + q.get('state')) };
}

test('pages and API need a session', async () => {
  const c = s.client();
  assert.equal((await c('GET', '/')).location, '/login');
  assert.equal((await c('GET', '/api/state')).status, 401);
});
test('school staff sign in and get an account with starter habits', async () => {
  const c = s.client(), { r } = await google(c, person('sari'));
  assert.equal(r.location, '/');
  const st = (await c('GET', '/api/state')).body;
  assert.equal(st.me.email, 'sari@pribadidepok.sch.id'); assert.equal(st.me.admin, false); assert.equal(st.habits.length, 9);
  assert.equal(st.tasks.length, 0); assert.deepEqual(st.users.map(u => u.id).includes('arif'), false, 'no staff directory for a new account');
});
test('a name already on the account is kept at sign-in, so school titles are not lost', async () => {
  const { createUser } = require('../src/people'), { tx } = require('../src/db');
  await tx(s.pool, db => createUser(db, { email: 'rina@pribadidepok.sch.id', name: 'Rina Wati, S.Pd., Gr.' }));
  for (let i = 0; i < 2; i++) {
    const c = s.client(); await google(c, person('rina'));
    assert.equal((await c('GET', '/api/state')).body.me.name, 'Rina Wati, S.Pd., Gr.');
  }
});
test('listed administrator becomes admin', async () => { const c = s.client(); await google(c, person('boss')); assert.equal((await c('GET', '/api/state')).body.me.admin, true); });
test('students, other domains and unverified addresses are refused', async () => {
  for (const [p, err] of [[person('budi.smp25'), 'student'], [person('x', { hd: undefined }), 'domain'], [{ ...person('y'), email: 'y@gmail.com' }, 'domain'], [person('z', { email_verified: false }), 'domain']]) {
    const c = s.client(), { r } = await google(c, p); assert.equal(r.location, '/login?error=' + err); assert.equal((await c('GET', '/api/state')).status, 401);
  }
});
test('a different Google account cannot take over an existing address', async () => { const c = s.client(); const { r } = await google(c, person('sari', { sub: 'attacker' })); assert.equal(r.location, '/login?error=mismatch'); });
test('forged state, wrong nonce and outside return paths are refused', async () => {
  const c = s.client(); await c('GET', '/auth/google');
  assert.equal((await c('GET', '/auth/google/callback?code=x&state=nope')).location, '/login?error=expired');
  const go = await c('GET', '/auth/google'); s.google.profile = person('sari'); s.google.nonce = 'other';
  assert.equal((await c('GET', '/auth/google/callback?code=x&state=' + new URL(go.location).searchParams.get('state'))).location, '/login?error=google');
  for (const bad of ['//evil.test', 'https://evil.test', '/\\evil.test']) { const d = s.client(); const { r } = await google(d, person('sari'), '/auth/google?next=' + encodeURIComponent(bad)); assert.equal(r.location, '/'); }
});
test('sign-out ends the session, and changes need the Synapse header', async () => {
  const c = await s.as('teacher'), copy = { ...c.jar };
  assert.equal((await c('POST', '/api/notifs/read', {}, { 'x-synapse': '' })).status, 403);
  await c('POST', '/auth/logout'); Object.assign(c.jar, copy); assert.equal((await c('GET', '/api/state')).status, 401);
});

test('Google Workspace: consent, encrypted storage, calendar in WIB, revoked access', async () => {
  const c = s.client(); await google(c, person('sari'));
  assert.equal((await c('GET', '/api/google/mail')).status, 409);
  s.google.scope = 'openid https://www.googleapis.com/auth/calendar.events';
  assert.equal((await google(c, person('other'), '/auth/google?connect=calendar')).r.location, '/?view=settings&error=other-account');
  const { q, r } = await google(c, person('sari'), '/auth/google?connect=calendar');
  assert.equal(q.get('access_type'), 'offline'); assert.match(q.get('scope'), /calendar\.events/); assert.doesNotMatch(q.get('scope'), /gmail/);
  assert.equal(r.location, '/?view=settings&connected=calendar');
  const [rows] = await s.pool.query('SELECT refresh_enc FROM google_links'); assert.ok(!rows[0].refresh_enc.includes('secret-refresh'));
  const st = await c('GET', '/api/state'); assert.deepEqual(st.body.google.services, ['calendar']); assert.ok(!st.text.includes('refresh'));
  const ev = (await c('GET', '/api/google/events')).body.gevents[0]; assert.deepEqual([ev.date, ev.start, ev.end], ['2026-12-23', '00:30', '01:30']);
  const made = await c('POST', '/api/events', { title: 'Meet', date: '2026-12-28', start: '09:00', end: '10:00', meet: true }); assert.equal(made.body.events[0].google, 'gev1'); assert.equal(made.body.events[0].meet, 'https://meet.google.com/abc');
  assert.equal((await c('GET', '/api/google/drive')).status, 409, 'Drive was never granted');
  await c('DELETE', '/api/google'); assert.ok(s.google.calls.some(x => x.path === '/revoke' && x.body.includes('secret-refresh')));
  await google(c, person('sari'), '/auth/google?connect=calendar'); s.google.revoked = true;
  assert.equal((await c('GET', '/api/google/events')).status, 409); assert.deepEqual((await c('GET', '/api/state')).body.google.services, []);
});

test('single sign-on: full OpenID Connect round trip', async () => {
  const admin = await s.as('div'), cb = 'https://ease.example.test/callback';
  const key = (await admin('POST', '/api/admin/apps/ease/key', { redirect_uri: cb })).body.key;
  const [app] = (await admin('GET', '/api/admin')).body.admin.apps.filter(a => a.id === 'ease');
  await admin('PUT', '/api/admin/apps/ease', { name: app.name, url: app.url, sso_url: 'https://ease.example.test/sso', active: true, roles: ['teacher', 'leader'] });
  const c = await s.as('teacher'), meta = (await c('GET', '/.well-known/openid-configuration')).body;
  assert.equal(meta.issuer, s.base);
  assert.equal((await c('GET', '/go/ease')).location, 'https://ease.example.test/sso');
  assert.equal((await c('GET', '/go/nexus')).location, 'https://nexus.pribadidepok.sch.id/', 'an app without SSO opens its own page');
  const opened = await c('POST', '/go/nexus');
  assert.equal(opened.status, 204, 'the tile ping is accepted');
  const verifier = 'v'.repeat(50), challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const auth = x => '/oauth/authorize?' + new URLSearchParams({ client_id: key.client_id, redirect_uri: cb, response_type: 'code', scope: 'openid email', state: 'st', nonce: 'no', code_challenge: challenge, code_challenge_method: 'S256', ...x });
  const code = async () => new URL((await c('GET', auth())).location).searchParams.get('code');
  const swap = (body, headers = {}) => fetch(s.base + '/oauth/token', { method: 'POST', headers, body: new URLSearchParams({ grant_type: 'authorization_code', redirect_uri: cb, client_id: key.client_id, client_secret: key.client_secret, code_verifier: verifier, ...body }) });

  // signed-out people are sent to sign in and come back to the same request
  const out = s.client(), there = await out('GET', auth()); assert.match(there.location, /^\/login\?next=%2Foauth%2Fauthorize/);
  assert.match((await out('GET', auth({ prompt: 'none' }))).location, /error=login_required/);

  const one = await code(), tok = await (await swap({ code: one })).json();
  const { payload } = await jwtVerify(tok.id_token, createRemoteJWKSet(new URL(meta.jwks_uri)), { issuer: s.base, audience: key.client_id });
  assert.equal(payload.email, 'teacher@example.test'); assert.equal(payload.nonce, 'no'); assert.equal(payload.role, 'teacher'); assert.equal(payload.sub, 'teacher');
  const info = await fetch(meta.userinfo_endpoint, { headers: { authorization: 'Bearer ' + tok.access_token } }); assert.equal((await info.json()).sub, 'teacher');
  assert.equal((await fetch(meta.userinfo_endpoint, { headers: { authorization: 'Bearer ' + tok.id_token } })).status, 401, 'an ID token is not an access token');

  assert.equal((await swap({ code: one })).status, 400, 'codes work once');
  assert.equal((await swap({ code: await code(), code_verifier: 'wrong' })).status, 400);
  assert.equal((await swap({ code: await code(), client_secret: 'wrong' })).status, 401);
  assert.equal((await swap({ code: await code(), redirect_uri: 'https://evil.test' })).status, 400);
  const basic = await swap({ code: await code(), client_id: '', client_secret: '' }, { authorization: 'Basic ' + Buffer.from(key.client_id + ':' + key.client_secret).toString('base64') }); assert.equal(basic.status, 200);
  const evil = await c('GET', auth({ redirect_uri: 'https://evil.test' })); assert.equal(evil.status, 400); assert.equal(evil.location, null, 'never redirects to an unregistered address');
  const staff = await s.as('staff'); assert.match((await staff('GET', auth())).location, /error=access_denied/); assert.ok(!(await staff('GET', '/api/state')).body.apps.some(a => a.id === 'ease'));

  // suspending someone ends their session and stops a code already issued
  const late = await code(); await admin('PATCH', '/api/admin/people/teacher', { status: 'suspended' });
  assert.equal((await swap({ code: late })).status, 400); assert.equal((await c('GET', '/api/state')).status, 401);
});
test('only administrators reach administration', async () => { const c = await s.as('head'); assert.equal((await c('GET', '/api/admin')).status, 403); assert.equal((await c('POST', '/api/admin/apps/ease/key', { redirect_uri: 'https://x.test' })).status, 403); });
test('production sends plain http to https and never offers sample sign-in', async () => {
  const http = require('node:http'), { createApp } = require('../src/app');
  const app = createApp({ ...s.config, production: true, devLogin: false, baseUrl: 'https://synapse.example' }, s.pool), server = http.createServer(app);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const get = (path, proto, method = 'GET') => fetch(`http://127.0.0.1:${server.address().port}${path}`, { method, redirect: 'manual', headers: proto ? { 'x-forwarded-proto': proto } : {} });
  try {
    const r = await get('/login?next=%2Fgo%2Fease', 'http');
    assert.equal(r.status, 301); assert.equal(r.headers.get('location'), 'https://synapse.example/login?next=%2Fgo%2Fease');
    assert.equal((await get('//evil.example/x', 'http')).headers.get('location'), 'https://synapse.example/');
    assert.equal((await get('/login', 'https')).status, 200); assert.equal((await get('/login')).status, 200);
    assert.equal((await get('/auth/dev', 'https', 'POST')).status, 404);
  } finally { server.closeAllConnections(); server.close(); }
});
