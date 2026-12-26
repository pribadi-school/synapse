'use strict';
const http = require('node:http');
const mysql = require('mysql2/promise');
const { generateKeyPair, exportJWK, SignJWT } = require('jose');
const { loadConfig } = require('../src/config');
const { createPool } = require('../src/db');
const { createApp } = require('../src/app');
const { migrate } = require('../scripts/migrate');
const { seedDemo } = require('../scripts/seed-demo');

const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(s.address().port)));

// A stand-in for Google: signs real tokens with its own key and records what Synapse asked for.
async function fakeGoogle() {
  const { publicKey, privateKey } = await generateKeyPair('RS256'), jwk = { ...await exportJWK(publicKey), kid: 'k', alg: 'RS256' };
  const g = { profile: null, scope: 'openid', nonce: null, calls: [], revoked: false };
  const server = http.createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    const url = new URL(req.url, 'http://x'), json = (o, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    g.calls.push({ path: url.pathname, body, auth: req.headers.authorization, method: req.method });
    if (url.pathname === '/jwks') return json({ keys: [jwk] });
    if (url.pathname === '/token') {
      const p = new URLSearchParams(body);
      if (p.get('grant_type') === 'refresh_token') return g.revoked ? json({ error: 'invalid_grant' }, 400) : json({ access_token: 'at-' + p.get('refresh_token'), expires_in: 3600 });
      const id_token = await new SignJWT({ ...g.profile, nonce: g.nonce }).setProtectedHeader({ alg: 'RS256', kid: 'k' }).setIssuer('https://accounts.google.com').setAudience('gid').setIssuedAt().setExpirationTime('5m').sign(privateKey);
      return json({ id_token, access_token: 'a', refresh_token: 'secret-refresh', scope: g.scope });
    }
    if (url.pathname.endsWith('/events') && req.method === 'POST') return json({ id: 'gev1', hangoutLink: 'https://meet.google.com/abc' });
    if (url.pathname.endsWith('/events')) return json({ items: [{ id: 'z', summary: 'From Google', start: { dateTime: '2026-12-22T17:30:00Z' }, end: { dateTime: '2026-12-22T18:30:00Z' } }] });
    json({}, 404);
  });
  g.base = 'http://127.0.0.1:' + await listen(server); g.close = () => server.close();
  return g;
}

async function start(name) {
  const db = 'synapse_test_' + name, sock = process.env.TEST_DB_SOCKET;
  const root = await mysql.createConnection({ user: process.env.TEST_DB_USER || 'root', password: process.env.TEST_DB_PASSWORD || '', ...(sock ? { socketPath: sock } : { host: '127.0.0.1', port: +process.env.TEST_DB_PORT || 3306 }) });
  await root.query(`DROP DATABASE IF EXISTS ${db}`); await root.query(`CREATE DATABASE ${db}`);
  const g = await fakeGoogle();
  const config = loadConfig({ NODE_ENV: 'test', BASE_URL: 'http://127.0.0.1', APP_KEY: 'ab'.repeat(32), DB_NAME: db, DB_USER: process.env.TEST_DB_USER || 'root', DB_PASSWORD: process.env.TEST_DB_PASSWORD, DB_SOCKET: sock, DB_HOST: '127.0.0.1', DB_PORT: process.env.TEST_DB_PORT, DEV_LOGIN: '1', GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gs', ADMIN_EMAILS: 'boss@pribadidepok.sch.id', WEATHER_URL: '' });
  Object.assign(config.google, { token: g.base + '/token', jwks: g.base + '/jwks', revoke: g.base + '/revoke', api: g.base, gmail: g.base, tasks: g.base });
  await migrate(config, () => {});
  const pool = createPool(config.db); await seedDemo(config, pool);
  const server = http.createServer((q, s) => app(q, s)), port = await listen(server);
  config.baseUrl = 'http://127.0.0.1:' + port; const app = createApp(config, pool);
  return { config, pool, google: g, base: config.baseUrl, locals: app.locals, client: () => client(config.baseUrl), as: async id => { const c = client(config.baseUrl); await c('POST', '/auth/dev', { user: id }); return c; },
    stop: async () => { server.closeAllConnections(); server.close(); g.close(); await pool.end(); await root.query(`DROP DATABASE ${db}`); await root.end(); } };
}
function client(base) {
  const jar = {};
  const c = async (method, path, body, headers = {}) => {
    const r = await fetch(path.startsWith('http') ? path : base + path, { method, redirect: 'manual', body: body && JSON.stringify(body), headers: { cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), 'x-synapse': '1', ...(body ? { 'content-type': 'application/json' } : {}), ...headers } });
    for (const s of r.headers.getSetCookie()) { const [k, v] = s.split(';')[0].split('='); if (v) jar[k] = v; else delete jar[k]; }
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: r.status, body: json, text, location: r.headers.get('location'), headers: r.headers };
  };
  c.jar = jar; return c;
}
module.exports = { start };
