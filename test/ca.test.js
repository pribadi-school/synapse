'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { start } = require('./helper');

let app, ca;
const seen = [], entries = [];
test.before(async () => {
  // A stand-in for the CA app's API.
  ca = http.createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    const json = (o, s = 200) => { res.writeHead(s); res.end(JSON.stringify(o)); };
    seen.push({ method: req.method, url: req.url, body: body && JSON.parse(body) });
    if (req.headers.authorization !== 'Bearer ' + ca.key) return json({ error: 'Not allowed.' }, 401);
    if (req.method === 'GET') return json({ today: '2026-12-25', entries });
    if (req.method === 'DELETE') { res.writeHead(204); return res.end(); }
    const b = JSON.parse(body);
    if (req.method === 'POST' && entries.length) return json({ error: 'This period was just taken. Pick another one.' }, 409);
    const e = { id: `${b.date}_${b.period}_${b.cls}`, ...b };
    if (req.method === 'POST') entries.push(e);
    json(e, req.method === 'POST' ? 201 : 200);
  });
  await new Promise(r => ca.listen(0, '127.0.0.1', r));
  app = await start('ca');
  app.config.caUrl = `http://127.0.0.1:${ca.address().port}`;
});
test.after(async () => { ca.close(); await app.stop(); });

test('teachers change the CA schedule through Synapse; only administrators make the key', async () => {
  const boss = await app.as('div'), teacher = await app.as('teacher'), staff = await app.as('staff');
  assert.equal((await teacher('GET', '/api/ca')).body.ca.connected, false);
  assert.equal((await staff('GET', '/api/ca')).status, 403);
  assert.equal((await teacher('POST', '/api/ca/setup', {})).status, 403);
  const key = (await boss('POST', '/api/ca/setup', {})).body.key;
  assert.ok(key.length > 20);
  const [[row]] = await app.pool.query("SELECT value FROM app_settings WHERE name = 'ca'");
  assert.ok(!row.value.includes(key));

  // Not yet added on the CA side: a clear message, and never a 401 that would look like being signed out.
  assert.match((await teacher('GET', '/api/ca')).body.ca.error, /not accepted/);
  const slot = { date: '2027-01-04', period: 2, cls: '7A', subject: 'ICT', type: 'CA', topic: '', teacher: 'Sample Teacher' };
  assert.equal((await teacher('POST', '/api/ca/entries', slot)).status, 502);
  ca.key = key;

  const added = await teacher('POST', '/api/ca/entries', slot);
  assert.equal(added.status, 200);
  assert.equal(added.body.ca.entries.length, 1);
  assert.equal((await teacher('POST', '/api/ca/entries', slot)).status, 409);
  assert.equal((await staff('POST', '/api/ca/entries', slot)).status, 403);
  assert.equal((await teacher('PUT', '/api/ca/entries/2027-01-04_2_7A', { ...slot, type: 'Quiz' })).status, 200);
  assert.equal((await teacher('DELETE', '/api/ca/entries/2027-01-04_2_7A')).status, 200);
  assert.ok(seen.some(s => s.method === 'DELETE' && s.url === '/api/entries/2027-01-04_2_7A'));
  assert.equal((await teacher('DELETE', '/api/ca/entries/..%2Fdemo')).status, 404);

  await app.pool.query("UPDATE users SET level = 'sd' WHERE id = 'teacher'");
  assert.equal((await teacher('GET', '/api/ca')).status, 403);
});
