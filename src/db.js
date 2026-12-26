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
/* One change at a time, for work that reads something and then writes all of it back.
   The queue stops waiting changes from using up the small database pool; the database lock covers a second app process. */
function turns(pool, name, busy) {
  let queue = Promise.resolve();
  async function exclusive(work) {
    const db = await pool.getConnection();
    try {
      const [[l]] = await db.query('SELECT GET_LOCK(?, 40) AS ok', [name]);
      if (!l.ok) throw busy();
      try { return await work(); } finally { await db.query('SELECT RELEASE_LOCK(?)', [name]); }
    } finally { db.release(); }
  }
  return work => { const next = queue.then(() => exclusive(work)); queue = next.catch(() => {}); return next; };
}
const newId = () => crypto.randomBytes(9).toString('base64url').replace(/[-_]/g, 'x');
module.exports = { createPool, rows, one, tx, turns, newId };
