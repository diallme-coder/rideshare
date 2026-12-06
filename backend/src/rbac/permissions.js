'use strict';

/**
 * Single source of truth for role-based access control.
 * scripts/seed.js writes these into `permissions` / `role_permissions`;
 * super admins can then add per-user grants/revocations (user_permission_overrides).
 */
const PERMISSIONS = {
  'users.read': 'View customer & staff accounts',
  'users.manage': 'Suspend, ban, edit accounts',
  'drivers.read': 'View driver profiles & documents',
  'drivers.verify': 'Approve or reject driver documents',
  'drivers.suspend': 'Suspend or reinstate drivers',
  'merchants.read': 'View merchants',
  'merchants.approve': 'Approve, suspend merchants & set commission',
  'merchant.own.manage': 'Manage own store profile & opening hours',
  'merchant.own.menu': 'Manage own catalogue',
  'merchant.own.orders': 'Accept & prepare own orders',
  'merchant.own.analytics': 'View own sales analytics & payouts',
  'trips.read': 'View all trips & live map',
  'trips.manage': 'Reassign / cancel / complete trips',
  'trips.book_on_behalf': 'Book trips for callers (call center)',
  'calls.log': 'Log call-center calls',
  'payments.read': 'View payments & ledgers',
  'payments.refund': 'Issue refunds',
  'payouts.approve': 'Approve driver & merchant payouts',
  'disputes.read': 'View disputes',
  'disputes.handle': 'Reply to and investigate disputes',
  'disputes.resolve': 'Resolve disputes incl. refunds',
  'sos.handle': 'Respond to SOS alerts',
  'analytics.read': 'Operational dashboards',
  'analytics.finance': 'Revenue & commission dashboards',
  'promos.manage': 'Create & disable promo codes',
  'notifications.broadcast': 'Send broadcast notifications',
  'pricing.manage': 'Edit pricing rules & surge caps',
  'zones.manage': 'Edit service zones',
  'settings.manage': 'Edit platform settings',
  'roles.manage': 'Edit role permissions & staff accounts',
  'audit.read': 'Read audit log',
  'applications.read': 'View account applications (drivers, merchants, staff, customers)',
  'applications.legal_review': 'Decide legal review steps of applications',
  'applications.approve': 'Give final approval to new accounts',
  'templates.manage': 'Write the messages sent on approval, rejection and deactivation',
};

const ALL = Object.keys(PERMISSIONS);

const ROLE_PERMISSIONS = {
  customer: [],
  driver: [],
  merchant_owner: ['merchant.own.manage', 'merchant.own.menu', 'merchant.own.orders', 'merchant.own.analytics'],
  merchant_staff: ['merchant.own.orders'],
  call_center_agent: ['users.read', 'trips.read', 'trips.book_on_behalf', 'calls.log', 'disputes.read', 'merchants.read'],
  support_agent: ['users.read', 'drivers.read', 'merchants.read', 'trips.read', 'payments.read', 'disputes.read', 'disputes.handle', 'sos.handle', 'calls.log', 'applications.read'],
  finance: ['payments.read', 'payments.refund', 'payouts.approve', 'analytics.read', 'analytics.finance', 'trips.read', 'merchants.read', 'drivers.read'],
  // Legal team: legal review steps and the wording of account messages
  legal: ['applications.read', 'applications.legal_review', 'templates.manage', 'users.read', 'drivers.read', 'merchants.read', 'audit.read'],
  // Admins approve accounts but legal steps stay with the legal team (and super admins)
  admin: ALL.filter((p) => !['pricing.manage', 'zones.manage', 'settings.manage', 'roles.manage', 'audit.read', 'applications.legal_review', 'templates.manage'].includes(p) && !p.startsWith('merchant.own.')),
  super_admin: ALL.filter((p) => !p.startsWith('merchant.own.')),
};

const STAFF_ROLES = ['support_agent', 'call_center_agent', 'finance', 'legal', 'admin', 'super_admin'];

/** Effective permissions = role defaults ± per-user overrides */
function effectivePermissions(role, overrides = [], rolePermissionsFromDb = null) {
  const base = rolePermissionsFromDb && rolePermissionsFromDb.length ? rolePermissionsFromDb : ROLE_PERMISSIONS[role] || [];
  const set = new Set(base);
  for (const o of overrides) {
    if (o.granted) set.add(o.permission_code);
    else set.delete(o.permission_code);
  }
  return set;
}

function hasPermission(perms, code) {
  return perms instanceof Set ? perms.has(code) : Array.isArray(perms) && perms.includes(code);
}

module.exports = { PERMISSIONS, ROLE_PERMISSIONS, STAFF_ROLES, effectivePermissions, hasPermission };
