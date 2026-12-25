'use strict';
/* The school e-library. A book uploaded by anyone can be read by every signed-in member of staff, and by
   nobody else. Files are kept outside the public folder and only handed out through this route. */
const express = require('express');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { rows, one, newId } = require('./db');
const { ApiError, str, int } = require('./check');

const MAX_FILE = 40e6, MAX_TOTAL = 2e9;
const COVER = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

function mount(r, { pool, config, audit }) {
  const db = (sql, args) => rows(pool, sql, args);
  const file = id => path.join(config.booksDir, id + '.epub');
  const find = async req => await one(pool, 'SELECT * FROM library_books WHERE id = ?', [req.params.id]) || (() => { throw new ApiError(404, 'That book is no longer in the library'); })();
  const list = async req => ({
    books: (await db('SELECT b.id, b.title, b.author, b.chapters, b.cover, b.user_id, u.name FROM library_books b LEFT JOIN users u ON u.id = b.user_id ORDER BY b.created_at DESC, b.title'))
      .map(b => ({ id: b.id, title: b.title, author: b.author, chapters: b.chapters, cover: b.cover || '', by: req.user.is_admin ? b.name || '' : '', mine: b.user_id === req.user.id, removable: b.user_id === req.user.id || !!req.user.is_admin })),
  });

  r.get('/library', async (req, res) => res.json(await list(req)));
  r.post('/library', express.raw({ type: 'application/epub+zip', limit: MAX_FILE }), async (req, res) => {
    const data = req.body;
    if (!Buffer.isBuffer(data) || data.length < 100 || data.readUInt32LE(0) !== 0x04034b50) throw new ApiError(400, 'That file is not an EPUB');
    const q = req.query, title = str(q.title, 'Title', 1000).slice(0, 200), author = str(q.author, 'Author', 1000, false).slice(0, 200);
    const sha = crypto.createHash('sha256').update(data).digest('hex');
    const same = await one(pool, 'SELECT id FROM library_books WHERE sha = ?', [sha]);
    if (same) return res.json({ id: same.id, existing: true, ...await list(req) });
    const used = Number((await one(pool, 'SELECT COALESCE(SUM(bytes), 0) AS n FROM library_books')).n);
    if (used + data.length > MAX_TOTAL) throw new ApiError(400, 'The library is full. Ask an administrator to remove some books.');
    const id = newId();
    await fs.mkdir(config.booksDir, { recursive: true });
    await fs.writeFile(file(id), data);
    try {
      await db('INSERT INTO library_books SET ?', [{ id, user_id: req.user.id, title, author, chapters: int(q.chapters || 1, 'Chapters', 1, 5000), bytes: data.length, sha }]);
    } catch (e) { await fs.rm(file(id), { force: true }); throw e; }
    await audit(req, 'library.add', title);
    res.json({ id, ...await list(req) });
  });
  r.patch('/library/:id', async (req, res) => {
    const b = await find(req), cover = str(req.body.cover, 'Cover', 150000);
    if (b.user_id !== req.user.id || !COVER.test(cover)) throw new ApiError(400, 'That cover cannot be used');
    await db('UPDATE library_books SET cover = ? WHERE id = ?', [cover, b.id]);
    res.json(await list(req));
  });
  r.get('/library/:id/file', async (req, res) => {
    const b = await find(req);
    const data = await fs.readFile(file(b.id)).catch(() => { throw new ApiError(404, 'The file for this book is missing'); });
    res.set({ 'Content-Type': 'application/epub+zip', 'Content-Disposition': 'attachment; filename="book.epub"', 'Cache-Control': 'private, max-age=604800' }).send(data);
  });
  r.delete('/library/:id', async (req, res) => {
    const b = await find(req);
    if (b.user_id !== req.user.id && !req.user.is_admin) throw new ApiError(403, 'Only the person who added it, or an administrator, can remove it');
    await db('DELETE FROM library_books WHERE id = ?', [b.id]);
    await fs.rm(file(b.id), { force: true });
    await audit(req, 'library.remove', b.title);
    res.json(await list(req));
  });
}
module.exports = { mount };
