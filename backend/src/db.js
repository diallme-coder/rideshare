'use strict';

const { Pool } = require('pg');
const config = require('./config');
const logger = require('./lib/logger');

// BIGINT (int8) → JS number. Safe for GNF amounts (< 2^53).
require('pg').types.setTypeParser(20, (v) => Number(v));
// NUMERIC → number
require('pg').types.setTypeParser(1700, (v) => Number(v));

const pool = new Pool({
  connectionString: config.db.url,
  ssl: config.db.ssl ? { rejectUnauthorized: false } : undefined,
  max: config.db.max,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  // Every connection resolves names in our schema first (public stays for extensions)
  options: config.db.schema ? `-c search_path=${config.db.schema},public` : undefined,
});

pool.on('error', (err) => logger.error({ err }, 'pg pool error'));

async function query(text, params) {
  const started = Date.now();
  const res = await pool.query(text, params);
  const ms = Date.now() - started;
  if (ms > 500) logger.warn({ ms, text: text.slice(0, 120) }, 'slow query');
  return res;
}

async function one(text, params) {
  const { rows } = await query(text, params);
  return rows[0] || null;
}

async function many(text, params) {
  const { rows } = await query(text, params);
  return rows;
}

/** Run fn(client) inside a transaction. */
async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { pool, query, one, many, tx };
