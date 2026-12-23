'use strict';
/* Google sign-in and Google Workspace. Signing in asks only for name and e-mail. Calendar, Gmail, Drive and Tasks are
   connected one at a time from Settings; the refresh token is stored encrypted and never reaches the browser. */
const crypto = require('node:crypto');
const { createRemoteJWKSet, jwtVerify } = require('jose');
const { rows, one } = require('./db');
const { seal, open } = require('./crypto');
const { ApiError } = require('./check');

const SERVICES = {
  calendar: 'https://www.googleapis.com/auth/calendar.events',
  gmail: 'https://www.googleapis.com/auth/gmail.readonly',
  drive: 'https://www.googleapis.com/auth/drive.metadata.readonly',
  tasks: 'https://www.googleapis.com/auth/tasks.readonly',
};

module.exports = function google(config, pool) {
  const g = config.google, redirect = config.baseUrl + '/auth/google/callback';
  let jwks;
  const access = new Map(); // user id -> { token, until }

  async function form(url, body) {
    const r = await fetch(url, { method: 'POST', body: new URLSearchParams(body), signal: AbortSignal.timeout(10000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error('Google answered ' + r.status + ' ' + (j.error || '')), { google: j.error });
    return j;
  }
  function authUrl({ state, nonce, verifier, service, email }) {
    const q = {
      client_id: g.clientId, redirect_uri: redirect, response_type: 'code', state, nonce, hd: config.domain,
      scope: ['openid', 'email', 'profile', ...(service ? [SERVICES[service]] : [])].join(' '),
      code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
      ...(service ? { access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', login_hint: email } : { prompt: 'select_account' }),
    };
    return g.auth + '?' + new URLSearchParams(q);
  }
  async function exchange(code, flow) {
    const t = await form(g.token, { code, client_id: g.clientId, client_secret: g.clientSecret, redirect_uri: redirect, grant_type: 'authorization_code', code_verifier: flow.verifier });
    jwks ??= createRemoteJWKSet(new URL(g.jwks));
    const { payload } = await jwtVerify(t.id_token, jwks, { audience: g.clientId, issuer: ['https://accounts.google.com', 'accounts.google.com'] });
    if (payload.nonce !== flow.nonce) throw new Error('Google nonce did not match');
    return { profile: payload, tokens: t };
  }
  async function saveLink(user, profile, tokens) {
    if (profile.sub !== user.google_sub) throw new ApiError(403, 'other-account');
    if (!tokens.refresh_token) throw new ApiError(502, 'no-refresh');
    const granted = (tokens.scope || '').split(' '), have = Object.keys(SERVICES).filter(s => granted.includes(SERVICES[s]));
    if (!have.length) throw new ApiError(403, 'not-granted');
    await rows(pool, 'REPLACE INTO google_links (user_id, refresh_enc, scopes, updated_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [user.id, seal(config.key, 'google:' + user.id, tokens.refresh_token), have.join(' ')]);
    access.delete(user.id);
  }
  async function accessToken(userId, service) {
    const link = await one(pool, 'SELECT refresh_enc, scopes FROM google_links WHERE user_id = ?', [userId]);
    if (!link || !link.scopes.split(' ').includes(service)) throw new ApiError(409, 'Connect this Google service in Settings first');
    const hit = access.get(userId);
    if (hit && hit.until > Date.now()) return hit.token;
    try {
      const t = await form(g.token, { client_id: g.clientId, client_secret: g.clientSecret, refresh_token: open(config.key, 'google:' + userId, link.refresh_enc) || '', grant_type: 'refresh_token' });
      access.set(userId, { token: t.access_token, until: Date.now() + (t.expires_in - 60) * 1000 });
      return t.access_token;
    } catch (e) {
      if (e.google !== 'invalid_grant') throw new ApiError(502, 'Google did not answer. Try again in a moment.');
      await rows(pool, 'DELETE FROM google_links WHERE user_id = ?', [userId]); // access was revoked at Google
      throw new ApiError(409, 'Google access has ended. Connect it again in Settings.');
    }
  }
  async function call(userId, service, url, init = {}) {
    const t = await accessToken(userId, service);
    const r = await fetch(url, { ...init, headers: { Authorization: 'Bearer ' + t, ...(init.body ? { 'Content-Type': 'application/json' } : {}) }, signal: AbortSignal.timeout(12000) })
      .catch(() => { throw new ApiError(502, 'Google did not answer. Try again in a moment.'); });
    if (r.status === 204) return null;
    const j = await r.json().catch(() => null);
    if (!r.ok) {
      const why = j?.error?.errors?.[0]?.reason || j?.error?.details?.find(d => d.reason)?.reason || '';
      console.error('Google', service, r.status, j?.error?.status || '', why);
      if (why === 'accessNotConfigured' || why === 'SERVICE_DISABLED') throw new ApiError(502, `The Google ${{ calendar: 'Calendar', gmail: 'Gmail', drive: 'Drive', tasks: 'Tasks' }[service] || service} API is not switched on for Synapse yet. Ask the administrator to enable it in Google Cloud.`);
      if (r.status === 404 || r.status === 410) throw new ApiError(404, 'Google no longer has this item');
      throw new ApiError(502, r.status === 403 ? 'Google refused this request. Ask the administrator to check that the service is enabled.' : 'Google did not answer. Try again in a moment.');
    }
    return j;
  }

  const wib = iso => new Date(new Date(iso).getTime() + 7 * 36e5).toISOString();
  const cal = g.api + '/calendar/v3/calendars/primary/events';
  async function events(userId, from, to) {
    const q = new URLSearchParams({ timeMin: from + 'T00:00:00+07:00', timeMax: to + 'T23:59:59+07:00', singleEvents: 'true', orderBy: 'startTime', maxResults: '250' });
    const j = await call(userId, 'calendar', `${cal}?${q}`);
    return (j.items || []).filter(e => e.status !== 'cancelled').flatMap(e => {
      const base = { id: 'g:' + e.id, google: e.id, title: e.summary || '(No title)', kind: 'google', meet: e.hangoutLink || '', url: e.htmlLink || '' };
      if (!e.start?.dateTime) return [{ ...base, date: e.start?.date, start: '', end: '', allDay: true }];
      const s = wib(e.start.dateTime), f = wib(e.end.dateTime), same = s.slice(0, 10) === f.slice(0, 10);
      return [{ ...base, date: s.slice(0, 10), start: s.slice(11, 16), end: same ? f.slice(11, 16) : '23:59' }];
    });
  }
  async function addEvent(userId, e, meet) {
    const body = { summary: e.title, start: { dateTime: `${e.date}T${e.start}:00`, timeZone: 'Asia/Jakarta' }, end: { dateTime: `${e.date}T${e.end}:00`, timeZone: 'Asia/Jakarta' }, ...(meet ? { conferenceData: { createRequest: { requestId: crypto.randomUUID(), conferenceSolutionKey: { type: 'hangoutsMeet' } } } } : {}) };
    return call(userId, 'calendar', `${cal}?conferenceDataVersion=1`, { method: 'POST', body: JSON.stringify(body) });
  }
  const moveEvent = (userId, id, e) => call(userId, 'calendar', `${cal}/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ ...(e.title ? { summary: e.title } : {}), start: { dateTime: `${e.date}T${e.start}:00`, timeZone: 'Asia/Jakarta' }, end: { dateTime: `${e.date}T${e.end}:00`, timeZone: 'Asia/Jakarta' } }) });
  const deleteEvent = (userId, id) => call(userId, 'calendar', `${cal}/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(e => { if (e.status !== 404) throw e; });

  const header = (m, n) => m.payload?.headers?.find(h => h.name.toLowerCase() === n)?.value || '';
  const brief = m => ({ id: m.id, thread: m.threadId, from: header(m, 'from').replace(/\s*<[^>]*>$/, '').replace(/^"|"$/g, '') || header(m, 'from'), address: (header(m, 'from').match(/<([^>]+)>/) || [, header(m, 'from')])[1], subject: header(m, 'subject') || '(No subject)', snippet: decode(m.snippet || ''), at: +m.internalDate, unread: (m.labelIds || []).includes('UNREAD') });
  const decode = s => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
  function text(part) {
    if (!part) return '';
    const find = (p, type) => p.mimeType === type && p.body?.data ? p : (p.parts || []).map(x => find(x, type)).find(Boolean);
    const plain = find(part, 'text/plain'); if (plain) return Buffer.from(plain.body.data, 'base64url').toString('utf8');
    const html = find(part, 'text/html'); if (!html) return '';
    return decode(Buffer.from(html.body.data, 'base64url').toString('utf8').replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, '').replace(/<(br|\/p|\/div|\/tr|\/li|\/h\d)[^>]*>/gi, '\n').replace(/<[^>]+>/g, '')).replace(/[ \t]+/g, ' ').replace(/\n\s*\n\s*\n+/g, '\n\n').trim();
  }
  async function mail(userId) {
    const base = g.gmail + '/gmail/v1/users/me/messages';
    const list = await call(userId, 'gmail', `${base}?labelIds=INBOX&maxResults=15`);
    const q = 'format=metadata&metadataHeaders=From&metadataHeaders=Subject';
    return (await Promise.all((list.messages || []).map(m => call(userId, 'gmail', `${base}/${m.id}?${q}`)))).map(brief);
  }
  async function message(userId, id) { const m = await call(userId, 'gmail', `${g.gmail}/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=full`); return { ...brief(m), body: text(m.payload).slice(0, 20000) }; }
  async function drive(userId, q) {
    const term = q.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const p = new URLSearchParams({ pageSize: '24', orderBy: 'viewedByMeTime desc', fields: 'files(id,name,mimeType,webViewLink,modifiedTime,owners(displayName))', q: `trashed = false${q ? ` and name contains '${term}'` : ''}`, supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' });
    const j = await call(userId, 'drive', `${g.api}/drive/v3/files?${p}`);
    return (j.files || []).map(f => ({ id: f.id, name: f.name, type: f.mimeType, url: f.webViewLink, modified: f.modifiedTime?.slice(0, 10) || '', owner: f.owners?.[0]?.displayName || '' }));
  }
  async function tasks(userId) {
    const j = await call(userId, 'tasks', `${g.tasks}/tasks/v1/lists/@default/tasks?showCompleted=false&maxResults=50`);
    return (j.items || []).filter(t => t.title).map(t => ({ id: t.id, title: t.title, due: t.due?.slice(0, 10) || '', notes: t.notes || '' }));
  }
  async function disconnect(userId) {
    const link = await one(pool, 'SELECT refresh_enc FROM google_links WHERE user_id = ?', [userId]);
    if (!link) return;
    await rows(pool, 'DELETE FROM google_links WHERE user_id = ?', [userId]); access.delete(userId);
    const t = open(config.key, 'google:' + userId, link.refresh_enc);
    if (t) await form(g.revoke, { token: t }).catch(e => console.error('Google revoke:', e.message));
  }
  return { ready: () => !!(g.clientId && g.clientSecret), authUrl, exchange, saveLink, events, addEvent, moveEvent, deleteEvent, mail, message, drive, tasks, disconnect };
};
module.exports.SERVICES = SERVICES;
