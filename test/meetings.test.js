'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./helper');

let s;
test.before(async () => { s = await start('meetings'); });
test.after(async () => { await s.stop(); });

const day = '2027-02-01';

test('management rooms and their minutes are closed to everyone else', async () => {
  const lead = await s.as('head'), teacher = await s.as('teacher');
  assert.equal((await lead('GET', '/api/meet')).body.meet.rooms.filter(r => r.mgmt).length, 3);
  assert.equal((await teacher('GET', '/api/meet')).body.meet.rooms.length, 0);
  const made = await lead('POST', '/api/meet/items', { room: 'r-aca', day, title: 'Secret plan' });
  assert.equal(made.status, 200);
  const id = encodeURIComponent(made.body.id);
  assert.ok(!(await teacher('GET', '/api/meet')).text.includes('Secret plan'));
  assert.equal((await teacher('PATCH', `/api/meet/items/${id}`, { title: 'x' })).status, 404);
  assert.equal((await teacher('POST', '/api/meet/items', { room: 'r-aca', day, title: 'x' })).status, 404);
  assert.equal((await teacher('PUT', '/api/meet/rooms/new', { name: 'Mine', day: 1, start: '10:00', end: '11:00' })).status, 403);
});

test('submit sends one task to each person, updates it, and reviewed minutes are locked', async () => {
  const lead = await s.as('head'), andi = await s.as('andi'), other = await s.as('arif');
  const room = (await lead('PUT', '/api/meet/rooms/new', { name: 'Science team', day: 4, start: '13:00', end: '14:00', members: ['andi', 'teacher'] })).body.id;
  const item = (await andi('POST', '/api/meet/items', { room, day, title: 'Lab', act: 'Order glassware', pics: ['andi', 'teacher', 'arif'] })).body.id, path = `/api/meet/items/${encodeURIComponent(item)}`;
  assert.equal((await other('PATCH', path, { title: 'x' })).status, 404, 'not a member');
  const sent = await lead('POST', `/api/meet/session/${room}/${day}/submit`, {});
  assert.equal(sent.body.sent, 2, 'someone outside the room gets nothing');
  const mine = async () => (await andi('GET', '/api/state')).body.tasks.filter(t => t.title === 'Order glassware' && t.assignee === 'andi');
  assert.equal((await mine()).length, 1);
  await andi('PATCH', path, { due: '2027-02-20' });
  assert.equal((await lead('POST', `/api/meet/session/${room}/${day}/submit`, {})).body.sent, 0);
  assert.equal((await mine())[0].due, '2027-02-20');
  assert.equal((await andi('POST', `/api/meet/session/${room}/${day}/status`, { status: 'reviewed' })).status, 403);
  await lead('POST', `/api/meet/session/${room}/${day}/status`, { status: 'reviewed' });
  assert.equal((await andi('PATCH', path, { title: 'Changed' })).status, 409);
  assert.equal((await andi('PATCH', path, { done: true })).status, 200);
  assert.equal((await mine())[0].status, 'completed');
});

test('pictures are only for the room, and two people keep their own fields', async () => {
  const lead = await s.as('head'), andi = await s.as('andi'), other = await s.as('arif');
  const room = (await lead('PUT', '/api/meet/rooms/new', { name: 'Library', day: 5, start: '09:00', end: '10:00', members: ['andi'] })).body.id;
  const item = (await andi('POST', '/api/meet/items', { room, day, title: 'Shelves' })).body.id, path = `/api/meet/items/${encodeURIComponent(item)}`;
  await andi('PATCH', path, { desc: 'from andi' });
  await lead('PATCH', path, { dec: 'from lead' });
  const doc = (await andi('GET', '/api/meet')).body.meet.docs.find(d => d.id === item);
  assert.deepEqual([doc.desc, doc.dec], ['from andi', 'from lead']);
  const jpg = { headers: { 'Content-Type': 'application/octet-stream', 'X-Synapse': '1', cookie: andi.cookie } };
  if (andi.cookie) await fetch(`${s.base}${path}/images`, { method: 'POST', ...jpg, body: Buffer.from([0xff, 0xd8, 0xff, 0xd9]) });
  await s.pool.query('INSERT INTO meet_images (id, room, item, data) VALUES (?,?,?,?)', ['img1', room, item, Buffer.from([0xff, 0xd8])]);
  assert.equal((await andi('GET', '/api/meet/images/img1')).status, 200);
  assert.equal((await other('GET', '/api/meet/images/img1')).status, 404);
});

test('a project shows the team its shared work, and only its leader gives tasks to others', async () => {
  const lead = await s.as('head'), andi = await s.as('andi'), teacher = await s.as('teacher'), other = await s.as('arif');
  let r = await lead('POST', '/api/projects', { name: 'Open day', goal: 'Welcome families', lead: 'andi', members: ['teacher'], start: '2027-01-10', due: '2027-03-01' });
  assert.equal(r.status, 200);
  const p = r.body.projects.find(x => x.name === 'Open day');
  assert.deepEqual([p.lead, p.goal, p.status], ['andi', 'Welcome families', 'track']);
  assert.equal((await teacher('POST', `/api/projects/${p.id}/tasks`, { title: 'x', due: '2027-02-01', assignees: ['andi'] })).status, 403);
  assert.equal((await other('POST', `/api/projects/${p.id}/tasks`, { title: 'x', due: '2027-02-01', assignees: ['andi'] })).status, 403);
  assert.equal((await andi('POST', `/api/projects/${p.id}/tasks`, { title: 'Posters', due: '2027-02-01', assignees: ['teacher'] })).status, 200);
  const seen = (await andi('GET', '/api/state')).body.projects.find(x => x.id === p.id);
  assert.deepEqual(seen.tasks.map(t => t.title), ['Posters']);
  assert.equal((await teacher('PATCH', `/api/projects/${p.id}`, { status: 'risk' })).status, 403);
  assert.equal((await andi('PATCH', `/api/projects/${p.id}`, { status: 'risk' })).body.projects.find(x => x.id === p.id).goal, 'Welcome families');
});
