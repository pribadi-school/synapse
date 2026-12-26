'use strict';
/* Class Focus: for a set time, one class's Chromebooks follow different website rules. A mode (called a scene in the
   code and database) is written to the class's own org unit at Google; ending it tells that unit to inherit the school's rules again. */
const { rows, one, turns, newId } = require('./db');
const { ApiError, str, int, pick } = require('./check');
const { seal, open } = require('./crypto');
const { host, canUse } = require('./whitelist');

const CLASS = /^(1[0-2]|[1-9])[A-Z]$/; // "7A", "12B": the org units that are classes
const MAX = 1000, MAX_SITES = 100;     // Chrome ignores entries after the first 1000.
const sitesOf = text => text.split(/[\s,]+/).filter(Boolean);
const bad = m => { throw new ApiError(400, m); };

// Is an entry of Chrome's list inside one of these websites? "https://www.youtube.com/learning" is inside youtube.com.
const inside = (entry, sites) => {
  const h = entry.toLowerCase().replace(/^[a-z-]+:\/\//, '').replace(/^\./, '').split(/[/?#]/)[0].replace(/:(\d+|\*)$/, '').replace(/^www\./, '');
  return sites.some(s => h === s || h.endsWith('.' + s));
};
/* "Only these sites" blocks everything else, and keeps the school's own blocks that fall inside those sites.
   "Block these sites" is the school's usual rules with those sites taken out. */
function lists(mode, sites, usual) {
  if (mode === 'allow') return { allow: sites, block: ['*', ...usual.block.filter(b => b !== '*' && inside(b, sites))] };
  const block = [...new Set([...usual.block, ...sites])];
  if (block.length > MAX) bad('This class already blocks 1,000 sites, the most Google allows. Use an “only these sites” mode.');
  return { allow: usual.allow.filter(a => !inside(a, sites)), block };
}

function createScenes(config, pool) {
  const google = require('./google-policy')(config);
  const locked = turns(pool, 'synapse_scenes', () => new ApiError(409, 'Someone else is changing a class. Try again in a moment.'));
  const students = async () => open(config.key, 'whitelist_ou', (await one(pool, "SELECT value FROM app_settings WHERE name = 'whitelist_ou'"))?.value);
  let found; // { path, until, list }

  // The class units under the students' unit that the whitelist is connected to.
  async function classes() {
    const root = google.configured() && await students();
    if (!root) return null;
    if (found?.path === root.path && found.until > Date.now()) return found.list;
    const list = (await google.units(root.path)).filter(u => CLASS.test(u.name))
      .sort((a, b) => parseInt(a.name, 10) - parseInt(b.name, 10) || a.name.localeCompare(b.name) || a.path.localeCompare(b.path));
    // The same class name can sit under two year units; then the year is shown too.
    for (const c of list) c.label = list.filter(x => x.name === c.name).length > 1 ? `${c.name} (${c.path.split('/').slice(-3, -1).join(' ')})` : c.name;
    found = { path: root.path, until: Date.now() + 5 * 60000, list };
    return list;
  }

  /* ---------- starting and ending ---------- */
  const running = id => one(pool, 'SELECT * FROM class_scenes WHERE org_unit_id = ?', [id]);
  const keep = x => rows(pool, 'REPLACE INTO class_scenes (org_unit_id, class, scene, ends_at, started_at, by_name) VALUES (?,?,?,?,?,?)', [x.org_unit_id, x.class, x.scene, x.ends_at, x.started_at, x.by_name]);
  async function release(id) {
    await google.inherit(id);
    await rows(pool, 'DELETE FROM class_scenes WHERE org_unit_id = ?', [id]);
  }
  async function put(cls, scene, row, usualRules) {
    const was = await running(cls.id);
    // Settings someone made by hand on the class unit would be lost when the scene ends.
    if (!was && (await google.rules(cls.id)).own) throw new ApiError(409, 'It has its own settings in Google Admin. Remove them there first.');
    const next = lists(scene.mode, sitesOf(scene.sites), await usualRules(cls.parent));
    // Written down before Google is told, so a class is never left restricted with nothing to end it.
    await keep({ ...row, org_unit_id: cls.id, class: cls.label });
    try { await google.setRules(cls.id, next.allow, next.block); }
    catch (e) {
      if (was) await keep(was);
      else {
        await rows(pool, 'UPDATE class_scenes SET ends_at = 0 WHERE org_unit_id = ?', [cls.id]);
        await release(cls.id).catch(() => {}); // the minute timer tries again
      }
      throw e;
    }
  }

  // End every scene whose time is up. One that Google refuses stays, and is tried again next minute.
  async function expire(now) {
    if (!google.configured()) return;
    for (const x of await rows(pool, 'SELECT org_unit_id FROM class_scenes WHERE ends_at <= ?', [now])) {
      await locked(async () => { if ((await running(x.org_unit_id))?.ends_at <= now) await release(x.org_unit_id); })
        .catch(e => console.error('scene not ended:', e.message));
    }
    // The host stops an app nobody is using. While a scene runs, ask for our own health page so this timer keeps going.
    if (config.baseUrl.startsWith('https:') && await one(pool, 'SELECT 1 AS x FROM class_scenes LIMIT 1'))
      await fetch(config.baseUrl + '/healthz', { signal: AbortSignal.timeout(10000) }).catch(() => {});
  }
  const tick = (now = Date.now()) => expire(now).catch(e => console.error('scenes:', e.message));

  /* ---------- the page ---------- */
  const usable = (user, s) => !!s && (!s.owner_id || s.owner_id === user.id);
  const editable = (user, s) => s.owner_id ? s.owner_id === user.id : !!user.is_admin;

  async function view(req) {
    let list = null, problem = null;
    try { list = await classes(); } catch (e) { if (!(e instanceof ApiError)) throw e; problem = e.message; }
    const on = new Map((await rows(pool, 'SELECT * FROM class_scenes')).map(x => [x.org_unit_id, x]));
    const scenes = await rows(pool, 'SELECT * FROM scenes WHERE owner_id IS NULL OR owner_id = ? ORDER BY owner_id IS NOT NULL, name', [req.user.id]);
    return { scenes: {
      ready: !!list, problem, admin: !!req.user.is_admin,
      classes: (list || []).map(c => { const x = on.get(c.id); return { id: c.id, name: c.label, grade: parseInt(c.name, 10), running: x ? { scene: x.scene, since: x.started_at, until: x.ends_at, by: x.by_name } : null }; }),
      list: scenes.map(s => ({ id: s.id, name: s.name, mode: s.mode, sites: sitesOf(s.sites), school: !s.owner_id, canEdit: editable(req.user, s) })),
    } };
  }

  function mount(r, { audit }) {
    const user = (req, res, next) => { if (!canUse(req.user)) throw new ApiError(403, 'Only teachers and school leadership can use Class Focus'); next(); };
    const chosen = body => { const ids = [...new Set(Array.isArray(body.classes) ? body.classes.map(String) : [])]; if (!ids.length) bad('Choose at least one class'); if (ids.length > 60) bad('Choose fewer classes'); return ids; };
    // Four classes at a time: quick, without flooding Google.
    async function each(items, work) {
      const done = [], failed = [];
      for (let i = 0; i < items.length; i += 4) {
        const some = items.slice(i, i + 4), results = await Promise.allSettled(some.map(work));
        results.forEach((x, n) => x.status === 'fulfilled' ? done.push(some[n].label)
          : (x.reason instanceof ApiError || console.error('scene:', x.reason.message), failed.push({ name: some[n].label, error: x.reason instanceof ApiError ? x.reason.message : 'Something went wrong. Try again.' })));
      }
      return { done, failed };
    }

    r.get('/scenes', user, async (req, res) => { tick(); res.json(await view(req)); });

    r.post('/scenes/start', user, async (req, res) => {
      const ids = chosen(req.body), minutes = int(req.body.minutes, 'Time in minutes', 5, 600);
      const scene = await one(pool, 'SELECT * FROM scenes WHERE id = ?', [String(req.body.scene || '')]);
      if (!usable(req.user, scene)) bad('Choose a mode');
      const result = await locked(async () => {
        const list = await classes() || bad('Google is not connected yet');
        const picked = ids.map(id => list.find(c => c.id === id) || bad('Choose classes from the list'));
        const usual = new Map(), usualRules = id => usual.get(id) || usual.set(id, google.rules(id)).get(id);
        const now = Date.now(), row = { scene: scene.name, ends_at: now + minutes * 60000, started_at: now, by_name: req.user.name };
        return each(picked, c => put(c, scene, row, usualRules));
      });
      if (result.done.length) await audit(req, 'focus.start', `${scene.name}, ${minutes} min: ${result.done.join(', ')}`);
      res.json({ ...result, ...await view(req) });
    });

    r.post('/scenes/stop', user, async (req, res) => {
      const ids = chosen(req.body);
      const result = await locked(async () => {
        const on = (await rows(pool, 'SELECT * FROM class_scenes')).filter(x => ids.includes(x.org_unit_id)).map(x => ({ id: x.org_unit_id, label: x.class }));
        return each(on, async c => {
          try { await release(c.id); }
          catch (e) { await rows(pool, 'UPDATE class_scenes SET ends_at = 0 WHERE org_unit_id = ?', [c.id]); throw e; }
        });
      });
      if (result.done.length) await audit(req, 'focus.stop', result.done.join(', '));
      res.json({ ...result, ...await view(req) });
    });

    const mine = async (req, id) => {
      const s = await one(pool, 'SELECT * FROM scenes WHERE id = ?', [String(id)]);
      if (!s) throw new ApiError(404, 'That mode no longer exists');
      if (!editable(req.user, s)) throw new ApiError(403, s.owner_id ? 'That is another teacher’s mode' : 'Only an administrator changes the school’s modes');
      return s;
    };
    r.post('/scenes/save', user, async (req, res) => {
      const b = req.body, name = str(b.name, 'Name', 40), mode = pick(b.mode, 'Type', ['allow', 'block']);
      const sites = [...new Set(sitesOf(str(b.sites, 'Websites', 8000)).map(host))];
      if (!sites.length) bad('Type at least one website');
      if (sites.length > MAX_SITES) bad(`A mode holds at most ${MAX_SITES} websites`);
      if (b.id) await rows(pool, 'UPDATE scenes SET name = ?, mode = ?, sites = ? WHERE id = ?', [name, mode, sites.join(' '), (await mine(req, b.id)).id]);
      else {
        const owner = b.school && req.user.is_admin ? null : req.user.id;
        if (owner && (await one(pool, 'SELECT COUNT(*) AS n FROM scenes WHERE owner_id = ?', [owner])).n >= 30) bad('You have 30 modes already. Delete one first.');
        await rows(pool, 'INSERT INTO scenes (id, name, mode, sites, owner_id) VALUES (?,?,?,?,?)', [newId(), name, mode, sites.join(' '), owner]);
      }
      await audit(req, 'focus.save', `${name} (${mode}): ${sites.join(' ')}`);
      res.json(await view(req));
    });
    r.post('/scenes/delete', user, async (req, res) => {
      const s = await mine(req, req.body.id);
      await rows(pool, 'DELETE FROM scenes WHERE id = ?', [s.id]);
      await audit(req, 'focus.delete', s.name);
      res.json(await view(req));
    });
  }
  return { mount, tick };
}
module.exports = { createScenes };
