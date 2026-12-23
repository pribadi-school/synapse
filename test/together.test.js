'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./helper');

let s;
test.before(async () => { s = await start('together'); });
test.after(async () => { await s.stop(); });

const due = '2027-01-15';
const find = (r, title) => r.body.tasks.filter(t => t.title === title);

test('management gives one task to several people, as copies or as one shared task', async () => {
  const head = await s.as('head'), teacher = await s.as('teacher');
  const team = (await head('GET', '/api/state')).body.perms.team.filter(id => id !== 'head').slice(0, 2);
  assert.equal(team.length, 2);

  let r = await head('POST', '/api/tasks', { title: 'Each their own', due, hours: 1, assignees: team, review: true });
  assert.equal(r.status, 200);
  assert.deepEqual(find(r, 'Each their own').map(t => t.assignee).sort(), [...team].sort());

  r = await head('POST', '/api/tasks', { title: 'One for both', due, hours: 1, assignees: team, together: true });
  const [one, ...more] = find(r, 'One for both');
  assert.equal(more.length, 0);
  assert.deepEqual([one.assignee, one.collab], [team[0], [team[1]]]);

  r = await teacher('POST', '/api/tasks', { title: 'Not my team', due, hours: 1, assignees: ['head'] });
  assert.equal(r.status, 403);
});

test('a collaborator sees the task and works on it; others do not', async () => {
  const andi = await s.as('andi'), mate = await s.as('staff'), other = await s.as('arif');
  let r = await andi('POST', '/api/tasks', { title: 'Lab report', due, hours: 1, collaborators: ['staff'] });
  const [task] = find(r, 'Lab report');
  assert.deepEqual(task.collab, ['staff']);

  r = await mate('GET', '/api/state');
  assert.equal(find(r, 'Lab report').length, 1);
  assert.ok(r.body.users.some(u => u.id === 'andi'));
  assert.ok(r.body.notifs.some(n => n.text.includes('added you to work on')));
  assert.equal(find(await other('GET', '/api/state'), 'Lab report').length, 0);
  assert.equal((await other('POST', `/api/tasks/${task.id}/items`, { kind: 'comment', value: 'hi' })).status, 404);

  assert.equal((await mate('POST', `/api/tasks/${task.id}/progress`, { value: 50 })).status, 200);
  assert.equal((await mate('PUT', `/api/tasks/${task.id}/collaborators`, { users: [] })).status, 404);
  assert.equal((await mate('DELETE', `/api/tasks/${task.id}`)).status, 404);

  r = await andi('PUT', `/api/tasks/${task.id}/collaborators`, { users: [] });
  assert.deepEqual(find(r, 'Lab report')[0].collab, []);
  assert.equal(find(await mate('GET', '/api/state'), 'Lab report').length, 0);
});

test('a project holds several people, and only managers make one', async () => {
  const head = await s.as('head'), andi = await s.as('andi');
  const people = (await head('GET', '/api/people')).body.people;
  assert.ok(people.length && !('email' in people[0]));
  const member = (await head('GET', '/api/state')).body.perms.team.find(id => id !== 'head');

  assert.equal((await andi('POST', '/api/projects', { name: 'Nope' })).status, 403);
  let r = await head('POST', '/api/projects', { name: 'Science fair', members: [member] });
  const p = r.body.projects.find(x => x.name === 'Science fair');
  assert.deepEqual(p.members, [member]);

  r = await (await s.as(member))('GET', '/api/state');
  assert.ok(r.body.projects.some(x => x.id === p.id));
  assert.ok(r.body.notifs.some(n => n.text.includes('Science fair')));

  r = await head('PATCH', `/api/projects/${p.id}`, { name: 'Science week', members: [] });
  assert.deepEqual(r.body.projects.find(x => x.id === p.id).members, []);
});

test('several medicines, each with its own dose and times', async () => {
  const c = await s.as('gc'), med = (await c('GET', '/api/state')).body.habits.find(h => h.key === 'med');
  const meds = [{ name: 'Vitamin C', dose: '1 tablet', times: ['07:00'] }, { name: 'Amoxicillin', dose: '500 mg', times: ['19:00', '07:00'] }];
  let r = await c('PUT', `/api/habits/${med.id}/med`, { meds });
  assert.equal(r.status, 200);
  let m = r.body.habits.find(x => x.key === 'med');
  assert.deepEqual([m.target, m.doses, m.meds[1].dose], [3, ['07:00', '07:00', '19:00'], '500 mg']);

  m = (await c('POST', `/api/habits/${med.id}/dose`, { dose: 1 })).body.habits.find(x => x.key === 'med');
  assert.deepEqual(m.taken, [false, true, false]);
  // removing the first medicine keeps the other one's tick
  m = (await c('PUT', `/api/habits/${med.id}/med`, { meds: [meds[1]] })).body.habits.find(x => x.key === 'med');
  assert.deepEqual(m.taken, [true, false]);
  assert.equal((await c('PUT', `/api/habits/${med.id}/med`, { meds: [{ name: 'X', times: [] }] })).status, 400);
});
