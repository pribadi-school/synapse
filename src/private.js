'use strict';
/* Each person's own records. The owner is always taken from the sign-in, never from the request,
   so nobody (management and administrators included) can ask for someone else's. */
const { rows, one } = require('./db');
const { seal, open } = require('./crypto');
const { ApiError } = require('./check');

const KINDS = ['tahfiz', 'brain'];
const MAX = 150000;

function mount(r, { pool, config }) {
  const kind = req => { if (!KINDS.includes(req.params.kind)) throw new ApiError(404, 'Not found'); return req.params.kind; };
  // the purpose names the owner, so one person's row cannot be opened as another's
  const purpose = (k, req) => `${k}:${req.user.id}`;
  r.get('/private/:kind', async (req, res) => {
    const k = kind(req), row = await one(pool, 'SELECT data FROM private_data WHERE user_id = ? AND kind = ?', [req.user.id, k]);
    res.json({ data: row ? open(config.key, purpose(k, req), row.data) : null });
  });
  r.put('/private/:kind', async (req, res) => {
    const k = kind(req), data = req.body?.data;
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new ApiError(400, 'Nothing to save');
    if (JSON.stringify(data).length > MAX) throw new ApiError(400, 'There is too much to save');
    await rows(pool, 'REPLACE INTO private_data (user_id, kind, data) VALUES (?,?,?)', [req.user.id, k, seal(config.key, purpose(k, req), data)]);
    res.json({ ok: true });
  });
}
module.exports = { mount };
