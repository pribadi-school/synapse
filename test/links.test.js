'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./helper');
const http = require('node:http');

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

test('on the school address a link takes no name the website uses, and cannot loop', async () => {
  const site = http.createServer((q, s) => { s.writeHead(q.url === '/admission' ? 200 : 404); s.end(); });
  await new Promise(r => site.listen(0, '127.0.0.1', r));
  app.config.shortBase = `http://127.0.0.1:${site.address().port}/`;
  try {
    const teacher = await app.as('teacher'), make = body => teacher('POST', '/api/links', body);
    assert.equal((await make({ target: 'https://example.com', slug: 'admission' })).status, 409);
    const ok = await make({ target: 'https://example.com', slug: 'open-day' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.links.base, app.config.shortBase);
    assert.equal((await make({ target: app.config.shortBase + 'open-day', slug: 'again' })).status, 400);
    assert.equal((await make({ target: app.config.shortBase + 'loop-me', slug: 'loop-me' })).status, 400);
    assert.equal((await make({ target: app.config.shortBase + 'admission/info', slug: 'info' })).status, 200);
  } finally { app.config.shortBase = ''; site.close(); }
});

test('only the school CMS can read the whole list', async () => {
  const admin = await app.as('div'), teacher = await app.as('teacher');
  await teacher('POST', '/api/links', { target: 'https://example.com/feed', slug: 'in-the-feed' });
  const secretFor = async (id, redirect_uri) => {
    const made = await admin('POST', `/api/admin/apps/${id}/key`, { redirect_uri });
    assert.equal(made.status, 200);
    return made.body.key;
  };
  const read = k => fetch(app.base + '/feeds/short-links', { headers: k ? { authorization: 'Basic ' + Buffer.from(`${k.client_id}:${k.client_secret}`).toString('base64') } : {} });
  const cms = await secretFor('ease', 'https://school.example.test/admin1995/synapse/callback');
  const other = await secretFor('nexus', 'https://other.example.test/callback');
  assert.equal((await read()).status, 401);
  assert.equal((await read(other)).status, 401);
  assert.equal((await read({ client_id: cms.client_id, client_secret: 'wrong' })).status, 401);
  const list = (await (await read(cms)).json()).data, mine = list.find(l => l.slug === 'in-the-feed');
  assert.equal(mine.target, 'https://example.com/feed');
  assert.ok(mine.owner);
  assert.equal(mine.user_id, undefined);
  const off = (k, id) => fetch(`${app.base}/feeds/short-links/${id}/off`, { method: 'POST', headers: { authorization: 'Basic ' + Buffer.from(`${k.client_id}:${k.client_secret}`).toString('base64') } });
  assert.equal((await off(other, mine.id)).status, 401);
  assert.equal((await app.client()('GET', '/s/in-the-feed')).status, 302);
  assert.equal((await off(cms, mine.id)).status, 200);
  assert.equal((await off(cms, 'no-such-link')).status, 200);
  assert.equal((await app.client()('GET', '/s/in-the-feed')).status, 404);
  assert.equal((await teacher('GET', '/api/links')).body.links.list.find(l => l.slug === 'in-the-feed').enabled, false);
});
