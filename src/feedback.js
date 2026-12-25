'use strict';
/* Feedback & Suggestions. Anyone signed in can send advice with one attachment, and rate the app once (the rating can
   be changed at any time). A person sees only their own entries; administrators see everyone's,
   without the name where the sender asked to stay anonymous. */
const express = require('express');
const { rows, one, newId } = require('./db');
const { ApiError, str, int, pick } = require('./check');

const LABELS = { advice: 'Advice', feature: 'New feature', problem: 'Problem', other: 'Other' }, KINDS = Object.keys(LABELS);
const MAX_FILE = 5 * 1024 * 1024, MAX_PER_DAY = 20;

function mount(r, { pool }) {
  const db = (sql, args) => rows(pool, sql, args);
  const list = async req => {
    const admin = !!req.user.is_admin;
    const entries = await db(`SELECT f.id, f.kind, f.body AS text, f.file_name AS file, f.created_at AS at, f.anonymous, f.user_id, u.name FROM feedback f JOIN users u ON u.id = f.user_id ${admin ? '' : 'WHERE f.user_id = ?'} ORDER BY f.created_at DESC, f.id LIMIT 300`, admin ? [] : [req.user.id]);
    const mine = await one(pool, 'SELECT stars FROM app_ratings WHERE user_id = ?', [req.user.id]);
    const sum = admin ? await one(pool, 'SELECT COUNT(*) AS n, AVG(stars) AS average FROM app_ratings') : null;
    return {
      feedback: {
        stars: mine?.stars || 0,
        rating: sum ? { count: Number(sum.n), average: Number(sum.average || 0) } : null,
        entries: entries.map(({ user_id, name, ...e }) => ({ ...e, mine: user_id === req.user.id, anonymous: !!e.anonymous, name: !admin ? '' : e.anonymous ? 'Anonymous' : name })),
      },
    };
  };

  r.get('/feedback', async (req, res) => res.json(await list(req)));
  r.put('/feedback/rating', async (req, res) => {
    const stars = int(req.body.stars, 'Rating', 1, 5);
    await db('INSERT INTO app_ratings (user_id, stars) VALUES (?,?) ON DUPLICATE KEY UPDATE stars = VALUES(stars)', [req.user.id, stars]);
    res.json(await list(req));
  });
  r.post('/feedback', async (req, res) => {
    const kind = pick(req.body.kind || 'advice', 'Kind', KINDS), body = str(req.body.text, 'Your message', 4000);
    const today = await one(pool, 'SELECT COUNT(*) AS n FROM feedback WHERE user_id = ? AND created_at > NOW() - INTERVAL 1 DAY', [req.user.id]);
    if (Number(today.n) >= MAX_PER_DAY) throw new ApiError(429, 'That is a lot for one day. Please send the rest tomorrow.');
    const id = newId();
    const anonymous = req.body.anonymous ? 1 : 0;
    await db('INSERT INTO feedback (id, user_id, kind, body, anonymous) VALUES (?,?,?,?,?)', [id, req.user.id, kind, body, anonymous]);
    // Administrators hear about it in the bell, the Inbox and on their phones. The message itself stays off lock screens.
    const admins = await db("SELECT id FROM users WHERE is_admin = 1 AND status = 'active' AND id <> ?", [req.user.id]);
    const note = `New Feedback & Suggestions from ${anonymous ? 'Anonymous' : req.user.name}: ${LABELS[kind]}.`.slice(0, 400);
    if (admins.length) await db("INSERT INTO notifs (id, user_id, body, link) VALUES ?", [admins.map(a => [newId(), a.id, note, 'feedback'])]);
    res.json({ id, ...await list(req) });
  });
  // The attachment follows its message, so only the sender can add it, and only once.
  r.post('/feedback/:id/file', express.raw({ type: 'application/octet-stream', limit: MAX_FILE }), async (req, res) => {
    const name = str(req.query.name, 'File name', 1000).replace(/[\u0000-\u001f\\/"]/g, '_').slice(-160);
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw new ApiError(400, 'That file is empty');
    const done = await db('UPDATE feedback SET file = ?, file_name = ? WHERE id = ? AND user_id = ? AND file IS NULL', [req.body, name, req.params.id, req.user.id]);
    if (!done.affectedRows) throw new ApiError(404, 'That message cannot take an attachment');
    res.json(await list(req));
  });
  // Always a download, never shown inside Synapse, whatever the file claims to be.
  r.get('/feedback/:id/file', async (req, res) => {
    const f = await one(pool, 'SELECT user_id, file_name, file FROM feedback WHERE id = ? AND file IS NOT NULL', [req.params.id]);
    if (!f || (f.user_id !== req.user.id && !req.user.is_admin)) throw new ApiError(404, 'That file is not here');
    res.set({ 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(f.file_name)}`, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' }).send(f.file);
  });
}
module.exports = { mount };
