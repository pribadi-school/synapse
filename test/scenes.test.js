'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { generateKeyPairSync } = require('node:crypto');
const { start } = require('./helper');

let app, fake;
// A stand-in for Google. Org units inherit URL rules from their parent, as at Google. No real Chromebook is involved.
const UNITS = [
  { id: 'root', path: '/Students' }, { id: 'y12', path: '/Students/2024/SMA', parent: 'root' },
  { id: 'c12a', path: '/Students/2024/SMA/12A', parent: 'y12' }, { id: 'c7a', path: '/Students/2026/SMP/7A', parent: 'root' },
  { id: 'c7b', path: '/Students/2026/SMP/7B', parent: 'root' }, { id: 'linux', path: '/Students/Linux Access', parent: 'root' },
];
const SCHOOL = { urlAllowlist: ['google.com', 'edu', 'youtube.com', 'music.youtube.com', 'https://www.youtube.com/learning', 'khanacademy.org'], urlBlocklist: ['*', 'https://sites.google.com/view/games'] };
const FULL = { urlAllowlist: [], urlBlocklist: Array.from({ length: 1000 }, (_, i) => `bad${i}.com`) };
const google = { own: {}, writes: [], inherits: [], down: false };
const reset = () => { google.own = { root: SCHOOL, y12: FULL }; google.writes = []; google.inherits = []; google.down = false; };
const effective = id => { for (let u = UNITS.find(x => x.id === id); u; u = UNITS.find(x => x.id === u.parent)) if (google.own[u.id]) return { from: u.id, value: google.own[u.id] }; return { value: {} }; };

test.before(async () => {
  reset();
  fake = http.createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    const url = new URL(req.url, 'http://x'), path = url.pathname;
    const json = (o, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (path === '/token') return json({ access_token: 'svc', expires_in: 3600 });
    if (req.headers.authorization !== 'Bearer svc') return json({}, 401);
    if (path === '/admin/directory/v1/customer/C01/orgunits/Students') return json({ orgUnitId: 'id:root' });
    if (path === '/admin/directory/v1/customer/C01/orgunits') return json({ organizationUnits: UNITS.slice(1).map(u => ({ name: u.path.split('/').pop(), orgUnitPath: u.path, orgUnitId: 'id:' + u.id, parentOrgUnitId: 'id:' + u.parent })) });
    if (path === '/v1/customers/C01/policies:resolve') {
      const id = JSON.parse(body).policyTargetKey.targetResource.split('/')[1], e = effective(id);
      if (id === 'root' && !google.own.root) return json({ resolvedPolicies: [] });
      return json({ resolvedPolicies: e.from ? [{ sourceKey: { targetResource: 'orgunits/' + e.from }, value: { value: e.value } }] : [] });
    }
    if (google.down) return json({ error: { status: 'PERMISSION_DENIED' } }, 403);
    if (path === '/v1/customers/C01/policies/orgunits:batchModify') {
      const q = JSON.parse(body).requests[0], id = q.policyTargetKey.targetResource.split('/')[1];
      google.writes.push({ id, ...q }); google.own[id] = q.policyValue.value; return json({});
    }
    if (path === '/v1/customers/C01/policies/orgunits:batchInherit') {
      const q = JSON.parse(body).requests[0], id = q.policyTargetKey.targetResource.split('/')[1];
      google.inherits.push(id); delete google.own[id]; return json({});
    }
    json({}, 404);
  });
  await new Promise(r => fake.listen(0, '127.0.0.1', r));
  app = await start('scenes');
});
test.after(async () => { fake.close(); await app.stop(); });

async function connect() {
  const base = 'http://127.0.0.1:' + fake.address().port;
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  app.config.policy = { customerId: 'C01', key: { client_email: 'robot@example.iam.gserviceaccount.com', private_key: privateKey }, api: base, directory: base, token: base + '/token' };
  const boss = await app.as('div');
  assert.equal((await boss('POST', '/api/whitelist/connect', { orgUnit: '/Students' })).status, 200);
}
const view = async c => (await c('GET', '/api/scenes')).body.scenes;
const running = async c => Object.fromEntries((await view(c)).classes.filter(x => x.running).map(x => [x.name, x.running.scene]));
const running_rows = async () => (await app.pool.query('SELECT org_unit_id FROM class_scenes ORDER BY org_unit_id'))[0].map(x => x.org_unit_id);
const start_ = (c, classes, scene = 'ease', minutes = 80) => c('POST', '/api/scenes/start', { classes, scene, minutes });

test('teachers see the class units once Google is connected; staff see nothing', async () => {
  const teacher = await app.as('teacher'), staff = await app.as('staff');
  assert.equal((await view(teacher)).ready, false);
  assert.equal((await staff('GET', '/api/scenes')).status, 403);
  await connect();
  const v = await view(teacher);
  assert.deepEqual(v.classes.map(c => c.name), ['7A', '7B', '12A']); // by grade; "Linux Access" is not a class
  const ease = v.list.find(s => s.id === 'ease');
  assert.deepEqual([ease.mode, ease.sites, ease.school, ease.canEdit], ['allow', ['latihan.id', 'pribadidepok.edunav.net'], true, false]);
});

test('EASE opens only its two sites, and ending it returns the class to the school rules', async () => {
  const teacher = await app.as('teacher');
  const r = await start_(teacher, ['c7a']);
  assert.deepEqual([r.status, r.body.done, r.body.failed], [200, ['7A'], []]);
  const w = google.writes.at(-1);
  assert.deepEqual([w.id, w.updateMask, w.policyValue.policySchema], ['c7a', 'urlAllowlist,urlBlocklist', 'chrome.users.UrlBlocking']);
  assert.deepEqual(w.policyValue.value, { urlAllowlist: ['latihan.id', 'pribadidepok.edunav.net'], urlBlocklist: ['*'] });
  const c = r.body.scenes.classes.find(x => x.id === 'c7a');
  assert.equal(c.running.scene, 'EASE');
  assert.ok(c.running.by);
  assert.ok(Math.abs(c.running.until - Date.now() - 80 * 60000) < 5000);

  const off = await teacher('POST', '/api/scenes/stop', { classes: ['c7a'] });
  assert.deepEqual([off.status, google.inherits, google.own.c7a], [200, ['c7a'], undefined]);
  assert.deepEqual(await running(teacher), {});
});

test('a block scene is the normal list minus those sites, built from the parent even while another scene runs', async () => {
  reset();
  const teacher = await app.as('teacher');
  const made = await teacher('POST', '/api/scenes/save', { name: 'No video', mode: 'block', sites: 'https://www.YouTube.com/watch\nexample.com' });
  assert.equal(made.status, 200);
  const id = made.body.scenes.list.find(s => s.name === 'No video').id;
  await start_(teacher, ['c7a']);
  await start_(teacher, ['c7a'], id);
  const v = google.writes.at(-1).policyValue.value;
  assert.deepEqual(v.urlAllowlist, ['google.com', 'edu', 'khanacademy.org']);
  assert.deepEqual(v.urlBlocklist, ['*', 'https://sites.google.com/view/games', 'youtube.com', 'example.com']);
  assert.deepEqual(await running(teacher), { '7A': 'No video' });
  await teacher('POST', '/api/scenes/stop', { classes: ['c7a'] });
});

test('an allow-only scene keeps the school’s specific blocks inside the sites it opens', async () => {
  reset();
  const teacher = await app.as('teacher');
  const made = await teacher('POST', '/api/scenes/save', { name: 'Research', mode: 'allow', sites: 'google.com' });
  await start_(teacher, ['c7b'], made.body.scenes.list.find(s => s.name === 'Research').id);
  assert.deepEqual(google.own.c7b, { urlAllowlist: ['google.com'], urlBlocklist: ['*', 'https://sites.google.com/view/games'] });
  await teacher('POST', '/api/scenes/stop', { classes: ['c7b'] });
});

test('a class whose block list is already full takes allow-only scenes, not block scenes', async () => {
  reset();
  const teacher = await app.as('teacher');
  const id = (await view(teacher)).list.find(s => s.name === 'No video').id;
  const r = await start_(teacher, ['c12a', 'c7a'], id);
  assert.deepEqual(r.body.done, ['7A']);
  assert.equal(r.body.failed[0].name, '12A');
  assert.match(r.body.failed[0].error, /1,000/);
  assert.equal((await start_(teacher, ['c12a'])).body.done[0], '12A');
  assert.deepEqual(google.own.c12a.urlBlocklist, ['*']);
  await teacher('POST', '/api/scenes/stop', { classes: ['c12a', 'c7a'] });
});

test('a scene ends by itself, and keeps trying while Google refuses', async () => {
  reset();
  const teacher = await app.as('teacher');
  await start_(teacher, ['c7a'], 'ease', 40);
  await app.locals.scenes.tick(Date.now() + 39 * 60000);
  assert.deepEqual(await running_rows(), ['c7a']);
  google.down = true;
  await app.locals.scenes.tick(Date.now() + 41 * 60000);
  assert.deepEqual(await running_rows(), ['c7a']);
  google.down = false;
  await app.locals.scenes.tick(Date.now() + 42 * 60000);
  assert.deepEqual([await running_rows(), google.inherits, google.own.c7a], [[], ['c7a'], undefined]);
});

test('nothing is left running when Google refuses, and a class with its own settings is left alone', async () => {
  reset();
  const teacher = await app.as('teacher');
  google.down = true;
  const r = await start_(teacher, ['c7a']);
  assert.deepEqual(r.body.done, []);
  google.down = false;
  await app.locals.scenes.tick();
  assert.deepEqual([await running_rows(), google.own.c7a], [[], undefined]);

  const mine = { urlAllowlist: ['set-by-hand.org'], urlBlocklist: ['*'] };
  google.own.c7b = mine;
  const refused = await start_(teacher, ['c7b']);
  assert.match(refused.body.failed[0].error, /own settings/i);
  assert.deepEqual([google.own.c7b, google.writes.length], [mine, 0]);

  for (const bad of [{ classes: [], scene: 'ease', minutes: 80 }, { classes: ['linux'], scene: 'ease', minutes: 80 }, { classes: ['c7a'], scene: 'nope', minutes: 80 }, { classes: ['c7a'], scene: 'ease', minutes: 9999 }])
    assert.equal((await teacher('POST', '/api/scenes/start', bad)).status, 400, JSON.stringify(bad));
});

test('teachers edit their own scenes; only an administrator changes the school’s', async () => {
  const teacher = await app.as('teacher'), other = await app.as('gc'), boss = await app.as('div');
  const mine = (await view(teacher)).list.find(s => s.name === 'Research');
  assert.equal(mine.canEdit, true);
  assert.ok(!(await view(other)).list.some(s => s.id === mine.id));
  assert.equal((await start_(other, ['c7a'], mine.id)).status, 400);
  assert.equal((await other('POST', '/api/scenes/delete', { id: mine.id })).status, 403);
  assert.equal((await teacher('POST', '/api/scenes/save', { id: 'ease', name: 'EASE', mode: 'allow', sites: 'games.com' })).status, 403);
  assert.equal((await teacher('POST', '/api/scenes/save', { name: 'x', mode: 'allow', sites: 'co.id' })).status, 400);
  assert.equal((await teacher('POST', '/api/scenes/save', { name: 'x', mode: 'allow', sites: '  ' })).status, 400);
  const edited = await boss('POST', '/api/scenes/save', { id: 'ease', name: 'EASE', mode: 'allow', sites: 'latihan.id, pribadidepok.edunav.net accounts.google.com' });
  assert.equal(edited.body.scenes.list.find(s => s.id === 'ease').sites.length, 3);
  assert.equal((await teacher('POST', '/api/scenes/delete', { id: mine.id })).status, 200);
});
