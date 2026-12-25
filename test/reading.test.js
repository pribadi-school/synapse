'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { start } = require('./helper');

let app, dir;
test.before(async () => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'books-')); app = await start('reading'); app.config.booksDir = dir; });
test.after(async () => { await app.stop(); fs.rmSync(dir, { recursive: true, force: true }); });

const addBook = (id, title) => app.pool.query('INSERT INTO library_books (id, title, author, bytes, sha) VALUES (?,?,?,?,?)', [id, title, 'Someone', 1, id.padEnd(64, '0')]);

test('a private room exists only for its members; a public one is open to staff', async () => {
  await addBook('bk1', 'A Book');
  const owner = await app.as('teacher'), friend = await app.as('andi'), other = await app.as('arif'), boss = await app.as('div');
  const id = (await owner('POST', '/api/rooms', { name: 'Poetry', book: 'bk1', private: true, invite: ['andi'] })).body.id;
  assert.ok((await friend('GET', '/api/state')).body.notifs.some(n => n.text.includes('Poetry')));
  assert.equal((await friend('POST', `/api/rooms/${id}/posts`, { body: 'Hello' })).body.room.posts.length, 1);
  for (const c of [other, boss]) {
    assert.equal((await c('GET', '/api/rooms')).body.rooms.length, 0);
    assert.equal((await c('GET', '/api/rooms/' + id)).status, 404);
    assert.equal((await c('POST', `/api/rooms/${id}/posts`, { body: 'x' })).status, 404);
  }
  assert.equal((await friend('POST', `/api/rooms/${id}/invite`, { users: ['arif'] })).status, 403);
  assert.equal((await friend('DELETE', '/api/rooms/' + id)).status, 403);
  await owner('DELETE', `/api/rooms/${id}/members/andi`);
  assert.equal((await friend('GET', '/api/rooms/' + id)).status, 404);

  const open = (await owner('POST', '/api/rooms', { name: 'Open shelf', book: 'bk1' })).body.id;
  const post = (await other('POST', `/api/rooms/${open}/posts`, { body: 'Hi' })).body.room.posts[0];
  assert.equal((await friend('DELETE', `/api/rooms/${open}/posts/${post.id}`)).status, 404);
  assert.equal((await owner('DELETE', `/api/rooms/${open}/posts/${post.id}`)).status, 200);
  // only the starter can delete a room, not even an administrator
  for (const c of [friend, other, await app.as('head')]) assert.equal((await c('DELETE', '/api/rooms/' + open)).status, 403);
});

test('highlights and bookmarks belong to their owner alone', async () => {
  const a = await app.as('teacher'), b = await app.as('andi'), book = 'A Book | Someone';
  const made = (await a('POST', '/api/marks', { book, kind: 'highlight', chapter: 1, start: 4, end: 20, text: 'some words', color: 'green' })).body;
  assert.equal(made.marks.length, 1);
  assert.equal((await b('GET', '/api/marks?book=' + encodeURIComponent(book))).body.marks.length, 0);
  assert.equal((await b('PATCH', '/api/marks/' + made.id, { note: 'x' })).status, 404);
  assert.equal((await b('DELETE', '/api/marks/' + made.id)).status, 404);
  assert.equal((await a('PATCH', '/api/marks/' + made.id, { note: 'Mine' })).body.marks[0].note, 'Mine');
  assert.equal((await a('POST', '/api/marks', { book, kind: 'highlight', chapter: 0, start: 9, end: 9 })).status, 400);
});

const upload = async (who, query, data) => {
  const r = await fetch(app.base + '/api/library?' + query, { method: 'POST', body: data, headers: { 'content-type': 'application/epub+zip', 'x-synapse': '1', cookie: Object.entries(who.jar).map(([k, v]) => `${k}=${v}`).join('; ') } });
  return { status: r.status, body: await r.json() };
};

test('an uploaded book is readable by all staff and removable by its uploader or an administrator', async () => {
  const a = await app.as('teacher'), b = await app.as('andi'), boss = await app.as('div');
  const epub = Buffer.alloc(300, 1); epub.writeUInt32LE(0x04034b50, 0);
  const up = await upload(a, 'title=Shared&author=X&chapters=3', epub);
  assert.equal(up.status, 200);
  const { id } = up.body;
  assert.equal((await upload(a, 'title=Again', epub)).body.existing, true);
  assert.equal((await upload(a, 'title=Bad', Buffer.alloc(300, 2))).status, 400);
  assert.ok((await b('GET', '/api/library')).body.books.some(x => x.id === id && x.title === 'Shared'));
  assert.equal((await b('GET', `/api/library/${id}/file`)).status, 200);
  const seenBy = async c => (await c('GET', '/api/library')).body.books.find(x => x.id === id).by;
  assert.equal(await seenBy(a) + await seenBy(b), '', 'only administrators see who added a book');
  assert.ok(await seenBy(boss));
  assert.equal((await fetch(app.base + `/api/library/${id}/file`)).status, 401);
  assert.equal((await b('DELETE', '/api/library/' + id)).status, 403);
  assert.equal((await boss('DELETE', '/api/library/' + id)).status, 200);
  assert.equal(fs.readdirSync(dir).length, 0);
});

test('a room is about a book; a shared highlight can be answered', async () => {
  const a = await app.as('teacher'), b = await app.as('andi');
  assert.equal((await a('POST', '/api/rooms', { name: 'No book' })).status, 400);
  const id = (await a('POST', '/api/rooms', { name: 'About it', book: 'bk1' })).body.id;
  const mark = (await a('POST', '/api/marks', { book: 'A Book | Someone', kind: 'highlight', chapter: 2, start: 5, end: 30, text: 'a fine line', note: 'why?' })).body.id;
  const wrong = (await a('POST', '/api/marks', { book: 'Other | X', kind: 'highlight', chapter: 0, start: 1, end: 3, text: 'no' })).body.id;
  assert.equal((await b('POST', `/api/rooms/${id}/share`, { mark })).status, 404, 'only your own marks can be shared');
  assert.equal((await a('POST', `/api/rooms/${id}/share`, { mark: wrong })).status, 400);
  const post = (await a('POST', `/api/rooms/${id}/share`, { mark })).body.room.posts[0];
  assert.deepEqual([post.quote, post.body, post.chapter, post.start], ['a fine line', 'why?', 2, 5]);
  const reply = (await b('POST', `/api/rooms/${id}/posts`, { body: 'Because', reply: post.id })).body.room.posts[1];
  assert.equal(reply.reply, post.id);
  const seen = (await b('GET', '/api/rooms/shared/bk1')).body.shared.find(x => x.id === post.id);
  assert.deepEqual([seen.start, seen.end, seen.comment], [5, 30, 'why?']);
  const hidden = (await a('POST', '/api/rooms', { name: 'Closed', book: 'bk1', private: true })).body.id;
  await a('POST', `/api/rooms/${hidden}/share`, { mark });
  assert.ok((await b('GET', '/api/rooms/shared/bk1')).body.shared.every(x => x.roomId !== hidden), 'private rooms stay private');
  assert.equal((await a('DELETE', `/api/rooms/${id}/posts/${post.id}`)).body.room.posts.length, 0);
});

test('a planner event can be renamed and moved by its owner only', async () => {
  const a = await app.as('teacher'), b = await app.as('andi');
  const made = (await a('POST', '/api/events', { title: 'Old', date: '2026-12-23', start: '09:00', end: '10:00' })).body.events.find(e => e.title === 'Old');
  assert.equal((await b('PATCH', '/api/events/' + made.id, { title: 'No', date: '2026-12-23', start: '09:00', end: '10:00' })).status, 404);
  const after = (await a('PATCH', '/api/events/' + made.id, { title: 'New', date: '2026-12-24', start: '11:00', end: '12:00' })).body.events.find(e => e.id === made.id);
  assert.deepEqual([after.title, after.date, after.start, after.end], ['New', '2026-12-24', '11:00', '12:00']);
});
