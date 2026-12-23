'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { Chess } = require('chess.js');
const { start } = require('./helper');

let s;
test.before(async () => { s = await start('brain'); });
test.after(async () => { await s.stop(); });

test('two colleagues play; the server holds them to their turn and a third cannot look or touch', async () => {
  const a = await s.as('andi'), b = await s.as('staff'), c = await s.as('head');
  assert.equal((await a('POST', '/api/brain/matches', { game: 'chess', to: 'staff' })).status, 409);
  await a('POST', '/api/brain/join', { on: true }); await b('POST', '/api/brain/join', { on: true });
  const id = (await a('POST', '/api/brain/matches', { game: 'chess', to: 'staff' })).body.matches[0].id;
  const act = (who, body) => who('POST', '/api/brain/matches/' + id, body);
  assert.equal((await act(a, { action: 'accept' })).status, 409);
  assert.equal((await act(a, { action: 'move', move: 'e2e4', ply: 0 })).status, 409);
  await act(b, { action: 'accept' });
  assert.equal((await act(b, { action: 'move', move: 'e7e5', ply: 0 })).status, 409);
  assert.equal((await act(a, { action: 'move', move: 'e2e5', ply: 0 })).status, 409);
  assert.deepEqual((await act(a, { action: 'move', move: 'e2e4', ply: 0 })).body.matches[0].moves, ['e2e4']);
  assert.equal((await act(a, { action: 'move', move: 'd2d4', ply: 1 })).status, 409);
  assert.equal((await act(b, { action: 'move', move: 'e7e5', ply: 0 })).status, 409);
  await act(b, { action: 'move', move: 'e7e5', ply: 1 });
  assert.equal((await c('GET', '/api/brain/live')).body.matches.length, 0);
  assert.equal((await act(c, { action: 'resign' })).status, 404);
  assert.equal((await act(c, { action: 'remove' })).status, 404);
  assert.equal((await act(a, { action: 'remove' })).status, 409);
  const done = (await act(b, { action: 'resign' })).body.matches[0];
  assert.deepEqual([done.status, done.resigned, done.moves], ['done', 'staff', ['e2e4', 'e7e5']]);
});

test('Reversi moves are checked too', () => {
  const { play } = require('../src/brain');
  assert.ok(play('reversi', [], 19, 'b'));
  assert.equal(play('reversi', [], 19, 'w'), null);
  assert.equal(play('reversi', [], 0, 'b'), null);
  assert.equal(play('reversi', [], '19', 'b'), null);
});

test('the computer takes a mate in one on every level, and plays whole matches legally', () => {
  const box = vm.createContext({ Chess, Math, Date });
  vm.runInContext(fs.readFileSync('public/js/brain-rules.js', 'utf8'), box);
  const run = code => vm.runInContext(code, box);
  for (const level of [1, 2, 3]) assert.equal(run(`(()=>{const g=new Chess('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1');for(let i=0;i<8;i++){if(chessPick(g,${level}).san!=='Rd8#')return false}return true})()`), true, 'level ' + level);
  for (const level of [1, 2, 3]) assert.equal(run(`(()=>{let moves=[];for(;;){const r=rvGame(moves);if(r.over)return r.black+r.white>0;const i=rvPick(r.b,r.turn,${level});moves.push(i);if(rvGame(moves).ok.length!==moves.length)return false}})()`), true, 'reversi ' + level);
  assert.equal(run(`(()=>{const g=new Chess();for(let i=0;i<30&&!g.game_over();i++){const m=chessPick(g,1);if(!g.move(m))return false}return true})()`), true);
});

test('Sudoku has one solution, Word Guess marks repeated letters, and every answer is five letters', () => {
  const box = vm.createContext({ Math, Date, Set, vault: () => ({ data: null }), V: {}, UI: {}, document: { addEventListener() {} }, setInterval() {}, today: () => '2026-12-24' });
  const inPage = [...fs.readFileSync('public/index.html', 'utf8').matchAll(/\/js\/(brain[a-z-]*)\.js/g)].map(m => m[1]);
  vm.runInContext(inPage.map(f => fs.readFileSync(`public/js/${f}.js`, 'utf8')).join('\n'), box);
  const run = code => vm.runInContext(code, box);
  for (const clues of [42, 33, 27]) assert.equal(run(`(()=>{const p=suMake(${clues},Math.random);return suSolveCount([...p.grid],2)})()`), 1);
  assert.equal(run("JSON.stringify(suMake(33,brSeed('su'+today())).grid)"), run("JSON.stringify(suMake(33,brSeed('su'+today())).grid)"));
  assert.equal(run("wgMarks('allee','apple').join()"), 'hit,near,no,no,hit');
  assert.equal(run("wgMarks('ppppp','apple').join()"), 'no,hit,hit,no,no');
  assert.deepEqual([...run("[...WG_EN,...WG_ID].filter(w=>!/^[a-z]{5}$/.test(w))")], []);
  assert.deepEqual([...run("Object.values(GROUPS).flat().filter(p=>new Set(p.flatMap(g=>g[1])).size!==16).map(p=>p[0][0])")], []);
  assert.deepEqual([...run("Object.values(IDIOMS).map(l=>new Set(l.map(x=>x[1])).size-l.length)")], [0, 0]);
});
