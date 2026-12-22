'use strict';
// Small in-memory request limiter. Synapse runs as one process, so this is enough.
module.exports = function limit(max, windowMs, key = req => req.ip) {
  const hits = new Map();
  setInterval(() => { const now = Date.now(); for (const [k, h] of hits) if (h.until < now) hits.delete(k); }, windowMs).unref();
  return (req, res, next) => {
    const k = key(req), now = Date.now(); let h = hits.get(k);
    if (!h || h.until < now) hits.set(k, h = { n: 0, until: now + windowMs });
    if (++h.n > max) { res.set('Retry-After', String(Math.ceil((h.until - now) / 1000))); return res.status(429).json({ error: 'Too many requests. Wait a moment and try again.' }); }
    next();
  };
};
