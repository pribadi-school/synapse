'use strict';
// Administrators manage accounts and app tiles. They do not gain access to anyone's tasks or private records.
const { rows, one } = require('./db');
const { ApiError, str, int, pick, url } = require('./check');
const { sha256, token } = require('./crypto');

const ROLES = ['teacher', 'staff', 'counselor', 'divhead', 'leader', 'itmarketing', 'administration'];
module.exports = (r, config, pool, { audit }) => {
  const admin = (req, res, next) => { if (!req.user.is_admin) throw new ApiError(403, 'Administrators only'); next(); };
  const overview = async (req, res, extra = {}) => res.json({
    admin: {
      people: (await rows(pool, 'SELECT id, name, email, title, role, level, is_admin, status, last_login_at AS seen FROM users ORDER BY name')).map(u => ({ ...u, is_admin: !!u.is_admin })),
      apps: (await rows(pool, 'SELECT a.*, c.client_id, c.redirect_uri FROM apps a LEFT JOIN oauth_clients c ON c.app_id = a.id ORDER BY a.sort, a.name')).map(a => ({ ...a, active: !!a.active })),
      log: await rows(pool, "SELECT a.action, a.detail, a.created_at AS at, COALESCE(u.name, 'Former member') AS who FROM audit a LEFT JOIN users u ON u.id = a.user_id WHERE a.action NOT IN ('open','sso') ORDER BY a.id DESC LIMIT 20"),
    }, ...extra,
  });
  r.get('/admin', admin, (req, res) => overview(req, res));
  r.patch('/admin/people/:id', admin, async (req, res) => {
    const u = await one(pool, 'SELECT * FROM users WHERE id = ?', [req.params.id]); if (!u) throw new ApiError(404, 'Person not found');
    const b = req.body, set = {};
    if ('title' in b) set.title = str(b.title, 'Position', 150, false);
    if ('role' in b) set.role = pick(b.role, 'Role', ROLES);
    if ('level' in b) set.level = b.level === '' ? '' : pick(b.level, 'Level', ['sd', 'smpsma']);
    if ('status' in b) set.status = pick(b.status, 'Status', ['active', 'suspended']);
    if ('admin' in b) set.is_admin = b.admin ? 1 : 0;
    if (u.id === req.user.id && (set.status === 'suspended' || set.is_admin === 0)) throw new ApiError(400, 'You cannot remove your own access');
    if (!Object.keys(set).length) throw new ApiError(400, 'Nothing to change');
    await rows(pool, 'UPDATE users SET ? WHERE id = ?', [set, u.id]);
    if (set.status === 'suspended') await rows(pool, 'DELETE FROM sessions WHERE user_id = ?', [u.id]);
    await audit(req, 'person.edit', `${u.name}: ${Object.entries(set).map(([k, v]) => k + '=' + v).join(', ')}`);
    overview(req, res);
  });
  const fields = b => ({ name: str(b.name, 'Name', 80), descr: str(b.desc, 'Description', 200, false), url: url(b.url, 'Address'), sso_url: url(b.sso_url, 'Synapse sign-in address', false), icon: /^[a-z0-9-]{1,40}$/.test(b.icon || '') ? b.icon : 'app-window', color: /^#[0-9a-f]{6}$/i.test(b.color || '') ? b.color : '#5463DA', roles: (Array.isArray(b.roles) ? b.roles : []).map(x => pick(x, 'Role', ROLES)).join(','), active: b.active ? 1 : 0, sort: int(b.sort || 0, 'Order', 0, 999) });
  r.post('/admin/apps', admin, async (req, res) => {
    const f = fields(req.body), id = f.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32);
    if (!id || await one(pool, 'SELECT id FROM apps WHERE id = ?', [id])) throw new ApiError(409, 'An app with this name already exists');
    await rows(pool, 'INSERT INTO apps SET ?', [{ id, ...f }]); await audit(req, 'app.create', f.name); overview(req, res);
  });
  const find = async id => { const a = await one(pool, 'SELECT * FROM apps WHERE id = ?', [id]); if (!a) throw new ApiError(404, 'App not found'); return a; };
  r.put('/admin/apps/:id', admin, async (req, res) => { const a = await find(req.params.id), f = fields(req.body); await rows(pool, 'UPDATE apps SET ? WHERE id = ?', [f, a.id]); await audit(req, 'app.edit', f.name); overview(req, res); });
  // Creates or replaces the app's sign-in key. The secret is shown once; only its hash is kept.
  r.post('/admin/apps/:id/key', admin, async (req, res) => {
    const a = await find(req.params.id), redirect = url(req.body.redirect_uri, 'Return address'), u = new URL(redirect);
    if (u.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(u.hostname)) throw new ApiError(400, 'Return address must use https');
    if (u.hash) throw new ApiError(400, 'Return address must not contain #');
    const secret = token(), old = await one(pool, 'SELECT client_id FROM oauth_clients WHERE app_id = ?', [a.id]), id = old?.client_id || 'synapse-' + a.id;
    await rows(pool, 'INSERT INTO oauth_clients (client_id, app_id, secret_hash, redirect_uri) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE secret_hash = VALUES(secret_hash), redirect_uri = VALUES(redirect_uri)', [id, a.id, sha256(secret), redirect]);
    await audit(req, 'app.key', a.name); overview(req, res, { key: { app: a.name, client_id: id, client_secret: secret, issuer: config.baseUrl } });
  });
  r.delete('/admin/apps/:id/key', admin, async (req, res) => { const a = await find(req.params.id); await rows(pool, 'DELETE FROM oauth_clients WHERE app_id = ?', [a.id]); await audit(req, 'app.key.remove', a.name); overview(req, res); });
};
