'use strict';
const { rows, one } = require('./db');
const { sha256, token, seal, open } = require('./crypto');

function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) try { out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* skip a malformed cookie */ }
  }
  return out;
}
module.exports = function sessions(config, pool) {
  // Lax still sends the cookie when another school app redirects here for single sign-on.
  const opts = { httpOnly: true, sameSite: 'lax', secure: config.baseUrl.startsWith('https://'), path: '/' };
  const NAME = opts.secure ? '__Host-synapse' : 'synapse', FLOW = opts.secure ? '__Host-synflow' : 'synflow';
  return {
    async start(res, userId) {
      const t = token();
      await rows(pool, 'DELETE FROM sessions WHERE expires_at < UTC_TIMESTAMP()');
      await rows(pool, 'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, UTC_TIMESTAMP() + INTERVAL ? DAY)', [sha256(t), userId, config.sessionDays]);
      res.cookie(NAME, t, { ...opts, maxAge: config.sessionDays * 864e5 });
    },
    async read(req) {
      const t = cookies(req)[NAME];
      return t ? one(pool, "SELECT u.*, UNIX_TIMESTAMP(s.created_at) AS auth_time FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP() AND u.status = 'active'", [sha256(t)]) : null;
    },
    async end(req, res) {
      const t = cookies(req)[NAME];
      if (t) await rows(pool, 'DELETE FROM sessions WHERE token_hash = ?', [sha256(t)]);
      res.clearCookie(NAME, opts);
    },
    // Short-lived, encrypted note to self while the person is away at Google.
    setFlow(res, data) { res.cookie(FLOW, seal(config.key, 'flow', { ...data, exp: Date.now() + 6e5 }), { ...opts, maxAge: 6e5 }); },
    takeFlow(req, res) { const f = open(config.key, 'flow', cookies(req)[FLOW]); res.clearCookie(FLOW, opts); return f && f.exp > Date.now() ? f : null; },
  };
};
