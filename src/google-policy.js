'use strict';
/* The school's Chrome policy at Google. Synapse signs in as its own service account, which the
   Google administrator gives a small admin role. The whitelist writes only the allowed list of its org unit. Class scenes write
   both lists on one class's unit, and hand them back to the parent's when the scene ends. */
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
    return bare(j.orgUnitId);
  }
  const bare = id => String(id || '').replace(/^id:/, '');
  const unit = id => ({ targetResource: 'orgunits/' + id });
  // Every org unit under a path, for finding the class units.
  async function units(path) {
    const j = await call(`${p().directory}/admin/directory/v1/customer/${encodeURIComponent(p().customerId)}/orgunits?type=all&orgUnitPath=${encodeURIComponent(path)}`);
    return (j.organizationUnits || []).map(u => ({ id: bare(u.orgUnitId), parent: bare(u.parentOrgUnitId), name: u.name, path: u.orgUnitPath }));
  }
  // The URL rules in force on an org unit, and whether they are set on that unit itself rather than inherited.
  async function rules(orgUnitId) {
    const j = await call(policies() + ':resolve', { policyTargetKey: unit(orgUnitId), policySchemaFilter: SCHEMA });
    const found = j.resolvedPolicies?.[0], value = found?.value?.value || {};
    return { allow: value.urlAllowlist || [], block: value.urlBlocklist || [], own: found?.sourceKey?.targetResource === 'orgunits/' + orgUnitId };
  }
  const allowed = async orgUnitId => (await rules(orgUnitId)).allow;
  // Google replaces each list named in the update mask and leaves everything else alone.
  const modify = (orgUnitId, value) => call(policies() + '/orgunits:batchModify', { requests: [{ policyTargetKey: unit(orgUnitId), policyValue: { policySchema: SCHEMA, value }, updateMask: Object.keys(value).join(',') }] });
  const setAllowed = (orgUnitId, sites) => modify(orgUnitId, { urlAllowlist: sites });
  const setRules = (orgUnitId, allow, block) => modify(orgUnitId, { urlAllowlist: allow, urlBlocklist: block });
  const inherit = orgUnitId => call(policies() + '/orgunits:batchInherit', { requests: [{ policyTargetKey: unit(orgUnitId), policySchema: SCHEMA }] });
  return { configured, orgUnit, units, rules, allowed, setAllowed, setRules, inherit };
};
