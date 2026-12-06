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
  'commissions.manage': 'Set commission rates (per service and per merchant)',
  'referrals.read': 'View the referral programme: who invited whom, conversions',
};

const ALL = Object.keys(PERMISSIONS);

/**
 * Roles and their access level. `kind` = staff (console) or app (customer / driver / merchant apps).
 * Codes stay stable; labels are what people see.
 */
const ROLE_INFO = {
  super_admin: { kind: 'staff', fr: 'Super Admin', en: 'Super Admin', access_fr: 'Accès complet au système', access_en: 'Full system access' },
  admin: { kind: 'staff', fr: 'Administrateur', en: 'Admin', access_fr: 'Opérations quotidiennes', access_en: 'Daily operations' },
  operations_manager: { kind: 'staff', fr: 'Responsable des opérations', en: 'Operations Manager', access_fr: 'Chauffeurs et courses', access_en: 'Drivers & trips' },
  call_center_agent: { kind: 'staff', fr: 'Dispatcheur', en: 'Dispatcher', access_fr: 'Réservations manuelles et assistance', access_en: 'Manual booking & support' },
  finance: { kind: 'staff', fr: 'Responsable financier', en: 'Finance Manager', access_fr: 'Paiements et commissions', access_en: 'Payments & commissions' },
  marketing_manager: { kind: 'staff', fr: 'Responsable marketing', en: 'Marketing Manager', access_fr: 'Promotions et parrainages', access_en: 'Promotions & referrals' },
  driver_manager: { kind: 'staff', fr: 'Responsable chauffeurs', en: 'Driver Manager', access_fr: 'Intégration des chauffeurs', access_en: 'Driver onboarding' },
  merchant_manager: { kind: 'staff', fr: 'Responsable marchands', en: 'Merchant Manager', access_fr: 'Boutiques et restaurants', access_en: 'Stores & restaurants' },
  support_agent: { kind: 'staff', fr: 'Support client', en: 'Customer Support', access_fr: 'Assistance aux clients', access_en: 'Customer assistance' },
  legal: { kind: 'staff', fr: 'Juriste', en: 'Legal', access_fr: 'Contrôles juridiques et messages officiels', access_en: 'Legal checks & official messages' },
  driver: { kind: 'app', fr: 'Chauffeur', en: 'Driver', access_fr: 'Application chauffeur', access_en: 'Driver app' },
  merchant_owner: { kind: 'app', fr: 'Marchand', en: 'Merchant', access_fr: 'Portail marchand', access_en: 'Merchant portal' },
  merchant_staff: { kind: 'app', fr: 'Employé marchand', en: 'Merchant staff', access_fr: 'Portail marchand (commandes)', access_en: 'Merchant portal (orders)' },
  customer: { kind: 'app', fr: 'Client', en: 'Customer', access_fr: 'Application client', access_en: 'Customer app' },
};

const ROLE_PERMISSIONS = {
  customer: [],
  driver: [],
  merchant_owner: ['merchant.own.manage', 'merchant.own.menu', 'merchant.own.orders', 'merchant.own.analytics'],
  merchant_staff: ['merchant.own.orders'],
  // Customer Support — customer assistance
  support_agent: ['users.read', 'drivers.read', 'merchants.read', 'trips.read', 'payments.read', 'disputes.read', 'disputes.handle', 'sos.handle', 'calls.log', 'applications.read'],
  // Dispatcher — manual booking & support
  call_center_agent: ['users.read', 'trips.read', 'trips.book_on_behalf', 'trips.manage', 'calls.log', 'disputes.read', 'sos.handle', 'merchants.read'],
  // Finance Manager — payments & commissions
  finance: ['payments.read', 'payments.refund', 'payouts.approve', 'analytics.read', 'analytics.finance', 'commissions.manage', 'trips.read', 'merchants.read', 'drivers.read'],
  // Operations Manager — drivers & trips
  operations_manager: ['users.read', 'drivers.read', 'drivers.suspend', 'trips.read', 'trips.manage', 'trips.book_on_behalf', 'calls.log', 'sos.handle',
    'disputes.read', 'disputes.handle', 'analytics.read', 'applications.read', 'merchants.read'],
  // Marketing Manager — promotions & referrals
  marketing_manager: ['promos.manage', 'notifications.broadcast', 'referrals.read', 'analytics.read', 'users.read'],
  // Driver Manager — driver onboarding (documents step of driver approvals)
  driver_manager: ['drivers.read', 'drivers.verify', 'drivers.suspend', 'applications.read', 'users.read', 'trips.read', 'disputes.read'],
  // Merchant Manager — stores & restaurants (store check step of merchant approvals)
  merchant_manager: ['merchants.read', 'merchants.approve', 'applications.read', 'users.read', 'disputes.read', 'disputes.handle'],
  // Legal team: legal review steps and the wording of account messages
  legal: ['applications.read', 'applications.legal_review', 'templates.manage', 'users.read', 'drivers.read', 'merchants.read', 'audit.read'],
  // Admins approve accounts but legal steps stay with the legal team (and super admins)
  admin: ALL.filter((p) => !['pricing.manage', 'zones.manage', 'settings.manage', 'roles.manage', 'audit.read', 'applications.legal_review', 'templates.manage'].includes(p) && !p.startsWith('merchant.own.')),
  super_admin: ALL.filter((p) => !p.startsWith('merchant.own.')),
};

const STAFF_ROLES = Object.keys(ROLE_INFO).filter((r) => ROLE_INFO[r].kind === 'staff');

/**
 * Job titles of the organisation, each mapped to a system role, plus the extra permissions that job
 * needs (granted to the person as overrides when the title is chosen). Free-text titles are allowed too.
 */
const JOB_TITLES = {
  // Growth stage
  driver_success_manager: { fr: 'Responsable succès chauffeurs', en: 'Driver Success Manager', role: 'driver_manager', extra: ['analytics.read'],
    duties_fr: 'Recrutement, formation, suivi des performances et fidélisation des meilleurs chauffeurs',
    duties_en: 'Recruiting, training, monitoring performance and retaining top drivers' },
  merchant_partnership_manager: { fr: 'Responsable partenariats marchands', en: 'Merchant Partnership Manager', role: 'merchant_manager', extra: ['analytics.read'],
    duties_fr: 'Restaurants, épiceries, pharmacies, partenaires de livraison', duties_en: 'Restaurants, grocery stores, pharmacies, courier partners' },
  customer_success_manager: { fr: 'Responsable succès clients', en: 'Customer Success Manager', role: 'support_agent', extra: ['disputes.resolve', 'payments.refund', 'users.manage'],
    duties_fr: 'Clients VIP, réclamations, remboursements, fidélisation', duties_en: 'VIP customers, complaints, refunds, customer retention' },
  // Large operation (300+ drivers)
  fleet_manager: { fr: 'Responsable de flotte', en: 'Fleet Manager', role: 'driver_manager', extra: [],
    duties_fr: 'Véhicules des chauffeurs, inspections, suivi des assurances, partenariats garages',
    duties_en: 'Driver vehicles, vehicle inspections, insurance tracking, partnerships with garages' },
  fraud_safety_officer: { fr: 'Responsable fraude et sécurité', en: 'Fraud & Safety Officer', role: 'operations_manager', extra: ['users.manage', 'audit.read'],
    duties_fr: 'Fausses réservations, fautes de chauffeurs, abus de clients, incidents de sécurité',
    duties_en: 'Fake bookings, driver misconduct, customer abuse, safety incidents' },
  hr_manager: { fr: 'Responsable RH', en: 'HR Manager', role: 'support_agent', extra: [],
    duties_fr: 'Recrutement, paie, dossiers du personnel, formation (les comptes équipe restent gérés par le Super Admin)',
    duties_en: 'Hiring, payroll, employee records, staff training (team accounts stay with the Super Admin)' },
  business_development_manager: { fr: 'Responsable développement commercial', en: 'Business Development Manager', role: 'marketing_manager', extra: ['merchants.read'],
    duties_fr: 'Clients entreprises, partenariats aéroport, hôtels, contrats publics', duties_en: 'Corporate clients, airport partnerships, hotels, government contracts' },
};

/**
 * Additions to the defaults of roles that already existed, applied once per database (scripts/seed.js),
 * so super-admin edits made since are kept.
 */
const DEFAULT_GRANT_UPDATES = [
  { id: '2026-12-staff-access-levels', grants: { call_center_agent: ['trips.manage', 'sos.handle'] } },
];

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

module.exports = { PERMISSIONS, ROLE_PERMISSIONS, ROLE_INFO, STAFF_ROLES, JOB_TITLES, DEFAULT_GRANT_UPDATES, effectivePermissions, hasPermission };
