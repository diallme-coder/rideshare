'use strict';

const express = require('express');
const db = require('../db');
const { ah, AppError } = require('../lib/errors');
const { validate, audit } = require('../middleware/common');
const { authenticate, requirePermission } = require('../middleware/auth');
const maps = require('../services/maps');
const trips = require('../services/trips');
const { normalizeGuineaPhone } = require('../lib/phone');
const { z, service, uuid, idParam } = require('./schemas');

const router = express.Router();
router.use(authenticate);

/** Place given either as coordinates (agent picked on the map) or as text (landmark / address). */
const placeInput = z.union([
  z.object({ lat: z.number(), lng: z.number(), address: z.string().min(1).max(300), landmark: z.string().max(200).optional() }),
  z.object({ text: z.string().min(2).max(200), landmark: z.string().max(200).optional() }),
]);

async function resolvePlace(p) {
  if ('lat' in p) return p;
  const g = await maps.geocode(p.text);
  if (!g) throw new AppError(400, 'PLACE_NOT_FOUND', `Lieu introuvable: ${p.text}`);
  return { lat: g.lat, lng: g.lng, address: g.address, landmark: p.landmark || p.text };
}

// Caller lookup: profile, recent trips, open disputes (screen-pop for the agent)
router.get('/customers', requirePermission('users.read'), validate({ query: z.object({ phone: z.string().min(8).max(20) }) }), ah(async (req, res) => {
  const phone = normalizeGuineaPhone(req.query.phone);
  if (!phone) throw new AppError(400, 'INVALID_PHONE', 'Numéro invalide');
  const user = await db.one('SELECT id, phone, full_name, language, role, status, rating_avg, created_at FROM users WHERE phone=$1', [phone]);
  if (!user) return res.json({ customer: null, phone });
  const recentTrips = await db.many(`SELECT id, code, service, status, pickup_address, dropoff_address, estimated_fare, requested_at FROM trips WHERE customer_id=$1 ORDER BY requested_at DESC LIMIT 5`, [user.id]);
  const places = await db.many('SELECT label, address, landmark, lat, lng FROM saved_places WHERE user_id=$1', [user.id]);
  const openDisputes = await db.many(`SELECT id, code, category, status FROM disputes WHERE opened_by=$1 AND status NOT IN ('resolved','rejected')`, [user.id]);
  res.json({ customer: user, recentTrips, places, openDisputes });
}));

router.post('/quote', requirePermission('trips.book_on_behalf'), validate({
  body: z.object({ service, pickup: placeInput, dropoff: placeInput }),
}), ah(async (req, res) => {
  const pickup = await resolvePlace(req.body.pickup);
  const dropoff = await resolvePlace(req.body.dropoff);
  const q = await trips.quote({ service: req.body.service, pickup, dropoff });
  res.json({ pickup, dropoff, total: q.fare.total, distanceM: q.route.distanceM, durationS: q.route.durationS, surge: q.surge });
}));

// Book on behalf of a caller. Creates the customer account if needed; updates go by SMS.
router.post('/trips', requirePermission('trips.book_on_behalf'), validate({
  body: z.object({
    callerPhone: z.string().min(8).max(20), callerName: z.string().min(2).max(80).optional(), language: z.enum(['fr', 'en']).default('fr'),
    service: service.refine((s) => !['food', 'shopping'].includes(s)), pickup: placeInput, dropoff: placeInput,
    paymentMethod: z.enum(['cash', 'orange_money', 'mtn_momo']).default('cash'), notes: z.string().max(300).optional(),
    scheduledFor: z.coerce.date().optional(),
    package: z.object({ recipientName: z.string().min(2), recipientPhone: z.string().min(8), size: z.enum(['small', 'medium', 'large']), description: z.string().max(300).optional() }).optional(),
  }),
}), ah(async (req, res) => {
  const b = req.body;
  const phone = normalizeGuineaPhone(b.callerPhone);
  if (!phone) throw new AppError(400, 'INVALID_PHONE', 'Numéro invalide');
  const customer = await db.one(
    `INSERT INTO users (phone, full_name, language) VALUES ($1,$2,$3)
     ON CONFLICT (phone) DO UPDATE SET full_name = CASE WHEN users.full_name LIKE 'Client SMS%' AND $2 IS NOT NULL THEN $2 ELSE users.full_name END
     RETURNING *`, [phone, b.callerName || `Client ${phone.slice(-4)}`, b.language]);
  const pickup = await resolvePlace(b.pickup);
  const dropoff = await resolvePlace(b.dropoff);
  const trip = await trips.createTrip({
    customerId: customer.id, service: b.service, pickup, dropoff, paymentMethod: b.paymentMethod, msisdn: phone,
    channel: 'call_center', agentId: req.user.id, notes: b.notes, scheduledFor: b.scheduledFor,
    packageDetails: b.package ? { senderName: customer.full_name, senderPhone: phone, recipientName: b.package.recipientName,
      recipientPhone: normalizeGuineaPhone(b.package.recipientPhone) || b.package.recipientPhone, size: b.package.size, description: b.package.description } : null,
  });
  await db.query(`INSERT INTO call_center_calls (agent_id, caller_phone, customer_id, trip_id, outcome, language) VALUES ($1,$2,$3,$4,'booked',$5)`,
    [req.user.id, phone, customer.id, trip.id, b.language]);
  // The caller receives code + PIN by SMS since they may not have the app
  const { sendSms } = require('../services/sms/gateway');
  const { t } = require('../i18n');
  if (!b.scheduledFor) await sendSms(phone, t(customer.language, 'sms.booked', { code: trip.code, pin: trip.safety_pin }), { tripId: trip.id });
  await audit(req, 'callcenter.book', 'trip', trip.id, null, { phone: phone.slice(-4) });
  res.status(201).json({ trip, customer: { id: customer.id, fullName: customer.full_name, phone } });
}));

router.post('/trips/:id/cancel', requirePermission('trips.book_on_behalf'), validate({ params: idParam, body: z.object({ reason: z.string().max(200) }) }), ah(async (req, res) => {
  const trip = await trips.transition(req.params.id, 'cancelled_by_customer', req.user, { reason: req.body.reason, actor: 'agent' });
  res.json({ trip });
}));

router.post('/calls', requirePermission('calls.log'), validate({
  body: z.object({
    callerPhone: z.string().min(8).max(20), outcome: z.enum(['booked', 'info', 'complaint', 'cancelled', 'no_answer', 'other']),
    tripId: uuid.optional(), orderId: uuid.optional(), durationS: z.number().int().min(0).optional(), notes: z.string().max(1000).optional(),
    direction: z.enum(['inbound', 'outbound']).default('inbound'), language: z.enum(['fr', 'en']).default('fr'),
  }),
}), ah(async (req, res) => {
  const b = req.body;
  const phone = normalizeGuineaPhone(b.callerPhone) || b.callerPhone;
  const cust = await db.one('SELECT id FROM users WHERE phone=$1', [phone]);
  const call = await db.one(
    `INSERT INTO call_center_calls (agent_id, caller_phone, customer_id, trip_id, order_id, direction, outcome, language, duration_s, notes)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [req.user.id, phone, cust?.id || null, b.tripId || null, b.orderId || null, b.direction, b.outcome, b.language, b.durationS || null, b.notes || null]);
  res.status(201).json({ call });
}));

router.get('/calls', requirePermission('calls.log'), ah(async (req, res) => {
  const mine = req.query.all !== '1' || !req.perms.has('analytics.read');
  res.json({ calls: await db.many(
    `SELECT c.*, u.full_name AS agent_name FROM call_center_calls c JOIN users u ON u.id=c.agent_id
      WHERE ($1::uuid IS NULL OR c.agent_id=$1) ORDER BY c.created_at DESC LIMIT 100`, [mine ? req.user.id : null]) });
}));

module.exports = router;
