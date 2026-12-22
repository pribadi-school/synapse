'use strict';
/* The browser holds a copy of the signed-in person's data, made of named slices. Every change to the data
   answers with fresh copies of the slices it touched, so the server always has the last word.
   Privacy lives here: habits, notes, reading, spiritual targets and personal tasks are only ever read by owner. */
const { rows, one } = require('./db');
const { open } = require('./crypto');
const { today, addDays, weekStart } = require('./dates');
const { loadOrg } = require('./org');

const placeholders = a => a.map(() => '?').join(',');

async function visibleTasks(ctx) {
  const org = await ctx.org(), team = [...org.team];
  return rows(ctx.db, `SELECT * FROM tasks WHERE assignee_id = ? OR creator_id = ?${team.length ? ` OR (shared = 1 AND assignee_id IN (${placeholders(team)}))` : ''} ORDER BY created_at DESC, id`, [ctx.user.id, ctx.user.id, ...team]);
}

const SLICES = {
  async me({ user }) { return { id: user.id, name: user.name, email: user.email, title: user.title, role: user.role, admin: !!user.is_admin, color: user.color, picture: user.picture }; },
  async perms(ctx) { const o = await ctx.org(); return { leader: o.leader, manage: o.canManage, configure: o.canConfigure, scope: o.scope.map(u => u.id), team: [...o.team] }; },
  // Names of the people this person works with, not a full staff directory.
  async users(ctx) {
    const o = await ctx.org();
    const ids = new Set([ctx.user.id, ...o.team, ...o.units.flatMap(u => u.heads)]);
    if (o.canConfigure) o.users.forEach(u => ids.add(u.id));
    for (const t of await ctx.tasks()) { ids.add(t.assignee_id); ids.add(t.creator_id); }
    for (const c of await ctx.items()) if (c.user_id) ids.add(c.user_id);
    return o.users.filter(u => ids.has(u.id)).map(({ status, ...u }) => ({ ...u, off: status !== 'active' }));
  },
  async units(ctx) {
    const o = await ctx.org(), full = o.canConfigure;
    const mine = u => full || o.scope.includes(u);
    return o.units.map(u => ({ ...u, members: mine(u) ? u.members : u.members.filter(m => m === ctx.user.id) }));
  },
  async tasks(ctx) {
    const list = await ctx.tasks(), items = await ctx.items(), by = new Map(list.map(t => [t.id, []]));
    for (const i of items) by.get(i.task_id).push(i);
    return list.map(t => {
      const own = by.get(t.id), of = k => own.filter(i => i.kind === k);
      return {
        id: t.id, title: t.title, desc: t.descr, creator: t.creator_id, assignee: t.assignee_id, unit: t.unit_id || '', project: t.project_id || '', priority: t.priority, due: t.due, hours: t.hours,
        schedule: t.schedule, reminder: t.reminder, status: t.status, progress: t.progress, review: !!t.review, shared: !!t.shared, completed: t.completed || '',
        subtasks: of('step').map(i => [i.body, !!i.done, i.id]), links: of('link').map(i => i.body), comments: of('comment').map(i => [i.user_id, i.body]), history: of('history').map(i => [i.body, i.user_id, i.day]),
      };
    });
  },
  // Managers see every project; everyone else sees projects that contain a task they can see.
  async projects(ctx) {
    const o = await ctx.org(), ids = new Set((await ctx.tasks()).map(t => t.project_id).filter(Boolean));
    return (await rows(ctx.db, 'SELECT id, name, creator_id AS creator FROM projects ORDER BY created_at DESC')).filter(p => o.canManage || ids.has(p.id));
  },
  async notifs(ctx) { return (await rows(ctx.db, 'SELECT id, body AS text, task_id AS task, is_read, created_at AS at FROM notifs WHERE user_id = ? ORDER BY created_at DESC LIMIT 60', [ctx.user.id])).map(n => ({ ...n, read: !!n.is_read })); },
  async events(ctx) { return rows(ctx.db, 'SELECT id, title, day AS date, start_at AS start, end_at AS end, kind, google_id AS google, meet_url AS meet FROM events WHERE user_id = ? AND day >= ? ORDER BY day, start_at', [ctx.user.id, addDays(today(), -62)]); },
  async books(ctx) {
    const list = await rows(ctx.db, 'SELECT id, title, author, pages, page, cat, color, cover, notes, quote, link FROM books WHERE user_id = ? ORDER BY created_at', [ctx.user.id]);
    const logs = await rows(ctx.db, 'SELECT l.book_id, l.day, l.page FROM book_logs l JOIN books b ON b.id = l.book_id WHERE b.user_id = ? ORDER BY l.day', [ctx.user.id]);
    return list.map(b => ({ ...b, log: logs.filter(l => l.book_id === b.id).map(l => [l.day, l.page]) }));
  },
  async habits(ctx) {
    const t = today(), list = await rows(ctx.db, 'SELECT * FROM habits WHERE user_id = ? ORDER BY sort, name', [ctx.user.id]);
    const logs = await rows(ctx.db, 'SELECT l.* FROM habit_logs l JOIN habits h ON h.id = l.habit_id WHERE h.user_id = ? AND l.day >= ?', [ctx.user.id, addDays(t, -400)]);
    return list.map(h => {
      const weekly = h.freq === 'Weekly', stepDays = weekly ? 7 : 1, now = weekly ? weekStart(t) : t;
      const mine = new Map(logs.filter(l => l.habit_id === h.id).map(l => [l.day, l])), cur = mine.get(now), met = d => mine.get(d)?.met ? 1 : 0;
      let streak = 0; for (let d = addDays(now, -stepDays); met(d); d = addDays(d, -stepDays)) streak++;
      const out = { id: h.id, key: h.slug || h.id, name: h.name, icon: h.icon, target: h.target, unit: h.unit, step: h.step, freq: h.freq, reminder: h.reminder, value: cur?.value || 0, streak, hist: Array.from({ length: weekly ? 14 : 28 }, (_, i, n = weekly ? 14 : 28) => met(addDays(now, -(n - i) * stepDays))) };
      if (h.slug === 'med') { const d = open(ctx.config.key, 'med', h.detail) || { name: '', doses: [] }; Object.assign(out, { type: 'med', medName: d.name, doses: d.doses, taken: d.doses.map((_, i) => cur?.taken[i] === '1'), target: d.doses.length || 1 }); }
      return out;
    });
  },
  async targets(ctx) { return (await rows(ctx.db, 'SELECT id, name, target, unit, official FROM targets ORDER BY sort, name')).map(t => ({ ...t, official: !!t.official })); },
  async progress(ctx) {
    const ws = weekStart(today()), all = await rows(ctx.db, 'SELECT p.target_id AS id, p.week, p.value, t.target FROM target_progress p JOIN targets t ON t.id = p.target_id WHERE p.user_id = ? AND p.week >= ?', [ctx.user.id, addDays(ws, -28)]);
    const total = (await one(ctx.db, 'SELECT COUNT(*) AS n FROM targets')).n;
    const past = [1, 2, 3, 4].map(i => { const w = addDays(ws, -7 * i), of = all.filter(p => p.week === w); return { week: w, pct: of.length && total ? Math.round(of.filter(p => p.value >= p.target).length / total * 100) : null }; });
    return { now: Object.fromEntries(all.filter(p => p.week === ws).map(p => [p.id, p.value])), past, acked: !!await one(ctx.db, 'SELECT 1 AS x FROM target_acks WHERE user_id = ? AND week = ?', [ctx.user.id, ws]) };
  },
  async notes(ctx) { return (await rows(ctx.db, 'SELECT id, content, day FROM notes WHERE user_id = ? ORDER BY created_at DESC', [ctx.user.id])).map(n => { const c = open(ctx.config.key, 'note', n.content) || { title: 'This note cannot be read', body: '' }; return { id: n.id, date: n.day, ...c }; }); },
  async resources(ctx) { return rows(ctx.db, 'SELECT id, title, url FROM resources WHERE user_id = ? ORDER BY created_at', [ctx.user.id]); },
  async prefs(ctx) { const p = await one(ctx.db, 'SELECT data FROM prefs WHERE user_id = ?', [ctx.user.id]); try { return p ? JSON.parse(p.data) : {}; } catch { return {}; } },
  async apps(ctx) {
    const list = await rows(ctx.db, 'SELECT a.id, a.name, a.descr, a.icon, a.color, a.roles, a.sso_url, c.client_id FROM apps a LEFT JOIN oauth_clients c ON c.app_id = a.id WHERE a.active = 1 ORDER BY a.sort, a.name');
    return list.filter(a => allowed(a, ctx.user)).map(a => ({ id: a.id, name: a.name, desc: a.descr, icon: a.icon, color: a.color, sso: !!(a.client_id && a.sso_url) }));
  },
  async google(ctx) { const g = await one(ctx.db, 'SELECT scopes FROM google_links WHERE user_id = ?', [ctx.user.id]); return { ready: !!ctx.config.google.clientId, services: g ? g.scopes.split(' ') : [] }; },
};
const allowed = (app, user) => !app.roles || app.roles.split(',').includes(user.role);

function context(config, db, user) {
  const memo = {}, once = (k, fn) => () => (memo[k] ??= fn());
  const ctx = { config, db, user };
  ctx.org = once('org', () => loadOrg(db, user));
  ctx.tasks = once('tasks', () => visibleTasks(ctx));
  ctx.items = once('items', async () => { const ids = (await ctx.tasks()).map(t => t.id); return ids.length ? rows(db, `SELECT * FROM task_items WHERE task_id IN (${placeholders(ids)}) ORDER BY id`, ids) : []; });
  return ctx;
}
async function slices(config, db, user, names = Object.keys(SLICES)) {
  const ctx = context(config, db, user), out = {};
  for (const n of names) out[n] = await SLICES[n](ctx);
  return out;
}
module.exports = { slices, context, allowed };
