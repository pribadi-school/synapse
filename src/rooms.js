'use strict';
/* Reading Room: discussion rooms, and each reader's highlights, notes and bookmarks.
   A public room is open to all staff. A private room exists only for its members: nobody else,
   administrators included, can see it. Marks are visible to their owner alone. */
const { rows, one, tx, newId } = require('./db');
const { ApiError, str, int, pick } = require('./check');

const COLORS = ['yellow', 'green', 'blue', 'pink'];
const gone = () => { throw new ApiError(404, 'That is no longer available'); };

function mount(r, { pool }) {
  const db = (sql, args) => rows(pool, sql, args);
  const ids = v => [...new Set(Array.isArray(v) ? v.filter(x => typeof x === 'string') : [])].slice(0, 100);

  async function roomFor(req) {
    const room = await one(pool, 'SELECT r.*, m.user_id AS member FROM rooms r LEFT JOIN room_members m ON m.room_id = r.id AND m.user_id = ? WHERE r.id = ?', [req.user.id, req.params.id]);
    if (!room || (room.private && !room.member)) gone();
    return Object.assign(room, { mine: room.owner_id === req.user.id, moderates: room.owner_id === req.user.id || (!room.private && !!req.user.is_admin) });
  }
  const list = async req => ({
    rooms: (await db(`SELECT r.id, r.name, r.about, r.private, r.owner_id, u.name AS owner, (SELECT COUNT(*) FROM room_posts p WHERE p.room_id = r.id) AS posts
      FROM rooms r JOIN users u ON u.id = r.owner_id LEFT JOIN room_members m ON m.room_id = r.id AND m.user_id = ?
      WHERE r.private = 0 OR m.user_id IS NOT NULL ORDER BY COALESCE((SELECT MAX(p.created_at) FROM room_posts p WHERE p.room_id = r.id), r.created_at) DESC, r.name`, [req.user.id]))
      .map(x => ({ id: x.id, name: x.name, about: x.about, private: !!x.private, owner: x.owner, mine: x.owner_id === req.user.id, posts: Number(x.posts) })),
  });
  async function detail(req, room) {
    const members = room.private ? await db('SELECT u.id, u.name FROM room_members m JOIN users u ON u.id = m.user_id WHERE m.room_id = ? ORDER BY u.name', [room.id]) : [];
    const posts = await db('SELECT p.id, p.user_id, u.name, p.body, p.created_at FROM room_posts p JOIN users u ON u.id = p.user_id WHERE p.room_id = ? ORDER BY p.id DESC LIMIT 200', [room.id]);
    return { room: { id: room.id, name: room.name, about: room.about, private: !!room.private, owner: room.owner_id, mine: room.mine, moderates: room.moderates, members, posts: posts.reverse().map(p => ({ id: p.id, user: p.user_id, name: p.name, body: p.body, at: p.created_at })) } };
  }
  async function invite(c, req, room, people) {
    for (const id of people) {
      if (!(await one(c, "SELECT id FROM users WHERE id = ? AND status = 'active'", [id]))) continue;
      const added = await rows(c, 'INSERT IGNORE INTO room_members (room_id, user_id) VALUES (?,?)', [room.id, id]);
      if (added.affectedRows && id !== req.user.id) await rows(c, 'INSERT INTO notifs (id, user_id, body) VALUES (?,?,?)', [newId(), id, `${req.user.name} invited you to the discussion room “${room.name}” in the Reading Room.`.slice(0, 400)]);
    }
  }

  r.get('/rooms', async (req, res) => res.json(await list(req)));
  // Names for the invite list: active colleagues only, no addresses.
  r.get('/rooms/people', async (req, res) => res.json({ people: await db("SELECT id, name, title FROM users WHERE status = 'active' AND id <> ? ORDER BY name", [req.user.id]) }));
  r.get('/rooms/:id', async (req, res) => res.json(await detail(req, await roomFor(req))));
  r.post('/rooms', async (req, res) => {
    const b = req.body, room = { id: newId(), name: str(b.name, 'Room name', 80), about: str(b.about, 'Description', 300, false), private: b.private ? 1 : 0, owner_id: req.user.id };
    await tx(pool, async c => {
      await rows(c, 'INSERT INTO rooms SET ?', [room]);
      await rows(c, 'INSERT INTO room_members (room_id, user_id) VALUES (?,?)', [room.id, req.user.id]);
      if (room.private) await invite(c, req, room, ids(b.invite));
    });
    res.json({ id: room.id, ...await list(req) });
  });
  r.post('/rooms/:id/posts', async (req, res) => {
    const room = await roomFor(req);
    await db('INSERT INTO room_posts (room_id, user_id, body) VALUES (?,?,?)', [room.id, req.user.id, str(req.body.body, 'Message', 2000)]);
    res.json(await detail(req, room));
  });
  r.delete('/rooms/:id/posts/:post', async (req, res) => {
    const room = await roomFor(req);
    const done = await db(`DELETE FROM room_posts WHERE id = ? AND room_id = ?${room.moderates ? '' : ' AND user_id = ?'}`, [int(req.params.post, 'Message', 1, 4e9), room.id, ...(room.moderates ? [] : [req.user.id])]);
    if (!done.affectedRows) gone();
    res.json(await detail(req, room));
  });
  r.post('/rooms/:id/invite', async (req, res) => {
    const room = await roomFor(req);
    if (!room.private || !room.mine) throw new ApiError(403, 'Only the person who made a private room can invite others');
    await tx(pool, c => invite(c, req, room, ids(req.body.users)));
    res.json(await detail(req, room));
  });
  // The owner removes someone, or a member leaves.
  r.delete('/rooms/:id/members/:user', async (req, res) => {
    const room = await roomFor(req), who = req.params.user;
    if (who === room.owner_id) throw new ApiError(400, 'The person who made the room cannot leave it. Delete the room instead.');
    if (!room.mine && who !== req.user.id) throw new ApiError(403, 'Only the person who made the room can remove others');
    await db('DELETE FROM room_members WHERE room_id = ? AND user_id = ?', [room.id, who]);
    res.json(who === req.user.id ? await list(req) : await detail(req, room));
  });
  r.delete('/rooms/:id', async (req, res) => {
    const room = await roomFor(req);
    if (!room.moderates) throw new ApiError(403, 'Only the person who made the room can delete it');
    await db('DELETE FROM rooms WHERE id = ?', [room.id]);
    res.json(await list(req));
  });

  const bookKey = v => str(v, 'Book', 160);
  const marks = async (req, book) => ({ marks: (await db('SELECT id, chapter, kind, start_at, end_at, body, note, color FROM book_marks WHERE user_id = ? AND book = ? ORDER BY chapter, start_at', [req.user.id, book]))
    .map(m => ({ id: m.id, chapter: m.chapter, kind: m.kind, start: m.start_at, end: m.end_at, text: m.body, note: m.note, color: m.color })) });
  const mine = async req => await one(pool, 'SELECT * FROM book_marks WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]) || gone();

  r.get('/marks', async (req, res) => res.json(await marks(req, bookKey(req.query.book))));
  r.post('/marks', async (req, res) => {
    const b = req.body, book = bookKey(b.book), kind = pick(b.kind, 'Kind', ['highlight', 'bookmark']), start = int(b.start, 'Position', 0, 1e7);
    const end = kind === 'highlight' ? int(b.end, 'Position', start + 1, 1e7) : 0;
    if ((await one(pool, 'SELECT COUNT(*) AS n FROM book_marks WHERE user_id = ? AND book = ?', [req.user.id, book])).n >= 1000) throw new ApiError(400, 'This book has too many highlights and bookmarks');
    const id = newId();
    await db('INSERT INTO book_marks SET ?', [{ id, user_id: req.user.id, book, chapter: int(b.chapter, 'Chapter', 0, 5000), kind, start_at: start, end_at: end, body: str(b.text, 'Text', 5000, false).slice(0, 2000), note: str(b.note, 'Note', 2000, false), color: pick(b.color || 'yellow', 'Colour', COLORS) }]);
    res.json({ id, ...await marks(req, book) });
  });
  r.patch('/marks/:id', async (req, res) => {
    const m = await mine(req), set = {};
    if ('note' in req.body) set.note = str(req.body.note, 'Note', 2000, false);
    if ('color' in req.body) set.color = pick(req.body.color, 'Colour', COLORS);
    if (Object.keys(set).length) await db('UPDATE book_marks SET ? WHERE id = ?', [set, m.id]);
    res.json(await marks(req, m.book));
  });
  r.delete('/marks/:id', async (req, res) => { const m = await mine(req); await db('DELETE FROM book_marks WHERE id = ?', [m.id]); res.json(await marks(req, m.book)); });
}
module.exports = { mount };
