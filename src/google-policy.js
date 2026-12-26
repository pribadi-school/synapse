'use strict';
/* The school's Chrome policy at Google. Synapse signs in as its own service account, which the
   Google administrator gives a small admin role. Only the allowed-sites list is ever written. */
const fs = require('node:fs');
const { SignJWT, importPKCS8 } = require('jose');
const { ApiError } = require('./check');

const SCHEMA = 'chrome.users.UrlBlocking';
const SCOPES = 'https://www.googleapis.com/auth/chrome.management.policy https://www.googleapis.com/auth/admin.directory.orgunit.readonly';

module.exports = function googlePolicy(config) {
  const p = () => config.policy;
  let cached; // { token, until, email }

  function key() {
    if (p().key) return p().key;
    try { const k = JSON.parse(fs.readFileSync(p().keyFile, 'utf8')); return k.client_email && k.private_key ? k : null; } catch { return null; }
  }
  const configured = () => !!(p().customerId && key());

  async function send(url, init) {
    const r = await fetch(url, { ...init, signal: AbortSignal.timeout(20000) })
      .catch(() => { throw new ApiError(502, 'Google did not answer. Try again in a moment.'); });
    const j = await r.json().catch(() => ({}));
    if (r.ok) return j;
    console.error('Google policy', r.status, j.error?.status || j.error || '', j.error?.message || j.error_description || '');
    if (r.status === 404) throw new ApiError(404, 'Google could not find that org unit.');
    throw new ApiError(502, r.status === 401 || r.status === 403 || j.error === 'invalid_grant'
      ? 'Google refused Synapse. The Google administrator should check the key, the two APIs and the admin role.'
      : 'Google did not accept the request. Try again in a moment.');
  }
  async function token() {
    const k = key();
    if (!k || !p().customerId) throw new ApiError(400, 'The Google key is not on the server yet. See the setup guide.');
    if (cached && cached.email === k.client_email && cached.until > Date.now()) return cached.token;
    const assertion = await new SignJWT({ scope: SCOPES }).setProtectedHeader({ alg: 'RS256', typ: 'JWT', ...(k.private_key_id ? { kid: k.private_key_id } : {}) })
      .setIssuer(k.client_email).setAudience(p().token).setIssuedAt().setExpirationTime('10m').sign(await importPKCS8(k.private_key, 'RS256'));
    const t = await send(p().token, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }) });
    cached = { token: t.access_token, until: Date.now() + (t.expires_in - 60) * 1000, email: k.client_email };
    return cached.token;
  }
  const call = async (url, body) => send(url, { headers: { Authorization: 'Bearer ' + await token(), ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}) });
  const policies = () => `${p().api}/v1/customers/${encodeURIComponent(p().customerId)}/policies`;

  async function orgUnit(path) {
    const j = await call(`${p().directory}/admin/directory/v1/customer/${encodeURIComponent(p().customerId)}/orgunits/${path.slice(1).split('/').map(encodeURIComponent).join('/')}`);
    return String(j.orgUnitId || '').replace(/^id:/, '');
  }
  // The allowed sites in force on an org unit, whether set on it or inherited.
  async function allowed(orgUnitId) {
    const j = await call(policies() + ':resolve', { policyTargetKey: { targetResource: 'orgunits/' + orgUnitId }, policySchemaFilter: SCHEMA });
    return j.resolvedPolicies?.[0]?.value?.value?.urlAllowlist || [];
  }
  // Google replaces the whole list; the update mask leaves the blocked list and everything else alone.
  async function setAllowed(orgUnitId, sites) {
    await call(policies() + '/orgunits:batchModify', { requests: [{ policyTargetKey: { targetResource: 'orgunits/' + orgUnitId }, policyValue: { policySchema: SCHEMA, value: { urlAllowlist: sites } }, updateMask: 'urlAllowlist' }] });
  }
  return { configured, orgUnit, allowed, setAllowed };
};
