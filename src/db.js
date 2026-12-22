'use strict';
const mysql = require('mysql2/promise');
const crypto = require('node:crypto');

// A small pool: the hosting account limits processes and connections across all school apps.
function createPool(db) {
  const pool = mysql.createPool({ ...db, connectionLimit: 5, maxIdle: 1, idleTimeout: 60000, charset: 'utf8mb4', timezone: 'Z', dateStrings: true, decimalNumbers: true });
  pool.on('connection', c => c.query("SET time_zone = '+00:00'"));
  return pool;
}
const rows = async (db, sql, args) => (await db.query(sql, args))[0];
const one = async (db, sql, args) => (await rows(db, sql, args))[0] || null;
async function tx(pool, fn) {
  const c = await pool.getConnection();
  try { await c.beginTransaction(); const r = await fn(c); await c.commit(); return r; }
  catch (e) { await c.rollback(); throw e; }
  finally { c.release(); }
}
const newId = () => crypto.randomBytes(9).toString('base64url').replace(/[-_]/g, 'x');
module.exports = { createPool, rows, one, tx, newId };
