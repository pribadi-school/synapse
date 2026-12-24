'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { start } = require('./helper');
const { build, OUT } = require('../scripts/quran-build');

let s;
test.before(async () => { s = await start('tahfiz'); });
test.after(async () => { await s.stop(); });

test('the Qur’an data is exactly what the named packages give, with every count checked', () => {
  assert.equal(fs.readFileSync(OUT, 'utf8'), build());
});

test('a person’s records are theirs alone, and unreadable in the database', async () => {
  const me = await s.as('andi'), boss = await s.as('head');
  assert.equal((await me('GET', '/api/private/tahfiz')).body.data, null);
  await me('PUT', '/api/private/tahfiz', { data: { page: 62, weak: [5680] } });
  assert.equal((await me('GET', '/api/private/tahfiz')).body.data.page, 62);
  assert.equal((await boss('GET', '/api/private/tahfiz')).body.data, null);
  const [row] = (await s.pool.query("SELECT data FROM private_data WHERE user_id = 'andi'"))[0];
  assert.ok(!row.data.includes('5680'));
  // copying the row to another person does not open it
  await s.pool.query("INSERT INTO private_data (user_id, kind, data) SELECT 'head', kind, data FROM private_data WHERE user_id = 'andi'");
  assert.equal((await boss('GET', '/api/private/tahfiz')).body.data, null);
  assert.ok(!JSON.stringify((await me('GET', '/api/state')).body).includes('"weak"'));
  assert.equal((await me('GET', '/api/private/other')).status, 404);
  assert.equal((await s.client()('GET', '/api/private/tahfiz')).status, 401);
});

test('every Challenge question has four choices and only one right one', () => {
  const box = vm.createContext({ vault: () => ({ data: null }), addDays: d => d, today: () => '2026-12-24', V: {}, UI: {}, addEventListener() {}, Math, Set });
  vm.runInContext(fs.readFileSync(OUT, 'utf8') + fs.readFileSync('public/js/tahfiz.js', 'utf8'), box);
  const bad = vm.runInContext(`(()=>{quranText();const bad=[];for(const game of ['ayah','word'])for(let n=1;n<=114;n++){if(QS[n-1][2].length<4)continue;
    for(let t=0;t<200;t++){UI.q={gs:n,game};qround();const r=UI.q.round,v=QS[n-1][2],plain=r.options.map(qplain);
      const right=game==='ayah'?v.filter((_,k)=>k&&qplain(v[k-1])===qplain(r.prompt)).map(qplain):v.map(qwords).filter(w=>qplain(w.slice(0,qwords(r.prompt).length).join(' '))===qplain(r.prompt)).map(w=>qplain(w[qwords(r.prompt).length]||''));
      if(new Set(plain).size!==4||plain.filter(x=>right.includes(x)).length!==1)bad.push(game+' '+n)}}return[...new Set(bad)]})()`, box);
  assert.deepEqual([...bad], []);
});
