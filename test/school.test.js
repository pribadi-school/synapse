'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./helper');
let s; before(async () => { s = await start('school'); }); after(() => s.stop());
const profile = (local, x = {}) => ({ sub: 'sub-' + local, email: local + '@pribadidepok.sch.id', email_verified: true, hd: 'pribadidepok.sch.id', name: 'Name ' + local, ...x });
async function signIn(local) {
  const c = s.client(), go = await c('GET', '/auth/google'), q = new URL(go.location).searchParams;
  s.google.profile = profile(local); s.google.nonce = q.get('nonce');
  await c('GET', '/auth/google/callback?code=x&state=' + q.get('state'));
  return c;
}
const state = async c => (await c('GET', '/api/state')).body;

test('only management sets timetables; teachers see their own', async () => {
  const boss = await signIn('boss'), ani = await signIn('ani'), budi = await signIn('budiman');
  assert.equal((await state(boss)).perms.manage, false, 'an administrator is not management');
  await s.pool.query("UPDATE users SET role = 'leader' WHERE email = 'boss@pribadidepok.sch.id'");
  const id = (await state(ani)).me.id, block = { user: id, term: 's1', day: 1, first: 2, last: 3, subject: 'Physics', cls: '10A' };
  assert.equal((await ani('POST', '/api/timetable/lessons', block)).status, 403);
  assert.equal((await boss('POST', '/api/timetable/lessons', block)).status, 200);
  assert.equal((await boss('POST', '/api/timetable/lessons', { ...block, first: 3, last: 4 })).status, 409, 'overlap');
  assert.equal((await state(ani)).timetable.lessons.length, 1);
  assert.equal((await state(budi)).timetable.lessons.length, 0, 'a colleague does not see it');
  const dry = await boss('POST', '/api/timetable/import', { dry: true, rows: [{ line: 2, email: 'ani@pribadidepok.sch.id', term: 1, day: 2, first: 0, last: 1, subject: 'Math' }, { line: 3, name: 'Nobody', term: 1, day: 2, first: 0, last: 1, subject: 'Math' }] });
  assert.equal(dry.body.summary.errorCount, 1);
  assert.equal((await boss('POST', '/api/timetable/import', { rows: [{ line: 2, email: 'ani@pribadidepok.sch.id', term: 1, day: 2, first: 0, last: 1, subject: 'Math' }] })).status, 200);
  assert.deepEqual((await state(ani)).timetable.lessons.map(l => l.subject), ['Math'], 'an import replaces the semester');
});
test('expenses are sealed and only their owner reads or removes them', async () => {
  const ani = await signIn('ani'), boss = await signIn('boss');
  const r = await ani('POST', '/api/money/entries', { type: 'expense', amount: 25000, fund: 'personal', cat: 'Transport', note: 'secretnote', date: '2026-12-23' });
  assert.equal(r.status, 200); const id = r.body.money.tx[0].id;
  assert.equal((await state(boss)).money.tx.length, 0);
  await boss('DELETE', '/api/money/entries/' + id);
  assert.equal((await state(ani)).money.tx.length, 1);
  const [[row]] = await s.pool.query('SELECT data FROM money_entries');
  assert.ok(!row.data.includes('secretnote'));
  assert.equal((await ani('PUT', '/api/money/budget', { cat: 'Transport', amount: 100000 })).body.money.budgets.Transport, 100000);
});
test('profile photo must be a small JPEG', async () => {
  const ani = await signIn('ani');
  assert.equal((await ani('POST', '/api/photo', { data: 'data:image/svg+xml;base64,AAAA' })).status, 400);
  const ok = await ani('POST', '/api/photo', { data: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' });
  assert.ok(ok.body.me.photo > 0);
  assert.equal((await ani('GET', '/api/photo/' + ok.body.me.id)).status, 200);
});
test('an event can be moved by its owner only', async () => {
  const ani = await signIn('ani'), boss = await signIn('boss');
  const e = (await ani('POST', '/api/events', { title: 'Plan', date: '2026-12-23', start: '09:00', end: '10:00' })).body.events[0];
  assert.equal((await boss('PATCH', '/api/events/' + e.id, { date: '2026-12-24', start: '09:00', end: '10:00' })).status, 404);
  const moved = (await ani('PATCH', '/api/events/' + e.id, { date: '2026-12-24', start: '11:00', end: '12:00' })).body.events[0];
  assert.deepEqual([moved.date, moved.start.slice(0, 5)], ['2026-12-24', '11:00']);
});
test('reading preferences are kept and checked', async () => {
  const ani = await signIn('ani');
  assert.equal((await ani('PUT', '/api/prefs', { reader: { size: 24, tone: 'custom', bg: '#102030', turn: 'scroll', font: 'georgia', justify: true } })).status, 200);
  const { reader } = (await state(ani)).prefs;
  assert.deepEqual([reader.turn, reader.font, reader.bg, reader.justify, reader.line], ['scroll', 'georgia', '#102030', true, 'normal']);
  assert.equal((await ani('PUT', '/api/prefs', { reader: { turn: 'spin' } })).status, 400);
});
test('an administrator who is a teacher does not get the Management section', async () => {
  const ani = await signIn('ani');
  assert.equal((await state(ani)).perms.manage, false);
  await s.pool.query("UPDATE users SET is_admin = 1, role = 'teacher' WHERE email = 'ani@pribadidepok.sch.id'");
  const after = await state(ani);
  assert.deepEqual([after.perms.manage, after.perms.leader, after.perms.configure, after.me.role, after.me.admin], [false, false, false, 'teacher', true]);
  assert.equal((await ani('GET', '/api/admin')).status, 200, 'the administrator pages stay');
});
test('an announcement reaches only the chosen school level', async () => {
  const boss = await signIn('boss'), sd = await signIn('sdteach'), smp = await signIn('smpteach');
  const ids = { sd: (await state(sd)).me.id, smp: (await state(smp)).me.id };
  assert.equal((await boss('PATCH', '/api/admin/people/' + ids.sd, { level: 'sd' })).status, 200);
  await boss('PATCH', '/api/admin/people/' + ids.smp, { level: 'smpsma' });
  assert.equal((await sd('POST', '/api/announcements', { text: 'x', level: 'all' })).status, 403);
  const r = await boss('POST', '/api/announcements', { text: 'Upacara besok', level: 'sd' });
  const mine = (await state(boss)).me.id;
  const everyLevel = (await boss('GET', '/api/admin')).body.admin.people.filter(p => p.level === '' && p.status === 'active' && p.id !== mine).length;
  assert.equal(r.body.sent, 1 + everyLevel);
  assert.ok((await state(sd)).notifs.some(n => n.text.includes('Upacara besok')));
  assert.ok(!(await state(smp)).notifs.some(n => n.text.includes('Upacara besok')));
});
