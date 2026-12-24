'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { start } = require('./helper');

let s;
const sent = [];
test.before(async () => {
  s = await start('push');
  s.config.pushFetch = async (url, o) => { sent.push({ url, ...o }); return { status: url.endsWith('/gone') ? 410 : 201 }; };
});
test.after(async () => { await s.stop(); });

// The phone's side: keys like a browser makes them, and reading what arrives.
function phone(name) {
  const e = crypto.createECDH('prime256v1'), pub = e.generateKeys(), auth = crypto.randomBytes(16);
  const sub = { endpoint: 'https://web.push.apple.com/' + name, keys: { p256dh: pub.toString('base64url'), auth: auth.toString('base64url') } };
  const read = body => {
    const salt = body.subarray(0, 16), theirs = body.subarray(21, 86), h = (k, s2, i, n) => Buffer.from(crypto.hkdfSync('sha256', k, s2, i, n));
    const ikm = h(e.computeSecret(theirs), auth, Buffer.concat([Buffer.from('WebPush: info\0'), pub, theirs]), 32);
    const d = crypto.createDecipheriv('aes-128-gcm', h(ikm, salt, 'Content-Encoding: aes128gcm\0', 16), h(ikm, salt, 'Content-Encoding: nonce\0', 12));
    d.setAuthTag(body.subarray(body.length - 16));
    const out = Buffer.concat([d.update(body.subarray(86, body.length - 16)), d.final()]);
    return JSON.parse(out.subarray(0, -1));
  };
  return { sub, read };
}
const wait = async n => { for (let i = 0; i < 50 && sent.length < n; i++) await new Promise(r => setTimeout(r, 50)); };

test('a new task and a comment reach the person’s phone, readable only there', async () => {
  const andi = await s.as('andi'), mate = await s.as('staff'), p = phone('andi-1');
  assert.equal((await andi('POST', '/api/push/subscribe', p.sub)).status, 200);
  const r = await mate('POST', '/api/tasks', { title: 'Lab report', due: '2027-01-15', hours: 1, collaborators: ['andi'] });
  await wait(1);
  assert.equal(sent.length, 1);
  assert.match(sent[0].headers.Authorization, /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]{80,}$/);
  const m = p.read(sent[0].body);
  assert.equal(m.title, 'Added to a task');
  assert.match(m.body, /added you to work on “Lab report”/);
  assert.match(m.url, /^\/\?task=/);
  const id = r.body.tasks.find(t => t.title === 'Lab report').id;
  await mate('POST', `/api/tasks/${id}/items`, { kind: 'comment', value: 'Please check' });
  await wait(2);
  assert.equal(p.read(sent[1].body).title, 'New comment');
  assert.match(p.read(sent[1].body).body, /commented on/);
});

test('medication and meeting reminders go out once, at their time', async () => {
  const c = await s.as('gc'), p = phone('gc-1'), push = require('../src/push').createPush(s.config, s.pool);
  await c('POST', '/api/push/subscribe', p.sub);
  const med = (await c('GET', '/api/state')).body.habits.find(h => h.key === 'med');
  await c('PUT', `/api/habits/${med.id}/med`, { meds: [{ name: 'Amoxicillin', dose: '500 mg', times: ['20:00'] }] });
  const { today } = require('../src/dates');
  await c('POST', '/api/events', { title: 'Teachers’ meeting', date: today(), start: '08:00', end: '09:00' });
  sent.length = 0;
  const at = t => new Date(`${today()}T${t}:00+07:00`);
  await push.tick(at('19:59'));
  assert.equal(sent.length, 0);
  await push.tick(at('20:01'));
  await push.tick(at('20:02'));
  assert.equal(sent.length, 1);
  assert.equal(p.read(sent[0].body).body, 'Amoxicillin 500 mg at 20:00');
  // the same alert stays in the Inbox, readable to its owner and sealed in the database
  const kept = (await c('GET', '/api/state')).body.notifs;
  assert.deepEqual(kept.map(n => [n.text, n.link]), [['Medication: Amoxicillin 500 mg at 20:00', 'habits']]);
  const [[raw]] = await s.pool.query("SELECT body FROM notifs WHERE link = 'habits'");
  assert.doesNotMatch(raw.body, /Amoxicillin/);
  await push.tick(at('07:52'));
  assert.equal(p.read(sent[1].body).title, 'Meeting soon');
  assert.equal(p.read(sent[1].body).body, 'Teachers’ meeting at 08:00');
});

test('only real push services are accepted, and dead devices are forgotten', async () => {
  const c = await s.as('arif'), p = phone('gone');
  assert.equal((await c('POST', '/api/push/subscribe', { ...p.sub, endpoint: 'https://internal.example/x' })).status, 400);
  await c('POST', '/api/push/subscribe', p.sub);
  assert.equal((await c('POST', '/api/push/test')).body.sent, 0);
  const [left] = await s.pool.query("SELECT * FROM push_subs WHERE user_id = 'arif'");
  assert.equal(left.length, 0);
});

test('each kind of notification gets its own first line', () => {
  const { titleFor } = require('../src/push');
  assert.equal(titleFor('Ratna delegated “Prepare exam room” to you.'), 'New task');
  assert.equal(titleFor('Ratna commented on “Why it is now completed.”.'), 'New comment');
  assert.equal(titleFor('Ratna: “Prepare exam room” is now completed.'), 'Task completed');
  assert.equal(titleFor('Announcement for everyone from Ratna: she added you to the project “X”.'), 'Announcement');
});
