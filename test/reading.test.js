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

test('a private room exists only for its members; a public one is open to staff', async () => {
  const owner = await app.as('teacher'), friend = await app.as('andi'), other = await app.as('arif'), boss = await app.as('div');
  const id = (await owner('POST', '/api/rooms', { name: 'Poetry', private: true, invite: ['andi'] })).body.id;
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

  const open = (await owner('POST', '/api/rooms', { name: 'Open shelf' })).body.id;
  const post = (await other('POST', `/api/rooms/${open}/posts`, { body: 'Hi' })).body.room.posts[0];
  assert.equal((await friend('DELETE', `/api/rooms/${open}/posts/${post.id}`)).status, 404);
  assert.equal((await owner('DELETE', `/api/rooms/${open}/posts/${post.id}`)).status, 200);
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
  assert.equal((await b('GET', '/api/library')).body.books[0].title, 'Shared');
  assert.equal((await b('GET', `/api/library/${id}/file`)).status, 200);
  assert.equal((await fetch(app.base + `/api/library/${id}/file`)).status, 401);
  assert.equal((await b('DELETE', '/api/library/' + id)).status, 403);
  assert.equal((await boss('DELETE', '/api/library/' + id)).status, 200);
  assert.equal(fs.readdirSync(dir).length, 0);
});
