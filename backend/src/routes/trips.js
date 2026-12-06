'use strict';

const crypto = require('crypto');
const express = require('express');
const db = require('../db');
const cache = require('../lib/cache');
const { ah, AppError, notFound } = require('../lib/errors');
const { validate } = require('../middleware/common');
const { authenticate } = require('../middleware/auth');
const trips = require('../services/trips');
const realtime = require('../services/realtime');
const { sendSms } = require('../services/sms/gateway');
const { z, point, service, paymentMethod, idParam } = require('./schemas');
const { normalizeGuineaPhone } = require('../lib/phone');

const router = express.Router();
router.use(authenticate);

const packageSchema = z.object({
  senderName: z.string().min(2).max(80),
  senderPhone: z.string().min(8).max(20),
  recipientName: z.string().min(2).max(80),
  recipientPhone: z.string().min(8).max(20).transform((v) => normalizeGuineaPhone(v) || v),
  size: z.enum(['small', 'medium', 'large']),
  weightKg: z.number().positive().max(200).optional(),
  description: z.string().max(300).optional(),
  isFragile: z.boolean().optional(),
  declaredValue: z.number().int().nonnegative().optional(),
  cashOnDelivery: z.number().int().nonnegative().optional(),
});

// POST /trips — book a ride, moto-taxi or package delivery
router.post('/', validate({
  body: z.object({
    service: service.refine((s) => !['food', 'shopping'].includes(s), 'Use /orders for food & shopping'),
    pickup: point,
    dropoff: point,
    stops: z.array(point).max(3).optional(),
    paymentMethod: paymentMethod.default('cash'),
    msisdn: z.string().min(8).max(20).optional(),
    promoCode: z.string().max(30).optional(),
    notes: z.string().max(300).optional(),
    scheduledFor: z.coerce.date().optional(),
    package: packageSchema.optional(),
    sharedWith: z.array(z.string().uuid()).max(3).optional(),
  }).refine((b) => b.service !== 'package' || b.package, { message: 'package details required', path: ['package'] }),
}), ah(async (req, res) => {
  const b = req.body;
  const trip = await trips.createTrip({
    customerId: req.user.id, service: b.service, pickup: b.pickup, dropoff: b.dropoff, stops: b.stops || [],
    paymentMethod: b.paymentMethod, msisdn: b.msisdn ? normalizeGuineaPhone(b.msisdn) || b.msisdn : null, promoCode: b.promoCode,
    notes: b.notes, scheduledFor: b.scheduledFor, packageDetails: b.package, sharedWith: b.sharedWith || [],
    channel: req.headers['x-client'] === 'web' ? 'web' : 'app',
  });
  res.status(201).json({ trip });
}));

// Reservation window shown in the date picker
router.get('/reservations/window', ah(async (_req, res) => {
  const settings = await trips.reservationSettings();
  const { min, max } = trips.reservationWindow(settings);
  res.json({ min, max, dispatchLeadMin: settings.dispatch_lead_min, maxUpcoming: settings.max_upcoming_per_customer });
}));

// Upcoming reservations
router.get('/reservations', ah(async (req, res) => {
  res.json({ reservations: await db.many(
    `SELECT id, code, service, status, scheduled_for, pickup_address, dropoff_address, estimated_fare, payment_method, safety_pin
       FROM trips WHERE customer_id=$1 AND scheduled_for IS NOT NULL AND status='requested' AND scheduled_for > now()
      ORDER BY scheduled_for`, [req.user.id]) });
}));

// Reschedule within the window (only while not yet dispatched)
router.patch('/:id/schedule', validate({ params: idParam, body: z.object({ scheduledFor: z.coerce.date() }) }), ah(async (req, res) => {
  trips.assertReservationWindow(req.body.scheduledFor, await trips.reservationSettings());
  const trip = await db.one(
    `UPDATE trips SET scheduled_for=$3, reminder_sent_at=NULL WHERE id=$1 AND customer_id=$2 AND status='requested' AND scheduled_for > now() + interval '20 minutes' RETURNING *`,
    [req.params.id, req.user.id, req.body.scheduledFor]);
  if (!trip) throw new AppError(409, 'NOT_RESCHEDULABLE', 'Réservation introuvable ou trop proche du départ');
  res.json({ trip });
}));

router.get('/:id', validate({ params: idParam }), ah(async (req, res) => {
  const trip = await trips.getTripForUser(req.params.id, req.user, req.perms);
  // complaints about this trip (and the order it delivers), as this person may see them
  const complaints = await require('../services/complaints').forTrip(trip.id, req.user, req.perms, req.lang);
  res.json({ trip, complaints });
}));

router.post('/:id/cancel', validate({ params: idParam, body: z.object({ reason: z.string().max(200).optional() }) }), ah(async (req, res) => {
  const trip = await trips.transition(req.params.id, 'cancelled_by_customer', req.user, { reason: req.body.reason });
  res.json({ trip, cancellationFee: trip.cancellation_fee || 0 });
}));

// Pay (or retry payment) after completion with mobile money / wallet
router.post('/:id/pay', validate({
  params: idParam, body: z.object({ msisdn: z.string().min(8).max(20).optional(), method: paymentMethod.optional() }),
}), ah(async (req, res) => {
  let trip = await db.one('SELECT * FROM trips WHERE id=$1 AND customer_id=$2', [req.params.id, req.user.id]);
  if (!trip) throw notFound('trip');
  if (trip.status !== 'completed') throw new AppError(409, 'NOT_COMPLETED', 'Trip not completed');
  if (req.body.method && req.body.method !== trip.payment_method) {
    trip = await db.one('UPDATE trips SET payment_method=$2 WHERE id=$1 RETURNING *', [trip.id, req.body.method]);
  }
  const msisdn = req.body.msisdn ? normalizeGuineaPhone(req.body.msisdn) : trip.payment_msisdn;
  const result = await trips.collectPayment(trip, { msisdn, lang: req.lang });
  res.json(result);
}));

router.post('/:id/tip', validate({ params: idParam, body: z.object({ amount: z.number().int().min(500).max(200000) }) }), ah(async (req, res) => {
  const trip = await db.one(`UPDATE trips SET tip=$3 WHERE id=$1 AND customer_id=$2 AND status='completed' RETURNING id, tip`,
    [req.params.id, req.user.id, req.body.amount]);
  if (!trip) throw notFound('trip');
  res.json({ trip });
}));

router.post('/:id/rate', validate({
  params: idParam,
  body: z.object({ stars: z.number().int().min(1).max(5), tags: z.array(z.string().max(30)).max(6).optional(), comment: z.string().max(500).optional() }),
}), ah(async (req, res) => {
  const trip = await db.one(`SELECT * FROM trips WHERE id=$1 AND status='completed' AND (customer_id=$2 OR driver_id=$2)`, [req.params.id, req.user.id]);
  if (!trip) throw notFound('trip');
  const ratee = trip.customer_id === req.user.id ? trip.driver_id : trip.customer_id;
  const rating = await db.one(
    `INSERT INTO ratings (trip_id, rater_id, ratee_user, stars, tags, comment) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [trip.id, req.user.id, ratee, req.body.stars, req.body.tags || [], req.body.comment || null]);
  // Low ratings with safety tags open a dispute automatically for review
  if (req.body.stars <= 2 && (req.body.tags || []).some((t) => ['unsafe_driving', 'harassment', 'unsafe'].includes(t))) {
    await db.query(
      `INSERT INTO disputes (trip_id, opened_by, against_user, category, priority, description)
       VALUES ($1,$2,$3,'safety','high',$4)`,
      [trip.id, req.user.id, ratee, `Note ${req.body.stars}/5 — ${(req.body.tags || []).join(', ')}. ${req.body.comment || ''}`]);
  }
  res.status(201).json({ rating });
}));

// SOS — alerts ops in real time and texts emergency contacts
router.post('/:id/sos', validate({ params: idParam, body: z.object({ lat: z.number().optional(), lng: z.number().optional() }) }), ah(async (req, res) => {
  const trip = await db.one('SELECT * FROM trips WHERE id=$1 AND (customer_id=$2 OR driver_id=$2)', [req.params.id, req.user.id]);
  if (!trip) throw notFound('trip');
  const alert = await db.one('INSERT INTO sos_alerts (trip_id, user_id, lat, lng) VALUES ($1,$2,$3,$4) RETURNING *',
    [trip.id, req.user.id, req.body.lat || null, req.body.lng || null]);
  realtime.emitToStaff('sos:new', { alertId: alert.id, tripId: trip.id, code: trip.code, userId: req.user.id, lat: alert.lat, lng: alert.lng });
  const token = crypto.randomBytes(12).toString('base64url');
  await cache.set(`share:${token}`, trip.id, 6 * 3600);
  const contacts = await db.many('SELECT phone, name FROM emergency_contacts WHERE user_id=$1', [req.user.id]);
  for (const c of contacts) {
    await sendSms(c.phone, `URGENCE ConakryGo: ${req.user.full_name} a declenche une alerte. Suivi: ${require('../config').publicBaseUrl}/t/${token}`, { tripId: trip.id, intent: 'sos' });
  }
  res.status(201).json({ alert, emergencyNumber: '117' });
}));

// Share live trip
router.post('/:id/share', validate({ params: idParam }), ah(async (req, res) => {
  const trip = await db.one('SELECT id FROM trips WHERE id=$1 AND customer_id=$2', [req.params.id, req.user.id]);
  if (!trip) throw notFound('trip');
  const token = crypto.randomBytes(12).toString('base64url');
  await cache.set(`share:${token}`, trip.id, 6 * 3600);
  res.json({ url: `${require('../config').publicBaseUrl}/t/${token}`, expiresInHours: 6 });
}));

// Shared ride invitation response
router.post('/:id/riders/respond', validate({ params: idParam, body: z.object({ accept: z.boolean() }) }), ah(async (req, res) => {
  const r = await db.one(
    `UPDATE trip_riders SET status=$3, responded_at=now() WHERE trip_id=$1 AND user_id=$2 AND status='invited' RETURNING *`,
    [req.params.id, req.user.id, req.body.accept ? 'accepted' : 'declined']);
  if (!r) throw notFound('invitation');
  realtime.emitToTrip(req.params.id, 'trip:rider', { userId: req.user.id, status: r.status });
  res.json({ rider: r });
}));

// Fellow rider suggestions: recent co-riders & contacts on ConakryGo heading the same way
router.get('/:id/fellow-riders', validate({ params: idParam }), ah(async (req, res) => {
  const trip = await db.one('SELECT * FROM trips WHERE id=$1 AND customer_id=$2', [req.params.id, req.user.id]);
  if (!trip) throw notFound('trip');
  const riders = await db.many(
    `SELECT DISTINCT u.id, u.full_name, u.avatar_url, u.rating_avg FROM trip_riders r
       JOIN trips t ON t.id=r.trip_id JOIN users u ON u.id=r.user_id
      WHERE t.customer_id=$1 AND u.id <> $1 LIMIT 12`, [req.user.id]);
  res.json({ riders });
}));

module.exports = router;
