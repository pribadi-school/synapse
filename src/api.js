'use strict';
const express = require('express');
const { rows, one, tx, newId } = require('./db');
const { ApiError, str, num, int, pick, date, time, url } = require('./check');
const { slices, context, medList } = require('./state');
const { wouldCycle } = require('./org');
const { today, addDays, weekStart, targetWeek } = require('./dates');
const { seal, open } = require('./crypto');
const limit = require('./limit');

const LABEL = { assigned: 'assigned', acknowledged: 'acknowledged', in_progress: 'in progress', in_review: 'in review', completed: 'completed', blocked: 'blocked' };
const no = () => { throw new ApiError(404, 'This item no longer exists or is not yours'); };

module.exports = function api(config, pool, { sessions, google, weather, push, scenes }) {
  const r = express.Router();
  r.use(async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    // Browsers cannot add this header from another site without permission, which blocks forged requests.
    if (req.method !== 'GET' && req.headers['x-synapse'] !== '1') throw new ApiError(403, 'Request refused');
    req.user = await sessions.read(req);
    if (!req.user) throw new ApiError(401, 'Please sign in again');
    // whatever a change wrote into the notifications goes out to phones once the answer is sent
    if (req.method !== 'GET') res.on('finish', () => push.flush());
    next();
  });
  r.use(limit(240, 6e4, req => req.user.id));
  const send = async (req, res, ...names) => res.json(await slices(config, pool, req.user, names.length ? names : undefined));
  const db = (sql, args) => rows(pool, sql, args);
  const org = req => context(config, pool, req.user).org();

  r.get('/state', (req, res) => send(req, res));
  require('./meetings').mount(r, { config, pool });
  r.get('/weather', async (req, res) => res.json({ weather: await weather() }));

  /* ---------- tasks ---------- */
  const TASK = ['tasks', 'notifs', 'projects', 'users'];
  const idList = v => [...new Set(Array.isArray(v) ? v.filter(x => typeof x === 'string') : [])].slice(0, 300);
  const activeIds = async (c, list) => list.length ? (await rows(c, "SELECT id FROM users WHERE status = 'active' AND id IN (?)", [list])).map(u => u.id) : [];
  const onTask = async (c, id) => (await rows(c, 'SELECT user_id FROM task_people WHERE task_id = ?', [id])).map(x => x.user_id);
  // Everyone involved in a task, except the person who just acted.
  const tell = async (c, t, req, text) => { for (const to of new Set([t.creator_id, t.assignee_id, ...await onTask(c, t.id)])) await notify(c, to, req, text, t.id); };
  async function setCollaborators(c, req, t, list) {
    const keep = (await activeIds(c, list)).filter(id => id !== t.assignee_id), had = await onTask(c, t.id);
    await rows(c, 'DELETE FROM task_people WHERE task_id = ?', [t.id]);
    for (const id of keep) {
      await rows(c, 'INSERT INTO task_people (task_id, user_id) VALUES (?,?)', [t.id, id]);
      if (!had.includes(id)) await notify(c, id, req, `${req.user.name} added you to work on “${t.title}”.`, t.id);
    }
  }
  const log = (c, t, req, what) => rows(c, "INSERT INTO task_items (task_id, kind, user_id, body, day) VALUES (?, 'history', ?, ?, ?)", [t.id, req.user.id, what, today()]);
  const notify = (c, to, req, text, taskId) => to === req.user.id ? null : rows(c, 'INSERT INTO notifs (id, user_id, body, task_id) VALUES (?,?,?,?)', [newId(), to, text.slice(0, 400), taskId]);
  async function findTask(req, can, c = pool) {
    const t = await one(c, `SELECT * FROM tasks WHERE id = ?${c === pool ? '' : ' FOR UPDATE'}`, [req.params.id]);
    if (!t) no();
    // `main` is the assignee; collaborators work on the task as well, so they count as `mine` too.
    const main = t.assignee_id === req.user.id, mine = main || (await onTask(c, t.id)).includes(req.user.id), owner = t.creator_id === req.user.id;
    const seen = mine || owner || (t.shared && (await org(req)).team.has(t.assignee_id));
    if (!seen || !can({ mine, owner, main, t })) no();
    return Object.assign(t, { mine, owner, main });
  }
  const taskFields = b => ({ title: str(b.title, 'Title'), descr: str(b.desc, 'Description', 5000, false), due: date(b.due, 'Due date'), hours: num(b.hours, 'Estimated hours', 0.5, 200), priority: pick(b.priority || 'Medium', 'Priority', ['Low', 'Medium', 'High']), reminder: b.reminder ? date(String(b.reminder).slice(0, 10), 'Reminder') + ' ' + time(String(b.reminder).slice(11, 16), 'Reminder') : '' });
  async function projectId(req, v) {
    if (!v) return null;
    if (!(await slices(config, pool, req.user, ['projects'])).projects.some(p => p.id === v)) throw new ApiError(400, 'Project is not valid');
    return v;
  }
  r.post('/tasks', async (req, res) => {
    const b = req.body, f = taskFields(b), o = await org(req);
    let to = idList(b.assignees);
    if (!to.length) to = [typeof b.assignee === 'string' && b.assignee ? b.assignee : req.user.id];
    if (to.some(id => id !== req.user.id && !o.team.has(id))) throw new ApiError(403, 'You can only delegate to people in your team');
    const unit = b.unit && to.some(id => id !== req.user.id) ? (o.scope.find(u => u.id === b.unit) || no()).id : null, project = await projectId(req, b.project);
    let extra = idList(b.collaborators);
    // "One task together": the first person carries it, the others collaborate on the same one.
    if (to.length > 1 && b.together) { extra = [...to.slice(1), ...extra]; to = to.slice(0, 1); }
    await tx(pool, async c => {
      for (const who of to) {
        const id = newId(), delegated = who !== req.user.id;
        await rows(c, 'INSERT INTO tasks SET ?', [{ id, ...f, creator_id: req.user.id, assignee_id: who, unit_id: delegated ? unit : null, project_id: project, status: delegated ? 'assigned' : 'acknowledged', review: delegated && b.review ? 1 : 0, shared: delegated || b.schoolwork ? 1 : 0 }]);
        await log(c, { id }, req, 'Created');
        await notify(c, who, req, `${req.user.name} delegated “${f.title}” to you.`, id);
        if (to.length === 1 && extra.length) await setCollaborators(c, req, { id, title: f.title, assignee_id: who }, extra);
      }
    });
    send(req, res, ...TASK);
  });
  // The assignee or the person who created it chooses who else works on a task.
  r.put('/tasks/:id/collaborators', async (req, res) => {
    await tx(pool, async c => {
      const t = await findTask(req, x => x.owner || x.main, c);
      await setCollaborators(c, req, t, idList(req.body.users));
      await log(c, t, req, 'Changed who is working on it');
    });
    send(req, res, ...TASK);
  });
  r.put('/tasks/:id', async (req, res) => {
    const f = taskFields(req.body), project = await projectId(req, req.body.project);
    await tx(pool, async c => {
      const t = await findTask(req, x => x.owner, c);
      // Only a task someone made for themselves can be switched between private and school work; delegated ones stay shared.
      const own = t.creator_id === t.assignee_id, share = own && typeof req.body.schoolwork === 'boolean';
      await rows(c, 'UPDATE tasks SET ? WHERE id = ?', [{ ...f, project_id: project, ...(share ? { shared: req.body.schoolwork ? 1 : 0 } : {}), ...(!own && t.shared ? { review: req.body.review ? 1 : 0 } : {}) }, t.id]);
      await log(c, t, req, 'Edited');
      if (Array.isArray(req.body.collaborators)) await setCollaborators(c, req, { ...t, title: f.title }, idList(req.body.collaborators));
      await tell(c, t, req, `${req.user.name} updated “${f.title}”.`);
    });
    send(req, res, ...TASK);
  });
  r.delete('/tasks/:id', async (req, res) => { const t = await findTask(req, x => x.owner); await db('DELETE FROM tasks WHERE id = ?', [t.id]); send(req, res, ...TASK); });

  // Each step: who may take it, from which status, and what it changes.
  const active = ['acknowledged', 'in_progress'];
  const STEPS = {
    ack: { can: t => t.main && t.status === 'assigned', to: () => ({ status: 'acknowledged' }), log: 'Acknowledged' },
    finish: { can: t => t.mine && active.includes(t.status), to: t => t.review && !t.owner ? { status: 'in_review', progress: 100 } : { status: 'completed', progress: 100, completed: today() }, log: t => t.review && !t.owner ? 'Submitted for review' : 'Completed' },
    block: { can: t => t.mine && active.includes(t.status), to: () => ({ status: 'blocked' }), log: 'Blocked' },
    unblock: { can: t => t.mine && t.status === 'blocked', to: () => ({ status: 'in_progress' }), log: 'In progress' },
    approve: { can: t => t.owner && t.status === 'in_review', to: () => ({ status: 'completed', progress: 100, completed: today() }), log: 'Approved and completed' },
    return: { can: t => t.owner && t.status === 'in_review', to: () => ({ status: 'in_progress', progress: 80 }), log: 'Returned for changes' },
    reopen: { can: t => t.mine && t.status === 'completed' && (t.owner || !t.review), to: () => ({ status: 'in_progress', progress: 50, completed: null }), log: 'Reopened' },
  };
  r.post('/tasks/:id/step', async (req, res) => {
    const s = Object.hasOwn(STEPS, req.body.step) ? STEPS[req.body.step] : no();
    await tx(pool, async c => {
      const t = await findTask(req, () => true, c);
      if (!s.can(t)) throw new ApiError(409, 'This task has changed. Check its status and try again.');
      const set = s.to(t);
      await rows(c, 'UPDATE tasks SET ? WHERE id = ?', [set, t.id]);
      await log(c, t, req, typeof s.log === 'function' ? s.log(t) : s.log);
      await tell(c, t, req, `${req.user.name}: “${t.title}” is now ${LABEL[set.status]}.`);
    });
    send(req, res, ...TASK);
  });
  r.post('/tasks/:id/progress', async (req, res) => {
    const v = int(req.body.value, 'Progress', 0, 100);
    await tx(pool, async c => {
      const t = await findTask(req, x => x.mine && active.includes(x.t.status), c), start = t.status === 'acknowledged' && v > 0;
      await rows(c, 'UPDATE tasks SET progress = ?, status = ? WHERE id = ?', [v, start ? 'in_progress' : t.status, t.id]);
      await log(c, t, req, `Progress ${v}%`);
      if (start) await tell(c, t, req, `${req.user.name}: “${t.title}” is now in progress.`);
    });
    send(req, res, 'tasks', 'notifs');
  });
  r.post('/tasks/:id/items', async (req, res) => {
    const kind = pick(req.body.kind, 'Kind', ['step', 'link', 'comment']), body = kind === 'link' ? url(req.body.value) : str(req.body.value, kind === 'step' ? 'Step' : 'Comment', 1000);
    const t = await findTask(req, x => kind === 'comment' || x.mine || x.owner);
    await db('INSERT INTO task_items (task_id, kind, user_id, body, day) VALUES (?,?,?,?,?)', [t.id, kind, req.user.id, body, today()]);
    if (kind === 'comment') await tell(pool, t, req, `${req.user.name} commented on “${t.title}”.`);
    send(req, res, ...TASK);
  });
  r.post('/tasks/:id/items/:item/toggle', async (req, res) => { const t = await findTask(req, x => x.mine || x.owner); await db("UPDATE task_items SET done = 1 - done WHERE id = ? AND task_id = ? AND kind = 'step'", [req.params.item, t.id]); send(req, res, 'tasks'); });
  // Managers put a project together from their own team. Members they cannot see are left as they are.
  async function setMembers(c, req, id, name, list, o) {
    const scope = [...o.team, req.user.id], want = (await activeIds(c, list)).filter(x => scope.includes(x));
    const had = (await rows(c, 'SELECT user_id FROM project_members WHERE project_id = ?', [id])).map(x => x.user_id);
    await rows(c, 'DELETE FROM project_members WHERE project_id = ? AND user_id IN (?)', [id, scope]);
    for (const who of want) {
      await rows(c, 'INSERT INTO project_members (project_id, user_id) VALUES (?,?)', [id, who]);
      if (!had.includes(who)) await notify(c, who, req, `${req.user.name} added you to the project “${name}”.`, null);
    }
  }
  const PROJECT = ['projects', 'users', 'notifs'];
  const projectFields = (b, o, p) => {
    const lead = typeof b.lead === 'string' && o.users.some(u => u.id === b.lead && u.status === 'active') ? b.lead : p?.lead_id || null;
    const start = b.start ? date(b.start, 'Start') : p?.start_day || null, due = b.due ? date(b.due, 'Deadline') : p?.due_day || null;
    if (start && due && due < start) throw new ApiError(400, 'The deadline must be after the start date');
    return { goal: b.goal === undefined ? p?.goal || '' : str(b.goal, 'Goal', 600, false), lead_id: lead, start_day: start, due_day: due, status: pick(b.status || p?.status || 'track', 'Status', ['track', 'risk', 'done']) };
  };
  const projectOf = async req => {
    const o = await org(req), p = await one(pool, 'SELECT * FROM projects WHERE id = ?', [req.params.id]) || no();
    return { o, p, runs: o.leader || (p.lead_id || p.creator_id) === req.user.id };
  };
  // The leader and leadership give project work to its members; it lands in each person's My Tasks.
  r.post('/projects/:id/tasks', async (req, res) => {
    const { p, runs } = await projectOf(req), f = taskFields({ title: req.body.title, due: req.body.due, hours: 1 });
    const member = new Set((await db('SELECT user_id FROM project_members WHERE project_id = ?', [p.id])).map(x => x.user_id));
    const inside = runs || member.has(req.user.id);
    if (!inside) throw new ApiError(403, 'Only the project team can add tasks');
    const to = idList(req.body.assignees).filter(x => member.has(x) || x === (p.lead_id || p.creator_id));
    if (!to.length) throw new ApiError(400, 'Choose at least one person');
    if (!runs && to.some(x => x !== req.user.id)) throw new ApiError(403, 'Only the project leader can give tasks to others');
    await tx(pool, async c => {
      for (const who of await activeIds(c, to)) {
        const id = newId(), other = who !== req.user.id;
        await rows(c, 'INSERT INTO tasks SET ?', [{ id, ...f, creator_id: req.user.id, assignee_id: who, project_id: p.id, status: other ? 'assigned' : 'acknowledged', shared: 1 }]);
        await log(c, { id }, req, 'Created');
        await notify(c, who, req, `${req.user.name} gave you “${f.title}” in the project “${p.name}”.`, id);
      }
    });
    send(req, res, ...TASK);
  });
  r.delete('/projects/:id', async (req, res) => {
    const { p, runs } = await projectOf(req);
    if (!runs) throw new ApiError(403, 'Only the project leader or leadership can delete it');
    await tx(pool, async c => {
      await rows(c, 'DELETE FROM meet_images WHERE room = ?', [p.id]);
      await rows(c, 'DELETE FROM meet_docs WHERE room = ?', [p.id]);
      await rows(c, 'DELETE FROM meet_tasks WHERE room = ?', [p.id]);
      await rows(c, 'DELETE FROM projects WHERE id = ?', [p.id]);
    });
    send(req, res, ...TASK);
  });
  r.post('/projects', async (req, res) => {
    const o = await org(req);
    if (!o.canManage) throw new ApiError(403, 'Only managers can create projects');
    const id = newId(), name = str(req.body.name, 'Project name', 150);
    await tx(pool, async c => {
      await rows(c, 'INSERT INTO projects SET ?', [{ id, name, creator_id: req.user.id, ...projectFields(req.body, o) }]);
      await setMembers(c, req, id, name, idList(req.body.members), o);
    });
    send(req, res, ...PROJECT);
  });
  r.patch('/projects/:id', async (req, res) => {
    const { o, p, runs } = await projectOf(req);
    if (!runs) throw new ApiError(403, 'Only the project leader or leadership can change it');
    const name = req.body.name === undefined ? p.name : str(req.body.name, 'Project name', 150);
    await tx(pool, async c => {
      await rows(c, 'UPDATE projects SET ? WHERE id = ?', [{ name, ...projectFields(req.body, o, p) }, p.id]);
      if (Array.isArray(req.body.members)) await setMembers(c, req, p.id, name, idList(req.body.members), o);
    });
    send(req, res, ...PROJECT);
  });
  // Colleagues to pick from when sharing work: names and groups, no addresses.
  r.get('/people', async (req, res) => {
    const o = await org(req), levels = new Map((await db('SELECT id, level FROM users')).map(u => [u.id, u.level]));
    res.json({ people: o.users.filter(u => u.status === 'active').map(u => ({ id: u.id, name: u.name, title: u.title, role: u.role, level: levels.get(u.id) || '',
      units: o.canManage ? o.units.filter(x => x.members.includes(u.id) || x.heads.includes(u.id)).map(x => x.id) : [] })) });
  });
  r.post('/notifs/read', async (req, res) => { await db(`UPDATE notifs SET is_read = 1 WHERE user_id = ?${req.body.id ? ' AND id = ?' : ''}`, [req.user.id, ...(req.body.id ? [String(req.body.id)] : [])]); send(req, res, 'notifs'); });

  /* ---------- calendar ---------- */
  // If Google refuses, the change is still kept here and the person is told.
  const toGoogle = (res, work) => work.catch(e => { res.set('X-Synapse-Notice', encodeURIComponent(`Saved in Synapse, but Google Calendar was not updated. ${e instanceof ApiError ? e.message : ''}`.trim())); return null; });
  r.post('/events', async (req, res) => {
    const b = req.body, e = { title: str(b.title, 'Title'), date: date(b.date), start: time(b.start, 'Start'), end: time(b.end, 'End'), kind: pick(b.kind || 'meeting', 'Kind', ['meeting', 'class', 'focus']) };
    if (e.end <= e.start) throw new ApiError(400, 'End time must be after start time');
    if (b.task) await findTask({ ...req, user: req.user, params: { id: String(b.task) } }, x => x.mine);
    const { google: link } = await slices(config, pool, req.user, ['google']);
    const g = link.services.includes('calendar') ? await toGoogle(res, google.addEvent(req.user.id, e, !!b.meet)) : null;
    await db('INSERT INTO events (id, user_id, title, day, start_at, end_at, kind, google_id, meet_url) VALUES (?,?,?,?,?,?,?,?,?)', [newId(), req.user.id, e.title, e.date, e.start, e.end, e.kind, g?.id || null, g?.hangoutLink || '']);
    if (b.task) { await db('UPDATE tasks SET schedule = ? WHERE id = ? AND assignee_id = ?', [e.date + ' ' + e.start, b.task, req.user.id]); await log(pool, { id: b.task }, req, 'Work time scheduled'); }
    send(req, res, 'events', 'tasks');
  });
  r.patch('/events/:id', async (req, res) => {
    const e = await one(pool, 'SELECT * FROM events WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]) || no();
    const n = { title: req.body.title === undefined ? e.title : str(req.body.title, 'Title'), date: date(req.body.date), start: time(req.body.start, 'Start'), end: time(req.body.end, 'End') };
    if (n.end <= n.start) throw new ApiError(400, 'End time must be after start time');
    const { google: link } = await slices(config, pool, req.user, ['google']);
    let googleId = e.google_id;
    if (link.services.includes('calendar')) {
      if (googleId) await toGoogle(res, google.moveEvent(req.user.id, googleId, n));
      else googleId = (await toGoogle(res, google.addEvent(req.user.id, n, false)))?.id || null; // made before Calendar was connected
    }
    await db('UPDATE events SET title = ?, day = ?, start_at = ?, end_at = ?, google_id = ? WHERE id = ?', [n.title, n.date, n.start, n.end, googleId, e.id]);
    // a task planned at the old time follows the block
    await db('UPDATE tasks SET schedule = ? WHERE assignee_id = ? AND schedule = ? AND ? = CONCAT(\'Focus: \', title)', [n.date + ' ' + n.start, req.user.id, e.day + ' ' + e.start_at.slice(0, 5), e.title]);
    send(req, res, 'events', 'tasks');
  });
  r.delete('/events/:id', async (req, res) => {
    const e = await one(pool, 'SELECT * FROM events WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]) || no();
    const { google: link } = await slices(config, pool, req.user, ['google']);
    if (e.google_id && link.services.includes('calendar')) await toGoogle(res, google.deleteEvent(req.user.id, e.google_id));
    await db('DELETE FROM events WHERE id = ?', [e.id]); send(req, res, 'events');
  });

  // Entries made in Google Calendar itself. The person's own token is used, so only their calendar can change.
  r.patch('/google/events/:id', async (req, res) => {
    const b = req.body, n = { title: str(b.title, 'Title'), date: date(b.date), start: time(b.start, 'Start'), end: time(b.end, 'End') };
    if (n.end <= n.start) throw new ApiError(400, 'End time must be after start time');
    await google.moveEvent(req.user.id, str(req.params.id, 'Event', 1024), n);
    res.json({ ok: true });
  });
  r.delete('/google/events/:id', async (req, res) => { await google.deleteEvent(req.user.id, str(req.params.id, 'Event', 1024)); res.json({ ok: true }); });

  /* ---------- reading ---------- */
  const COVER = ['#5a6bc4', '#b4685a', '#4d7f6b', '#9a7a3f', '#7a5a99'];
  const book = async req => await one(pool, 'SELECT * FROM books WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]) || no();
  r.post('/books', async (req, res) => {
    const b = req.body, cover = b.cover || null;
    if (cover && !(typeof cover === 'string' && cover.length < 90000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(cover))) throw new ApiError(400, 'Cover image is not valid');
    const n = (await one(pool, 'SELECT COUNT(*) AS n FROM books WHERE user_id = ?', [req.user.id])).n;
    await db('INSERT INTO books SET ?', [{ id: newId(), user_id: req.user.id, title: str(b.title, 'Title'), author: str(b.author, 'Author', 200, false), pages: int(b.pages, 'Total pages', 1, 20000), cat: pick(b.cat, 'Shelf', ['reading', 'want']), color: COVER[n % 5], cover, notes: '' }]); send(req, res, 'books');
  });
  r.post('/books/:id/page', async (req, res) => {
    const b = await book(req), p = int(req.body.page, 'Page', 0, b.pages), cat = p >= b.pages ? 'done' : p > 0 ? 'reading' : b.cat === 'done' ? 'reading' : b.cat;
    await db('UPDATE books SET page = ?, cat = ? WHERE id = ?', [p, cat, b.id]);
    await db('INSERT INTO book_logs (book_id, day, page) VALUES (?,?,?) ON DUPLICATE KEY UPDATE page = VALUES(page)', [b.id, today(), p]); send(req, res, 'books');
  });
  r.patch('/books/:id', async (req, res) => {
    const b = await book(req), q = req.body, set = {};
    if ('notes' in q) set.notes = str(q.notes, 'Notes', 20000, false);
    if ('quote' in q) set.quote = str(q.quote, 'Quotation', 1000, false);
    if ('link' in q) set.link = url(q.link, 'Link', false);
    if (Object.keys(set).length) await db('UPDATE books SET ? WHERE id = ?', [set, b.id]);
    send(req, res, 'books');
  });
  r.delete('/books/:id', async (req, res) => { const b = await book(req); await db('DELETE FROM books WHERE id = ?', [b.id]); send(req, res, 'books'); });

  /* ---------- habits ---------- */
  const habit = async req => await one(pool, 'SELECT * FROM habits WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]) || no();
  const slot = h => h.freq === 'Weekly' ? weekStart(today()) : today();
  r.post('/habits', async (req, res) => {
    const b = req.body; await db('INSERT INTO habits SET ?', [{ id: newId(), user_id: req.user.id, name: str(b.name, 'Name', 100), target: num(b.target, 'Target', 1, 100000), unit: str(b.unit, 'Unit', 30), freq: pick(b.freq || 'Daily', 'Frequency', ['Daily', 'Weekly']), reminder: time(b.reminder, 'Reminder', false), sort: 100 }]); send(req, res, 'habits');
  });
  r.delete('/habits/:id', async (req, res) => { const h = await habit(req); if (h.slug) throw new ApiError(400, 'Built-in habits stay'); await db('DELETE FROM habits WHERE id = ?', [h.id]); send(req, res, 'habits'); });
  // `add` is a signed amount. The sum happens in the database, so quick repeated taps are never lost.
  r.post('/habits/:id/log', async (req, res) => {
    const h = await habit(req), add = num(req.body.add, 'Amount', -100000, 100000);
    if (h.slug === 'med') no();
    await db('INSERT INTO habit_logs (habit_id, day, value, met) VALUES (?, ?, GREATEST(0, ?), GREATEST(0, ?) >= ?) ON DUPLICATE KEY UPDATE met = GREATEST(0, value + ?) >= ?, value = LEAST(999999, GREATEST(0, value + ?))', [h.id, slot(h), add, add, h.target, add, h.target, add]); send(req, res, 'habits');
  });
  r.put('/habits/:id/med', async (req, res) => {
    const h = await habit(req); if (h.slug !== 'med') no();
    const b = req.body, given = Array.isArray(b.meds) ? b.meds : [{ name: b.name, times: b.doses }];
    const meds = given.slice(0, 8).map(m => ({ name: str(m?.name, 'Medicine name', 100), dose: str(m?.dose, 'Dose', 40, false),
      times: [...new Set((Array.isArray(m?.times) ? m.times : []).filter(Boolean).map(t => time(t, 'Dose time')))].sort().slice(0, 4) }));
    if (!meds.length || meds.some(m => !m.times.length)) throw new ApiError(400, 'Each medicine needs at least one time');
    const slotsOf = list => list.flatMap(m => m.times.map(t => m.name + '|' + t)), before = slotsOf(medList(open(config.key, 'med', h.detail))), after = slotsOf(meds);
    const cur = await one(pool, 'SELECT taken FROM habit_logs WHERE habit_id = ? AND day = ?', [h.id, today()]);
    const taken = after.map(k => cur?.taken[before.indexOf(k)] === '1' ? '1' : '0').join('');
    await db('UPDATE habits SET detail = ?, target = ? WHERE id = ?', [seal(config.key, 'med', { meds }), after.length, h.id]);
    await db('UPDATE habit_logs SET taken = ?, value = ?, met = ? WHERE habit_id = ? AND day = ?', [taken, taken.split('1').length - 1, taken.includes('0') ? 0 : 1, h.id, today()]); send(req, res, 'habits');
  });
  r.post('/habits/:id/dose', async (req, res) => {
    const h = await habit(req), slots = h.slug === 'med' ? medList(open(config.key, 'med', h.detail)).flatMap(m => m.times) : [];
    if (!slots.length) no();
    const i = int(req.body.dose, 'Dose', 0, slots.length - 1), cur = await one(pool, 'SELECT taken FROM habit_logs WHERE habit_id = ? AND day = ?', [h.id, today()]);
    const taken = slots.map((_, n) => n === i ? (cur?.taken[n] === '1' ? '0' : '1') : cur?.taken[n] === '1' ? '1' : '0').join(''), n = taken.split('1').length - 1;
    await db('REPLACE INTO habit_logs (habit_id, day, value, met, taken) VALUES (?,?,?,?,?)', [h.id, today(), n, n === slots.length ? 1 : 0, taken]); send(req, res, 'habits');
  });

  /* ---------- weekly targets ---------- */
  r.post('/targets/:id/progress', async (req, res) => {
    const t = await one(pool, 'SELECT * FROM targets WHERE id = ?', [req.params.id]) || no(), ws = targetWeek(today());
    if ('value' in req.body) await db('INSERT INTO target_progress (user_id, target_id, week, value) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE value = VALUES(value)', [req.user.id, t.id, ws, int(req.body.value, 'Value', 0, t.target)]);
    else { const add = int(req.body.add, 'Amount', -t.target, t.target); await db('INSERT INTO target_progress (user_id, target_id, week, value) VALUES (?,?,?,GREATEST(0, ?)) ON DUPLICATE KEY UPDATE value = LEAST(?, GREATEST(0, value + ?))', [req.user.id, t.id, ws, add, t.target, add]); }
    send(req, res, 'progress');
  });
  r.post('/targets/ack', async (req, res) => { await db('INSERT IGNORE INTO target_acks (user_id, week) VALUES (?,?)', [req.user.id, targetWeek(today())]); send(req, res, 'progress'); });
  const leader = async (req, res, next) => { if (!(await org(req)).leader) throw new ApiError(403, 'Only school leadership can change the catalog'); next(); };
  r.post('/targets', leader, async (req, res) => { const b = req.body; await db('INSERT INTO targets (id, name, target, unit, official, sort) VALUES (?,?,?,?,?,100)', [newId(), str(b.name, 'Activity', 120), int(b.target, 'Weekly target', 1, 100000), str(b.unit, 'Unit', 30), b.official ? 1 : 0]); send(req, res, 'targets', 'progress'); });
  r.patch('/targets/:id', leader, async (req, res) => { await db('UPDATE targets SET target = ? WHERE id = ?', [int(req.body.target, 'Weekly target', 1, 100000), req.params.id]); send(req, res, 'targets', 'progress'); });
  r.delete('/targets/:id', leader, async (req, res) => { await db('DELETE FROM targets WHERE id = ?', [req.params.id]); send(req, res, 'targets', 'progress'); });

  /* ---------- notes, links, preferences ---------- */
  r.post('/notes', async (req, res) => { const c = { title: str(req.body.title, 'Title'), body: str(req.body.body, 'Note', 50000, false) }; await db('INSERT INTO notes (id, user_id, content, day) VALUES (?,?,?,?)', [newId(), req.user.id, seal(config.key, 'note', c), today()]); send(req, res, 'notes'); });
  r.delete('/notes/:id', async (req, res) => { await db('DELETE FROM notes WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]); send(req, res, 'notes'); });
  r.post('/resources', async (req, res) => { await db('INSERT INTO resources (id, user_id, title, url) VALUES (?,?,?,?)', [newId(), req.user.id, str(req.body.title, 'Name'), url(req.body.url)]); send(req, res, 'resources'); });
  r.delete('/resources/:id', async (req, res) => { await db('DELETE FROM resources WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]); send(req, res, 'resources'); });
  const readerPrefs = x => ({
    size: int(x.size ?? 18, 'Text size', 14, 32), tone: pick(x.tone || 'sepia', 'Theme', ['light', 'sepia', 'gray', 'dark', 'black', 'auto', 'custom']),
    turn: pick(x.turn || 'flip', 'Page turning', ['flip', 'slide', 'scroll', 'none']), font: pick(x.font || 'fraunces', 'Font', ['fraunces', 'newyork', 'georgia', 'palatino', 'jakarta', 'system']),
    line: pick(x.line || 'normal', 'Line spacing', ['tight', 'normal', 'loose']), margin: pick(x.margin || 'normal', 'Margins', ['narrow', 'normal', 'wide']),
    justify: !!x.justify, bg: /^#[0-9a-f]{6}$/i.test(x.bg) ? x.bg : '#e8f0e4',
  });
  r.put('/prefs', async (req, res) => {
    const b = req.body, hex = v => /^#[0-9a-f]{6}$/i.test(v), bools = o => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).slice(0, 40).filter(([k, v]) => /^[\w-]{1,32}$/.test(k) && typeof v === 'boolean'));
    const clean = { palette: str(b.palette || 'Landscape', 'Palette', 30), mode: pick(b.mode || 'auto', 'Mode', ['auto', 'light', 'dark']), motion: pick(b.motion || 'full', 'Motion', ['full', 'calm', 'off']), scene: pick(b.scene || 'mountain', 'Scene', ['mountain', 'garden', 'city']), mini: !!b.mini, alerts: !!b.alerts, solid: hex(b.solid) ? b.solid : null, flat: !!b.flat, v: b.v === 2 ? 2 : undefined, custom: Array.isArray(b.custom) && b.custom.length === 4 && b.custom.every(hex) ? b.custom : null, widgets: bools(b.widgets), favs: bools(b.favs), volume: b.volume === undefined ? 50 : int(b.volume, 'Volume', 0, 100), reader: readerPrefs(b.reader || {}) };
    await db('REPLACE INTO prefs (user_id, data) VALUES (?, ?)', [req.user.id, JSON.stringify(clean)]); res.json({});
  });
  // Quick Capture saves its reviewed items together: all of them or none.
  r.post('/capture', async (req, res) => {
    const list = Array.isArray(req.body.items) ? req.body.items.slice(0, 30) : [];
    const items = list.map(i => ({ type: pick(i.type, 'Type', ['Task', 'Event', 'Reminder', 'Reading', 'Habit', 'Note']), title: str(i.title, 'Title', 180), date: date(i.date), time: time(i.time, 'Time', false) }));
    await tx(pool, async c => {
      for (const i of items) {
        const id = newId();
        if (i.type === 'Event') { const s = i.time || '09:00', h = +s.slice(0, 2); await rows(c, 'INSERT INTO events (id, user_id, title, day, start_at, end_at) VALUES (?,?,?,?,?,?)', [id, req.user.id, i.title, i.date, s, h >= 23 ? '23:59' : String(h + 1).padStart(2, '0') + s.slice(2)]); }
        else if (i.type === 'Note') await rows(c, 'INSERT INTO notes (id, user_id, content, day) VALUES (?,?,?,?)', [id, req.user.id, seal(config.key, 'note', { title: i.title, body: '' }), today()]);
        else if (i.type === 'Habit') await rows(c, "INSERT INTO habits (id, user_id, name, target, unit, sort) VALUES (?,?,?,1,'times',100)", [id, req.user.id, i.title]);
        else { const rem = i.type === 'Reminder'; await rows(c, 'INSERT INTO tasks SET ?', [{ id, title: rem ? 'Reminder: ' + i.title : i.title, descr: i.type === 'Reading' ? 'Reading target' : '', creator_id: req.user.id, assignee_id: req.user.id, due: i.date, hours: 0.5, reminder: rem ? i.date + ' ' + (i.time || '08:00') : '', status: 'acknowledged' }]); await log(c, { id }, req, 'Captured'); }
      }
    });
    send(req, res, 'tasks', 'events', 'notes', 'habits');
  });

  /* ---------- Google Workspace ---------- */
  r.get('/google/events', async (req, res) => { const t = req.query.around ? date(req.query.around) : today(); res.json({ gevents: await google.events(req.user.id, addDays(t, -40), addDays(t, 45)) }); });
  r.get('/google/mail', async (req, res) => res.json({ emails: await google.mail(req.user.id) }));
  r.get('/google/mail/:id', async (req, res) => res.json({ message: await google.message(req.user.id, req.params.id) }));
  r.get('/google/drive', async (req, res) => res.json({ files: await google.drive(req.user.id, String(req.query.q || '').slice(0, 100)) }));
  r.get('/google/tasks', async (req, res) => res.json({ gtasks: await google.tasks(req.user.id) }));
  r.delete('/google', async (req, res) => { await google.disconnect(req.user.id); send(req, res, 'google'); });

  require('./school').mount(r, { pool, config, org, send });

  /* ---------- announcements: from leadership, to one school level or everyone ---------- */
  r.post('/announcements', async (req, res) => {
    if (!(await org(req)).leader) throw new ApiError(403, 'Only management can send announcements');
    const text = str(req.body.text, 'Announcement', 300), level = pick(req.body.level, 'Level', ['all', 'sd', 'smpsma']), teachers = !!req.body.teachers;
    const people = await db(`SELECT id FROM users WHERE status = 'active' AND id <> ?${level === 'all' ? '' : " AND level IN ('', ?)"}${teachers ? " AND role IN ('teacher', 'counselor')" : ''}`, [req.user.id, ...(level === 'all' ? [] : [level])]);
    if (!people.length) throw new ApiError(400, 'Nobody matches this level.');
    const to = { all: teachers ? 'all teachers' : 'everyone', sd: teachers ? 'SD teachers' : 'SD', smpsma: teachers ? 'SMP–SMA teachers' : 'SMP–SMA' }[level];
    const body = `Announcement for ${to} from ${req.user.name}: ${text}`.slice(0, 400);
    await db('INSERT INTO notifs (id, user_id, body) VALUES ?', [people.map(p => [newId(), p.id, body])]);
    await audit(req, 'announce', `${to} (${people.length}): ${text.slice(0, 80)}`);
    res.json({ sent: people.length });
  });

  /* ---------- organization ---------- */
  const ORG = ['units', 'users', 'perms', 'tasks'];
  const configure = async (req, res, next) => { req.org = await org(req); if (!req.org.canConfigure) throw new ApiError(403, 'Only school leadership can change the structure'); next(); };
  const unit = req => req.org.units.find(u => u.id === req.params.id) || no();
  require('./rooms').mount(r, { pool });
  require('./feedback').mount(r, { pool });
  push.mount(r);
  require('./private').mount(r, { pool, config });
  require('./brain').mount(r, { pool });
  require('./library').mount(r, { pool, config, audit: (...a) => audit(...a) });
  require('./whitelist').mount(r, { pool, config, audit: (...a) => audit(...a) });
  require('./ca').mount(r, { pool, config, audit: (...a) => audit(...a) });
  scenes.mount(r, { audit: (...a) => audit(...a) });
  require('./links').mount(r, { pool, config, audit: (...a) => audit(...a) });
  const audit = (req, action, detail) => db('INSERT INTO audit (user_id, action, detail) VALUES (?,?,?)', [req.user.id, action, String(detail).slice(0, 300)]);
  r.post('/units', configure, async (req, res) => { const parent = req.org.units.find(u => u.id === req.body.parent) || no(), name = str(req.body.name, 'Name', 120); await db('INSERT INTO units (id, name, parent_id, sort) VALUES (?,?,?,100)', [newId(), name, parent.id]); await audit(req, 'unit.create', name); send(req, res, ...ORG); });
  r.patch('/units/:id', configure, async (req, res) => {
    const u = unit(req), b = req.body, set = {};
    if ('name' in b) set.name = str(b.name, 'Name', 120);
    if ('parent' in b) { set.parent_id = b.parent ? (req.org.units.find(x => x.id === b.parent) || no()).id : null; if (set.parent_id && wouldCycle(req.org.units, u.id, set.parent_id)) throw new ApiError(409, 'Blocked: that would create a circular reporting line'); }
    if (Object.keys(set).length) await db('UPDATE units SET ? WHERE id = ?', [set, u.id]);
    if (b.link) { const l = req.org.units.find(x => x.id === b.link) || no(); if (wouldCycle(req.org.units, u.id, l.id)) throw new ApiError(409, 'Blocked: that would create a circular reporting line'); if (u.parent !== l.id) await db('INSERT IGNORE INTO unit_links (unit_id, link_id) VALUES (?,?)', [u.id, l.id]); }
    if (b.unlink) await db('DELETE FROM unit_links WHERE unit_id = ? AND link_id = ?', [u.id, String(b.unlink)]);
    await audit(req, 'unit.edit', u.name); send(req, res, ...ORG);
  });
  r.post('/units/:id/people', configure, async (req, res) => {
    const u = unit(req), col = pick(req.body.as, 'Position', ['head', 'member']) === 'head' ? 'is_head' : 'is_member', p = await one(pool, 'SELECT id, name FROM users WHERE id = ?', [String(req.body.user)]) || no();
    await db(`INSERT INTO unit_people (unit_id, user_id, ${col}) VALUES (?,?,1) ON DUPLICATE KEY UPDATE ${col} = 1 - ${col}`, [u.id, p.id]);
    await db('DELETE FROM unit_people WHERE unit_id = ? AND is_head = 0 AND is_member = 0', [u.id]);
    await audit(req, 'unit.people', `${u.name}: ${p.name} ${req.body.as}`); send(req, res, ...ORG);
  });

  require('./admin')(r, config, pool, { audit });
  r.use((req, res) => res.status(404).json({ error: 'Not found' }));
  return r;
};
