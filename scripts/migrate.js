'use strict';
// Applies migrations/*.sql once each, in order, then makes sure the SSO signing key exists. Safe to repeat.
const fs = require('node:fs');
const path = require('node:path');
const mysql = require('mysql2/promise');
const { loadConfig } = require('../src/config');
const { ensureSigningKey } = require('../src/sso');

async function migrate(config, log = console.log) {
  const db = await mysql.createConnection({ ...config.db, charset: 'utf8mb4', multipleStatements: true });
  try {
    await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (name VARCHAR(100) PRIMARY KEY, applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP) DEFAULT CHARSET=utf8mb4');
    const [done] = await db.query('SELECT name FROM schema_migrations');
    const dir = path.join(config.root, 'migrations');
    for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
      if (done.some(d => d.name === f)) continue;
      await db.query(fs.readFileSync(path.join(dir, f), 'utf8'));
      await db.query('INSERT INTO schema_migrations (name) VALUES (?)', [f]);
      log('Applied ' + f);
    }
    if (await ensureSigningKey(config, db)) log('Created the single sign-on key');
  } finally { await db.end(); }
}
module.exports = { migrate };
if (require.main === module) migrate(loadConfig()).then(() => console.log('Database is up to date'), e => { console.error(e.message); process.exit(1); });
