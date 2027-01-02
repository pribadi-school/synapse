'use strict';
const path = require('node:path');
const fs = require('node:fs');

const ROOT = path.join(__dirname, '..');

function version() {
  try {
    const head = fs.readFileSync(path.join(ROOT, '.git/HEAD'), 'utf8').trim();
    if (!head.startsWith('ref: ')) return head.slice(0, 7);
    const ref = head.slice(5);
    const loose = path.join(ROOT, '.git', ref);
    if (fs.existsSync(loose)) return fs.readFileSync(loose, 'utf8').slice(0, 7);
    const packed = fs.readFileSync(path.join(ROOT, '.git/packed-refs'), 'utf8').split('\n').find(l => l.endsWith(ref));
    return packed ? packed.slice(0, 7) : 'dev';
  } catch { return 'dev'; }
}

function loadConfig(env = process.env) {
  const file = path.join(ROOT, '.env');
  if (env === process.env && fs.existsSync(file)) process.loadEnvFile(file);
  const production = env.NODE_ENV === 'production';
  const missing = ['BASE_URL', 'APP_KEY', 'DB_NAME', 'DB_USER'].filter(k => !env[k]);
  if (missing.length) throw new Error('Missing settings in .env: ' + missing.join(', '));
  if (!/^[0-9a-f]{64}$/i.test(env.APP_KEY)) throw new Error('APP_KEY must be 64 hex characters (openssl rand -hex 32)');
  const baseUrl = env.BASE_URL.replace(/\/+$/, '');
  if (production && !baseUrl.startsWith('https://')) throw new Error('BASE_URL must use https in production');
  return {
    root: ROOT, production, baseUrl, version: version(),
    port: env.PORT || 3040,
    key: Buffer.from(env.APP_KEY, 'hex'),
    db: { host: env.DB_HOST || 'localhost', port: +env.DB_PORT || 3306, user: env.DB_USER, password: env.DB_PASSWORD || '', database: env.DB_NAME, ...(env.DB_SOCKET ? { socketPath: env.DB_SOCKET } : {}) },
    domain: (env.SCHOOL_DOMAIN || 'pribadidepok.sch.id').toLowerCase(),
    // Short links are shown and shared on the school's own address; the school website passes them on (src/links.js).
    shortBase: env.SHORT_LINK_BASE ?? (env.NODE_ENV === 'production' ? `https://${(env.SCHOOL_DOMAIN || 'pribadidepok.sch.id').toLowerCase()}/` : ''),
    // Students share the school domain; their addresses end in .smp24, .sma25 and so on.
    studentPattern: new RegExp(env.STUDENT_PATTERN || '\\.(sd|smp|sma)\\d{2}$', 'i'),
    adminEmails: (env.ADMIN_EMAILS || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean),
    sessionDays: 7,
    // Never available in production, whatever .env says.
    devLogin: !production && env.DEV_LOGIN === '1',
    google: {
      clientId: env.GOOGLE_CLIENT_ID || '', clientSecret: env.GOOGLE_CLIENT_SECRET || '',
      auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token',
      revoke: 'https://oauth2.googleapis.com/revoke', jwks: 'https://www.googleapis.com/oauth2/v3/certs', api: 'https://www.googleapis.com', gmail: 'https://gmail.googleapis.com', tasks: 'https://tasks.googleapis.com',
    },
    // The service account that sets the student whitelist at Google (docs/WHITELIST.md).
    policy: {
      keyFile: env.GOOGLE_POLICY_KEY_FILE || '', customerId: env.GOOGLE_CUSTOMER_ID || '', key: null,
      api: 'https://chromepolicy.googleapis.com', directory: 'https://admin.googleapis.com', token: 'https://oauth2.googleapis.com/token',
    },
    // Uploaded e-books. Outside public/, so they are only served to signed-in staff.
    booksDir: env.BOOKS_DIR || path.join(ROOT, 'storage', 'books'),
    // The Common Assessment app, whose bookings teachers change here.
    caUrl: (env.CA_URL || 'https://pribadidepok.sch.id/ca-schedule').replace(/\/+$/, ''),
    weatherUrl: env.WEATHER_URL ?? 'https://api.open-meteo.com/v1/forecast',
    googleWeatherKey: env.GOOGLE_WEATHER_KEY || '',
    googleWeatherUrl: 'https://weather.googleapis.com/v1',
  };
}
module.exports = { loadConfig };
