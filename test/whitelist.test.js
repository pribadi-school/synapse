'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { generateKeyPairSync } = require('node:crypto');
const { decodeJwt } = require('jose');
const { start } = require('./helper');

let app, fake;
// A stand-in for Google's token, directory and Chrome Policy services. No real Chromebook is involved.
const google = { list: ['google.com', 'khanacademy.org'], writes: [], scope: '', down: false };
test.before(async () => {
  fake = http.createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    const path = new URL(req.url, 'http://x').pathname;
    const json = (o, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (path === '/token') { google.scope = decodeJwt(new URLSearchParams(body).get('assertion')).scope; return json({ access_token: 'svc', expires_in: 3600 }); }
    if (req.headers.authorization !== 'Bearer svc') return json({}, 401);
    if (path === '/admin/directory/v1/customer/C01/orgunits/Students') return json({ orgUnitId: 'id:ou9', orgUnitPath: '/Students' });
    if (path === '/admin/directory/v1/customer/C01/orgunits/Empty') return json({ orgUnitId: 'id:empty' });
    if (path === '/v1/customers/C01/policies:resolve') {
      const q = JSON.parse(body);
      if (q.policyTargetKey.targetResource !== 'orgunits/ou9') return json({ resolvedPolicies: [] });
      return json({ resolvedPolicies: [{ value: { policySchema: q.policySchemaFilter, value: { urlAllowlist: google.list, urlBlocklist: ['*'] } } }] });
    }
    if (path === '/v1/customers/C01/policies/orgunits:batchModify') {
      if (google.down) return json({ error: { status: 'PERMISSION_DENIED' } }, 403);
      const q = JSON.parse(body).requests[0]; google.writes.push(q); google.list = q.policyValue.value.urlAllowlist;
      return json({});
    }
    json({}, 404);
  });
  await new Promise(r => fake.listen(0, '127.0.0.1', r));
  app = await start('whitelist');
});
test.after(async () => { fake.close(); await app.stop(); });

const connect = () => {
  const base = 'http://127.0.0.1:' + fake.address().port;
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  app.config.policy = { customerId: 'C01', key: { client_email: 'robot@example.iam.gserviceaccount.com', private_key: privateKey }, api: base, directory: base, token: base + '/token' };
};

test('nothing can be changed until Google is connected', async () => {
  const boss = await app.as('div'), teacher = await app.as('teacher'), staff = await app.as('staff');
  const seen = (await teacher('GET', '/api/whitelist')).body.whitelist;
  assert.deepEqual([seen.ready, seen.configured, seen.data], [false, false, null]);
  assert.equal((await staff('GET', '/api/whitelist')).status, 403);
  assert.equal((await teacher('POST', '/api/whitelist/add', { site: 'a.com' })).status, 400);
  assert.match((await boss('POST', '/api/whitelist/connect', { orgUnit: '/Students' })).body.error, /key/i);
});

test('connecting takes the list in force at Google; Synapse then writes only the allowed list', async () => {
  connect();
  const boss = await app.as('div'), teacher = await app.as('teacher');
  assert.equal((await teacher('POST', '/api/whitelist/connect', { orgUnit: '/Students' })).status, 403);
  // An org unit with no list would otherwise wipe the Chromebooks' list on the first change.
  assert.match((await boss('POST', '/api/whitelist/connect', { orgUnit: '/Empty' })).body.error, /no allowed sites/i);
  assert.match((await boss('POST', '/api/whitelist/connect', { orgUnit: '/Nowhere' })).body.error, /org unit/i);
  const linked = (await boss('POST', '/api/whitelist/connect', { orgUnit: '/Students/' })).body.whitelist;
  assert.deepEqual([linked.ready, linked.orgUnit, linked.data.entries], [true, '/Students', ['google.com', 'khanacademy.org']]);
  assert.match(google.scope, /chrome\.management\.policy/);
  assert.equal(google.writes.length, 0);

  const added = await teacher('POST', '/api/whitelist/add', { site: 'https://www.Latihan.id/exam?x=1' });
  assert.equal(added.body.result, 'added');
  const write = google.writes.at(-1);
  assert.equal(write.updateMask, 'urlAllowlist');
  assert.equal(write.policyTargetKey.targetResource, 'orgunits/ou9');
  assert.equal(write.policyValue.policySchema, 'chrome.users.UrlBlocking');
  assert.deepEqual(write.policyValue.value, { urlAllowlist: ['google.com', 'khanacademy.org', 'latihan.id'] });
  assert.equal(added.body.whitelist.data.log[0].site, 'latihan.id');
  assert.ok(added.body.whitelist.data.log[0].by);

  assert.equal((await teacher('POST', '/api/whitelist/add', { site: 'docs.google.com' })).body.result, 'already covered');
  assert.equal(google.writes.length, 1);
  for (const bad of ['co.id', 'not a site', 'localhost', '*']) assert.equal((await teacher('POST', '/api/whitelist/add', { site: bad })).status, 400, bad);

  assert.equal((await teacher('POST', '/api/whitelist/remove', { site: 'google.com' })).status, 403);
  assert.equal((await boss('POST', '/api/whitelist/remove', { site: 'google.com' })).body.result, 'removed');
  assert.deepEqual(google.list, ['khanacademy.org', 'latihan.id']);
});

test('a change Google refuses is not kept, and the list stops at 1000', async () => {
  const teacher = await app.as('teacher');
  google.down = true;
  assert.equal((await teacher('POST', '/api/whitelist/add', { site: 'refused.org' })).status, 502);
  google.down = false;
  assert.ok(!(await teacher('GET', '/api/whitelist')).body.whitelist.data.entries.includes('refused.org'));
  await app.pool.query('INSERT INTO whitelist_sites (site) VALUES ?', [Array.from({ length: 998 }, (_, i) => [`s${i}.com`])]);
  assert.match((await teacher('POST', '/api/whitelist/add', { site: 'one-too-many.org' })).body.error, /full/i);
});
