'use strict';

/**
 * Seeds permissions (from src/rbac/permissions.js), reference data and — unless
 * SEED_DEMO=false — demo customer/drivers/merchant.
 */
const fs = require('fs');
const path = require('path');
const { pool } = require('../src/db');
const { PERMISSIONS, ROLE_PERMISSIONS, DEFAULT_GRANT_UPDATES } = require('../src/rbac/permissions');
const { seedDemoAccounts } = require('./demo-accounts');

async function main() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const newPermissions = new Set();
    for (const [code, description] of Object.entries(PERMISSIONS)) {
      const { rows: [r] } = await client.query(
        `INSERT INTO permissions (code, description) VALUES ($1,$2) ON CONFLICT (code) DO UPDATE SET description=EXCLUDED.description
         RETURNING (xmax = 0) AS inserted`, [code, description]);
      if (r.inserted) newPermissions.add(code);
    }
    // Role defaults never overwrite super-admin edits. On an existing database:
    //  - a permission that did not exist before is granted to its default roles;
    //  - a role seen for the first time (e.g. 'legal') gets its full default set.
    const { rows } = await client.query('SELECT count(*)::int AS n FROM role_permissions');
    const firstRun = rows[0].n === 0;
    const seen = await client.query(`SELECT value FROM app_settings WHERE key = 'rbac.seeded_roles'`);
    const seededRoles = new Set(seen.rows[0]?.value
      || (await client.query('SELECT DISTINCT role::text AS role FROM role_permissions')).rows.map((x) => x.role));
    let granted = 0;
    for (const [role, perms] of Object.entries(ROLE_PERMISSIONS)) {
      for (const p of perms) {
        if (!firstRun && seededRoles.has(role) && !newPermissions.has(p)) continue;
        const r = await client.query('INSERT INTO role_permissions (role, permission_code) VALUES ($1,$2) ON CONFLICT DO NOTHING', [role, p]);
        granted += r.rowCount;
      }
      seededRoles.add(role);
    }
    await client.query(
      `INSERT INTO app_settings (key, value, description) VALUES ('rbac.seeded_roles', $1, 'Roles whose default permissions were applied (internal)')
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [JSON.stringify([...seededRoles])]);
    // One-off additions to existing roles' defaults (each applied once)
    const doneRow = await client.query(`SELECT value FROM app_settings WHERE key = 'rbac.applied_updates'`);
    const done = new Set(doneRow.rows[0]?.value || []);
    for (const u of DEFAULT_GRANT_UPDATES) {
      if (done.has(u.id)) continue;
      if (!firstRun) {
        for (const [role, perms] of Object.entries(u.grants)) {
          for (const p of perms) granted += (await client.query('INSERT INTO role_permissions (role, permission_code) VALUES ($1,$2) ON CONFLICT DO NOTHING', [role, p])).rowCount;
        }
      }
      done.add(u.id);
    }
    await client.query(
      `INSERT INTO app_settings (key, value, description) VALUES ('rbac.applied_updates', $1, 'Role permission updates already applied (internal)')
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [JSON.stringify([...done])]);
    if (granted) console.log(`Role permissions granted: ${granted}.`);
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
