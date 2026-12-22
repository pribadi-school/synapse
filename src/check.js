'use strict';
// Input checks. Each one returns a clean value or throws an error the API turns into a 4xx answer.
class ApiError extends Error { constructor(status, message) { super(message); this.status = status; } }
const bad = m => { throw new ApiError(400, m); };
const str = (v, label, max = 200, required = true) => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (required && !s) bad(`${label} is required`);
  if (s.length > max) bad(`${label} is too long (at most ${max} characters)`);
  return s;
};
const num = (v, label, min, max) => { const n = Number(v); if (v === '' || v === null || !Number.isFinite(n) || n < min || n > max) bad(`${label} must be between ${min} and ${max}`); return n; };
const int = (v, label, min, max) => Math.round(num(v, label, min, max));
const pick = (v, label, list) => list.includes(v) ? v : bad(`${label} is not valid`);
const date = (v, label = 'Date') => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v ? v : bad(`${label} is not a valid date`);
const time = (v, label = 'Time', required = true) => !v && !required ? '' : /^([01]\d|2[0-3]):[0-5]\d$/.test(v || '') ? v : bad(`${label} is not a valid time`);
const url = (v, label = 'Link', required = true) => {
  const s = str(v, label, 1000, required); if (!s) return '';
  let u; try { u = new URL(s); } catch { bad(`${label} is not a valid address`); }
  if (!['https:', 'http:'].includes(u.protocol)) bad(`${label} must start with https://`);
  return s;
};
module.exports = { ApiError, str, num, int, pick, date, time, url };
