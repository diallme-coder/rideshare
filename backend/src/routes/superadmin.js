'use strict';

const express = require('express');
const bcrypt = require('bcryptjs');
const config = require('../config');
const db = require('../db');
const cache = require('../lib/cache');
const { ah, AppError, notFound } = require('../lib/errors');
const { validate, audit } = require('../middleware/common');
const { authenticate, requirePermission, invalidatePrincipal } = require('../middleware/auth');
const { PERMISSIONS, ROLE_PERMISSIONS, ROLE_INFO, STAFF_ROLES, JOB_TITLES } = require('../rbac/permissions');
const approvals = require('../services/approvals');
const { normalizeGuineaPhone } = require('../lib/phone');
const { z, idParam, service } = require('./schemas');

const router = express.Router();
router.use(authenticate);

const ROLES = Object.keys(ROLE_INFO);

// ---------- Roles & permissions ----------
router.get('/roles', requirePermission('roles.manage'), ah(async (_req, res) => {
  const rows = await db.many('SELECT role, permission_code FROM role_permissions');
  const matrix = Object.fromEntries(ROLES.map((r) => {
    const fromDb = rows.filter((x) => x.role === r).map((x) => x.permission_code);
    return [r, fromDb.length ? fromDb : ROLE_PERMISSIONS[r]];
  }));
  res.json({ permissions: PERMISSIONS, roles: ROLES, roleInfo: ROLE_INFO, staffRoles: STAFF_ROLES, jobTitles: JOB_TITLES, matrix });
}));

router.put('/roles/:role/permissions', requirePermission('roles.manage'), validate({
  params: z.object({ role: z.enum(ROLES) }), body: z.object({ permissions: z.array(z.enum(Object.keys(PERMISSIONS))) }),
}), ah(async (req, res) => {
  if (req.params.role === 'super_admin' && !req.body.permissions.includes('roles.manage')) {
    throw new AppError(400, 'LOCKOUT', 'super_admin must keep roles.manage');
  }
  const before = (await db.many('SELECT permission_code FROM role_permissions WHERE role=$1', [req.params.role])).map((r) => r.permission_code);
  await db.tx(async (client) => {
    await client.query('DELETE FROM role_permissions WHERE role=$1', [req.params.role]);
    for (const p of req.body.permissions) await client.query('INSERT INTO role_permissions (role, permission_code) VALUES ($1,$2)', [req.params.role, p]);
  });
  invalidatePrincipal();
  await audit(req, 'roles.update', 'role', req.params.role, before, req.body.permissions);
  res.json({ role: req.params.role, permissions: req.body.permissions });
}));

router.put('/users/:id/overrides', requirePermission('roles.manage'), validate({
  params: idParam, body: z.object({ overrides: z.array(z.object({ permission: z.enum(Object.keys(PERMISSIONS)), granted: z.boolean() })) }),
}), ah(async (req, res) => {
  await db.tx(async (client) => {
    await client.query('DELETE FROM user_permission_overrides WHERE user_id=$1', [req.params.id]);
    for (const o of req.body.overrides) {
      await client.query('INSERT INTO user_permission_overrides (user_id, permission_code, granted, granted_by) VALUES ($1,$2,$3,$4)',
        [req.params.id, o.permission, o.granted, req.user.id]);
    }
  });
  invalidatePrincipal(req.params.id);
  await audit(req, 'user.overrides', 'user', req.params.id, null, req.body.overrides);
  res.json({ ok: true });
}));

// ---------- Staff accounts ----------
router.get('/staff', requirePermission('roles.manage'), ah(async (_req, res) => {
  res.json({ staff: await db.many(
    `SELECT u.id, u.full_name, u.phone, u.email, u.role, u.status, u.last_login_at, u.job_title,
            coalesce((SELECT json_agg(json_build_object('permission', o.permission_code, 'granted', o.granted)) FROM user_permission_overrides o WHERE o.user_id=u.id), '[]') AS overrides
       FROM users u WHERE u.role = ANY($1::user_role[]) AND u.deleted_at IS NULL ORDER BY u.role, u.full_name`, [STAFF_ROLES]) });
}));

router.post('/staff', requirePermission('roles.manage'), validate({
  body: z.object({
    fullName: z.string().min(2).max(80), phone: z.string().min(8).max(20), email: z.string().email(),
    role: z.enum(STAFF_ROLES).optional(), password: z.string().min(12).max(200),
    jobTitle: z.string().trim().min(2).max(80).optional(), // a JOB_TITLES key, or any title
  }).refine((b) => b.role || JOB_TITLES[b.jobTitle], 'role or a known jobTitle is required'),
}), ah(async (req, res) => {
  const phone = normalizeGuineaPhone(req.body.phone) || req.body.phone;
  const hash = await bcrypt.hash(req.body.password, 12);
  const preset = JOB_TITLES[req.body.jobTitle];
  const role = req.body.role || preset.role;
  if (role === 'super_admin') throw new AppError(400, 'NOT_ALLOWED', 'Super admins are not created from this form');
  // New staff start 'pending' and go through the staff approval steps (contract, management approval)
  const u = await db.one(
    `INSERT INTO users (phone, email, full_name, role, password_hash, status, job_title) VALUES ($1,$2,$3,$4,$5,'pending',$6)
     RETURNING id, full_name, phone, email, role, status, job_title`,
    [phone, req.body.email, req.body.fullName, role, hash, preset ? preset.en : (req.body.jobTitle || null)]);
  // The job's extra permissions (e.g. refunds for Customer Success) as per-person grants
  for (const perm of preset?.extra || []) {
    await db.query(`INSERT INTO user_permission_overrides (user_id, permission_code, granted, granted_by) VALUES ($1,$2,true,$3) ON CONFLICT DO NOTHING`, [u.id, perm, req.user.id]);
  }
  await audit(req, 'staff.create', 'user', u.id, null, { role: u.role, jobTitle: u.job_title, extra: preset?.extra || [] });
  const application = await approvals.submit({ accountType: 'staff', userId: u.id, createdBy: req.user.id });
  const fresh = await db.one('SELECT id, full_name, phone, email, role, status, job_title FROM users WHERE id=$1', [u.id]);
  res.status(201).json({ staff: fresh, application: { id: application.id, reference: application.reference, status: application.status } });
}));

router.patch('/staff/:id', requirePermission('roles.manage'), validate({
  params: idParam,
  body: z.object({
    role: z.enum(STAFF_ROLES).optional(), status: z.enum(['active', 'suspended']).optional(), password: z.string().min(12).max(200).optional(),
    reason: z.string().trim().max(300).optional(), jobTitle: z.string().trim().min(2).max(80).nullable().optional(),
  }),
}), ah(async (req, res) => {
  const before = await db.one('SELECT status FROM users WHERE id=$1', [req.params.id]);
  if (req.body.status === 'suspended' && (req.body.reason || '').length < 3) throw new AppError(400, 'REASON_REQUIRED', 'A reason is required (it is sent to the person)');
  if (req.body.status === 'active' && before?.status === 'pending') throw new AppError(409, 'USE_APPROVALS', 'This account is waiting for approval; decide it in Approvals');
  if (req.params.id === req.user.id && (req.body.role && req.body.role !== 'super_admin' || req.body.status === 'suspended')) {
    throw new AppError(400, 'SELF_LOCKOUT', 'You cannot demote or suspend yourself');
  }
  const hash = req.body.password ? await bcrypt.hash(req.body.password, 12) : null;
  const u = await db.one(
    `UPDATE users SET role=coalesce($2,role), status=coalesce($3,status), password_hash=coalesce($4,password_hash),
            job_title=CASE WHEN $6 THEN $7 ELSE job_title END
      WHERE id=$1 AND role = ANY($5::user_role[]) RETURNING id, full_name, role, status, job_title`,
    [req.params.id, req.body.role, req.body.status, hash, STAFF_ROLES, req.body.jobTitle !== undefined,
      req.body.jobTitle ? (JOB_TITLES[req.body.jobTitle]?.en || req.body.jobTitle) : null]);
  if (!u) throw notFound('staff');
  invalidatePrincipal(u.id);
  if (req.body.status === 'suspended') await db.query('UPDATE refresh_tokens SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [u.id]);
  await audit(req, 'staff.update', 'user', u.id, null, { role: req.body.role, status: req.body.status, passwordReset: Boolean(hash), reason: req.body.reason });
  if (req.body.status) await approvals.accountStatusChanged({ userId: u.id, accountType: 'staff', from: before.status, to: u.status, reason: req.body.reason });
  res.json({ staff: u });
}));

// ---------- Approval steps (per account type) ----------
const STEP_PERMISSIONS = Object.keys(PERMISSIONS).filter((p) => !p.startsWith('merchant.own.'));
router.put('/approval-steps/:accountType', requirePermission('roles.manage'), validate({
  params: z.object({ accountType: z.enum(['customer', 'driver', 'merchant', 'staff']) }),
  body: z.object({
    steps: z.array(z.object({
      stepKey: z.string().regex(/^[a-z][a-z0-9_]{1,39}$/), nameFr: z.string().trim().min(2).max(80), nameEn: z.string().trim().min(2).max(80),
      permission: z.enum(STEP_PERMISSIONS), slaHours: z.number().int().min(1).max(720), isActive: z.boolean(),
    })).max(10),
  }).refine((b) => new Set(b.steps.map((s) => s.stepKey)).size === b.steps.length, 'Step keys must be unique'),
}), ah(async (req, res) => {
  const type = req.params.accountType;
  const keep = new Set(req.body.steps.filter((s) => s.isActive).map((s) => s.stepKey));
  // A step that open applications are waiting on cannot disappear under them
  const blocked = await db.many(
    `SELECT current_step, count(*)::int AS n FROM applications WHERE account_type=$1 AND status IN ('in_review','info_requested') GROUP BY current_step`, [type]);
  const stuck = blocked.filter((b) => b.current_step && !keep.has(b.current_step));
  if (stuck.length) {
    throw new AppError(409, 'STEP_IN_USE', `Applications are waiting on: ${stuck.map((b) => `${b.current_step} (${b.n})`).join(', ')}`, { stuck });
  }
  const steps = await db.tx(async (client) => {
    await client.query(`UPDATE approval_steps SET is_active=false, position=position+1000, updated_at=now() WHERE account_type=$1`, [type]);
    for (const [i, s] of req.body.steps.entries()) {
      await client.query(
        `INSERT INTO approval_steps (account_type, position, step_key, name_fr, name_en, permission, sla_hours, is_active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (account_type, step_key) DO UPDATE SET position=EXCLUDED.position, name_fr=EXCLUDED.name_fr, name_en=EXCLUDED.name_en,
           permission=EXCLUDED.permission, sla_hours=EXCLUDED.sla_hours, is_active=EXCLUDED.is_active, updated_at=now()`,
        [type, i + 1, s.stepKey, s.nameFr, s.nameEn, s.permission, s.slaHours, s.isActive]);
    }
    return (await client.query('SELECT * FROM approval_steps WHERE account_type=$1 ORDER BY position, id', [type])).rows;
  });
  await audit(req, 'approval_steps.update', 'approval_steps', type, null, { steps: req.body.steps });
  res.json({ steps });
}));

// ---------- Pricing ----------
router.get('/pricing', requirePermission('pricing.manage'), ah(async (_req, res) => {
  res.json({ rules: await db.many('SELECT p.*, z.name AS zone_name FROM pricing_rules p LEFT JOIN zones z ON z.id=p.zone_id ORDER BY service, zone_id NULLS FIRST') });
}));
const ruleBody = z.object({
  service, zoneId: z.number().int().nullable().default(null), baseFare: z.number().int().min(0), perKm: z.number().int().min(0),
  perMinute: z.number().int().min(0), minimumFare: z.number().int().min(0), bookingFee: z.number().int().min(0).default(0),
  cancellationFee: z.number().int().min(0).default(0), commissionPct: z.number().min(0).max(50), maxSurge: z.number().min(1).max(3).default(2),
  isActive: z.boolean().default(true),
});
router.put('/pricing', requirePermission('pricing.manage'), validate({ body: ruleBody }), ah(async (req, res) => {
  const b = req.body;
  const before = await db.one('SELECT * FROM pricing_rules WHERE service=$1 AND zone_id IS NOT DISTINCT FROM $2', [b.service, b.zoneId]);
  const rule = before
    ? await db.one(`UPDATE pricing_rules SET base_fare=$2, per_km=$3, per_minute=$4, minimum_fare=$5, booking_fee=$6, cancellation_fee=$7,
                      commission_pct=$8, max_surge=$9, is_active=$10 WHERE id=$1 RETURNING *`,
      [before.id, b.baseFare, b.perKm, b.perMinute, b.minimumFare, b.bookingFee, b.cancellationFee, b.commissionPct, b.maxSurge, b.isActive])
    : await db.one(`INSERT INTO pricing_rules (service, zone_id, base_fare, per_km, per_minute, minimum_fare, booking_fee, cancellation_fee, commission_pct, max_surge, is_active)
                    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [b.service, b.zoneId, b.baseFare, b.perKm, b.perMinute, b.minimumFare, b.bookingFee, b.cancellationFee, b.commissionPct, b.maxSurge, b.isActive]);
  await audit(req, 'pricing.update', 'pricing_rule', rule.id, before, rule);
  res.json({ rule });
}));

// ---------- Zones ----------
router.get('/zones', requirePermission('zones.manage'), ah(async (_req, res) => res.json({ zones: await db.many('SELECT * FROM zones ORDER BY id') })));
router.post('/zones', requirePermission('zones.manage'), validate({
  body: z.object({ code: z.string().min(2).max(20), name: z.string().min(2).max(60), city: z.string().min(2).max(60), centerLat: z.number(), centerLng: z.number(), radiusM: z.number().int().min(500).max(50000) }),
}), ah(async (req, res) => {
  const b = req.body;
  const zone = await db.one('INSERT INTO zones (code, name, city, center_lat, center_lng, radius_m) VALUES (upper($1),$2,$3,$4,$5,$6) RETURNING *',
    [b.code, b.name, b.city, b.centerLat, b.centerLng, b.radiusM]);
  await audit(req, 'zone.create', 'zone', zone.id, null, zone);
  res.status(201).json({ zone });
}));
router.patch('/zones/:id', requirePermission('zones.manage'), validate({
  params: z.object({ id: z.coerce.number().int() }), body: z.object({ isActive: z.boolean().optional(), radiusM: z.number().int().min(500).max(50000).optional() }),
}), ah(async (req, res) => {
  const zone = await db.one('UPDATE zones SET is_active=coalesce($2,is_active), radius_m=coalesce($3,radius_m) WHERE id=$1 RETURNING *', [req.params.id, req.body.isActive, req.body.radiusM]);
  if (!zone) throw notFound('zone');
  await audit(req, 'zone.update', 'zone', zone.id, null, req.body);
  res.json({ zone });
}));

// ---------- Settings ----------
router.get('/settings', requirePermission('settings.manage'), ah(async (_req, res) => res.json({ settings: await db.many('SELECT * FROM app_settings ORDER BY key') })));
router.put('/settings/:key', requirePermission('settings.manage'), validate({
  params: z.object({ key: z.string().regex(/^[a-z_]{2,40}$/) }), body: z.object({ value: z.record(z.any()), description: z.string().max(200).optional() }),
}), ah(async (req, res) => {
  const before = await db.one('SELECT value FROM app_settings WHERE key=$1', [req.params.key]);
  const s = await db.one(
    `INSERT INTO app_settings (key, value, description, updated_by, updated_at) VALUES ($1,$2,$3,$4,now())
     ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, description=coalesce(EXCLUDED.description, app_settings.description), updated_by=EXCLUDED.updated_by, updated_at=now()
     RETURNING *`, [req.params.key, JSON.stringify(req.body.value), req.body.description || null, req.user.id]);
  await audit(req, 'settings.update', 'setting', req.params.key, before?.value, req.body.value);
  res.json({ setting: s });
}));

// ---------- Audit ----------
router.get('/audit', requirePermission('audit.read'), validate({
  query: z.object({ entityType: z.string().optional(), entityId: z.string().optional(), actorId: z.string().uuid().optional(), action: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(500).default(100) }),
}), ah(async (req, res) => {
  const q = req.query;
  res.json({ entries: await db.many(
    `SELECT a.*, u.full_name AS actor_name FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id
      WHERE ($1::text IS NULL OR entity_type=$1) AND ($2::text IS NULL OR entity_id=$2) AND ($3::uuid IS NULL OR actor_id=$3)
        AND ($4::text IS NULL OR action LIKE $4 || '%') ORDER BY a.created_at DESC LIMIT $5`,
    [q.entityType || null, q.entityId || null, q.actorId || null, q.action || null, q.limit]) });
}));

// ---------- System health ----------
router.get('/system', requirePermission('settings.manage'), ah(async (_req, res) => {
  const dbOk = await db.one('SELECT now() AS now, version() AS version').catch(() => null);
  const redisOk = cache.redis ? await cache.redis.ping().then(() => true).catch(() => false) : 'in-memory';
  res.json({
    database: dbOk ? { ok: true, version: dbOk.version.split(' ').slice(0, 2).join(' ') } : { ok: false },
    redis: redisOk,
    integrations: {
      googleMaps: Boolean(config.maps.serverKey), browserMapsKey: Boolean(config.maps.browserKey), firebase: Boolean(config.firebase.serviceAccount),
      orangeMoney: Boolean(config.orangeMoney.clientId && config.orangeMoney.merchantKey), mtnMomo: Boolean(config.momo.collection.apiUser),
      mtnDisbursement: Boolean(config.momo.disbursement.apiUser), sms: config.sms.provider,
    },
    environment: config.env,
    momoTarget: config.momo.targetEnv,
    uptimeS: Math.round(process.uptime()),
  });
}));

module.exports = router;
