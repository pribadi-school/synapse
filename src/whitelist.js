'use strict';
/* The website whitelist for students' Chromebooks. The list itself stays in a Google Sheet, whose own
   script pushes it to the Chromebooks; Synapse only asks that script to read or change it.
   The script's address and key are set by an administrator and stored sealed. */
const { rows, one } = require('./db');
const { ApiError, str } = require('./check');
const { seal, open, token } = require('./crypto');

const STAFF = ['teacher', 'counselor', 'divhead', 'leader'];
const canUse = u => !!u.is_admin || STAFF.includes(u.role);

function mount(r, { pool, config, audit }) {
  const load = async () => open(config.key, 'whitelist', (await one(pool, "SELECT value FROM app_settings WHERE name = 'whitelist'"))?.value);
  const user = (req, res, next) => { if (!canUse(req.user)) throw new ApiError(403, 'Only teachers and school leadership can use the whitelist'); next(); };
  const admin = (req, res, next) => { if (!req.user.is_admin) throw new ApiError(403, 'Administrators only'); next(); };

  async function ask(cfg, req, action, more = {}) {
    let out;
    try {
      const res = await fetch(cfg.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: cfg.key, action, by: req.user.name, ...more }), signal: AbortSignal.timeout(45000) });
      out = JSON.parse(await res.text());
    } catch { throw new ApiError(502, 'The whitelist sheet did not answer. Check the connection setup, or try again.'); }
    if (!out.ok) throw new ApiError(400, String(out.error || 'The sheet refused the request').slice(0, 200));
    return out;
  }
  // Exam mode is for administrators: others are not sent its state, its sites or its history.
  const trim = (req, d) => d && !req.user.is_admin ? { ...d, exam: { manual: false, active: false, sites: [] }, log: (d.log || []).filter(l => !/^exam /.test(l.result)) } : d;
  const view = (req, data, error) => ({ whitelist: { admin: !!req.user.is_admin, ready: !!data || !!error, error: error || null, data: trim(req, data) || null } });
  const run = async (req, res, action, more, detail) => {
    const cfg = await load(); if (!cfg) throw new ApiError(400, 'The whitelist sheet is not connected yet');
    const out = await ask(cfg, req, action, more);
    await audit(req, 'whitelist.' + action, detail);
    res.json({ result: out.result, ...view(req, out) });
  };

  r.get('/whitelist', user, async (req, res) => {
    const cfg = await load(); if (!cfg) return res.json(view(req));
    try { res.json(view(req, await ask(cfg, req, 'list'))); } catch (e) { if (!(e instanceof ApiError)) throw e; res.json(view(req, null, e.message)); }
  });
  r.post('/whitelist/add', user, (req, res) => { const site = str(req.body.site, 'Website', 200); return run(req, res, 'add', { site }, site); });
  r.post('/whitelist/remove', admin, (req, res) => { const site = str(req.body.site, 'Website', 200); return run(req, res, 'remove', { site }, site); });
  r.post('/whitelist/exam', admin, (req, res) => run(req, res, 'exam', { on: !!req.body.on }, req.body.on ? 'on' : 'off'));

  // A new key each time; it is shown once so it can be pasted into the sheet's script properties.
  r.post('/whitelist/setup', admin, async (req, res) => {
    const url = str(req.body.url, 'Web app address', 300);
    if (!config.sheetUrl.test(url)) throw new ApiError(400, 'Paste the web app address from Apps Script. It starts with https://script.google.com/ and ends with /exec');
    const key = token(24), value = seal(config.key, 'whitelist', { url, key });
    await rows(pool, "INSERT INTO app_settings (name, value) VALUES ('whitelist', ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [value]);
    await audit(req, 'whitelist.setup', 'connected');
    res.json({ key });
  });
}
module.exports = { mount };
