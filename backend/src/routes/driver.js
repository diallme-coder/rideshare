'use strict';

const express = require('express');
const db = require('../db');
const cache = require('../lib/cache');
const { ah, AppError, notFound } = require('../lib/errors');
const { validate } = require('../middleware/common');
const { authenticate, requireRole } = require('../middleware/auth');
const dispatch = require('../services/dispatch');
const trips = require('../services/trips');
const payments = require('../services/payments');
const realtime = require('../services/realtime');
const approvals = require('../services/approvals');
const { normalizeGuineaPhone } = require('../lib/phone');
const { z, idParam, service, pagination } = require('./schemas');

const router = express.Router();
router.use(authenticate, requireRole('driver'));

async function me(userId) {
  const d = await db.one('SELECT * FROM drivers WHERE user_id=$1', [userId]);
  if (!d) throw notFound('driver profile');
  return d;
}

/** Update live position (also used by sockets). Writes Redis GEO for every service the driver offers. */
async function updateLocation(driver, { lat, lng, heading }) {
  await db.query('UPDATE drivers SET current_lat=$2, current_lng=$3, heading=$4, location_updated_at=now() WHERE user_id=$1',
    [driver.user_id, lat, lng, heading ?? null]);
  if (driver.is_online) for (const s of driver.services) await cache.geoAdd(s, driver.user_id, { lat, lng });
  const active = await db.one(`SELECT id FROM trips WHERE driver_id=$1 AND status IN ('accepted','driver_arriving','arrived','in_progress')`, [driver.user_id]);
  if (active) {
    realtime.emitToTrip(active.id, 'driver:location', { lat, lng, heading, at: Date.now() });
    // Breadcrumbs only while carrying the customer / package (used for final fare)
    await db.query(`INSERT INTO trip_locations (trip_id, lat, lng, heading)
                    SELECT $1,$2,$3,$4 WHERE EXISTS (SELECT 1 FROM trips WHERE id=$1 AND status='in_progress')`, [active.id, lat, lng, heading ?? null]);
  }
}

router.get('/me', ah(async (req, res) => {
  const driver = await me(req.user.id);
  const vehicles = await db.many('SELECT * FROM vehicles WHERE driver_id=$1', [req.user.id]);
  const documents = await db.many('SELECT id, doc_type, status, expires_on, rejection_reason, created_at FROM driver_documents WHERE driver_id=$1 ORDER BY created_at DESC', [req.user.id]);
  const wallet = await db.one('SELECT balance FROM wallets WHERE owner_user=$1', [req.user.id]);
  const required = ['driver_license', 'national_id', 'profile_photo', 'vehicle_registration', 'insurance'];
  const missing = required.filter((t) => !documents.some((d) => d.doc_type === t && ['pending', 'approved'].includes(d.status)));
  res.json({ driver, vehicles, documents, wallet: { balance: wallet?.balance || 0 }, onboarding: { missingDocuments: missing } });
}));

router.post('/onboarding', validate({
  body: z.object({ licenseNumber: z.string().min(4).max(40), licenseExpiresOn: z.coerce.date(), services: z.array(service).min(1) }),
}), ah(async (req, res) => {
  const d = await db.one(
    `UPDATE drivers SET license_number=$2, license_expires_on=$3, services=$4 WHERE user_id=$1 RETURNING *`,
    [req.user.id, req.body.licenseNumber, req.body.licenseExpiresOn, req.body.services]);
  res.json({ driver: d });
}));

router.post('/vehicles', validate({
  body: z.object({
    kind: z.enum(['car', 'moto', 'tricycle', 'van']), make: z.string().min(2).max(40), model: z.string().min(1).max(40),
    color: z.string().min(2).max(30), year: z.number().int().min(1980).max(2100).optional(), plateNumber: z.string().min(3).max(20),
    seats: z.number().int().min(1).max(15).optional(),
  }),
}), ah(async (req, res) => {
  const b = req.body;
  const v = await db.one(
    `INSERT INTO vehicles (driver_id, kind, make, model, color, year, plate_number, seats) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [req.user.id, b.kind, b.make, b.model, b.color, b.year || null, b.plateNumber.toUpperCase(), b.seats || (b.kind === 'moto' ? 1 : 4)]);
  res.status(201).json({ vehicle: v });
}));

// Documents are uploaded by the app straight to Firebase Storage (private bucket); we store the path.
router.post('/documents', validate({
  body: z.object({
    docType: z.enum(['driver_license', 'national_id', 'vehicle_registration', 'insurance', 'criminal_record', 'profile_photo', 'vehicle_photo']),
    fileUrl: z.string().min(5).max(500), vehicleId: z.string().uuid().optional(), expiresOn: z.coerce.date().optional(),
  }),
}), ah(async (req, res) => {
  const b = req.body;
  const drv = await db.one('SELECT status FROM drivers WHERE user_id=$1', [req.user.id]);
  if (drv?.status === 'rejected') {
    // A refused applicant may apply again 30 days after the decision
    const last = await db.one(`SELECT decided_at FROM applications WHERE account_type='driver' AND user_id=$1 AND status='rejected' ORDER BY decided_at DESC LIMIT 1`, [req.user.id]);
    if (last && Date.now() - new Date(last.decided_at).getTime() < 30 * 86400000) {
      throw new AppError(409, 'REAPPLY_LATER', 'You can apply again 30 days after the decision', { from: new Date(new Date(last.decided_at).getTime() + 30 * 86400000) });
    }
  }
  const doc = await db.one(
    `INSERT INTO driver_documents (driver_id, vehicle_id, doc_type, file_url, expires_on) VALUES ($1,$2,$3,$4,$5) RETURNING id, doc_type, status`,
    [req.user.id, b.vehicleId || null, b.docType, b.fileUrl, b.expiresOn || null]);
  const started = await db.query(`UPDATE drivers SET status='under_review' WHERE user_id=$1 AND status IN ('pending_documents','rejected')`, [req.user.id]);
  // First document: the application is submitted ("received" message with the processing time).
  // Later documents resume an application that was waiting for information.
  if (started.rowCount) await approvals.submit({ accountType: 'driver', userId: req.user.id });
  else await approvals.resumeForUser('driver', req.user.id);
  realtime.emitToStaff('driver:document', { driverId: req.user.id, docType: b.docType });
  res.status(201).json({ document: doc });
}));

// Go online / offline
router.post('/status', validate({ body: z.object({ online: z.boolean(), lat: z.number().optional(), lng: z.number().optional() }) }), ah(async (req, res) => {
  const driver = await me(req.user.id);
  if (req.body.online) {
    if (driver.status !== 'approved') throw new AppError(403, 'NOT_APPROVED', 'Compte en cours de vérification');
    if (driver.license_expires_on && new Date(driver.license_expires_on) < new Date()) throw new AppError(403, 'LICENSE_EXPIRED', 'Permis expiré — mettez à jour vos documents');
    const w = await db.one('SELECT balance FROM wallets WHERE owner_user=$1', [req.user.id]);
    if (w && Number(w.balance) <= -Number(driver.cash_limit)) {
      throw new AppError(402, 'CASH_LIMIT', 'Réglez vos commissions espèces (Orange Money / MTN MoMo) pour repasser en ligne');
    }
  }
  const updated = await db.one('UPDATE drivers SET is_online=$2 WHERE user_id=$1 RETURNING *', [req.user.id, req.body.online]);
  if (req.body.online && req.body.lat !== undefined) await updateLocation(updated, req.body);
  if (!req.body.online) for (const s of updated.services) await cache.geoRemove(s, req.user.id);
  res.json({ driver: updated });
}));

// REST fallback for location (low-data mode batches every 15s instead of a socket stream)
router.post('/location', validate({
  body: z.object({ lat: z.number(), lng: z.number(), heading: z.number().int().min(0).max(359).optional(), points: z.array(z.object({ lat: z.number(), lng: z.number() })).max(30).optional() }),
}), ah(async (req, res) => {
  await updateLocation(await me(req.user.id), req.body);
  res.json({ ok: true });
}));

router.get('/offers/current', ah(async (_req, res) => {
  // The offer itself is pushed by socket/FCM; this lets the app recover after reconnecting.
  const row = await db.one(
    `SELECT o.trip_id, o.offered_at, t.code, t.service, t.pickup_address, t.dropoff_address, t.estimated_fare, t.distance_m, t.payment_method
       FROM trip_offers o JOIN trips t ON t.id=o.trip_id
      WHERE o.driver_id=$1 AND o.response IS NULL AND t.status='searching' AND o.offered_at > now() - interval '30 seconds'
      ORDER BY o.offered_at DESC LIMIT 1`, [_req.user.id]);
  res.json({ offer: row });
}));

router.post('/offers/:id/accept', validate({ params: idParam }), ah(async (req, res) => {
  const trip = await dispatch.respond(req.params.id, req.user.id, 'accepted');
  res.json({ trip: await trips.getTripForUser(trip.id, req.user, req.perms) });
}));
router.post('/offers/:id/decline', validate({ params: idParam }), ah(async (req, res) => {
  await dispatch.respond(req.params.id, req.user.id, 'declined');
  res.json({ ok: true });
}));

const STEP = { arriving: 'driver_arriving', arrived: 'arrived', start: 'in_progress', complete: 'completed', cancel: 'cancelled_by_driver' };
router.post('/trips/:id/:step', validate({
  params: z.object({ id: z.string().uuid(), step: z.enum(Object.keys(STEP)) }),
  body: z.object({
    pin: z.string().regex(/^\d{4}$/).optional(), deliveryOtp: z.string().regex(/^\d{4}$/).optional(),
    proofPhotoUrl: z.string().max(500).optional(), deliveredTo: z.string().max(80).optional(),
    reason: z.string().max(200).optional(), cashCollected: z.number().int().nonnegative().optional(),
  }).default({}),
}), ah(async (req, res) => {
  const trip = await trips.transition(req.params.id, STEP[req.params.step], req.user, req.body);
  // Mobile money / wallet trips: request payment from the customer as soon as the trip completes
  let payment = null;
  if (trip.status === 'completed' && trip.payment_method !== 'cash' && trip.payment_status !== 'succeeded') {
    payment = await trips.collectPayment(trip, { lang: 'fr' }).catch((err) => ({ error: err.code || 'PAYMENT_ERROR' }));
    if (payment?.action) realtime.emitToUser(trip.customer_id, 'payment:action', { tripId: trip.id, ...payment.action });
  }
  res.json({ trip, payment });
}));

router.get('/trips', validate({ query: pagination }), ah(async (req, res) => {
  res.json({ trips: await db.many(
    `SELECT t.id, t.code, t.service, t.status, t.pickup_address, t.dropoff_address, t.final_fare, t.estimated_fare, t.payment_method, t.requested_at, t.completed_at,
            (SELECT count(*) FROM disputes d WHERE d.trip_id=t.id OR d.order_id IN (SELECT id FROM orders WHERE trip_id=t.id))::int AS complaints,
            (SELECT count(*) FROM disputes d WHERE (d.trip_id=t.id OR d.order_id IN (SELECT id FROM orders WHERE trip_id=t.id)) AND d.status NOT IN ('resolved','rejected'))::int AS open_complaints
       FROM trips t WHERE t.driver_id=$1 ORDER BY t.requested_at DESC LIMIT $2 OFFSET $3`, [req.user.id, req.query.limit, req.query.offset]) });
}));

router.get('/earnings', validate({ query: z.object({ period: z.enum(['today', 'week', 'month']).default('today') }) }), ah(async (req, res) => {
  const since = { today: "date_trunc('day', now() AT TIME ZONE 'Africa/Conakry') AT TIME ZONE 'Africa/Conakry'", week: "now() - interval '7 days'", month: "now() - interval '30 days'" }[req.query.period];
  const summary = await db.one(
    `SELECT count(*)::int AS trips, coalesce(sum(final_fare),0)::bigint AS gross,
            coalesce(sum(round(final_fare*commission_pct/100)),0)::bigint AS commission, coalesce(sum(tip),0)::bigint AS tips,
            coalesce(sum(final_fare) FILTER (WHERE payment_method='cash'),0)::bigint AS cash_collected,
            coalesce(sum(extract(epoch FROM completed_at-started_at))/3600,0)::float AS online_hours
       FROM trips WHERE driver_id=$1 AND status='completed' AND completed_at >= ${since}`, [req.user.id]);
  const daily = await db.many(
    `SELECT (completed_at AT TIME ZONE 'Africa/Conakry')::date AS day, count(*)::int AS trips,
            sum(final_fare - round(final_fare*commission_pct/100) + tip)::bigint AS net
       FROM trips WHERE driver_id=$1 AND status='completed' AND completed_at > now() - interval '7 days' GROUP BY 1 ORDER BY 1`, [req.user.id]);
  const driver = await me(req.user.id);
  res.json({ period: req.query.period, ...summary, net: summary.gross - summary.commission + summary.tips, daily,
    rating: (await db.one('SELECT rating_avg FROM users WHERE id=$1', [req.user.id])).rating_avg,
    acceptanceRate: driver.acceptance_rate, cancellationRate: driver.cancellation_rate });
}));

// Settle negative balance (cash commissions owed) via mobile money
router.post('/wallet/top-up', validate({
  body: z.object({ amount: z.number().int().min(1000).max(5000000), method: z.enum(['orange_money', 'mtn_momo']), msisdn: z.string().min(8).max(20) }),
}), ah(async (req, res) => {
  const result = await payments.createTopUp({ userId: req.user.id, ...req.body, msisdn: normalizeGuineaPhone(req.body.msisdn) || req.body.msisdn, lang: req.lang });
  res.status(201).json(result);
}));

router.post('/payouts', validate({
  body: z.object({ amount: z.number().int().min(10000), method: z.enum(['orange_money', 'mtn_momo']), msisdn: z.string().min(8).max(20) }),
}), ah(async (req, res) => {
  const payout = await require('../services/payouts').requestPayout({ userId: req.user.id, ...req.body, msisdn: normalizeGuineaPhone(req.body.msisdn) || req.body.msisdn });
  res.status(201).json({ payout });
}));

module.exports = { router, updateLocation };
