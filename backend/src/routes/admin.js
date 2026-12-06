'use strict';

const express = require('express');
const db = require('../db');
const { ah, AppError, notFound } = require('../lib/errors');
const { validate, audit } = require('../middleware/common');
const { authenticate, requirePermission, requireAnyPermission, invalidatePrincipal } = require('../middleware/auth');
const { STAFF_ROLES } = require('../rbac/permissions');
const trips = require('../services/trips');
const dispatch = require('../services/dispatch');
const payments = require('../services/payments');
const payouts = require('../services/payouts');
const cache = require('../lib/cache');
const { notify, broadcast } = require('../services/notifications');
const realtime = require('../services/realtime');
const { z, idParam, uuid, pagination } = require('./schemas');

const router = express.Router();
router.use(authenticate, (req, _res, next) => (STAFF_ROLES.includes(req.user.role) ? next() : next(new AppError(403, 'STAFF_ONLY', 'Forbidden'))));

router.use(require('./approvals'));
const approvals = require('../services/approvals');
const { sendAccountMessage } = require('../services/accountMessages');

const range = z.object({
  from: z.coerce.date().default(() => new Date(Date.now() - 30 * 86400000)),
  to: z.coerce.date().default(() => new Date()),
});

// ---------- Overview & live ops ----------
router.get('/overview', requireAnyPermission('analytics.read', 'trips.read'), ah(async (_req, res) => {
  const live = await db.one(`
    SELECT
      (SELECT count(*) FROM trips WHERE status IN ('accepted','driver_arriving','arrived','in_progress'))::int AS active_trips,
      (SELECT count(*) FROM trips WHERE status IN ('requested','searching'))::int AS searching,
      (SELECT count(*) FROM drivers WHERE is_online)::int AS online_drivers,
      (SELECT count(*) FROM drivers WHERE status='under_review')::int AS drivers_to_review,
      (SELECT count(*) FROM disputes WHERE status IN ('open','investigating','escalated'))::int AS open_disputes,
      (SELECT count(*) FROM disputes WHERE status NOT IN ('resolved','rejected') AND sla_due_at < now())::int AS sla_breached,
      (SELECT count(*) FROM sos_alerts WHERE status='open')::int AS open_sos,
      (SELECT count(*) FROM merchants WHERE status='pending')::int AS merchants_to_review,
      (SELECT count(*) FROM payouts WHERE status='requested')::int AS payouts_to_review`);
  const today = await db.one(`
    SELECT count(*)::int AS trips,
           count(*) FILTER (WHERE status='completed')::int AS completed,
           coalesce(sum(final_fare) FILTER (WHERE status='completed'),0)::bigint AS gmv,
           coalesce(sum(round(final_fare*commission_pct/100)) FILTER (WHERE status='completed'),0)::bigint AS revenue,
           round(100.0 * count(*) FILTER (WHERE status='no_driver_found') / nullif(count(*),0), 1) AS unfulfilled_pct,
           round(avg(extract(epoch FROM accepted_at-requested_at)) FILTER (WHERE accepted_at IS NOT NULL))::int AS avg_accept_s
      FROM trips WHERE requested_at >= date_trunc('day', now() AT TIME ZONE 'Africa/Conakry') AT TIME ZONE 'Africa/Conakry'`);
  const byService = await db.many(`SELECT service, count(*)::int AS trips FROM trips WHERE requested_at > now() - interval '24 hours' GROUP BY 1`);
  const byChannel = await db.many(`SELECT channel, count(*)::int AS trips FROM trips WHERE requested_at > now() - interval '24 hours' GROUP BY 1`);
  res.json({ live, today, byService, byChannel });
}));

router.get('/live', requirePermission('trips.read'), ah(async (_req, res) => {
  const activeTrips = await db.many(
    `SELECT t.id, t.code, t.service, t.status, t.channel, t.pickup_lat, t.pickup_lng, t.dropoff_lat, t.dropoff_lng, t.pickup_address, t.dropoff_address,
            t.requested_at, d.current_lat AS driver_lat, d.current_lng AS driver_lng, u.full_name AS driver_name
       FROM trips t LEFT JOIN drivers d ON d.user_id=t.driver_id LEFT JOIN users u ON u.id=t.driver_id
      WHERE t.status IN ('requested','searching','accepted','driver_arriving','arrived','in_progress') ORDER BY t.requested_at DESC LIMIT 500`);
  const drivers = await db.many(
    `SELECT d.user_id AS id, u.full_name, d.current_lat AS lat, d.current_lng AS lng, d.heading, d.services,
            EXISTS (SELECT 1 FROM trips x WHERE x.driver_id=d.user_id AND x.status IN ('accepted','driver_arriving','arrived','in_progress')) AS busy
       FROM drivers d JOIN users u ON u.id=d.user_id WHERE d.is_online AND d.location_updated_at > now() - interval '5 minutes'`);
  res.json({ activeTrips, drivers });
}));

// ---------- Users ----------
router.get('/users', requirePermission('users.read'), validate({
  query: pagination.extend({ q: z.string().max(80).optional(), role: z.string().optional(), status: z.string().optional() }),
}), ah(async (req, res) => {
  const { q, role, status, limit, offset } = req.query;
  const users = await db.many(
    `SELECT id, phone, email, full_name, role, status, language, rating_avg, rating_count, created_at, last_login_at
       FROM users WHERE deleted_at IS NULL AND ($1::text IS NULL OR full_name ILIKE '%'||$1||'%' OR phone LIKE '%'||$1||'%' OR email ILIKE '%'||$1||'%')
        AND ($2::user_role IS NULL OR role=$2) AND ($3::account_status IS NULL OR status=$3)
      ORDER BY created_at DESC LIMIT $4 OFFSET $5`, [q || null, role || null, status || null, limit, offset]);
  res.json({ users });
}));

router.patch('/users/:id/status', requirePermission('users.manage'), validate({
  params: idParam, body: z.object({ status: z.enum(['active', 'suspended', 'banned']), reason: z.string().max(300) }),
}), ah(async (req, res) => {
  const before = await db.one('SELECT id, status, role FROM users WHERE id=$1', [req.params.id]);
  if (!before) throw notFound('user');
  if (before.role === 'super_admin' && req.user.role !== 'super_admin') throw new AppError(403, 'FORBIDDEN', 'Forbidden');
  if (req.body.status !== 'active' && req.body.reason.trim().length < 3) throw new AppError(400, 'REASON_REQUIRED', 'A reason is required (it is sent to the person)');
  const u = await db.one('UPDATE users SET status=$2 WHERE id=$1 RETURNING id, status', [req.params.id, req.body.status]);
  if (req.body.status !== 'active') await db.query('UPDATE refresh_tokens SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [req.params.id]);
  invalidatePrincipal(req.params.id);
  await audit(req, 'user.status', 'user', req.params.id, before, { ...u, reason: req.body.reason });
  await approvals.accountStatusChanged({ userId: u.id, accountType: approvals.accountTypeOf(before.role), from: before.status, to: u.status, reason: req.body.reason });
  res.json({ user: u });
}));

// ---------- Drivers & verification ----------
router.get('/drivers', requirePermission('drivers.read'), validate({ query: pagination.extend({ status: z.string().optional(), q: z.string().optional() }) }), ah(async (req, res) => {
  res.json({ drivers: await db.many(
    `SELECT d.*, u.full_name, u.phone, u.rating_avg, u.created_at AS joined_at,
            (SELECT count(*) FROM driver_documents x WHERE x.driver_id=d.user_id AND x.status='pending')::int AS pending_docs,
            (SELECT json_agg(json_build_object('kind', v.kind, 'plate', v.plate_number, 'model', v.make || ' ' || v.model)) FROM vehicles v WHERE v.driver_id=d.user_id) AS vehicles
       FROM drivers d JOIN users u ON u.id=d.user_id
      WHERE ($1::driver_status IS NULL OR d.status=$1) AND ($2::text IS NULL OR u.full_name ILIKE '%'||$2||'%' OR u.phone LIKE '%'||$2||'%')
      ORDER BY (d.status='under_review') DESC, d.created_at DESC LIMIT $3 OFFSET $4`,
    [req.query.status || null, req.query.q || null, req.query.limit, req.query.offset]) });
}));

router.get('/drivers/:id', requirePermission('drivers.read'), validate({ params: idParam }), ah(async (req, res) => {
  const driver = await db.one('SELECT d.*, u.full_name, u.phone, u.rating_avg, u.rating_count, u.status AS account_status FROM drivers d JOIN users u ON u.id=d.user_id WHERE d.user_id=$1', [req.params.id]);
  if (!driver) throw notFound('driver');
  const [vehicles, documents, recentTrips, ratings, wallet] = await Promise.all([
    db.many('SELECT * FROM vehicles WHERE driver_id=$1', [req.params.id]),
    db.many('SELECT * FROM driver_documents WHERE driver_id=$1 ORDER BY created_at DESC', [req.params.id]),
    db.many('SELECT id, code, service, status, final_fare, requested_at FROM trips WHERE driver_id=$1 ORDER BY requested_at DESC LIMIT 20', [req.params.id]),
    db.many('SELECT stars, tags, comment, created_at FROM ratings WHERE ratee_user=$1 ORDER BY created_at DESC LIMIT 20', [req.params.id]),
    db.one('SELECT balance FROM wallets WHERE owner_user=$1', [req.params.id]),
  ]);
  const application = await db.one(
    `SELECT id, reference, status, current_step FROM applications WHERE account_type='driver' AND user_id=$1 ORDER BY submitted_at DESC LIMIT 1`, [req.params.id]);
  res.json({ driver, vehicles, documents, recentTrips, ratings, wallet: wallet || { balance: 0 }, application });
}));

// Short-lived signed URL to view a private document (never exposed publicly)
router.get('/drivers/:id/documents/:docId/url', requireAnyPermission('drivers.verify', 'applications.legal_review'), validate({ params: z.object({ id: uuid, docId: uuid }) }), ah(async (req, res) => {
  const doc = await db.one('SELECT file_url FROM driver_documents WHERE id=$2 AND driver_id=$1', [req.params.id, req.params.docId]);
  if (!doc) throw notFound('document');
  const url = await require('../services/notifications').signedUrl(doc.file_url);
  await audit(req, 'driver.document_view', 'driver_document', req.params.docId);
  res.json({ url, expiresInMin: 10 });
}));

router.post('/drivers/:id/documents/:docId/review', requirePermission('drivers.verify'), validate({
  params: z.object({ id: uuid, docId: uuid }),
  body: z.object({ status: z.enum(['approved', 'rejected']), reason: z.string().max(300).optional(), expiresOn: z.coerce.date().optional() }),
}), ah(async (req, res) => {
  const doc = await db.one(
    `UPDATE driver_documents SET status=$3, rejection_reason=$4, expires_on=coalesce($5,expires_on), reviewed_by=$6, reviewed_at=now()
      WHERE id=$2 AND driver_id=$1 RETURNING *`,
    [req.params.id, req.params.docId, req.body.status, req.body.reason || null, req.body.expiresOn || null, req.user.id]);
  if (!doc) throw notFound('document');
  if (doc.status === 'rejected') {
    await notify(req.params.id, 'driver.document_rejected', { document: doc.doc_type, reason: req.body.reason || '' }, { data: { screen: 'documents' } });
  }
  await audit(req, 'driver.document_review', 'driver_document', doc.id, null, { status: doc.status });
  res.json({ document: doc });
}));

router.post('/drivers/:id/approve', requirePermission('drivers.verify', 'applications.approve'), validate({ params: idParam }), ah(async (req, res) => {
  const open = await db.one(`SELECT id, reference FROM applications WHERE account_type='driver' AND user_id=$1 AND status IN ('in_review','info_requested')`, [req.params.id]);
  if (open) throw new AppError(409, 'USE_APPROVALS', `This driver has an approval file (${open.reference}); decide it step by step in Approvals`, { applicationId: open.id });
  const missing = await db.one(
    `SELECT array_agg(t) AS missing FROM unnest(ARRAY['driver_license','national_id','profile_photo','vehicle_registration','insurance']::document_type[]) t
      WHERE NOT EXISTS (SELECT 1 FROM driver_documents d WHERE d.driver_id=$1 AND d.doc_type=t AND d.status='approved')`, [req.params.id]);
  if (missing.missing?.length) throw new AppError(409, 'DOCUMENTS_MISSING', 'Documents non validés', { missing: missing.missing });
  const d = await db.one(`UPDATE drivers SET status='approved', approved_by=$2, approved_at=now() WHERE user_id=$1 RETURNING *`, [req.params.id, req.user.id]);
  await db.query(`UPDATE vehicles SET verified=true WHERE driver_id=$1`, [req.params.id]);
  await db.query(`UPDATE users SET status='active' WHERE id=$1`, [req.params.id]);
  invalidatePrincipal(req.params.id);
  await sendAccountMessage(req.params.id, 'driver', 'approved');
  await audit(req, 'driver.approve', 'driver', req.params.id, null, { status: 'approved' });
  res.json({ driver: d });
}));

router.post('/drivers/:id/suspend', requirePermission('drivers.suspend'), validate({ params: idParam, body: z.object({ reason: z.string().min(3).max(300) }) }), ah(async (req, res) => {
  const before = await db.one('SELECT status FROM drivers WHERE user_id=$1', [req.params.id]);
  const d = await db.one(`UPDATE drivers SET status='suspended', is_online=false, suspended_reason=$2 WHERE user_id=$1 RETURNING *`, [req.params.id, req.body.reason]);
  if (!d) throw notFound('driver');
  await approvals.accountStatusChanged({ userId: d.user_id, accountType: 'driver', from: before.status, to: 'suspended', reason: req.body.reason });
  for (const s of d.services) await cache.geoRemove(s, d.user_id);
  realtime.emitToUser(d.user_id, 'account:suspended', { reason: req.body.reason });
  await audit(req, 'driver.suspend', 'driver', req.params.id, null, { reason: req.body.reason });
  res.json({ driver: d });
}));

router.post('/drivers/:id/reinstate', requirePermission('drivers.suspend'), validate({ params: idParam }), ah(async (req, res) => {
  const d = await db.one(`UPDATE drivers SET status='approved', suspended_reason=NULL WHERE user_id=$1 AND status='suspended' RETURNING *`, [req.params.id]);
  if (!d) throw notFound('driver');
  await approvals.accountStatusChanged({ userId: d.user_id, accountType: 'driver', from: 'suspended', to: 'approved' });
  await audit(req, 'driver.reinstate', 'driver', req.params.id);
  res.json({ driver: d });
}));

// ---------- Merchants ----------
router.get('/merchants', requirePermission('merchants.read'), validate({ query: pagination.extend({ status: z.string().optional() }) }), ah(async (req, res) => {
  res.json({ merchants: await db.many(
    `SELECT m.*, u.full_name AS owner_name, u.phone AS owner_phone,
            (SELECT count(*) FROM orders o WHERE o.merchant_id=m.id AND o.created_at > now()-interval '30 days')::int AS orders_30d,
            (SELECT a.id FROM applications a WHERE a.merchant_id=m.id AND a.status IN ('in_review','info_requested') LIMIT 1) AS application_id
       FROM merchants m JOIN users u ON u.id=m.owner_id WHERE ($1::account_status IS NULL OR m.status=$1)
      ORDER BY (m.status='pending') DESC, m.created_at DESC LIMIT $2 OFFSET $3`, [req.query.status || null, req.query.limit, req.query.offset]) });
}));
router.patch('/merchants/:id', requireAnyPermission('merchants.approve', 'commissions.manage'), validate({
  params: idParam,
  body: z.object({ status: z.enum(['active', 'suspended', 'banned']).optional(), commissionPct: z.number().min(0).max(50).optional(), reason: z.string().trim().max(300).optional() }),
}), ah(async (req, res) => {
  // Store status belongs to the merchant team; commission rates to finance
  if (req.body.status && !req.perms.has('merchants.approve')) throw new AppError(403, 'MISSING_PERMISSION', 'Forbidden', { anyOf: ['merchants.approve'] });
  if (req.body.commissionPct !== undefined && !req.perms.has('commissions.manage')) throw new AppError(403, 'MISSING_PERMISSION', 'Forbidden', { anyOf: ['commissions.manage'] });
  const before = await db.one('SELECT id, status, owner_id FROM merchants WHERE id=$1', [req.params.id]);
  if (!before) throw notFound('merchant');
  if (req.body.status && ['suspended', 'banned'].includes(req.body.status) && (req.body.reason || '').length < 3) {
    throw new AppError(400, 'REASON_REQUIRED', 'A reason is required (it is sent to the merchant)');
  }
  if (req.body.status === 'active' && before.status === 'pending') {
    const open = await db.one(`SELECT id, reference FROM applications WHERE account_type='merchant' AND merchant_id=$1 AND status IN ('in_review','info_requested')`, [before.id]);
    if (open) throw new AppError(409, 'USE_APPROVALS', `This store has an approval file (${open.reference}); decide it step by step in Approvals`, { applicationId: open.id });
  }
  const m = await db.one('UPDATE merchants SET status=coalesce($2,status), commission_pct=coalesce($3,commission_pct) WHERE id=$1 RETURNING *',
    [req.params.id, req.body.status, req.body.commissionPct]);
  await audit(req, 'merchant.update', 'merchant', m.id, { status: before.status }, req.body);
  if (req.body.status) {
    await approvals.accountStatusChanged({ userId: before.owner_id, accountType: 'merchant', merchantId: m.id, from: before.status, to: m.status, reason: req.body.reason });
  }
  res.json({ merchant: m });
}));

// ---------- Commissions (Finance Manager) ----------
router.get('/commissions', requireAnyPermission('commissions.manage', 'analytics.finance'), ah(async (_req, res) => {
  const services = await db.many(
    `SELECT p.service, p.zone_id, z.name AS zone_name, p.commission_pct, p.is_active FROM pricing_rules p LEFT JOIN zones z ON z.id=p.zone_id
      ORDER BY p.service, p.zone_id NULLS FIRST`);
  const merchantsList = await db.many(
    `SELECT m.id, m.name, m.category, m.status, m.commission_pct,
            (SELECT coalesce(sum(o.subtotal),0) FROM orders o WHERE o.merchant_id=m.id AND o.status='delivered' AND o.created_at > now()-interval '30 days')::bigint AS sales_30d
       FROM merchants m WHERE m.status <> 'deleted' ORDER BY m.name`);
  res.json({ services, merchants: merchantsList });
}));
router.put('/commissions/services/:service', requirePermission('commissions.manage'), validate({
  params: z.object({ service: z.enum(['ride_car', 'ride_comfort', 'moto_taxi', 'tricycle', 'package', 'food', 'shopping']) }),
  body: z.object({ commissionPct: z.number().min(0).max(50), zoneId: z.number().int().nullable().default(null) }),
}), ah(async (req, res) => {
  const before = await db.one('SELECT commission_pct FROM pricing_rules WHERE service=$1 AND zone_id IS NOT DISTINCT FROM $2', [req.params.service, req.body.zoneId]);
  if (!before) throw notFound('pricing rule');
  const rule = await db.one(
    `UPDATE pricing_rules SET commission_pct=$3, updated_at=now() WHERE service=$1 AND zone_id IS NOT DISTINCT FROM $2 RETURNING service, zone_id, commission_pct`,
    [req.params.service, req.body.zoneId, req.body.commissionPct]);
  await audit(req, 'commission.update', 'pricing_rule', `${req.params.service}:${req.body.zoneId ?? 'all'}`, before, { commission_pct: rule.commission_pct });
  res.json({ rule });
}));

// ---------- Referrals (Marketing Manager) ----------
router.get('/referrals', requirePermission('referrals.read'), validate({ query: range }), ah(async (req, res) => {
  const { from, to } = req.query;
  const totals = await db.one(
    `SELECT count(*)::int AS referred,
            count(*) FILTER (WHERE EXISTS (SELECT 1 FROM trips t WHERE t.customer_id=u.id AND t.status='completed'))::int AS converted,
            count(DISTINCT u.referred_by)::int AS referrers
       FROM users u WHERE u.referred_by IS NOT NULL AND u.created_at BETWEEN $1 AND $2`, [from, to]);
  const top = await db.many(
    `SELECT r.id, r.full_name, r.role, r.referral_code, count(u.id)::int AS referred,
            count(u.id) FILTER (WHERE EXISTS (SELECT 1 FROM trips t WHERE t.customer_id=u.id AND t.status='completed'))::int AS converted
       FROM users u JOIN users r ON r.id=u.referred_by WHERE u.created_at BETWEEN $1 AND $2
      GROUP BY r.id ORDER BY referred DESC, converted DESC LIMIT 20`, [from, to]);
  const recent = await db.many(
    `SELECT u.full_name, u.role, u.created_at, r.full_name AS referrer_name, r.referral_code,
            EXISTS (SELECT 1 FROM trips t WHERE t.customer_id=u.id AND t.status='completed') AS converted
       FROM users u JOIN users r ON r.id=u.referred_by WHERE u.created_at BETWEEN $1 AND $2 ORDER BY u.created_at DESC LIMIT 30`, [from, to]);
  res.json({ totals, top, recent, from, to });
}));

// ---------- Trips ----------
router.get('/trips', requirePermission('trips.read'), validate({
  query: pagination.merge(range).extend({ status: z.string().optional(), service: z.string().optional(), channel: z.string().optional(), q: z.string().optional() }),
}), ah(async (req, res) => {
  const { status, service, channel, q, from, to, limit, offset } = req.query;
  res.json({ trips: await db.many(
    `SELECT t.id, t.code, t.service, t.status, t.channel, t.pickup_address, t.dropoff_address, t.estimated_fare, t.final_fare,
            t.payment_method, t.payment_status, t.requested_at, cu.full_name AS customer_name, du.full_name AS driver_name
       FROM trips t JOIN users cu ON cu.id=t.customer_id LEFT JOIN users du ON du.id=t.driver_id
      WHERE t.requested_at BETWEEN $1 AND $2 AND ($3::trip_status IS NULL OR t.status=$3) AND ($4::service_type IS NULL OR t.service=$4)
        AND ($5::booking_channel IS NULL OR t.channel=$5) AND ($6::text IS NULL OR t.code ILIKE '%'||$6||'%' OR cu.phone LIKE '%'||$6||'%')
      ORDER BY t.requested_at DESC LIMIT $7 OFFSET $8`,
    [from, to, status || null, service || null, channel || null, q || null, limit, offset]) });
}));

router.get('/trips/:id', requirePermission('trips.read'), validate({ params: idParam }), ah(async (req, res) => {
  const trip = await trips.getTripForUser(req.params.id, req.user, req.perms);
  const [events, offers, path, paymentsList] = await Promise.all([
    db.many('SELECT e.*, u.full_name AS actor FROM trip_events e LEFT JOIN users u ON u.id=e.actor_id WHERE trip_id=$1 ORDER BY created_at', [req.params.id]),
    db.many('SELECT o.*, u.full_name FROM trip_offers o JOIN users u ON u.id=o.driver_id WHERE trip_id=$1 ORDER BY offered_at', [req.params.id]),
    db.many('SELECT lat, lng, recorded_at FROM trip_locations WHERE trip_id=$1 ORDER BY recorded_at', [req.params.id]),
    db.many('SELECT * FROM payments WHERE trip_id=$1 ORDER BY created_at', [req.params.id]),
  ]);
  const complaintsList = await require('../services/complaints').forTrip(trip.id, req.user, req.perms, req.lang);
  res.json({ trip, events, offers, path, payments: paymentsList, complaints: complaintsList });
}));

router.post('/trips/:id/cancel', requirePermission('trips.manage'), validate({ params: idParam, body: z.object({ reason: z.string().min(3).max(300) }) }), ah(async (req, res) => {
  const trip = await trips.transition(req.params.id, 'cancelled_by_admin', req.user, { reason: req.body.reason });
  await audit(req, 'trip.cancel', 'trip', trip.id, null, { reason: req.body.reason });
  res.json({ trip });
}));

router.post('/trips/:id/redispatch', requirePermission('trips.manage'), validate({ params: idParam }), ah(async (req, res) => {
  await dispatch.startDispatch(req.params.id);
  await audit(req, 'trip.redispatch', 'trip', req.params.id);
  res.json({ ok: true });
}));

// ---------- Disputes ----------
router.get('/disputes', requirePermission('disputes.read'), validate({
  query: pagination.extend({ status: z.string().optional(), priority: z.string().optional(), mine: z.enum(['0', '1']).optional() }),
}), ah(async (req, res) => {
  const statuses = req.query.status ? req.query.status.split(',') : null;
  res.json({ disputes: await db.many(
    `SELECT d.*, o.full_name AS opened_by_name, o.role AS opened_by_role, a.full_name AS assigned_name, t.code AS trip_code, ord.code AS order_code,
            (d.sla_due_at < now() AND d.status NOT IN ('resolved','rejected')) AS sla_breached
       FROM disputes d JOIN users o ON o.id=d.opened_by LEFT JOIN users a ON a.id=d.assigned_to
       LEFT JOIN trips t ON t.id=d.trip_id LEFT JOIN orders ord ON ord.id=d.order_id
      WHERE ($1::dispute_status[] IS NULL OR d.status = ANY($1::dispute_status[])) AND ($2::priority_level IS NULL OR d.priority=$2)
        AND ($3::uuid IS NULL OR d.assigned_to=$3)
      ORDER BY CASE d.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END, d.sla_due_at LIMIT $4 OFFSET $5`,
    [statuses, req.query.priority || null, req.query.mine === '1' ? req.user.id : null, req.query.limit, req.query.offset]) });
}));

router.get('/disputes/:id', requirePermission('disputes.read'), validate({ params: idParam }), ah(async (req, res) => {
  const d = await db.one('SELECT * FROM disputes WHERE id=$1', [req.params.id]);
  if (!d) throw notFound('dispute');
  const messages = await db.many('SELECT m.*, u.full_name AS author, u.role AS author_role FROM dispute_messages m JOIN users u ON u.id=m.author_id WHERE dispute_id=$1 ORDER BY created_at', [d.id]);
  const trip = d.trip_id ? await trips.getTripForUser(d.trip_id, req.user, req.perms) : null;
  const order = d.order_id ? await db.one('SELECT * FROM orders WHERE id=$1', [d.order_id]) : null;
  const relatedPayments = await db.many('SELECT * FROM payments WHERE (trip_id=$1 OR order_id=$2)', [d.trip_id, d.order_id]);
  res.json({ dispute: d, messages, trip, order, payments: relatedPayments });
}));

router.post('/disputes/:id/assign', requirePermission('disputes.handle'), validate({ params: idParam, body: z.object({ assigneeId: uuid.optional() }) }), ah(async (req, res) => {
  const d = await db.one(`UPDATE disputes SET assigned_to=$2, status = CASE WHEN status='open' THEN 'investigating'::dispute_status ELSE status END WHERE id=$1 RETURNING *`,
    [req.params.id, req.body.assigneeId || req.user.id]);
  if (!d) throw notFound('dispute');
  await audit(req, 'dispute.assign', 'dispute', d.id, null, { assignedTo: d.assigned_to });
  res.json({ dispute: d });
}));

router.post('/disputes/:id/messages', requirePermission('disputes.handle'), validate({
  params: idParam,
  body: z.object({
    body: z.string().min(1).max(2000), internal: z.boolean().default(false), awaitReply: z.boolean().default(false),
    // who reads it besides staff: both sides, only the customer who complained, or only the driver/merchant concerned
    audience: z.enum(['all', 'opener', 'involved']).default('opener'),
  }),
}), ah(async (req, res) => {
  const d = await db.one('SELECT * FROM disputes WHERE id=$1', [req.params.id]);
  if (!d) throw notFound('dispute');
  const m = await db.one('INSERT INTO dispute_messages (dispute_id, author_id, body, is_internal, audience) VALUES ($1,$2,$3,$4,$5) RETURNING *',
    [d.id, req.user.id, req.body.body, req.body.internal, req.body.audience]);
  if (!req.body.internal) {
    if (req.body.awaitReply) await db.query(`UPDATE disputes SET status='awaiting_reply' WHERE id=$1`, [d.id]);
    const vars = { code: d.code, message: req.body.body.slice(0, 120) };
    if (['all', 'opener'].includes(req.body.audience)) await notify(d.opened_by, 'dispute.update', vars, { data: { disputeId: d.id } });
    if (['all', 'involved'].includes(req.body.audience)) {
      for (const uid of await require('../services/complaints').involvedUsers(d)) {
        await notify(uid, 'dispute.update', vars, { data: { disputeId: d.id, ...(d.trip_id ? { tripId: d.trip_id } : {}) } });
      }
    }
  }
  res.status(201).json({ message: m });
}));

router.post('/disputes/:id/escalate', requirePermission('disputes.handle'), validate({ params: idParam, body: z.object({ reason: z.string().max(300) }) }), ah(async (req, res) => {
  const d = await db.one(`UPDATE disputes SET status='escalated', priority='urgent' WHERE id=$1 RETURNING *`, [req.params.id]);
  if (!d) throw notFound('dispute');
  await db.query('INSERT INTO dispute_messages (dispute_id, author_id, body, is_internal) VALUES ($1,$2,$3,true)', [d.id, req.user.id, `Escaladé: ${req.body.reason}`]);
  await audit(req, 'dispute.escalate', 'dispute', d.id);
  res.json({ dispute: d });
}));

router.post('/disputes/:id/resolve', requirePermission('disputes.resolve'), validate({
  params: idParam,
  body: z.object({ outcome: z.enum(['resolved', 'rejected']), resolution: z.string().min(3).max(2000), refundAmount: z.number().int().min(0).default(0),
    suspendDriver: z.boolean().default(false) }),
}), ah(async (req, res) => {
  const d = await db.one('SELECT * FROM disputes WHERE id=$1', [req.params.id]);
  if (!d) throw notFound('dispute');
  if (['resolved', 'rejected'].includes(d.status)) throw new AppError(409, 'CLOSED', 'Already closed');
  if (req.body.refundAmount > 0) {
    if (!req.perms.has('payments.refund')) throw new AppError(403, 'MISSING_PERMISSION', 'payments.refund required');
    const p = await db.one(`SELECT id FROM payments WHERE (trip_id=$1 OR order_id=$2) AND status IN ('succeeded','partially_refunded') ORDER BY created_at DESC LIMIT 1`, [d.trip_id, d.order_id]);
    if (!p) throw new AppError(409, 'NO_PAYMENT', 'Aucun paiement remboursable');
    await payments.refundToWallet(p.id, req.body.refundAmount, req.user.id, `Litige ${d.code}`);
  }
  if (req.body.suspendDriver && d.against_user) {
    await db.query(`UPDATE drivers SET status='suspended', is_online=false, suspended_reason=$2 WHERE user_id=$1`, [d.against_user, `Litige ${d.code}`]);
  }
  const updated = await db.one(
    `UPDATE disputes SET status=$2, resolution=$3, refund_amount=$4, resolved_at=now() WHERE id=$1 RETURNING *`,
    [d.id, req.body.outcome, req.body.resolution, req.body.refundAmount]);
  await notify(d.opened_by, 'dispute.update', { code: d.code, message: req.body.resolution.slice(0, 120) }, { data: { disputeId: d.id } });
  await audit(req, 'dispute.resolve', 'dispute', d.id, { status: d.status }, { status: updated.status, refund: req.body.refundAmount });
  res.json({ dispute: updated });
}));

// ---------- SOS ----------
router.get('/sos', requirePermission('sos.handle'), ah(async (_req, res) => {
  res.json({ alerts: await db.many(
    `SELECT s.*, u.full_name, u.phone, t.code AS trip_code, t.status AS trip_status FROM sos_alerts s JOIN users u ON u.id=s.user_id
       LEFT JOIN trips t ON t.id=s.trip_id ORDER BY (s.status='open') DESC, s.created_at DESC LIMIT 100`) });
}));
router.post('/sos/:id/:action', requirePermission('sos.handle'), validate({
  params: z.object({ id: uuid, action: z.enum(['ack', 'close']) }), body: z.object({ notes: z.string().max(1000).optional() }).default({}),
}), ah(async (req, res) => {
  const status = req.params.action === 'ack' ? 'acknowledged' : 'closed';
  const a = await db.one(`UPDATE sos_alerts SET status=$2, handled_by=$3, notes=coalesce($4,notes), closed_at = CASE WHEN $2='closed' THEN now() END WHERE id=$1 RETURNING *`,
    [req.params.id, status, req.user.id, req.body.notes || null]);
  if (!a) throw notFound('alert');
  await audit(req, `sos.${req.params.action}`, 'sos_alert', a.id);
  res.json({ alert: a });
}));

// ---------- Payments & payouts ----------
router.get('/payments', requirePermission('payments.read'), validate({ query: pagination.merge(range).extend({ status: z.string().optional(), method: z.string().optional() }) }), ah(async (req, res) => {
  const { from, to, status, method, limit, offset } = req.query;
  res.json({ payments: await db.many(
    `SELECT p.*, u.full_name AS payer_name FROM payments p JOIN users u ON u.id=p.payer_id
      WHERE p.created_at BETWEEN $1 AND $2 AND ($3::payment_status IS NULL OR p.status=$3) AND ($4::payment_method IS NULL OR p.method=$4)
      ORDER BY p.created_at DESC LIMIT $5 OFFSET $6`, [from, to, status || null, method || null, limit, offset]) });
}));
router.post('/payments/:id/refund', requirePermission('payments.refund'), validate({
  params: idParam, body: z.object({ amount: z.number().int().min(1), reason: z.string().min(3).max(300) }),
}), ah(async (req, res) => {
  const p = await payments.refundToWallet(req.params.id, req.body.amount, req.user.id, req.body.reason);
  await audit(req, 'payment.refund', 'payment', p.id, null, req.body);
  res.json({ payment: p });
}));
router.get('/payouts', requirePermission('payouts.approve'), validate({ query: z.object({ status: z.string().optional() }) }), ah(async (req, res) => {
  res.json({ payouts: await db.many(
    `SELECT p.*, coalesce(u.full_name, m.name) AS beneficiary, CASE WHEN w.owner_user IS NOT NULL THEN 'driver' ELSE 'merchant' END AS kind, w.balance
       FROM payouts p JOIN wallets w ON w.id=p.wallet_id LEFT JOIN users u ON u.id=w.owner_user LEFT JOIN merchants m ON m.id=w.owner_merchant
      WHERE ($1::payout_status IS NULL OR p.status=$1) ORDER BY p.created_at DESC LIMIT 200`, [req.query.status || null]) });
}));
router.post('/payouts/:id/review', requirePermission('payouts.approve'), validate({
  params: idParam, body: z.object({ approve: z.boolean(), reason: z.string().max(300).optional(), providerReference: z.string().max(100).optional() }),
}), ah(async (req, res) => {
  const p = await payouts.reviewPayout(req.params.id, req.user.id, req.body);
  await audit(req, 'payout.review', 'payout', p.id, null, { status: p.status });
  res.json({ payout: p });
}));

// ---------- Promotions & broadcast ----------
router.get('/promos', requirePermission('promos.manage'), ah(async (_req, res) => {
  res.json({ promos: await db.many(`SELECT p.*, (SELECT count(*) FROM promo_redemptions r WHERE r.promo_id=p.id)::int AS used FROM promo_codes p ORDER BY created_at DESC`) });
}));
router.post('/promos', requirePermission('promos.manage'), validate({
  body: z.object({
    code: z.string().min(3).max(30).regex(/^[A-Za-z0-9_-]+$/), description: z.string().max(200).optional(),
    discountPct: z.number().min(1).max(100).optional(), discountFlat: z.number().int().min(500).optional(), maxDiscount: z.number().int().optional(),
    services: z.array(z.string()).default([]), usageLimit: z.number().int().optional(), perUserLimit: z.number().int().min(1).default(1),
    startsAt: z.coerce.date().optional(), endsAt: z.coerce.date().optional(),
  }).refine((b) => b.discountPct || b.discountFlat, 'discountPct or discountFlat required'),
}), ah(async (req, res) => {
  const b = req.body;
  const p = await db.one(
    `INSERT INTO promo_codes (code, description, discount_pct, discount_flat, max_discount, services, usage_limit, per_user_limit, starts_at, ends_at, created_by)
     VALUES (upper($1),$2,$3,$4,$5,$6::service_type[],$7,$8,coalesce($9,now()),$10,$11) RETURNING *`,
    [b.code, b.description || null, b.discountPct || null, b.discountFlat || null, b.maxDiscount || null, b.services, b.usageLimit || null, b.perUserLimit, b.startsAt || null, b.endsAt || null, req.user.id]);
  await audit(req, 'promo.create', 'promo', p.id, null, b);
  res.status(201).json({ promo: p });
}));
router.patch('/promos/:id', requirePermission('promos.manage'), validate({ params: idParam, body: z.object({ isActive: z.boolean() }) }), ah(async (req, res) => {
  const p = await db.one('UPDATE promo_codes SET is_active=$2 WHERE id=$1 RETURNING *', [req.params.id, req.body.isActive]);
  if (!p) throw notFound('promo');
  res.json({ promo: p });
}));
router.post('/notifications/broadcast', requirePermission('notifications.broadcast'), validate({
  body: z.object({ title: z.string().min(2).max(80), body: z.string().min(2).max(300), role: z.enum(['customer', 'driver', 'merchant_owner']).optional(), zoneId: z.number().int().optional() }),
}), ah(async (req, res) => {
  const sent = await broadcast(req.body);
  await audit(req, 'notifications.broadcast', 'notification', null, null, { ...req.body, sent });
  res.json({ sent });
}));

// ---------- Ratings moderation ----------
router.get('/ratings', requirePermission('users.read'), validate({ query: z.object({ maxStars: z.coerce.number().int().min(1).max(5).default(2) }) }), ah(async (req, res) => {
  res.json({ ratings: await db.many(
    `SELECT r.*, a.full_name AS rater, b.full_name AS ratee FROM ratings r JOIN users a ON a.id=r.rater_id LEFT JOIN users b ON b.id=r.ratee_user
      WHERE r.stars <= $1 ORDER BY r.created_at DESC LIMIT 100`, [req.query.maxStars]) });
}));
router.patch('/ratings/:id', requirePermission('users.manage'), validate({ params: idParam, body: z.object({ isHidden: z.boolean() }) }), ah(async (req, res) => {
  const r = await db.one('UPDATE ratings SET is_hidden=$2 WHERE id=$1 RETURNING *', [req.params.id, req.body.isHidden]);
  if (!r) throw notFound('rating');
  await audit(req, 'rating.moderate', 'rating', r.id, null, req.body);
  res.json({ rating: r });
}));

// ---------- Analytics ----------
router.get('/analytics', requirePermission('analytics.read'), validate({ query: range }), ah(async (req, res) => {
  const p = [req.query.from, req.query.to];
  const finance = req.perms.has('analytics.finance');
  const [daily, paymentMix, channelMix, zones, topDrivers, funnel, hours] = await Promise.all([
    db.many(`SELECT day, sum(requests)::int AS requests, sum(completed)::int AS completed, sum(cancelled)::int AS cancelled, sum(unfulfilled)::int AS unfulfilled,
                    sum(gmv)::bigint AS gmv, sum(commission)::bigint AS commission
               FROM v_daily_kpis WHERE day BETWEEN $1::date AND $2::date GROUP BY day ORDER BY day`, p),
    db.many(`SELECT method, count(*)::int AS payments, coalesce(sum(amount) FILTER (WHERE status='succeeded'),0)::bigint AS collected,
                    round(100.0*count(*) FILTER (WHERE status='failed')/nullif(count(*),0),1) AS failure_pct
               FROM payments WHERE created_at BETWEEN $1 AND $2 GROUP BY method`, p),
    db.many(`SELECT channel, count(*)::int AS trips FROM trips WHERE requested_at BETWEEN $1 AND $2 GROUP BY channel`, p),
    db.many(`SELECT z.name, count(t.*)::int AS trips, coalesce(sum(t.final_fare) FILTER (WHERE t.status='completed'),0)::bigint AS gmv
               FROM zones z LEFT JOIN trips t ON t.zone_id=z.id AND t.requested_at BETWEEN $1 AND $2 GROUP BY z.name ORDER BY 2 DESC`, p),
    db.many(`SELECT u.full_name, count(*)::int AS trips, round(avg(u.rating_avg),2) AS rating, sum(t.final_fare)::bigint AS gmv
               FROM trips t JOIN users u ON u.id=t.driver_id WHERE t.status='completed' AND t.completed_at BETWEEN $1 AND $2
              GROUP BY u.full_name ORDER BY trips DESC LIMIT 10`, p),
    db.one(`SELECT count(*)::int AS requested, count(*) FILTER (WHERE accepted_at IS NOT NULL)::int AS matched,
                   count(*) FILTER (WHERE started_at IS NOT NULL)::int AS started, count(*) FILTER (WHERE status='completed')::int AS completed
              FROM trips WHERE requested_at BETWEEN $1 AND $2`, p),
    db.many(`SELECT extract(hour FROM requested_at AT TIME ZONE 'Africa/Conakry')::int AS hour, count(*)::int AS trips
               FROM trips WHERE requested_at BETWEEN $1 AND $2 GROUP BY 1 ORDER BY 1`, p),
  ]);
  const strip = (rows) => (finance ? rows : rows.map(({ gmv, commission, collected, ...r }) => r));
  res.json({ daily: strip(daily), paymentMix: strip(paymentMix), channelMix, zones: strip(zones), topDrivers: strip(topDrivers), funnel, hours });
}));

module.exports = router;
