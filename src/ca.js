'use strict';
/* Common Assessment schedule. The bookings stay in the CA app, which students read; teachers change them here.
   Synapse calls that app's API with a shared key, made here by an administrator and stored sealed. */
const { rows, one } = require('./db');
const { ApiError, str } = require('./check');
const { seal, open, token } = require('./crypto');

// The same people who held the CA passcode: teaching staff of SMP and SMA.
const STAFF = ['teacher', 'counselor', 'divhead', 'leader'];
const canUse = u => !!u.is_admin || (STAFF.includes(u.role) && u.level !== 'sd');
const ID = /^\d{4}-\d{2}-\d{2}_[1-9]_\d{1,2}[A-Z]$/;

function mount(r, { pool, config, audit }) {
  const load = async () => open(config.key, 'ca', (await one(pool, "SELECT value FROM app_settings WHERE name = 'ca'"))?.value);
  const user = (req, res, next) => { if (!canUse(req.user)) throw new ApiError(403, 'Only SMP–SMA teachers and school leadership can change the CA schedule'); next(); };

  async function ask(cfg, method, path, body) {
    let res, out;
    try {
      res = await fetch(config.caUrl + '/api/' + path, { method, headers: { authorization: 'Bearer ' + cfg.key, 'content-type': 'application/json' }, body: body && JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(20000) });
      out = res.status === 204 ? {} : JSON.parse(await res.text());
    } catch { throw new ApiError(502, 'The CA schedule app did not answer. Try again in a moment.'); }
    if (res.ok) return out;
    // Never pass a 401 on: the browser would take it to mean the person is signed out of Synapse.
    if (res.status === 401) throw new ApiError(502, 'The CA app has not accepted the connection key yet. An administrator needs to add it there.');
    throw new ApiError([400, 404, 409].includes(res.status) ? res.status : 502, String(out.error || 'The CA schedule app refused the request').slice(0, 200));
  }
  async function view(req) {
    const cfg = await load(), base = { admin: !!req.user.is_admin, url: config.caUrl + '/', connected: !!cfg, error: null, today: null, entries: null };
    if (!cfg) return { ca: base };
    try { const d = await ask(cfg, 'GET', 'manage/entries'); return { ca: { ...base, today: d.today, entries: d.entries } }; }
    catch (e) { if (!(e instanceof ApiError)) throw e; return { ca: { ...base, error: e.message } }; }
  }
  const send = async (req, method, path, body) => {
    const cfg = await load(); if (!cfg) throw new ApiError(400, 'The CA schedule is not connected yet');
    return ask(cfg, method, path, body);
  };
  const fields = b => ({ subject: str(b.subject, 'Subject', 120), type: b.type === 'Quiz' ? 'Quiz' : 'CA', topic: str(b.topic, 'Topic', 120, false), teacher: str(b.teacher, 'Teacher name', 60) });
  const entryId = req => { if (!ID.test(req.params.id)) throw new ApiError(404, 'This booking no longer exists.'); return req.params.id; };
  const label = (id, f) => `${id.replace(/_/g, ' ')}${f ? ' ' + f.type + ' ' + f.subject : ''}`;

  r.get('/ca', user, async (req, res) => res.json(await view(req)));
  r.post('/ca/entries', user, async (req, res) => {
    const b = req.body, f = fields(b), slot = { date: String(b.date), period: Number(b.period), cls: String(b.cls) };
    const made = await send(req, 'POST', 'entries', { ...slot, ...f });
    await audit(req, 'ca.add', label(made.id, f));
    res.json(await view(req));
  });
  r.put('/ca/entries/:id', user, async (req, res) => {
    const id = entryId(req), f = fields(req.body);
    await send(req, 'PUT', 'entries/' + id, f);
    await audit(req, 'ca.edit', label(id, f));
    res.json(await view(req));
  });
  r.delete('/ca/entries/:id', user, async (req, res) => {
    const id = entryId(req);
    await send(req, 'DELETE', 'entries/' + id);
    await audit(req, 'ca.delete', label(id));
    res.json(await view(req));
  });
  // A new key each time; it is shown once so it can be put in the CA app's settings.
  r.post('/ca/setup', async (req, res) => {
    if (!req.user.is_admin) throw new ApiError(403, 'Administrators only');
    const key = token(24);
    await rows(pool, "INSERT INTO app_settings (name, value) VALUES ('ca', ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [seal(config.key, 'ca', { key })]);
    await audit(req, 'ca.setup', 'new key');
    res.json({ key });
  });
}
module.exports = { mount };
