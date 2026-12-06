'use strict';

/**
 * Minimal migration runner.
 *   001_init           = database/schema.sql
 *   NNN_*.sql          = database/migrations/*.sql (applied in name order)
 */
const fs = require('fs');
const path = require('path');
const { pool } = require('../src/db');
const config = require('../src/config');

const root = path.resolve(__dirname, '../../database');

async function main() {
  const client = await pool.connect();
  try {
    if (config.db.schema) {
      await client.query(`CREATE SCHEMA IF NOT EXISTS ${config.db.schema}`);
      await client.query(`SET search_path TO ${config.db.schema}, public`);
    }
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
    const done = new Set((await client.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
    const files = [{ name: '001_init', file: path.join(root, 'schema.sql') }];
    const migDir = path.join(root, 'migrations');
    if (fs.existsSync(migDir)) {
      for (const f of fs.readdirSync(migDir).filter((f) => f.endsWith('.sql')).sort()) files.push({ name: f.replace(/\.sql$/, ''), file: path.join(migDir, f) });
    }
    for (const m of files) {
      if (done.has(m.name)) continue;
      process.stdout.write(`→ applying ${m.name} ... `);
      await client.query('BEGIN');
      await client.query(fs.readFileSync(m.file, 'utf8'));
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [m.name]);
      await client.query('COMMIT');
      console.log('ok');
    }
    console.log('Migrations up to date.');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('\nMigration failed:', err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

main();
