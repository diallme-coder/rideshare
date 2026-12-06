'use strict';

/**
 * Demo sign-ins, one per role, all sharing DEMO_PASSWORD.
 *   DEMO_PASSWORD set   → accounts below exist and accept that password (POST /auth/login)
 *   DEMO_PASSWORD unset → every @demo.gn account loses its password, so the demo logins stop working
 * Runs inside seed.js after seed.sql (which creates the demo customer, drivers and merchant).
 */
const bcrypt = require('bcryptjs');

const ACCOUNTS = [
  { email: 'customer@demo.gn', phone: '+224622100001', name: 'Aïssatou Bah', role: 'customer' },
  { email: 'driver@demo.gn', phone: '+224622200001', name: 'Mamadou Diallo', role: 'driver' },
  { email: 'moto@demo.gn', phone: '+224622200002', name: 'Ibrahima Camara', role: 'driver' },
  { email: 'merchant@demo.gn', phone: '+224622300001', name: 'Fatoumata Sylla', role: 'merchant_owner' },
  { email: 'staff@demo.gn', phone: '+224622300002', name: 'Mariama Touré', role: 'merchant_staff' },
  { email: 'support@demo.gn', phone: '+224620900001', name: 'Alpha Condé', role: 'support_agent' },
  { email: 'dispatcher@demo.gn', phone: '+224620900002', name: 'Hawa Keita', role: 'call_center_agent' },
  { email: 'finance@demo.gn', phone: '+224620900003', name: 'Sékou Barry', role: 'finance' },
  { email: 'legal@demo.gn', phone: '+224620900006', name: 'Aïcha Diallo', role: 'legal' },
  { email: 'operations@demo.gn', phone: '+224620900007', name: 'Mohamed Soumah', role: 'operations_manager' },
  { email: 'marketing@demo.gn', phone: '+224620900008', name: 'Nènè Bah', role: 'marketing_manager' },
  { email: 'drivermanager@demo.gn', phone: '+224620900009', name: 'Abdoulaye Kanté', role: 'driver_manager' },
  { email: 'merchantmanager@demo.gn', phone: '+224620900010', name: 'Fatoumata Bangoura', role: 'merchant_manager' },
  { email: 'admin@demo.gn', phone: '+224620900004', name: 'Boubacar Fofana', role: 'admin' },
  { email: 'superadmin@demo.gn', phone: '+224620900005', name: 'Kadija Sacko', role: 'super_admin' },
];

async function seedDemoAccounts(client, password = process.env.DEMO_PASSWORD) {
  if (!password) {
    const { rowCount } = await client.query(`UPDATE users SET password_hash = NULL WHERE email LIKE '%@demo.gn' AND password_hash IS NOT NULL`);
    if (rowCount) console.log(`Demo passwords removed from ${rowCount} accounts.`);
    return [];
  }
  const hash = await bcrypt.hash(password, 10);
  for (const a of ACCOUNTS) {
    // Keep the role of a seeded user (a driver stays a driver); create the others
    const { rows } = await client.query(
      `INSERT INTO users (phone, email, full_name, role, password_hash, status) VALUES ($1,$2,$3,$4,$5,'active')
       ON CONFLICT (phone) DO UPDATE SET email = EXCLUDED.email, password_hash = EXCLUDED.password_hash, status = 'active'
       RETURNING id`, [a.phone, a.email, a.name, a.role, hash]);
    if (a.role === 'merchant_staff') {
      await client.query(
        `INSERT INTO merchant_staff (merchant_id, user_id) SELECT m.id, $1 FROM merchants m WHERE m.owner_id = (SELECT id FROM users WHERE phone = '+224622300001')
         ON CONFLICT DO NOTHING`, [rows[0].id]);
    }
  }
  console.log(`Demo accounts ready (${ACCOUNTS.length}).`);
  return ACCOUNTS;
}

module.exports = { seedDemoAccounts, ACCOUNTS };
