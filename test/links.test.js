'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./helper');

let app;
test.before(async () => { app = await start('links'); });
test.after(async () => { await app.stop(); });

test('staff make their own short links, anyone can open them, and only the owner or an admin changes them', async () => {
  const teacher = await app.as('teacher'), other = await app.as('staff'), boss = await app.as('div'), visitor = app.client();
  const make = (c, body) => c('POST', '/api/links', body);
  const made = await make(teacher, { target: 'https://docs.google.com/forms/d/abc?x=1', slug: 'Math Quiz', title: 'Grade 8' });
  assert.equal(made.status, 200);
  assert.equal(made.body.slug, 'math-quiz');
  assert.match(made.body.links.base, /\/s\/$/);
  const id = made.body.links.list[0].id;

  const opened = await visitor('GET', '/s/MATH-QUIZ');
  assert.equal(opened.status, 302);
  assert.equal(opened.location, 'https://docs.google.com/forms/d/abc?x=1');
  assert.equal((await teacher('GET', '/api/links')).body.links.list[0].hits, 1);
  assert.equal((await visitor('GET', '/s/nothing-here')).status, 404);
  assert.equal((await visitor('GET', '/api/links')).status, 401);

  assert.equal((await make(other, { target: 'https://example.com', slug: 'math-quiz' })).status, 409);
  for (const target of ['javascript:alert(1)', '/relative', 'https://user:pw@example.com', app.base + '/s/math-quiz', '']) assert.equal((await make(teacher, { target })).status, 400, target);
  for (const slug of ['a', '../etc', 'semi;colon']) assert.equal((await make(teacher, { target: 'https://example.com', slug })).status, 400, slug);
  assert.match((await make(teacher, { target: 'https://example.com' })).body.slug, /^[a-z2-9]{5}$/);

  assert.equal((await other('GET', '/api/links')).body.links.list.length, 0);
  assert.equal((await other('PATCH', '/api/links/' + id, { enabled: false })).status, 404);
  assert.equal((await other('DELETE', '/api/links/' + id)).status, 404);
  const seen = (await boss('GET', '/api/links')).body.links.list.find(l => l.id === id);
  assert.equal(seen.mine, false);
  assert.ok(seen.owner);
  assert.equal((await boss('PATCH', '/api/links/' + id, { enabled: false })).status, 200);
  assert.equal((await visitor('GET', '/s/math-quiz')).status, 404);

  await teacher('PATCH', '/api/links/' + id, { enabled: true, target: 'https://example.com/new' });
  assert.equal((await visitor('GET', '/s/math-quiz')).location, 'https://example.com/new');
  assert.equal((await teacher('DELETE', '/api/links/' + id)).status, 200);
  assert.equal((await visitor('GET', '/s/math-quiz')).status, 404);
});
