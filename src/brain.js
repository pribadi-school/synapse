'use strict';
/* Matches between two colleagues. Only the two of them can read a match, only the one whose turn it is can add
   one legal move, and nothing earlier can be changed: the server replays every move before accepting the next. */
const { Chess } = require('chess.js');
const { rvGame } = require('../public/js/brain-rules');
const { rows, one, tx, newId } = require('./db');
const { ApiError, pick } = require('./check');

const REACTIONS = ['Good move', 'Nice one', 'Back later'];

/* The match after one more move, or null when that move is not allowed for this side. */
function play(game, moves, move, side) {
  if (game === 'reversi') {
    const before = rvGame(moves);
    if (before.over || before.turn !== side || !Number.isInteger(move)) return null;
    const after = rvGame([...moves, move]);
    return after.ok.length === moves.length + 1 ? { moves: after.ok, over: after.over } : null;
  }
  const g = new Chess(), apply = m => typeof m === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m) && g.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] || 'q' });
  if (!moves.every(apply) || g.game_over() || g.turn() !== side || !apply(move)) return null;
  return { moves: [...moves, move], over: g.game_over() };
}

function mount(r, { pool }) {
  const no = (msg, code = 409) => { throw new ApiError(code, msg); };
  async function live(me) {
    const players = await rows(pool, "SELECT u.id, u.name FROM brain_players p JOIN users u ON u.id = p.user_id WHERE u.status = 'active' ORDER BY u.name");
    const list = await rows(pool, 'SELECT m.*, x.name AS aName, y.name AS bName FROM brain_matches m JOIN users x ON x.id = m.a JOIN users y ON y.id = m.b WHERE m.a = ? OR m.b = ? ORDER BY m.updated_at DESC LIMIT 30', [me, me]);
    return { me, players, matches: list.map(m => ({ id: m.id, game: m.game, a: m.a, b: m.b, aName: m.aName, bName: m.bName, status: m.status, moves: JSON.parse(m.moves), resigned: m.resigned, react: m.react_text ? { by: m.react_by, text: m.react_text } : null })) };
  }
  const reply = async (req, res) => res.json(await live(req.user.id));

  r.get('/brain/live', reply);
  r.post('/brain/join', async (req, res) => {
    await rows(pool, req.body.on ? 'INSERT IGNORE INTO brain_players (user_id) VALUES (?)' : 'DELETE FROM brain_players WHERE user_id = ?', [req.user.id]);
    await reply(req, res);
  });
  r.post('/brain/matches', async (req, res) => {
    const game = pick(req.body.game, 'Board', ['chess', 'reversi']), to = String(req.body.to || ''), me = req.user.id;
    await tx(pool, async c => {
      // both must have joined the list; locking the two rows also stops a double challenge
      const both = await rows(c, "SELECT p.user_id FROM brain_players p JOIN users u ON u.id = p.user_id WHERE u.status = 'active' AND p.user_id IN (?,?) FOR UPDATE", [me, to]);
      if (to === me || both.length !== 2) no('You both need to be on the list');
      if (await one(c, "SELECT 1 AS x FROM brain_matches WHERE game = ? AND status IN ('invite','active') AND ((a = ? AND b = ?) OR (a = ? AND b = ?))", [game, me, to, to, me])) no('You already have a match with this colleague');
      if ((await one(c, "SELECT COUNT(*) AS n FROM brain_matches WHERE a = ? AND status = 'invite'", [me])).n >= 10) no('Wait for replies to your other challenges first');
      await rows(c, "INSERT INTO brain_matches (id, game, a, b, moves) VALUES (?,?,?,?,'[]')", [newId(), game, me, to]);
    });
    await reply(req, res);
  });
  r.post('/brain/matches/:id', async (req, res) => {
    const me = req.user.id, action = pick(req.body.action, 'Action', ['accept', 'later', 'resign', 'move', 'react', 'remove']);
    await tx(pool, async c => {
      const m = await one(c, 'SELECT * FROM brain_matches WHERE id = ? FOR UPDATE', [req.params.id]);
      if (!m || (m.a !== me && m.b !== me)) no('Match not found', 404);
      const set = (sql, args) => rows(c, `UPDATE brain_matches SET ${sql} WHERE id = ?`, [...args, m.id]);
      if (action === 'accept' || action === 'later') {
        if (m.b !== me || m.status !== 'invite') no('This challenge is no longer open');
        await set('status = ?', [action === 'accept' ? 'active' : 'declined']);
      } else if (action === 'move') {
        const moves = JSON.parse(m.moves), side = m.game === 'chess' ? (m.a === me ? 'w' : 'b') : (m.a === me ? 'b' : 'w');
        const next = m.status === 'active' && req.body.ply === moves.length && moves.length < 600 && play(m.game, moves, req.body.move, side);
        if (!next) no('That move is not allowed now');
        await set('moves = ?, status = ?', [JSON.stringify(next.moves), next.over ? 'done' : 'active']);
      } else if (action === 'resign') {
        if (m.status !== 'active') no('This match is not in progress');
        await set("status = 'done', resigned = ?", [me]);
      } else if (action === 'react') {
        if (m.status !== 'active' && m.status !== 'done') no('This match is not in progress');
        await set('react_by = ?, react_text = ?', [me, pick(req.body.text, 'Reaction', REACTIONS)]);
      } else {
        // the challenger may withdraw; finished or declined ones may be cleared by either
        if (m.status === 'active' || (m.status === 'invite' && m.a !== me)) no('This match is still open');
        await rows(c, 'DELETE FROM brain_matches WHERE id = ?', [m.id]);
      }
    });
    await reply(req, res);
  });
}
module.exports = { mount, play };
