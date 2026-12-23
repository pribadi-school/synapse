'use strict';
// Accounts: created on first Google sign-in, with a starter set of habits.
const { rows, one, tx, newId } = require('./db');
const { ApiError } = require('./check');

const HABITS = [['water', 'Drinking water', 'drop', 8, 'glasses', 1], ['med', 'Medication', 'pill', 1, 'doses', 1], ['steps', 'Daily steps', 'footprints', 7000, 'steps', 500], ['move', 'Workout', 'barbell', 30, 'minutes', 10], ['read', 'Reading', 'book-open', 20, 'pages', 5], ['sleep', 'Sleep', 'moon', 7, 'hours', 1], ['mind', 'Mindfulness', 'flower-lotus', 10, 'minutes', 5], ['journal', 'Journaling', 'notebook', 1, 'entry', 1], ['deep', 'Deep work', 'brain', 2, 'hours', 1]];
const COLORS = ['#c76b8b', '#5463DA', '#3d7a5c', '#8a6234', '#1f7591', '#7a4fa8', '#b9506a', '#4a6a8a', '#557755', '#996677', '#667799'];

async function createUser(db, u) {
  const id = u.id || newId();
  const color = u.color || COLORS[[...u.email].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
  await rows(db, 'INSERT INTO users (id, google_sub, email, name, title, role, is_admin, color, picture) VALUES (?,?,?,?,?,?,?,?,?)', [id, u.sub || null, u.email, u.name, u.title || '', u.role || 'teacher', u.admin ? 1 : 0, color, u.picture || '']);
  await rows(db, 'INSERT INTO habits (id, user_id, slug, name, icon, target, unit, step, sort) VALUES ?', [HABITS.map((h, i) => [newId(), id, ...h, i])]);
  return id;
}

// Turns a verified Google profile into a Synapse account, or explains why it cannot.
async function signInWithGoogle(config, pool, p) {
  const email = String(p.email || '').toLowerCase(), [local, domain] = email.split('@');
  if (!p.email_verified || domain !== config.domain || String(p.hd || '').toLowerCase() !== config.domain) throw new ApiError(403, 'domain');
  if (config.studentPattern.test(local)) throw new ApiError(403, 'student');
  const admin = config.adminEmails.includes(email);
  const name = String(p.name || local).slice(0, 150), picture = /^https:\/\//.test(p.picture || '') ? String(p.picture).slice(0, 500) : '';
  return tx(pool, async db => {
    // The Google subject is the lasting identity. A matching address links an account made before its first sign-in.
    let u = await one(db, 'SELECT * FROM users WHERE google_sub = ?', [p.sub]) || await one(db, 'SELECT * FROM users WHERE email = ? AND google_sub IS NULL', [email]);
    if (!u) {
      if (await one(db, 'SELECT id FROM users WHERE email = ?', [email])) throw new ApiError(403, 'mismatch');
      u = { id: await createUser(db, { sub: p.sub, email, name, picture, admin }), status: 'active' };
    }
    if (u.status !== 'active') throw new ApiError(403, 'suspended');
    await rows(db, "UPDATE users SET google_sub = ?, email = ?, name = IF(name = '', ?, name), picture = ?, is_admin = GREATEST(is_admin, ?), last_login_at = UTC_TIMESTAMP() WHERE id = ?", [p.sub, email, name, picture, admin ? 1 : 0, u.id]);
    return u.id;
  });
}
module.exports = { createUser, signInWithGoogle };
