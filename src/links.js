'use strict';
/* Short Links. Any staff member makes their own, so nobody has to ask IT. /s/<name> is open to everyone, students
   included. People see and change their own links; administrators see all of them, so a bad one can be switched off. */
const crypto = require('node:crypto');
const { rows, one, newId } = require('./db');
const { ApiError, str, url } = require('./check');
const { sha256, equal } = require('./crypto');
const limit = require('./limit');

const MAX_PER_PERSON = 200, LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
const random = () => Array.from({ length: 5 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('');

function target(v, config) {
  const s = url(v, 'The long link');
  const u = new URL(s);
  if (u.username || u.password) throw new ApiError(400, 'A link with a password inside it cannot be shortened');
  if (u.host === new URL(config.baseUrl).host && /^\/s(\/|$)/i.test(u.pathname)) throw new ApiError(400, 'A short link cannot point to another short link');
  if (u.href.length > 2000) throw new ApiError(400, 'The long link is too long');
  return u.href;
}

function name(v) {
  const s = str(v, 'Short name', 40, false).toLowerCase().replace(/\s+/g, '-');
  if (s && !/^[a-z0-9][a-z0-9_-]{1,39}$/.test(s)) throw new ApiError(400, 'A short name uses 2 to 40 letters, numbers, - or _, and starts with a letter or number');
  return s;
}

const shortBase = config => config.shortBase || new URL('/s/', config.baseUrl).href;

/* On the school's address a page of the website always wins, so a name the website already answers to is refused. */
async function usedBySite(config, slug) {
  if (!config.shortBase) return false;
  try {
    const r = await fetch(config.shortBase + slug, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(6000) });
    return r.status !== 404;
  } catch (e) { console.error('Could not check the website for a short name:', e.message); return false; }
}

/* a link that leads to another short link can go round in circles */
async function noLoop(pool, config, to, own) {
  const u = new URL(to), base = new URL(shortBase(config)), m = /^\/([a-z0-9_-]{2,40})\/?$/i.exec(u.pathname);
  if (u.host !== base.host || base.pathname !== '/' || !m) return;
  const slug = m[1].toLowerCase();
  if (slug === own || await one(pool, 'SELECT id FROM links WHERE slug = ?', [slug])) throw new ApiError(400, 'A short link cannot point to another short link');
}

/* the public address: no sign-in, and never cached, so a changed link takes effect at once */
function open(app, pool) {
  app.get('/s/:slug', limit(600, 6e4), async (req, res) => {
    const slug = String(req.params.slug).toLowerCase();
    const link = /^[a-z0-9_-]{2,40}$/.test(slug) && await one(pool, 'SELECT id, target FROM links WHERE slug = ? AND enabled = 1', [slug]);
    res.set('Cache-Control', 'no-store');
    if (!link) return res.status(404).type('html').send('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>Link not found</title><body style="font:16px/1.5 system-ui,sans-serif;text-align:center;padding:15vh 24px"><h1>This short link is not active</h1><p>Check the spelling, or ask the teacher who shared it.</p>');
    if (req.method === 'GET') await rows(pool, 'UPDATE links SET hits = hits + 1, last_hit_at = UTC_TIMESTAMP() WHERE id = ?', [link.id]);
    res.redirect(302, link.target);
  });
}

/* The school CMS keeps a copy of every link in its Redirection list. It signs in with the same client id and secret
   it uses for "Sign in with Synapse", and no other app's secret opens this. */
const CMS_CALLBACK = '/admin1995/synapse/callback';
function feed(app, config, pool) {
  const cmsOnly = async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    let id, secret;
    const basic = /^Basic (.+)$/i.exec(req.headers.authorization || '');
    if (basic) [id, secret] = Buffer.from(basic[1], 'base64').toString('utf8').split(/:(.*)/s);
    const c = id && await one(pool, 'SELECT c.secret_hash, c.redirect_uri, a.active FROM oauth_clients c JOIN apps a ON a.id = c.app_id WHERE c.client_id = ?', [id]);
    if (!c || !c.active || !equal(sha256(secret || ''), c.secret_hash) || new URL(c.redirect_uri).pathname !== CMS_CALLBACK) return res.status(401).json({ error: 'invalid_client' });
    next();
  };
  const busy = limit(240, 6e4);
  app.get('/feeds/short-links', busy, cmsOnly, async (req, res) => {
    const all = await rows(pool, 'SELECT l.id, l.slug, l.target, l.title, l.enabled, u.name AS owner FROM links l JOIN users u ON u.id = l.user_id ORDER BY l.created_at, l.id');
    res.json({ data: all.map(l => ({ ...l, enabled: !!l.enabled })) });
  });
  // Deleting the copy in the CMS turns the link off here. It is not removed, so it can be turned on again.
  app.post('/feeds/short-links/:id/off', busy, cmsOnly, async (req, res) => {
    const l = await one(pool, 'SELECT id, slug, enabled FROM links WHERE id = ?', [String(req.params.id)]);
    if (l?.enabled) {
      await rows(pool, 'UPDATE links SET enabled = 0 WHERE id = ?', [l.id]);
      await rows(pool, 'INSERT INTO audit (user_id, action, detail) VALUES (NULL, ?, ?)', ['link.off', `${l.slug} (deleted in the school CMS)`]);
    }
    res.json({});
  });
}

function mount(r, { pool, config, audit }) {
  const db = (sql, args) => rows(pool, sql, args);
  const list = async req => {
    const admin = !!req.user.is_admin;
    const all = await db(`SELECT l.id, l.user_id, l.slug, l.target, l.title, l.enabled, l.hits, u.name AS owner FROM links l JOIN users u ON u.id = l.user_id ${admin ? '' : 'WHERE l.user_id = ?'} ORDER BY l.created_at DESC, l.slug LIMIT 1000`, admin ? [] : [req.user.id]);
    return { links: { base: shortBase(config), list: all.map(({ user_id, ...l }) => ({ ...l, enabled: !!l.enabled, mine: user_id === req.user.id })) } };
  };
  const find = async req => {
    const l = await one(pool, 'SELECT id, user_id, slug, target, title, enabled FROM links WHERE id = ?', [req.params.id]);
    if (!l || (l.user_id !== req.user.id && !req.user.is_admin)) throw new ApiError(404, 'That link is not here');
    return l;
  };
  const taken = e => { if (e.code === 'ER_DUP_ENTRY') return true; throw e; };

  r.get('/links', async (req, res) => res.json(await list(req)));
  r.post('/links', async (req, res) => {
    const to = target(req.body.target, config), wanted = name(req.body.slug), title = str(req.body.title, 'Description', 120, false);
    const have = await one(pool, 'SELECT COUNT(*) AS n FROM links WHERE user_id = ?', [req.user.id]);
    if (Number(have.n) >= MAX_PER_PERSON) throw new ApiError(409, `You have ${MAX_PER_PERSON} links. Delete one you no longer use first.`);
    await noLoop(pool, config, to, wanted);
    if (wanted && await usedBySite(config, wanted)) throw new ApiError(409, 'That short name is already in use. Try another.');
    let slug, done = false;
    for (let i = 0; !done && i < (wanted ? 1 : 5); i++) {
      slug = wanted || random();
      try { await db('INSERT INTO links (id, user_id, slug, target, title) VALUES (?,?,?,?,?)', [newId(), req.user.id, slug, to, title]); done = true; } catch (e) { taken(e); }
    }
    if (!done) throw new ApiError(409, 'That short name is taken. Try another.');
    await audit(req, 'link.create', `${slug} → ${to}`);
    res.json({ slug, ...await list(req) });
  });
  // The short name stays as it is: it may already be printed or shared.
  r.patch('/links/:id', async (req, res) => {
    const l = await find(req), b = req.body, set = {};
    if ('target' in b) { set.target = target(b.target, config); await noLoop(pool, config, set.target, l.slug); }
    if ('title' in b) set.title = str(b.title, 'Description', 120, false);
    if ('enabled' in b) set.enabled = b.enabled ? 1 : 0;
    if (Object.keys(set).length) await db('UPDATE links SET ? WHERE id = ?', [set, l.id]);
    await audit(req, 'link.edit', `${l.slug} → ${set.target || l.target}${'enabled' in set ? (set.enabled ? ' (on)' : ' (off)') : ''}`);
    res.json(await list(req));
  });
  r.delete('/links/:id', async (req, res) => {
    const l = await find(req);
    await db('DELETE FROM links WHERE id = ?', [l.id]);
    await audit(req, 'link.delete', `${l.slug} → ${l.target}`);
    res.json(await list(req));
  });
}
module.exports = { open, feed, mount };
