'use strict';
/* Meeting Rooms and project minutes. Who may read or write is decided here, never in the browser:
   management-only rooms are for leadership (and administrators), other rooms for their members,
   project minutes for the project's leader and members. */
const express = require('express');
const { rows, one, tx, newId } = require('./db');
const { ApiError, str, date, time } = require('./check');
const { loadOrg } = require('./org');
const { today, addDays } = require('./dates');

const FIXED = [['r-aca', 'Management Academics', 1, '09:00', '12:00'], ['r-gui', 'Management Guidance', 2, '09:30', '12:00'], ['r-mkt', 'Marketing Meeting', 3, '09:00', '12:00']]
  .map(([id, name, day, start, end]) => ({ id, name, day, start, end, place: '', mgmt: true, fixed: true, members: [], by: '', changes: [] }));
const MAX_IMAGE = 2 * 1024 * 1024, MAX_IMAGES = 8;
const no = () => { throw new ApiError(404, 'This meeting no longer exists or is not open to you'); };
const parse = d => { try { return JSON.parse(d); } catch { return {}; } };
const ids = v => [...new Set(Array.isArray(v) ? v.filter(x => typeof x === 'string') : [])].slice(0, 200);
const text = (v, max) => String(v ?? '').slice(0, max);
const day = v => v ? date(v) : '';

async function load(pool, user) {
  const o = await loadOrg(pool, user);
  const docs = (await rows(pool, 'SELECT id, room, kind, data FROM meet_docs')).map(d => ({ ...parse(d.data), id: d.id, room: d.room, kind: d.kind }));
  const over = new Map(docs.filter(d => d.kind === 'room').map(d => [d.id, d]));
  const rooms = [...FIXED.map(r => ({ ...r, ...over.get(r.id), mgmt: true, fixed: true })), ...docs.filter(d => d.kind === 'room' && !FIXED.some(f => f.id === d.id))];
  const members = await rows(pool, 'SELECT project_id, user_id FROM project_members');
  const projects = (await rows(pool, 'SELECT id, name, creator_id, lead_id FROM projects')).map(p => ({
    id: p.id, name: p.name, project: true, mgmt: false, day: 1, start: '13:00', end: '14:00', place: '', by: p.lead_id || p.creator_id,
    members: members.filter(m => m.project_id === p.id).map(m => m.user_id), changes: [],
  }));
  const me = user.id, sees = r => !r.deleted && (o.leader || (!r.mgmt && (r.by === me || (r.members || []).includes(me))));
  const manages = r => o.leader || (!r.mgmt && r.by === me);
  // Who sits in the room: leadership for management rooms, otherwise its members.
  const inRoom = (r, id) => r.mgmt ? o.users.some(u => u.id === id && u.role === 'leader') || (id === me && o.leader) : r.by === id || (r.members || []).includes(id);
  const visible = [...rooms, ...projects].filter(sees), by = new Map(visible.map(r => [r.id, r]));
  return { o, docs, rooms: visible.filter(r => !r.project), projectRooms: visible.filter(r => r.project), room: id => by.get(id) || no(), by, manages, inRoom };
}

async function state(pool, user) {
  const m = await load(pool, user), open = [...m.by.keys()];
  const docs = m.docs.filter(d => d.kind !== 'room' && m.by.has(d.room) && !d.gone);
  const images = open.length ? await rows(pool, 'SELECT id, item, user_id FROM meet_images WHERE room IN (?) ORDER BY id', [open]) : [];
  const tasks = open.length ? await rows(pool, `SELECT m.task_id AS id, m.room AS r, m.day AS d, m.item, t.assignee_id AS assignee, t.title, t.due, t.status, t.progress FROM meet_tasks m JOIN tasks t ON t.id = m.task_id WHERE m.room IN (?)`, [open]) : [];
  const rev = Number((await one(pool, 'SELECT rev FROM meet_rev WHERE id = 1')).rev);
  return {
    meet: {
      rev, mgmt: m.o.leader, organiser: m.o.canManage, rooms: m.rooms,
      people: m.o.users.filter(u => u.status === 'active').map(u => ({ id: u.id, name: u.name, title: u.title, role: u.id === user.id && m.o.leader ? 'leader' : u.role })),
      docs: docs.map(({ room, ...d }) => ({ ...d, r: room, imgs: d.kind === 'item' ? images.filter(i => i.item === d.id).map(i => ({ id: i.id, by: i.user_id })) : undefined })),
      tasks,
    },
  };
}

// Only these fields can be changed from the browser, each checked.
const ITEM = {
  title: v => text(v, 200), desc: v => text(v, 3000), dec: v => text(v, 3000), act: v => text(v, 500), due: day,
  proj: v => text(v, 16), moved: v => !!v, type: v => v === 'note' ? 'note' : 'point',
};
const session = {
  start: v => v ? time(v, 'Start') : '', end: v => v ? time(v, 'End') : '', place: v => text(v, 60), cancelled: v => !!v,
};

function mount(r, { config, pool }) {
  const db = (sql, args) => rows(pool, sql, args);
  const bump = () => db('UPDATE meet_rev SET rev = rev + 1 WHERE id = 1');
  const send = async (req, res, extra = {}) => res.json({ ...extra, ...await state(pool, req.user) });
  // Read, change and write one document while holding it, so two people editing different fields both keep theirs.
  const change = (id, room, kind, fn) => tx(pool, async c => {
    await rows(c, "INSERT IGNORE INTO meet_docs (id, room, kind, data) VALUES (?,?,?,'{}')", [id, room, kind]);
    const row = await one(c, 'SELECT room, kind, data FROM meet_docs WHERE id = ? FOR UPDATE', [id]);
    if (row.room !== room || row.kind !== kind) no();
    await rows(c, 'UPDATE meet_docs SET data = ? WHERE id = ?', [JSON.stringify(await fn(parse(row.data))), id]);
  });
  const sessionOf = async (room, d) => parse((await one(pool, 'SELECT data FROM meet_docs WHERE id = ?', [`s~${room}~${d}`]))?.data || '{}');
  const unlocked = async (room, d) => { const s = await sessionOf(room, d); if (s.status === 'reviewed' || s.cancelled) throw new ApiError(409, 'These minutes are locked.'); return s; };
  async function itemFor(req) {
    const m = await load(pool, req.user), doc = m.docs.find(d => d.id === req.params.id && d.kind === 'item' && !d.gone) || no();
    return { m, doc, room: m.room(doc.room) };
  }

  // The screen asks every few seconds; nothing is sent back unless something changed.
  r.get('/meet', async (req, res) => {
    const rev = Number((await one(pool, 'SELECT rev FROM meet_rev WHERE id = 1')).rev);
    if (String(rev) === req.query.since) return res.json({ same: true });
    res.json(await state(pool, req.user));
  });

  r.put('/meet/rooms/:id', async (req, res) => {
    const b = req.body, m = await load(pool, req.user), isNew = req.params.id === 'new';
    const old = isNew ? null : m.room(req.params.id);
    if (old?.project || (old ? !m.manages(old) : !m.o.canManage)) throw new ApiError(403, 'You cannot change this room');
    const id = old ? old.id : newId(), v = { name: str(b.name, 'Room name', 60), day: Number(b.day), start: time(b.start, 'Start'), end: time(b.end, 'End'), place: text(b.place, 60), from: day(b.from), until: day(b.until) };
    if (!(v.day >= 1 && v.day <= 7)) throw new ApiError(400, 'Choose a day');
    if (v.end <= v.start) throw new ApiError(400, 'End time must be after start time');
    const active = new Set(m.o.users.filter(u => u.status === 'active').map(u => u.id));
    await change(id, id, 'room', d => ({
      ...d, ...v, mgmt: old ? !!old.mgmt : !!b.mgmt && m.o.leader, by: old ? old.by : req.user.id,
      members: ids(b.members).filter(x => active.has(x)), changes: [],
    }));
    await bump(); await send(req, res, { id });
  });
  r.delete('/meet/rooms/:id', async (req, res) => {
    const m = await load(pool, req.user), room = m.room(req.params.id);
    if (room.project || room.fixed || !m.manages(room)) throw new ApiError(403, 'This room cannot be deleted');
    await change(room.id, room.id, 'room', d => ({ ...d, deleted: true }));
    await bump(); await send(req, res);
  });

  // One meeting day: attendance for anyone in the room; time, place and cancelling for whoever runs it.
  r.put('/meet/session/:room/:day', async (req, res) => {
    const m = await load(pool, req.user), room = m.room(req.params.room), d = date(req.params.day), b = req.body, set = {};
    for (const [k, v] of Object.entries(b)) if (k.startsWith('att_') && ['', 'present', 'excused', 'absent'].includes(v) && m.inRoom(room, k.slice(4))) set[k] = v;
    if (Object.keys(set).length) await unlocked(room.id, d);
    const timing = Object.keys(session).filter(k => k in b);
    if (timing.length) {
      if (!m.manages(room)) throw new ApiError(403, 'Only the organiser can change the time or place');
      for (const k of timing) set[k] = session[k](b[k]);
    }
    await change(`s~${room.id}~${d}`, room.id, 's', s => ({ status: 'draft', ...s, ...set, d }));
    await bump(); await send(req, res);
  });
  r.post('/meet/session/:room/:day/status', async (req, res) => {
    const m = await load(pool, req.user), room = m.room(req.params.room), d = date(req.params.day), status = req.body.status;
    if (!['draft', 'reviewed'].includes(status)) throw new ApiError(400, 'Unknown status');
    if (!m.o.leader) throw new ApiError(403, 'Only management can review or reopen minutes');
    await change(`s~${room.id}~${d}`, room.id, 's', s => ({ ...s, d, status, stamp: req.user.id, ...(status === 'reviewed' ? { rev: req.user.id } : {}) }));
    await bump(); await send(req, res);
  });

  r.post('/meet/items', async (req, res) => {
    const m = await load(pool, req.user), b = req.body, room = m.room(String(b.room)), d = date(b.day);
    await unlocked(room.id, d);
    const id = `i~${room.id}~${d}~${newId()}`, data = { d, title: ITEM.title(b.title), by: req.user.id, at: String(Date.now()), type: ITEM.type(b.type), desc: ITEM.desc(b.desc), act: ITEM.act(b.act), dec: '', due: '', pics: ids(b.pics).filter(x => m.inRoom(room, x)) };
    await db('INSERT INTO meet_docs (id, room, kind, data) VALUES (?,?,?,?)', [id, room.id, 'item', JSON.stringify(data)]);
    await bump(); await send(req, res, { id });
  });
  r.patch('/meet/items/:id', async (req, res) => {
    const { m, doc, room } = await itemFor(req), b = req.body, set = {};
    // "Mark done" and "carried over" stay possible after the minutes are locked; the text does not.
    if (Object.keys(b).some(k => k !== 'done' && k !== 'moved')) await unlocked(room.id, doc.d);
    for (const k of Object.keys(ITEM)) if (k in b) set[k] = ITEM[k](b[k]);
    if ('pics' in b) set.pics = ids(b.pics).filter(x => m.inRoom(room, x));
    if ('typing' in b) set.typing = ['title', 'desc', 'dec', 'act'].includes(b.typing) ? { u: req.user.id, f: b.typing, at: Date.now() } : null;
    if ('done' in b) {
      set.done = !!b.done;
      const linked = await db('SELECT task_id AS id FROM meet_tasks WHERE item = ?', [doc.id]);
      if (linked.length) await db('UPDATE tasks SET status = ?, progress = ?, completed = ? WHERE id IN (?)', [set.done ? 'completed' : 'in_progress', set.done ? 100 : 50, set.done ? today() : null, linked.map(x => x.id)]);
    }
    await change(doc.id, room.id, 'item', d => ({ ...d, ...set }));
    await bump(); await send(req, res);
  });
  r.delete('/meet/items/:id', async (req, res) => {
    const { m, doc, room } = await itemFor(req);
    await unlocked(room.id, doc.d);
    if (doc.by !== req.user.id && !m.manages(room)) throw new ApiError(403, 'Only its writer or the organiser can remove this point');
    await db('DELETE FROM meet_images WHERE item = ?', [doc.id]);
    await db('DELETE FROM meet_docs WHERE id = ?', [doc.id]);
    await bump(); await send(req, res);
  });

  r.post('/meet/items/:id/images', express.raw({ type: 'application/octet-stream', limit: MAX_IMAGE }), async (req, res) => {
    const { doc, room } = await itemFor(req);
    await unlocked(room.id, doc.d);
    const f = req.body;
    if (!Buffer.isBuffer(f) || f.length < 4 || f[0] !== 0xff || f[1] !== 0xd8) throw new ApiError(400, 'That picture cannot be read');
    if (Number((await one(pool, 'SELECT COUNT(*) AS n FROM meet_images WHERE item = ?', [doc.id])).n) >= MAX_IMAGES) throw new ApiError(400, `A point can hold ${MAX_IMAGES} pictures`);
    await db('INSERT INTO meet_images (id, room, item, user_id, data) VALUES (?,?,?,?,?)', [newId(), room.id, doc.id, req.user.id, f]);
    await bump(); await send(req, res);
  });
  r.get('/meet/images/:id', async (req, res) => {
    const img = await one(pool, 'SELECT room, data FROM meet_images WHERE id = ?', [req.params.id]) || no();
    (await load(pool, req.user)).room(img.room);
    res.set({ 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=3600' }).send(img.data);
  });
  r.delete('/meet/images/:id', async (req, res) => {
    const img = await one(pool, 'SELECT room, item FROM meet_images WHERE id = ?', [req.params.id]) || no();
    const m = await load(pool, req.user), doc = m.docs.find(d => d.id === img.item) || no();
    m.room(img.room); await unlocked(img.room, doc.d);
    await db('DELETE FROM meet_images WHERE id = ?', [req.params.id]);
    await bump(); await send(req, res);
  });

  // Submit: one task for every person on every follow-up. Sending again updates them and removes those no longer wanted.
  r.post('/meet/session/:room/:day/submit', async (req, res) => {
    const m = await load(pool, req.user), room = m.room(req.params.room), d = date(req.params.day);
    const before = await unlocked(room.id, d);
    const items = m.docs.filter(x => x.kind === 'item' && x.room === room.id && x.d === d);
    const known = new Set((await db('SELECT id FROM projects')).map(p => p.id));
    let sent = 0;
    await tx(pool, async c => {
      const have = await rows(c, 'SELECT m.task_id AS id, m.item, t.assignee_id AS who, t.status FROM meet_tasks m JOIN tasks t ON t.id = m.task_id WHERE m.room = ? AND m.day = ?', [room.id, d]);
      const keep = new Set();
      for (const i of items) {
        if (i.type === 'note' || !i.act?.trim()) continue;
        const due = i.due || addDays(d, 7), title = i.act.trim().slice(0, 200), project = room.project ? room.id : known.has(i.proj) ? i.proj : null;
        for (const who of (i.pics || []).filter(x => m.inRoom(room, x))) {
          const old = have.find(h => h.item === i.id && h.who === who);
          if (old) { keep.add(old.id); await rows(c, 'UPDATE tasks SET title = ?, due = ?, project_id = ? WHERE id = ?', [title, due, project, old.id]); continue; }
          const id = newId(), own = who === req.user.id;
          await rows(c, 'INSERT INTO tasks SET ?', [{ id, title, descr: `From ${room.name}, ${d}`, creator_id: req.user.id, assignee_id: who, unit_id: null, project_id: project, priority: 'Medium', due, hours: 1, status: own ? 'acknowledged' : 'assigned', review: 0, shared: 1 }]);
          await rows(c, "INSERT INTO task_items (task_id, kind, user_id, body, day) VALUES (?, 'history', ?, 'Created', ?)", [id, req.user.id, today()]);
          await rows(c, 'INSERT INTO meet_tasks (task_id, room, item, day) VALUES (?,?,?,?)', [id, room.id, i.id, d]);
          if (!own) await rows(c, 'INSERT INTO notifs (id, user_id, body, task_id) VALUES (?,?,?,?)', [newId(), who, `${req.user.name} assigned “${title}” from ${room.name}.`.slice(0, 400), id]);
          keep.add(id); sent++;
        }
      }
      // A finished task stays as a record even if the person was later taken off the follow-up.
      const drop = have.filter(h => !keep.has(h.id) && h.status !== 'completed').map(h => h.id);
      if (drop.length) await rows(c, 'DELETE FROM tasks WHERE id IN (?)', [drop]);
    });
    if (!before.status || before.status === 'draft') await change(`s~${room.id}~${d}`, room.id, 's', s => ({ ...s, d, status: 'submitted', stamp: req.user.id, sub: req.user.id }));
    await bump(); await send(req, res, { sent });
  });
}
module.exports = { mount, state, FIXED };
