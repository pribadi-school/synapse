'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { start } = require('./helper');

let app, sheet, url;
const seen = [];
test.before(async () => {
  // A stand-in for the sheet's script.
  sheet = http.createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    const q = JSON.parse(body); seen.push(q);
    res.end(JSON.stringify(q.key !== sheet.key ? { ok: false, error: 'The sheet does not accept this key.' } : { ok: true, result: q.action === 'add' ? 'added' : '', entries: ['google.com'], max: 1000, exam: { manual: true, active: true, sites: ['latihan.id'] }, log: [{ site: 'Exam mode', result: 'exam on' }] }));
  });
  await new Promise(r => sheet.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${sheet.address().port}/exec`;
  app = await start('whitelist');
});
test.after(async () => { sheet.close(); await app.stop(); });

test('the whitelist is for teachers and leadership; only administrators connect, remove and switch exam mode', async () => {
  const boss = await app.as('div'), teacher = await app.as('teacher'), staff = await app.as('staff');
  assert.equal((await teacher('GET', '/api/whitelist')).body.whitelist.ready, false);
  assert.equal((await staff('GET', '/api/whitelist')).status, 403);
  // A real server only accepts an Apps Script address.
  assert.equal((await boss('POST', '/api/whitelist/setup', { url })).status, 400);
  app.config.sheetUrl = /^http:\/\/127\.0\.0\.1:\d+\/exec$/;
  assert.equal((await teacher('POST', '/api/whitelist/setup', { url })).status, 403);
  sheet.key = (await boss('POST', '/api/whitelist/setup', { url })).body.key;
  assert.ok(sheet.key.length > 20);
  const [[row]] = await app.pool.query("SELECT value FROM app_settings WHERE name = 'whitelist'");
  assert.ok(!row.value.includes(sheet.key) && !row.value.includes('127.0.0.1'));

  const added = await teacher('POST', '/api/whitelist/add', { site: 'khanacademy.org' });
  assert.equal(added.body.result, 'added');
  assert.equal(seen.at(-1).site, 'khanacademy.org');
  assert.ok(seen.at(-1).by);
  assert.equal((await teacher('POST', '/api/whitelist/remove', { site: 'google.com' })).status, 403);
  assert.equal((await teacher('POST', '/api/whitelist/exam', { on: true })).status, 403);
  assert.equal((await boss('POST', '/api/whitelist/exam', { on: true })).status, 200);

  const seenBy = async who => (await who('GET', '/api/whitelist')).body.whitelist.data;
  assert.deepEqual([(await seenBy(teacher)).exam.active, (await seenBy(teacher)).exam.sites, (await seenBy(teacher)).log], [false, [], []]);
  assert.equal((await seenBy(boss)).exam.active, true);
  sheet.key = 'changed';
  assert.equal((await teacher('POST', '/api/whitelist/add', { site: 'a.com' })).status, 400);
  assert.match((await teacher('GET', '/api/whitelist')).body.whitelist.error, /does not accept/);
});
