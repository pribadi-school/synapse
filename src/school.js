'use strict';
/* Timetables, private expenses and profile photos.
   Expenses are only ever read and written by their owner; no management route touches them. */
const { rows, one, tx, newId } = require('./db');
const { ApiError, str, int, pick, date } = require('./check');
const { seal, open } = require('./crypto');

const FUNDS = ['personal', 'school'];
// School leadership and Synapse administrators set timetables.
const canSchedule = (org, user) => org.leader || !!user.is_admin;

function mount(r, { pool, config, org, send }) {
  const db = (sql, args) => rows(pool, sql, args);
  const gone = () => { throw new ApiError(404, 'This item no longer exists or is not yours'); };
  const editor = async (req, res, next) => { if (!canSchedule(await org(req), req.user)) throw new ApiError(403, 'Only school leadership and administrators can change timetables'); next(); };

  /* ---------- timetables ---------- */
  const term = async id => await one(pool, 'SELECT * FROM terms WHERE id = ?', [String(id || '')]) || gone();
  const teacher = async id => await one(pool, "SELECT id, name FROM users WHERE id = ? AND status = 'active'", [String(id || '')]) || gone();
  const block = b => {
    const x = { day: int(b.day, 'Day', 1, 6), first: int(b.first, 'First period', 0, 10), last: int(b.last, 'Last period', 0, 10), subject: str(b.subject, 'Subject', 80), cls: str(b.cls, 'Class', 40, false), kind: pick(b.kind || 'lesson', 'Type', ['lesson', 'meeting']) };
    if (x.last < x.first) throw new ApiError(400, 'The last period must not be before the first');
    return x;
  };
  const insert = (c, userId, termId, x) => rows(c, 'INSERT INTO lessons (id, user_id, term_id, day, first_period, last_period, subject, cls, kind) VALUES (?,?,?,?,?,?,?,?,?)', [newId(), userId, termId, x.day, x.first, x.last, x.subject, x.cls, x.kind]);
  const clashes = (a, b) => a.day === b.day && a.first <= b.last && b.first <= a.last;

  r.post('/timetable/lessons', editor, async (req, res) => {
    const b = req.body, x = block(b), who = await teacher(b.user), t = await term(b.term), id = String(b.id || '');
    const others = await db('SELECT id, day, first_period AS first, last_period AS last FROM lessons WHERE user_id = ? AND term_id = ?', [who.id, t.id]);
    if (others.some(o => o.id !== id && clashes(o, x))) throw new ApiError(409, 'That overlaps another block on the same day');
    if (id) {
      if (!others.some(o => o.id === id)) gone();
      await db('UPDATE lessons SET day = ?, first_period = ?, last_period = ?, subject = ?, cls = ?, kind = ? WHERE id = ?', [x.day, x.first, x.last, x.subject, x.cls, x.kind, id]);
    } else await insert(pool, who.id, t.id, x);
    send(req, res, 'timetable');
  });
  r.delete('/timetable/lessons/:id', editor, async (req, res) => { await db('DELETE FROM lessons WHERE id = ?', [req.params.id]); send(req, res, 'timetable'); });
  r.post('/timetable/copy', editor, async (req, res) => {
    const who = await teacher(req.body.user), from = await term(req.body.from), to = await term(req.body.to);
    if (from.id === to.id) throw new ApiError(400, 'Choose two different semesters');
    await tx(pool, async c => {
      await rows(c, 'DELETE FROM lessons WHERE user_id = ? AND term_id = ?', [who.id, to.id]);
      for (const l of await rows(c, 'SELECT day, first_period AS first, last_period AS last, subject, cls, kind FROM lessons WHERE user_id = ? AND term_id = ?', [who.id, from.id])) await insert(c, who.id, to.id, l);
    });
    send(req, res, 'timetable');
  });
  r.put('/timetable/terms/:id', editor, async (req, res) => {
    const t = await term(req.params.id), from = date(req.body.from, 'Start date'), to = date(req.body.to, 'End date');
    const other = await db('SELECT from_day, to_day FROM terms WHERE id <> ?', [t.id]);
    if (to < from || other.some(o => from <= o.to_day && o.from_day <= to)) throw new ApiError(400, 'Semester dates must be in order and must not overlap');
    await db('UPDATE terms SET from_day = ?, to_day = ? WHERE id = ?', [from, to, t.id]); send(req, res, 'timetable');
  });
  // Teachers are matched by e-mail, then by name. No account is created or renamed by an import.
  r.post('/timetable/import', editor, async (req, res) => {
    const list = Array.isArray(req.body.rows) ? req.body.rows : [];
    if (!list.length || list.length > 3000) throw new ApiError(400, 'The file must have between 1 and 3000 rows');
    const users = await db("SELECT id, name, email FROM users WHERE status = 'active'"), terms = await db('SELECT id, name FROM terms ORDER BY from_day');
    const errors = [], good = [], people = new Map(), used = new Set();
    for (const row of list) {
      const n = Number(row.line) || 0;
      try {
        const email = str(row.email, 'E-mail', 190, false).toLowerCase(), name = str(row.name, 'Teacher name', 150, false).toLowerCase();
        const u = users.find(u => email && u.email.toLowerCase() === email) || users.find(u => name && u.name.toLowerCase() === name);
        if (!u) throw new ApiError(400, `no Synapse account for ${row.email || row.name || 'this row'}`);
        const t = terms[int(row.term, 'Semester', 1, terms.length) - 1], x = block(row);
        if (good.some(g => g.user === u.id && g.term === t.id && clashes(g, x))) throw new ApiError(400, 'overlaps an earlier row for the same teacher');
        good.push({ ...x, user: u.id, term: t.id }); people.set(u.id, u.name); used.add(t.name);
      } catch (e) { if (!(e instanceof ApiError)) throw e; errors.push(`Row ${n}: ${e.message}`); }
    }
    const summary = { rows: good.length, teachers: [...people.values()], terms: [...used], errors: errors.slice(0, 20), errorCount: errors.length };
    if (req.body.dry || errors.length) return res.json({ summary });
    await tx(pool, async c => {
      for (const key of new Set(good.map(g => g.user + '|' + g.term))) await rows(c, 'DELETE FROM lessons WHERE user_id = ? AND term_id = ?', key.split('|'));
      for (const g of good) await insert(c, g.user, g.term, g);
    });
    send(req, res, 'timetable');
  });

  /* ---------- expenses, owner only ---------- */
  r.post('/money/entries', async (req, res) => {
    const b = req.body, type = pick(b.type, 'Type', ['expense', 'income']);
    const e = { type, amount: int(b.amount, 'Amount', 1, 1e10), fund: pick(b.fund, 'Fund', FUNDS), cat: type === 'income' ? 'Income' : str(b.cat, 'Category', 40), note: str(b.note, 'Note', 80, false) };
    await db('INSERT INTO money_entries (id, user_id, day, data) VALUES (?,?,?,?)', [newId(), req.user.id, date(b.date), seal(config.key, 'money', e)]);
    send(req, res, 'money');
  });
  r.delete('/money/entries/:id', async (req, res) => { await db('DELETE FROM money_entries WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]); send(req, res, 'money'); });
  r.put('/money/budget', async (req, res) => {
    const cat = str(req.body.cat, 'Category', 40), amount = int(req.body.amount, 'Limit', 0, 1e10);
    const row = await one(pool, 'SELECT data FROM money_budgets WHERE user_id = ?', [req.user.id]);
    const all = new Map(Object.entries((row && open(config.key, 'budget', row.data)) || {}));
    if (amount) all.set(cat, amount); else all.delete(cat);
    if (all.size > 30) throw new ApiError(400, 'That is too many budgets');
    await db('REPLACE INTO money_budgets (user_id, data) VALUES (?,?)', [req.user.id, seal(config.key, 'budget', Object.fromEntries(all))]);
    send(req, res, 'money');
  });

  /* ---------- profile photo ---------- */
  r.post('/photo', async (req, res) => {
    const data = String(req.body.data || '');
    if (!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(data) || data.length > 150000) throw new ApiError(400, 'That picture could not be read');
    await db('REPLACE INTO user_photos (user_id, data, version) VALUES (?,?,?)', [req.user.id, data, Date.now()]);
    send(req, res, 'me', 'users');
  });
  r.delete('/photo', async (req, res) => { await db('DELETE FROM user_photos WHERE user_id = ?', [req.user.id]); send(req, res, 'me', 'users'); });
  r.get('/photo/:id', async (req, res) => {
    const p = await one(pool, 'SELECT data FROM user_photos WHERE user_id = ?', [req.params.id]) || gone();
    res.set('Cache-Control', 'private, max-age=31536000').type('jpeg').send(Buffer.from(p.data.slice(p.data.indexOf(',') + 1), 'base64'));
  });
}
module.exports = { mount, canSchedule };
