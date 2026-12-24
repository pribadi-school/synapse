'use strict';
/* Phone notifications over Web Push, with Node's own cryptography (RFC 8291 encryption, RFC 8292 sign-off).
   New rows in `notifs` are sent as they appear; medication, meeting and task reminders are found once a minute. */
const crypto = require('node:crypto');
const { rows, one, newId } = require('./db');
const { sha256, seal, open } = require('./crypto');
const { today } = require('./dates');
const { medList } = require('./state');
const { ApiError } = require('./check');

// The server only ever posts to the browser makers' own push services.
const HOSTS = [/\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];
const goodEndpoint = v => { try { const u = new URL(v); return u.protocol === 'https:' && !u.port && v.length <= 1000 && HOSTS.some(h => h.test(u.hostname)); } catch { return false; } };
const b64 = b => Buffer.from(b).toString('base64url');
const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const minutes = t => +t.slice(0, 2) * 60 + +t.slice(3, 5);

/* The first line of a notification says what happened; the phone adds the app's name itself.
   The patterns are tied to the start or end of the sentence, so words inside a task's name cannot mislead them. */
const KINDS = [
  [/^Announcement for /, 'Announcement'],
  [/ delegated “.*” to you\.$/s, 'New task'],
  [/^[^“]* added you to work on “/, 'Added to a task'],
  [/^[^“]* added you to the project “/, 'Added to a project'],
  [/^[^“]* commented on “/, 'New comment'],
  [/^[^“]* invited you to the discussion room “/, 'Reading Room invite'],
  [/” is now completed\.$/, 'Task completed'],
  [/” is now blocked\.$/, 'Task blocked'],
  [/” is now in review\.$/, 'Ready for review'],
  [/” is now [a-z ]+\.$/, 'Task progress'],
  [/^[^“]* updated “/, 'Task updated'],
];
const titleFor = body => KINDS.find(([re]) => re.test(body))?.[1] || 'New update';
const SOON = { meeting: 'Meeting soon', class: 'Class soon', focus: 'Focus time soon' };

function encrypt(text, p256dh, auth) {
  const theirs = Buffer.from(p256dh, 'base64url'), mine = crypto.createECDH('prime256v1'), pub = mine.generateKeys(), salt = crypto.randomBytes(16);
  const hkdf = (key, s, info, n) => Buffer.from(crypto.hkdfSync('sha256', key, s, info, n));
  const ikm = hkdf(mine.computeSecret(theirs), Buffer.from(auth, 'base64url'), Buffer.concat([Buffer.from('WebPush: info\0'), theirs, pub]), 32);
  const c = crypto.createCipheriv('aes-128-gcm', hkdf(ikm, salt, 'Content-Encoding: aes128gcm\0', 16), hkdf(ikm, salt, 'Content-Encoding: nonce\0', 12));
  const body = Buffer.concat([c.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const head = Buffer.alloc(5); head.writeUInt32BE(4096); head[4] = pub.length;
  return Buffer.concat([salt, head, pub, body]);
}

function createPush(config, pool) {
  let keys;
  // The signing keys are made once, on the server, and kept sealed in the database.
  async function loadKeys() {
    if (keys) return keys;
    let row = await one(pool, 'SELECT * FROM push_keys WHERE id = 1');
    if (!row) {
      const e = crypto.createECDH('prime256v1'), pub = e.generateKeys();
      await rows(pool, 'INSERT IGNORE INTO push_keys (id, public_key, private_key) VALUES (1,?,?)', [b64(pub), seal(config.key, 'push', b64(e.getPrivateKey()))]);
      row = await one(pool, 'SELECT * FROM push_keys WHERE id = 1');
    }
    const pub = Buffer.from(row.public_key, 'base64url');
    const sign = crypto.createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: b64(pub.subarray(1, 33)), y: b64(pub.subarray(33)), d: open(config.key, 'push', row.private_key) } });
    return keys = { public: row.public_key, sign };
  }
  async function post(sub, message) {
    const k = await loadKeys(), part = o => b64(JSON.stringify(o));
    const contact = config.baseUrl.startsWith('https:') ? config.baseUrl : 'https://synapse.invalid';
    const unsigned = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud: new URL(sub.endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: contact });
    const jwt = unsigned + '.' + b64(crypto.sign('sha256', Buffer.from(unsigned), { key: k.sign, dsaEncoding: 'ieee-p1363' }));
    const res = await (config.pushFetch || fetch)(sub.endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: { TTL: '86400', Urgency: 'high', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', Authorization: `vapid t=${jwt}, k=${k.public}` },
      body: encrypt(JSON.stringify(message), sub.p256dh, sub.auth) });
    // Gone for good: the app was removed or notifications were switched off.
    if (res.status === 404 || res.status === 410) await rows(pool, 'DELETE FROM push_subs WHERE endpoint_hash = ?', [sub.endpoint_hash]);
    return res.status;
  }
  async function send(userId, message) {
    const subs = await rows(pool, "SELECT s.* FROM push_subs s JOIN users u ON u.id = s.user_id WHERE s.user_id = ? AND u.status = 'active'", [userId]);
    const done = await Promise.all(subs.map(s => post(s, message).catch(e => { console.error('push failed:', e.message); return 0; })));
    return done.filter(s => s >= 200 && s < 300).length;
  }

  let busy = null, again = false;
  async function drain() {
    do {
      again = false;
      for (const n of await rows(pool, 'SELECT id, user_id, body, task_id FROM notifs WHERE pushed = 0 ORDER BY created_at LIMIT 200')) {
        // claim first, so two running copies of the app never send the same one
        if ((await rows(pool, 'UPDATE notifs SET pushed = 1 WHERE id = ? AND pushed = 0', [n.id])).affectedRows)
          await send(n.user_id, { title: titleFor(n.body), body: n.body, url: n.task_id ? `/?task=${n.task_id}` : '/#notifications', tag: n.id });
      }
    } while (again);
  }
  // Send whatever has just been written. Calls that arrive meanwhile are picked up by the running pass.
  const flush = () => { if (busy) { again = true; return busy; } return busy = drain().catch(e => console.error('push:', e.message)).finally(() => { busy = null; }); };

  // Whatever reaches a phone is also kept in the Inbox. pushed = 1: it is sent here, not by flush().
  const keep = (userId, message, link, taskId = null) => {
    const text = `${message.title}: ${message.body}`.slice(0, link === 'habits' ? 200 : 400);
    return rows(pool, 'INSERT INTO notifs (id, user_id, body, task_id, link, pushed) VALUES (?,?,?,?,?,1)',
      [newId(), userId, link === 'habits' ? seal(config.key, 'notif', text) : text, taskId, link]);
  };
  const once = async (key, userId, message, link, taskId) => {
    if (!(await rows(pool, 'INSERT IGNORE INTO push_sent (k) VALUES (?)', [key])).affectedRows) return;
    await keep(userId, message, link, taskId);
    await send(userId, message);
  };
  /* Reminders that depend on the time of day. A few minutes' grace covers a late or restarted server. */
  async function tick(at = new Date()) {
    const day = today(), now = minutes(clock.format(at)), due = t => now - minutes(t) >= 0 && now - minutes(t) < 10;
    const has = 'user_id IN (SELECT user_id FROM push_subs)';
    for (const h of await rows(pool, `SELECT h.id, h.user_id, h.detail, l.taken FROM habits h LEFT JOIN habit_logs l ON l.habit_id = h.id AND l.day = ? WHERE h.slug = 'med' AND h.${has}`, [day])) {
      const slots = medList(open(config.key, 'med', h.detail)).flatMap(m => m.times.map(time => ({ ...m, time })));
      for (const [i, s] of slots.entries()) if (due(s.time) && h.taken?.[i] !== '1')
        await once(`med:${h.id}:${day}:${i}:${s.time}`, h.user_id, { title: 'Medication', body: `${s.name}${s.dose ? ' ' + s.dose : ''} at ${s.time}`, url: '/#habits', tag: `med-${s.time}` }, 'habits');
    }
    for (const e of await rows(pool, `SELECT id, user_id, title, start_at, kind FROM events WHERE day = ? AND ${has}`, [day])) {
      const left = minutes(e.start_at) - now;
      if (left >= 0 && left <= 10) await once(`event:${e.id}:${day}:${e.start_at}`, e.user_id, { title: SOON[e.kind] || 'Starting soon', body: `${e.title} at ${e.start_at}`, url: '/#calendar', tag: 'event-' + e.id }, 'calendar');
    }
    for (const t of await rows(pool, `SELECT id, assignee_id, title, reminder FROM tasks WHERE status <> 'completed' AND reminder LIKE ? AND assignee_id IN (SELECT user_id FROM push_subs)`, [day + ' %']))
      if (due(String(t.reminder).slice(11, 16))) await once(`task:${t.id}:${t.reminder}`, t.assignee_id, { title: 'Reminder', body: t.title.replace(/^Reminder: /, ''), url: `/?task=${t.id}`, tag: 'task-' + t.id }, 'tasks', t.id);
    await rows(pool, 'DELETE FROM push_sent WHERE at < NOW() - INTERVAL 3 DAY');
    await flush();
  }

  function mount(r) {
    r.get('/push/key', async (req, res) => res.json({ key: (await loadKeys()).public }));
    r.post('/push/subscribe', async (req, res) => {
      const { endpoint, keys: k } = req.body || {};
      if (!goodEndpoint(endpoint) || !/^[\w-]{80,100}$/.test(k?.p256dh || '') || !/^[\w-]{20,40}$/.test(k?.auth || '')) throw new ApiError(400, 'This device’s notification address is not supported');
      await rows(pool, 'REPLACE INTO push_subs (endpoint_hash, user_id, endpoint, p256dh, auth) VALUES (?,?,?,?,?)', [sha256(endpoint), req.user.id, endpoint, k.p256dh, k.auth]);
      res.json({ ok: true });
    });
    r.post('/push/unsubscribe', async (req, res) => {
      await rows(pool, 'DELETE FROM push_subs WHERE endpoint_hash = ? AND user_id = ?', [sha256(String(req.body?.endpoint || '')), req.user.id]);
      res.json({ ok: true });
    });
    r.post('/push/test', async (req, res) => {
      const message = { title: 'Test', body: 'Notifications are working on this device.', url: '/#notifications', tag: 'test' };
      const sent = await send(req.user.id, message);
      if (sent) await keep(req.user.id, message, null);
      res.json({ sent });
    });
  }
  return { mount, flush, tick };
}
module.exports = { createPush, encrypt, goodEndpoint, titleFor };
