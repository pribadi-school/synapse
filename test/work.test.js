'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./helper');
const { today, addDays, weekStart, targetWeek } = require('../src/dates');
let s; before(async () => { s = await start('work'); }); after(() => s.stop());
const find = (r, id) => r.body.tasks.find(t => t.id === id);

test('personal tasks stay private, even from leadership', async () => {
  const head = (await (await s.as('head'))('GET', '/api/state')).body;
  assert.ok(head.tasks.some(t => t.id === 't1')); assert.ok(!head.tasks.some(t => ['t3', 't4'].includes(t.id)));
  const h = await s.as('head'); assert.equal((await h('POST', '/api/tasks/t3/items', { kind: 'comment', value: 'hi' })).status, 404);
});
test('your own task is private until you mark it as school work', async () => {
  const t = await s.as('teacher'), boss = await s.as('head'), base = { title: 'Marking exams', due: today(), hours: 3 };
  const made = (await t('POST', '/api/tasks', base)).body.tasks.find(x => x.title === base.title);
  const bossSees = async () => (await boss('GET', '/api/state')).body.tasks.some(x => x.id === made.id);
  assert.equal(made.shared, false); assert.equal(await bossSees(), false);
  await t('PUT', '/api/tasks/' + made.id, { ...base, schoolwork: true }); assert.equal(await bossSees(), true);
  await t('PUT', '/api/tasks/' + made.id, base); assert.equal(await bossSees(), true, 'left as it was when not mentioned');
  assert.equal((await boss('PUT', '/api/tasks/' + made.id, { ...base, schoolwork: false })).status, 404, 'only its owner can change it');
  await t('PUT', '/api/tasks/' + made.id, { ...base, schoolwork: false }); assert.equal(await bossSees(), false);
  await t('DELETE', '/api/tasks/' + made.id);
});
test('delegate, acknowledge, submit, return, approve', async () => {
  const boss = await s.as('smp'), t = await s.as('teacher'), base = { title: 'Report', due: today(), hours: 1, priority: 'High' };
  const made = (await boss('POST', '/api/tasks', { ...base, assignee: 'teacher', unit: 'teach', review: true })).body.tasks.find(x => x.title === 'Report');
  assert.equal(made.status, 'assigned');
  assert.ok((await t('GET', '/api/state')).body.notifs.some(n => n.text.includes('Report')));
  const step = (c, x) => c('POST', `/api/tasks/${made.id}/step`, { step: x });
  assert.equal((await step(t, 'finish')).status, 409); assert.equal((await step(boss, 'ack')).status, 409);
  await step(t, 'ack'); assert.equal(find(await t('POST', `/api/tasks/${made.id}/progress`, { value: 30 }), made.id).status, 'in_progress');
  assert.equal(find(await step(t, 'finish'), made.id).status, 'in_review'); assert.equal((await step(t, 'approve')).status, 409);
  assert.equal(find(await step(boss, 'return'), made.id).progress, 80); await step(t, 'finish');
  assert.equal(find(await step(boss, 'approve'), made.id).status, 'completed'); assert.equal((await step(t, 'reopen')).status, 409, 'approved work cannot be reopened by the assignee');
  assert.equal((await t('PUT', '/api/tasks/' + made.id, base)).status, 404); assert.equal((await t('DELETE', '/api/tasks/' + made.id)).status, 404);
  assert.equal((await boss('DELETE', '/api/tasks/' + made.id)).status, 200);
});
test('people can only delegate inside their team', async () => {
  const base = { title: 'X', due: today(), hours: 1 };
  assert.equal((await (await s.as('teacher'))('POST', '/api/tasks', { ...base, assignee: 'andi' })).status, 403);
  assert.equal((await (await s.as('gc'))('POST', '/api/tasks', { ...base, assignee: 'andi' })).status, 403, 'a unit head stays inside the unit');
  assert.equal((await (await s.as('div'))('POST', '/api/tasks', { ...base, assignee: 'teacher' })).status, 200, 'an administrator works like leadership');
  assert.equal((await (await s.as('div'))('POST', '/api/tasks', { ...base, assignee: 'arif' })).status, 200);
});
test('bad input is refused with a clear message', async () => {
  const c = await s.as('teacher');
  for (const b of [{ title: '', due: today(), hours: 1 }, { title: 'a', due: '2026-02-31', hours: 1 }, { title: 'a', due: today(), hours: 'x' }]) { const r = await c('POST', '/api/tasks', b); assert.equal(r.status, 400); assert.ok(r.body.error); }
  assert.equal((await c('POST', '/api/tasks/t3/items', { kind: 'link', value: 'javascript:alert(1)' })).status, 400);
  assert.equal((await c('POST', '/api/events', { title: 'a', date: today(), start: '10:00', end: '09:00' })).status, 400);
});
test('circular reporting is blocked; only leaders and admins change the structure', async () => {
  const c = await s.as('head'); assert.equal((await c('PATCH', '/api/units/lead', { parent: 'fo' })).status, 409); assert.equal((await c('PATCH', '/api/units/ms', { parent: 'hs' })).status, 200);
  await c('PATCH', '/api/units/ms', { parent: 'lead' }); assert.equal((await (await s.as('gc'))('PATCH', '/api/units/ms', { name: 'x' })).status, 403);
  assert.ok((await c('POST', '/api/units/mkt/people', { user: 'fitri', as: 'head' })).body.units.find(u => u.id === 'mkt').heads.includes('fitri'));
  assert.equal((await (await s.as('fitri'))('GET', '/api/state')).body.perms.manage, true);
});
test('habits: quick taps add up, streaks count, medication is encrypted', async () => {
  const c = await s.as('andi'), hs = (await c('GET', '/api/state')).body.habits, water = hs.find(h => h.key === 'water'), med = hs.find(h => h.key === 'med');
  await Promise.all(Array.from({ length: 8 }, () => c('POST', `/api/habits/${water.id}/log`, { add: 1 })));
  await s.pool.query('INSERT INTO habit_logs (habit_id, day, value, met) VALUES (?,?,8,1),(?,?,8,1)', [water.id, addDays(today(), -1), water.id, addDays(today(), -2)]);
  let h = (await c('GET', '/api/state')).body.habits.find(x => x.key === 'water'); assert.equal(h.value, 8); assert.equal(h.streak, 2); assert.equal(h.hist.length, 28); assert.deepEqual(h.hist.slice(-2), [1, 1]);
  assert.equal((await c('POST', `/api/habits/${water.id}/log`, { add: -50 })).body.habits.find(x => x.key === 'water').value, 0);
  await c('PUT', `/api/habits/${med.id}/med`, { name: 'Amlodipine', doses: ['19:00', '07:00'] });
  let m = (await c('POST', `/api/habits/${med.id}/dose`, { dose: 1 })).body.habits.find(x => x.key === 'med'); assert.deepEqual([m.doses, m.taken, m.value], [['07:00', '19:00'], [false, true], 1]);
  m = (await c('PUT', `/api/habits/${med.id}/med`, { name: 'Amlodipine', doses: ['19:00'] })).body.habits.find(x => x.key === 'med'); assert.deepEqual(m.taken, [true]);
  const [raw] = await s.pool.query('SELECT detail FROM habits WHERE id = ?', [med.id]); assert.ok(!raw[0].detail.includes('Amlo'));
  assert.equal((await (await s.as('head'))('POST', `/api/habits/${water.id}/log`, { add: 1 })).status, 404);
});
test('journal is encrypted and owner-only', async () => {
  const c = await s.as('andi'), id = (await c('POST', '/api/notes', { title: 'Secret', body: 'Hati' })).body.notes[0].id;
  const [raw] = await s.pool.query('SELECT content FROM notes'); assert.ok(!JSON.stringify(raw).includes('Hati'));
  const h = await s.as('head'); await h('DELETE', '/api/notes/' + id); assert.equal((await c('GET', '/api/state')).body.notes.length, 1); assert.equal((await h('GET', '/api/state')).body.notes.length, 0);
});
test('weekly targets clamp, keep history and belong to one week', async () => {
  const c = await s.as('andi'); assert.equal((await c('POST', '/api/targets/w2/progress', { add: 5 })).body.progress.now.w2, 5); assert.equal((await c('POST', '/api/targets/w2/progress', { add: 20 })).body.progress.now.w2, 20);
  await s.pool.query("INSERT INTO target_progress VALUES ('andi','w2',?,20)", [addDays(targetWeek(today()), -7)]);
  const p = (await c('POST', '/api/targets/ack', {})).body.progress; assert.equal(p.acked, true); assert.equal(p.past[0].pct, 8); assert.equal(p.past[1].pct, null);
  assert.equal((await c('PATCH', '/api/targets/w2', { target: 1 })).status, 403);
});
test('books: finishing moves the shelf; other people cannot edit', async () => {
  const c = await s.as('teacher'); assert.equal((await c('POST', '/api/books/b2/page', { page: 336 })).body.books.find(b => b.id === 'b2').cat, 'done');
  assert.equal((await (await s.as('head'))('POST', '/api/books/b1/page', { page: 1 })).status, 404);
  assert.equal((await c('PATCH', '/api/books/b1', { link: 'javascript:1' })).status, 400); assert.equal((await c('PATCH', '/api/books/b1', { quote: 'Not yet', notes: '' })).body.books[0].quote, 'Not yet');
});
test('capture saves everything or nothing; preferences are cleaned', async () => {
  const c = await s.as('fitri'), n = (await c('GET', '/api/state')).body.tasks.length;
  assert.equal((await c('POST', '/api/capture', { items: [{ type: 'Task', title: 'ok', date: today() }, { type: 'Event', title: 'bad', date: 'x' }] })).status, 400);
  const r = await c('POST', '/api/capture', { items: [{ type: 'Reminder', title: 'Call', date: today(), time: '' }, { type: 'Event', title: 'Late', date: today(), time: '23:30' }, { type: 'Note', title: 'N', date: today() }] });
  assert.equal(r.body.tasks.length, n + 1); assert.equal(r.body.events[0].end, '23:59'); assert.equal(r.body.notes.length, 1);
  await c('PUT', '/api/prefs', { palette: 'Ocean Breeze', custom: ['red'], junk: 'x', widgets: { water: false, bad: 'no' } });
  const p = (await c('GET', '/api/state')).body.prefs; assert.equal(p.palette, 'Ocean Breeze'); assert.equal(p.custom, null); assert.ok(!('junk' in p)); assert.deepEqual(p.widgets, { water: false });
});

test('weekly targets start fresh on Friday', () => {
  assert.equal(targetWeek('2026-12-24'), '2026-12-18'); // Thursday still belongs to last Friday
  assert.equal(targetWeek('2026-12-25'), '2026-12-25'); // Friday starts a new week
  assert.equal(targetWeek('2026-12-28'), '2026-12-25');
});
