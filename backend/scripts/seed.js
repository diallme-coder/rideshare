'use strict';

/**
 * Seeds permissions (from src/rbac/permissions.js), reference data and — unless
 * SEED_DEMO=false — demo customer/drivers/merchant.
 */
const fs = require('fs');
const path = require('path');
const { pool } = require('../src/db');
const { PERMISSIONS, ROLE_PERMISSIONS } = require('../src/rbac/permissions');
const { seedDemoAccounts } = require('./demo-accounts');

async function main() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const [code, description] of Object.entries(PERMISSIONS)) {
      await client.query(`INSERT INTO permissions (code, description) VALUES ($1,$2) ON CONFLICT (code) DO UPDATE SET description=EXCLUDED.description`, [code, description]);
    }
    // Role defaults are only written the first time, so super-admin edits are never overwritten
    const { rows } = await client.query('SELECT count(*)::int AS n FROM role_permissions');
    if (rows[0].n === 0) {
      for (const [role, perms] of Object.entries(ROLE_PERMISSIONS)) {
        for (const p of perms) await client.query('INSERT INTO role_permissions (role, permission_code) VALUES ($1,$2)', [role, p]);
      }
      console.log('Role permissions seeded.');
    }
    if (process.env.SEED_DEMO === 'false') await client.query(`SET LOCAL conakrygo.skip_demo = 'on'`);
    await client.query(fs.readFileSync(path.resolve(__dirname, '../../database/seed.sql'), 'utf8'));
    await seedDemoAccounts(client);
    await client.query('COMMIT');
    console.log('Seed complete.');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Seed failed:', err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

main();
