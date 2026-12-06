'use strict';

/**
 * Bootstrap the first super admin (with --if-configured it silently does nothing when the vars are unset):
 *   SUPER_ADMIN_EMAIL=you@example.com SUPER_ADMIN_PHONE=+224620000001 SUPER_ADMIN_PASSWORD='a long passphrase' npm run create-super-admin
 */
const bcrypt = require('bcryptjs');
const { pool } = require('../src/db');
const { normalizeGuineaPhone } = require('../src/lib/phone');

async function main() {
  const email = process.env.SUPER_ADMIN_EMAIL;
  const phone = normalizeGuineaPhone(process.env.SUPER_ADMIN_PHONE) || process.env.SUPER_ADMIN_PHONE;
  const password = process.env.SUPER_ADMIN_PASSWORD;
  const name = process.env.SUPER_ADMIN_NAME || 'Super Admin';
  if (process.argv.includes('--if-configured') && !email && !process.env.SUPER_ADMIN_PHONE && !password) {
    await pool.end();
    return; // nothing to bootstrap
  }
  if (!email || !phone || !password || password.length < 12) {
    console.error('Set SUPER_ADMIN_EMAIL, SUPER_ADMIN_PHONE and SUPER_ADMIN_PASSWORD (min 12 chars).');
    process.exit(1);
  }
  const hash = await bcrypt.hash(password, 12);
  const { rows } = await pool.query(
    `INSERT INTO users (phone, email, full_name, role, password_hash, status) VALUES ($1,$2,$3,'super_admin',$4,'active')
     ON CONFLICT (phone) DO UPDATE SET role='super_admin', email=EXCLUDED.email, password_hash=EXCLUDED.password_hash, status='active'
     RETURNING id, email`, [phone, email, name, hash]);
  console.log(`Super admin ready: ${rows[0].email} (${rows[0].id})`);
  await pool.end();
}

main().catch((err) => { console.error(err.message); process.exit(1); });
