'use strict';
/* The browser holds a copy of the signed-in person's data, made of named slices. Every change to the data
   answers with fresh copies of the slices it touched, so the server always has the last word.
   Privacy lives here: habits, notes, reading, spiritual targets and personal tasks are only ever read by owner. */
const { rows, one } = require('./db');
const { open } = require('./crypto');
const { today, addDays, weekStart, targetWeek } = require('./dates');
const { loadOrg } = require('./org');
const { canSchedule } = require('./school');

const placeholders = a => a.map(() => '?').join(',');

async function visibleTasks(ctx) {
  const org = await ctx.org(), team = [...org.team];
  return rows(ctx.db, `SELECT * FROM tasks WHERE assignee_id = ? OR creator_id = ? OR id IN (SELECT task_id FROM task_people WHERE user_id = ?)${team.length ? ` OR (shared = 1 AND assignee_id IN (${placeholders(team)}))` : ''} ORDER BY created_at DESC, id`, [ctx.user.id, ctx.user.id, ctx.user.id, ...team]);
}

const SLICES = {
  async me({ db, user }) { const photo = (await one(db, 'SELECT version FROM user_photos WHERE user_id = ?', [user.id]))?.version || 0; return { photo, id: user.id, name: user.name, email: user.email, title: user.title, role: user.role, level: user.level || '', admin: !!user.is_admin, color: user.color, picture: user.picture }; },
  async perms(ctx) { const o = await ctx.org(); return { leader: o.leader, manage: o.canManage, configure: o.canConfigure, scope: o.scope.map(u => u.id), team: [...o.team] }; },
  // Names of the people this person works with, not a full staff directory.
  async users(ctx) {
    const o = await ctx.org();
    const ids = new Set([ctx.user.id, ...o.team, ...o.units.flatMap(u => u.heads)]);
    if (o.canConfigure) o.users.forEach(u => ids.add(u.id));
    for (const t of await ctx.tasks()) { ids.add(t.assignee_id); ids.add(t.creator_id); }
    for (const c of await ctx.items()) if (c.user_id) ids.add(c.user_id);
    for (const c of await ctx.people()) ids.add(c.user_id);
    for (const p of await SLICES.projects(ctx)) p.members.forEach(m => ids.add(m));
    const photos = new Map((await rows(ctx.db, 'SELECT user_id, version FROM user_photos')).map(p => [p.user_id, p.version]));
    return o.users.filter(u => ids.has(u.id)).map(({ status, ...u }) => ({ ...u, off: status !== 'active', photo: photos.get(u.id) || 0 }));
  },
  async units(ctx) {
    const o = await ctx.org(), full = o.canConfigure;
    const mine = u => full || o.scope.includes(u);
    return o.units.map(u => ({ ...u, members: mine(u) ? u.members : u.members.filter(m => m === ctx.user.id) }));
  },
  async tasks(ctx) {
    const list = await ctx.tasks(), items = await ctx.items(), by = new Map(list.map(t => [t.id, []]));
    for (const i of items) by.get(i.task_id).push(i);
    const people = await ctx.people();
    return list.map(t => {
      const own = by.get(t.id), of = k => own.filter(i => i.kind === k);
      return {
        collab: people.filter(x => x.task_id === t.id).map(x => x.user_id),
        id: t.id, title: t.title, desc: t.descr, creator: t.creator_id, assignee: t.assignee_id, unit: t.unit_id || '', project: t.project_id || '', priority: t.priority, due: t.due, hours: t.hours,
        schedule: t.schedule, reminder: t.reminder, status: t.status, progress: t.progress, review: !!t.review, shared: !!t.shared, completed: t.completed || '',
        subtasks: of('step').map(i => [i.body, !!i.done, i.id]), links: of('link').map(i => i.body), comments: of('comment').map(i => [i.user_id, i.body]), history: of('history').map(i => [i.body, i.user_id, i.day]),
      };
    });
  },
  // Managers see every project; everyone else sees projects they belong to or that contain a task they can see.
  async projects(ctx) {
    const o = await ctx.org(), ids = new Set((await ctx.tasks()).map(t => t.project_id).filter(Boolean));
    const members = await rows(ctx.db, 'SELECT project_id, user_id FROM project_members');
    const list = (await rows(ctx.db, 'SELECT id, name, creator_id AS creator, goal, lead_id AS `lead`, start_day AS start, due_day AS due, status, DATE(created_at) AS made FROM projects ORDER BY created_at DESC'))
      .map(p => ({ ...p, lead: p.lead || p.creator, start: p.start || p.made, due: p.due || '', members: members.filter(m => m.project_id === p.id).map(m => m.user_id) }))
      .filter(p => o.canManage || ids.has(p.id) || p.lead === ctx.user.id || p.members.includes(ctx.user.id));
    // The project page shows the team's shared work to leadership, the leader and members. Personal tasks never appear,
    // and follow-ups from management-only meetings are for leadership alone.
    const work = list.length ? await rows(ctx.db, 'SELECT t.id, t.project_id AS project, t.title, t.assignee_id AS assignee, t.creator_id AS creator, t.due, t.status, t.progress, DATE(t.created_at) AS start, m.room, d.data AS room_data FROM tasks t LEFT JOIN meet_tasks m ON m.task_id = t.id LEFT JOIN meet_docs d ON d.id = m.room WHERE t.shared = 1 AND t.project_id IN (?) ORDER BY t.due, t.id', [list.map(p => p.id)]) : [];
    const fixed = new Map(require('./meetings').FIXED.map(r => [r.id, r]));
    return list.map(p => {
      const inside = o.leader || p.lead === ctx.user.id || p.members.includes(ctx.user.id);
      const tasks = !inside ? [] : work.filter(t => t.project === p.id).map(({ room, room_data, project, ...t }) => {
        let doc = {}; try { doc = JSON.parse(room_data || '{}'); } catch { /* unnamed */ }
        const mgmt = !!room && (fixed.has(room) || !!doc.mgmt);
        return { ...t, from: !room ? '' : room === p.id ? 'minutes' : doc.name || fixed.get(room)?.name || 'a meeting', mgmt };
      }).filter(t => o.leader || !t.mgmt);
      return { ...p, inside, tasks };
    });
  },
  async notifs(ctx) { return (await rows(ctx.db, 'SELECT id, body AS text, task_id AS task, link, is_read, created_at AS at FROM notifs WHERE user_id = ? ORDER BY created_at DESC LIMIT 300', [ctx.user.id])).map(n => ({ ...n, at: Date.parse(n.at.replace(' ', 'T') + 'Z'), read: !!n.is_read, text: n.link === 'habits' ? open(ctx.config.key, 'notif', n.text) || 'Medication reminder' : n.text })); },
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
      if (h.slug === 'med') {
        // one slot per medicine and time, in the order the ticks are stored
        const meds = medList(open(ctx.config.key, 'med', h.detail)), doses = meds.flatMap(m => m.times);
        Object.assign(out, { type: 'med', meds, medName: meds.map(m => m.name).join(', '), doses, taken: doses.map((_, i) => cur?.taken[i] === '1'), target: doses.length || 1 });
      }
      return out;
    });
  },
  async targets(ctx) { return (await rows(ctx.db, 'SELECT id, name, target, unit, official FROM targets ORDER BY sort, name')).map(t => ({ ...t, official: !!t.official })); },
  async progress(ctx) {
    const ws = targetWeek(today()), all = await rows(ctx.db, 'SELECT p.target_id AS id, p.week, p.value, t.target FROM target_progress p JOIN targets t ON t.id = p.target_id WHERE p.user_id = ? AND p.week >= ?', [ctx.user.id, addDays(ws, -28)]);
    const total = (await one(ctx.db, 'SELECT COUNT(*) AS n FROM targets')).n;
    const past = [1, 2, 3, 4].map(i => { const w = addDays(ws, -7 * i), of = all.filter(p => p.week === w); return { week: w, pct: of.length && total ? Math.round(of.filter(p => p.value >= p.target).length / total * 100) : null }; });
    return { now: Object.fromEntries(all.filter(p => p.week === ws).map(p => [p.id, p.value])), past, acked: !!await one(ctx.db, 'SELECT 1 AS x FROM target_acks WHERE user_id = ? AND week = ?', [ctx.user.id, ws]) };
  },
  async notes(ctx) { return (await rows(ctx.db, 'SELECT id, content, day FROM notes WHERE user_id = ? ORDER BY created_at DESC', [ctx.user.id])).map(n => { const c = open(ctx.config.key, 'note', n.content) || { title: 'This note cannot be read', body: '' }; return { id: n.id, date: n.day, ...c }; }); },
  async resources(ctx) { return rows(ctx.db, 'SELECT id, title, url FROM resources WHERE user_id = ? ORDER BY created_at', [ctx.user.id]); },
  async prefs(ctx) { const p = await one(ctx.db, 'SELECT data FROM prefs WHERE user_id = ?', [ctx.user.id]); try { return p ? JSON.parse(p.data) : {}; } catch { return {}; } },
  async apps(ctx) {
    const list = await rows(ctx.db, 'SELECT a.id, a.name, a.descr, a.icon, a.color, a.roles, a.url, a.sso_url, c.client_id FROM apps a LEFT JOIN oauth_clients c ON c.app_id = a.id WHERE a.active = 1 ORDER BY a.sort, a.name');
    return list.filter(a => allowed(a, ctx.user)).map(a => ({ id: a.id, name: a.name, desc: a.descr, icon: a.icon, color: a.color, sso: !!(a.client_id && a.sso_url), url: a.client_id && a.sso_url ? a.sso_url : a.url }));
  },
  // Everyone reads their own timetable. Managers also read their team's; leadership and administrators read and change all.
  async timetable(ctx) {
    const o = await ctx.org(), edit = canSchedule(o, ctx.user);
    const people = o.users.filter(u => u.status === 'active' && (edit || u.id === ctx.user.id || (o.canManage && o.team.has(u.id))));
    const ids = people.map(u => u.id);
    const units = o.units.filter(u => u.members.some(m => ids.includes(m))).map(u => ({ id: u.id, name: u.name }));
    return {
      edit,
      terms: await rows(ctx.db, 'SELECT id, name, from_day AS `from`, to_day AS `to` FROM terms ORDER BY from_day'),
      lessons: await rows(ctx.db, `SELECT id, user_id AS user, term_id AS term, day, first_period AS first, last_period AS last, subject, cls, kind FROM lessons WHERE user_id IN (${placeholders(ids)})`, ids),
      people: edit || o.canManage ? people.map(u => ({ id: u.id, name: u.name, role: u.role, units: o.units.filter(x => x.members.includes(u.id)).map(x => x.id) })) : [],
      units: edit || o.canManage ? units : [],
    };
  },
  async money(ctx) {
    const list = await rows(ctx.db, 'SELECT id, day, data FROM money_entries WHERE user_id = ? ORDER BY day DESC, created_at DESC LIMIT 2000', [ctx.user.id]);
    const b = await one(ctx.db, 'SELECT data FROM money_budgets WHERE user_id = ?', [ctx.user.id]);
    return { tx: list.map(x => ({ id: x.id, date: x.day, ...open(ctx.config.key, 'money', x.data) })).filter(x => x.amount), budgets: (b && open(ctx.config.key, 'budget', b.data)) || {} };
  },
  async google(ctx) { const g = await one(ctx.db, 'SELECT scopes FROM google_links WHERE user_id = ?', [ctx.user.id]); return { ready: !!ctx.config.google.clientId, services: g ? g.scopes.split(' ') : [] }; },
};
// Medication was first stored as one name with its dose times.
const medList = d => d?.meds || (d?.doses?.length ? [{ name: d.name, dose: '', times: d.doses }] : []);
const allowed = (app, user) => !app.roles || app.roles.split(',').includes(user.role);

function context(config, db, user) {
  const memo = {}, once = (k, fn) => () => (memo[k] ??= fn());
  const ctx = { config, db, user };
  ctx.org = once('org', () => loadOrg(db, user));
  ctx.tasks = once('tasks', () => visibleTasks(ctx));
  ctx.people = once('people', async () => { const ids = (await ctx.tasks()).map(t => t.id); return ids.length ? rows(db, `SELECT * FROM task_people WHERE task_id IN (${placeholders(ids)})`, ids) : []; });
  ctx.items = once('items', async () => { const ids = (await ctx.tasks()).map(t => t.id); return ids.length ? rows(db, `SELECT * FROM task_items WHERE task_id IN (${placeholders(ids)}) ORDER BY id`, ids) : []; });
  return ctx;
}
async function slices(config, db, user, names = Object.keys(SLICES)) {
  const ctx = context(config, db, user), out = {};
  for (const n of names) out[n] = await SLICES[n](ctx);
  return out;
}
module.exports = { slices, context, allowed, medList };
