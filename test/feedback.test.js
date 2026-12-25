'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./helper');

let app;
test.before(async () => { app = await start('feedback'); });
test.after(async () => { await app.stop(); });

test('everyone rates once, can change it, and only administrators see the others', async () => {
  const boss = await app.as('div'), teacher = await app.as('teacher'), staff = await app.as('staff');
  assert.equal((await teacher('PUT', '/api/feedback/rating', { stars: 6 })).status, 400);
  await teacher('PUT', '/api/feedback/rating', { stars: 3 });
  assert.equal((await teacher('PUT', '/api/feedback/rating', { stars: 5 })).body.feedback.stars, 5);
  await staff('PUT', '/api/feedback/rating', { stars: 4 });
  const sent = await teacher('POST', '/api/feedback', { kind: 'feature', text: 'A lesson plan page, please' });
  assert.equal(sent.status, 200);
  assert.equal((await teacher('POST', '/api/feedback', { text: '  ' })).status, 400);
  const told = async c => (await c('GET', '/api/state')).body.notifs.filter(n => n.link === 'feedback');
  assert.equal((await told(boss)).length, 1);
  assert.match((await told(boss))[0].text, /New feature/);
  assert.equal((await told(staff)).length + (await told(teacher)).length, 0);
  assert.equal((await staff('GET', '/api/feedback')).body.feedback.entries.length, 0);
  assert.equal((await teacher('GET', '/api/feedback')).body.feedback.rating, null);
  const all = (await boss('GET', '/api/feedback')).body.feedback;
  assert.deepEqual(all.rating, { count: 2, average: 4.5 });
  assert.equal(all.entries.length, 1);
  assert.ok(all.entries[0].name);

  await staff('POST', '/api/feedback', { kind: 'problem', text: 'Quietly', anonymous: true });
  const quiet = (await boss('GET', '/api/feedback')).body.feedback.entries.find(e => e.text === 'Quietly');
  assert.equal(quiet.name, 'Anonymous');
  assert.equal(quiet.user_id, undefined);
  assert.ok((await told(boss)).some(n => n.text === 'New Feedback & Suggestions from Anonymous: Problem.'));
  assert.equal((await staff('GET', '/api/feedback')).body.feedback.entries.length, 1);

  const upload = c => fetch(`${app.base}/api/feedback/${sent.body.id}/file?name=${encodeURIComponent('idea "1".html')}`, { method: 'POST', headers: { 'X-Synapse': '1', 'Content-Type': 'application/octet-stream', cookie: Object.entries(c.jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: '<script>1</script>' });
  assert.equal((await upload(staff)).status, 404);
  assert.equal((await upload(teacher)).status, 200);
  assert.equal((await upload(teacher)).status, 404);
  assert.equal((await staff('GET', `/api/feedback/${sent.body.id}/file`)).status, 404);
  const got = await boss('GET', `/api/feedback/${sent.body.id}/file`);
  assert.equal(got.text, '<script>1</script>');
  assert.match(got.headers.get('content-disposition'), /^attachment/);
});
