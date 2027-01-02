'use strict';
const express = require('express');
const path = require('node:path');
const fs = require('node:fs');
const { rows, one } = require('./db');
const { token, equal } = require('./crypto');
const { signInWithGoogle } = require('./people');
const { ApiError } = require('./check');
const limit = require('./limit');

// Only paths inside Synapse, so a crafted link cannot bounce people to another site after sign-in.
function localPath(v, base) {
  if (typeof v !== 'string' || !v.startsWith('/') || v.length > 2000) return '/';
  try { const u = new URL(v, base); return u.origin === new URL(base).origin ? u.pathname + u.search : '/'; } catch { return '/'; }
}

function createApp(config, pool) {
  const app = express(), sessions = require('./session')(config, pool), google = require('./google')(config, pool), weather = require('./weather')(config);
  app.disable('x-powered-by'); app.set('trust proxy', config.production ? 1 : false); app.set('query parser', 'simple');
  const csp = `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://*.googleusercontent.com; font-src 'self'; connect-src 'self'; media-src 'self' blob:; manifest-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`;
  app.use((req, res, next) => {
    res.set({ 'Content-Security-Policy': csp, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()', 'Cross-Origin-Opener-Policy': 'same-origin' });
    if (config.production) res.set('Strict-Transport-Security', 'max-age=31536000');
    // Only when the web server says the visit was plain http, so a missing header can never cause a redirect loop.
    if (config.production && req.get('x-forwarded-proto') === 'http' && ['GET', 'HEAD'].includes(req.method)) return res.redirect(301, new URL(localPath(req.originalUrl, config.baseUrl), config.baseUrl).href);
    next();
  });
  const pub = path.join(config.root, 'public');
  const page = f => { const html = fs.readFileSync(path.join(pub, f), 'utf8').replaceAll('{{v}}', config.version); return res => res.set('Cache-Control', 'no-store').type('html').send(html); };
  const pages = { index: page('index.html'), login: page('login.html') };
  app.get(['/index.html', '/login.html'], (req, res) => res.redirect(302, '/'));
  app.use('/vendor', express.static(path.join(pub, 'vendor'), { maxAge: '30d' }));
  app.use(express.static(pub, { index: false, maxAge: config.production ? '1h' : 0 }));

  app.get('/healthz', async (req, res) => {
    const ok = await one(pool, 'SELECT 1 AS ok').catch(() => null);
    res.status(ok ? 200 : 503).json({ status: ok ? 'ok' : 'database unavailable', version: config.version });
  });
  app.use(express.urlencoded({ extended: false, limit: '20kb' }));
  app.use(express.json({ limit: '200kb' }));

  /* ---------- sign-in ---------- */
  const authLimit = limit(60, 6e4);
  app.get('/', async (req, res) => (await sessions.read(req)) ? pages.index(res) : res.redirect(302, '/login'));
  app.get('/login', async (req, res) => (await sessions.read(req)) ? res.redirect(302, localPath(req.query.next, config.baseUrl)) : pages.login(res));
  app.get('/auth/options', async (req, res) => res.json({ google: google.ready(), domain: config.domain, people: config.devLogin ? await rows(pool, "SELECT id, name, title FROM users WHERE status = 'active' ORDER BY created_at, name LIMIT 20") : null }));
  app.get('/auth/google', authLimit, async (req, res) => {
    if (!google.ready()) return res.redirect(303, '/login?error=setup');
    const service = Object.hasOwn(require('./google').SERVICES, req.query.connect || '') ? req.query.connect : null, user = service && await sessions.read(req);
    if (service && !user) return res.redirect(303, '/login');
    const flow = { state: token(), nonce: token(), verifier: token(48), service, user: user?.id, next: localPath(req.query.next, config.baseUrl) };
    sessions.setFlow(res, flow);
    res.redirect(303, google.authUrl({ ...flow, email: user?.email }));
  });
  app.get('/auth/google/callback', authLimit, async (req, res) => {
    const flow = sessions.takeFlow(req, res), done = (path, error) => res.redirect(303, error ? path + (path.includes('?') ? '&' : '?') + 'error=' + encodeURIComponent(error) : path);
    const home = flow?.service ? '/?view=settings' : '/login';
    if (!flow || !equal(req.query.state || '', flow.state)) return done('/login', 'expired');
    if (req.query.error || !req.query.code) return done(home, 'cancelled');
    try {
      const { profile, tokens } = await google.exchange(String(req.query.code), flow);
      if (flow.service) {
        const user = await sessions.read(req);
        if (!user || user.id !== flow.user) return done('/login', 'expired');
        await google.saveLink(user, profile, tokens);
        return done('/?view=settings&connected=' + flow.service);
      }
      await sessions.start(res, await signInWithGoogle(config, pool, profile));
      done(flow.next);
    } catch (e) {
      if (!(e instanceof ApiError)) console.error('Google sign-in:', e.message);
      done(home, e instanceof ApiError ? e.message : 'google');
    }
  });
  if (config.devLogin) app.post('/auth/dev', async (req, res) => {
    const u = await one(pool, "SELECT id FROM users WHERE id = ? AND status = 'active'", [String(req.body.user || '')]);
    if (!u) throw new ApiError(404, 'No such sample person');
    await sessions.start(res, u.id); res.redirect(303, localPath(req.body.next, config.baseUrl));
  });
  app.post('/auth/logout', async (req, res) => {
    if (req.headers['x-synapse'] !== '1') throw new ApiError(403, 'Request refused');
    await sessions.end(req, res); res.json({});
  });

  require('./links').open(app, pool);
  require('./links').feed(app, config, pool);
  require('./sso').mount(app, config, pool, sessions);
  const push = app.locals.push = require('./push').createPush(config, pool);
  const scenes = app.locals.scenes = require('./scenes').createScenes(config, pool);
  app.use('/api', require('./api')(config, pool, { sessions, google, weather, push, scenes }));
  app.use((req, res) => res.status(404).type('text').send('Page not found'));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status || err.statusCode || 500;
    if (status >= 500 && !(err instanceof ApiError)) console.error(new Date().toISOString(), req.method, req.path, err);
    res.status(status).json({ error: err instanceof ApiError ? err.message : status < 500 ? 'The request could not be read' : 'Something went wrong on the server. Try again.' });
  });
  return app;
}
module.exports = { createApp, localPath };
