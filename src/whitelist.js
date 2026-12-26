'use strict';
/* The website whitelist for students' Chromebooks. Synapse keeps the list and sends it to Google's
   Chrome policy for one org unit, chosen by an administrator. */
const { rows, one, tx } = require('./db');
const { ApiError, str } = require('./check');
const { seal, open } = require('./crypto');

const STAFF = ['teacher', 'counselor', 'divhead', 'leader'];
const canUse = u => !!u.is_admin || STAFF.includes(u.role);
const MAX = 1000; // Chrome ignores entries after the first 1000.

// "https://www.Khanacademy.org/math" -> "khanacademy.org"
function host(input) {
  const h = input.trim().toLowerCase().replace(/^[a-z]+:\/\//, '').split(/[/?#]/)[0].replace(/:\d+$/, '').replace(/^www\./, '').replace(/\.$/, '');
  if (h.length > 200 || !/^([a-z0-9_]([a-z0-9_-]*[a-z0-9_])?\.)+([a-z]{2,}|xn--[a-z0-9-]+)$/.test(h)) throw new ApiError(400, 'Type one website address, such as khanacademy.org');
  // "co.id" or "com.au" alone would open every site under it.
  if (/^(co|com|net|org|ac|go|sch|or|web|edu|gov|my|biz)\.[a-z]{2}$/.test(h)) throw new ApiError(400, h + ' is too broad. Type the full website.');
  return h;
}
const covers = (list, h) => list.includes(h) || list.some(x => !x.includes('/') && !x.includes(':') && h.endsWith('.' + x));

function mount(r, { pool, config, audit }) {
  const google = require('./google-policy')(config);
  const user = (req, res, next) => { if (!canUse(req.user)) throw new ApiError(403, 'Only teachers and school leadership can use the whitelist'); next(); };
  const admin = (req, res, next) => { if (!req.user.is_admin) throw new ApiError(403, 'Administrators only'); next(); };
  const target = async () => open(config.key, 'whitelist_ou', (await one(pool, "SELECT value FROM app_settings WHERE name = 'whitelist_ou'"))?.value);
  const list = async () => (await rows(pool, 'SELECT site FROM whitelist_sites ORDER BY id')).map(x => x.site);
  const record = (db, site, result, req) => db.query('INSERT INTO whitelist_log (at, site, result, by_name) VALUES (UTC_TIMESTAMP(), ?, ?, ?)', [site, result, req.user.name]);

  async function view(req) {
    const ou = await target();
    const data = ou && { entries: await list(), max: MAX, log: await rows(pool, "SELECT DATE_FORMAT(at, '%Y-%m-%dT%TZ') AS time, site, result, by_name AS `by` FROM whitelist_log ORDER BY id DESC LIMIT 30") };
    return { whitelist: { admin: !!req.user.is_admin, ready: !!ou, configured: google.configured(), orgUnit: req.user.is_admin && ou ? ou.path : null, data: data || null } };
  }
  // One change at a time: each one sends the whole list, so two at once could drop a site.
  // The queue stops waiting changes from using up the small database pool; the database lock covers a second app process.
  let queue = Promise.resolve();
  const locked = work => { const next = queue.then(() => exclusive(work)); queue = next.catch(() => {}); return next; };
  async function exclusive(work) {
    const db = await pool.getConnection();
    try {
      const [[l]] = await db.query("SELECT GET_LOCK('synapse_whitelist', 40) AS ok");
      if (!l.ok) throw new ApiError(409, 'Someone else is changing the list. Try again in a moment.');
      try { return await work(); } finally { await db.query("SELECT RELEASE_LOCK('synapse_whitelist')"); }
    } finally { db.release(); }
  }
  const connected = async () => { const ou = await target(); if (!ou) throw new ApiError(400, 'Google is not connected yet'); return ou; };

  r.get('/whitelist', user, async (req, res) => res.json(await view(req)));

  r.post('/whitelist/add', user, async (req, res) => {
    const typed = str(req.body.site, 'Website', 200);
    const result = await locked(async () => {
      const ou = await connected(), site = host(typed), sites = await list();
      if (covers(sites, site)) return 'already covered';
      if (sites.length >= MAX) throw new ApiError(400, `The list is full (${MAX} sites).`);
      await google.setAllowed(ou.id, [...sites, site]);
      await rows(pool, 'INSERT INTO whitelist_sites (site) VALUES (?)', [site]);
      await record(pool, site, 'added', req);
      await audit(req, 'whitelist.add', site);
      return 'added';
    });
    res.json({ result, ...await view(req) });
  });

  r.post('/whitelist/remove', admin, async (req, res) => {
    const site = str(req.body.site, 'Website', 500);
    await locked(async () => {
      const ou = await connected(), sites = await list(), rest = sites.filter(x => x !== site);
      if (rest.length === sites.length) throw new ApiError(400, 'That site is not on the list.');
      if (!rest.length) throw new ApiError(400, 'The list cannot be left empty.');
      await google.setAllowed(ou.id, rest);
      await rows(pool, 'DELETE FROM whitelist_sites WHERE site = ?', [site]);
      await record(pool, site, 'removed', req);
      await audit(req, 'whitelist.remove', site);
    });
    res.json({ result: 'removed', ...await view(req) });
  });

  // Choose the students' org unit. The list in force there replaces Synapse's copy; nothing is written to Google.
  r.post('/whitelist/connect', admin, async (req, res) => {
    const path = '/' + str(req.body.orgUnit, 'Org unit', 300).replace(/^\/+|\/+$/g, '');
    if (path === '/') throw new ApiError(400, 'Choose the students’ org unit, not the whole school.');
    await locked(async () => {
      const id = await google.orgUnit(path);
      const sites = [...new Set(await google.allowed(id))];
      if (!sites.length) throw new ApiError(400, 'That org unit has no allowed sites. Choose the one the current whitelist is set on.');
      await tx(pool, async db => {
        await db.query('DELETE FROM whitelist_sites');
        await db.query('INSERT INTO whitelist_sites (site) VALUES ?', [sites.map(s => [s])]);
        await db.query("INSERT INTO app_settings (name, value) VALUES ('whitelist_ou', ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [seal(config.key, 'whitelist_ou', { path, id })]);
        await record(db, `${sites.length} sites from ${path}`, 'imported', req);
      });
      await audit(req, 'whitelist.connect', path);
    });
    res.json(await view(req));
  });
}
module.exports = { mount };
