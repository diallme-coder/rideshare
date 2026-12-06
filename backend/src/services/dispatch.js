'use strict';

/**
 * Driver matching. Offers a trip to one driver at a time, nearest first, with a short
 * acceptance window; expands the search radius when nobody is close. Sequential offers
 * avoid the "everyone taps accept" race and are fairer to drivers on slow networks.
 *
 * Timers live in-process. On multi-instance deployments the sweeper job
 * (jobs/scheduler.js → sweepStaleSearches) recovers trips whose instance died.
 */
const db = require('../db');
const cache = require('../lib/cache');
const logger = require('../lib/logger');
const { boundingBox } = require('../lib/geo');
const { formatGnf } = require('../lib/money');
const { t } = require('../i18n');
const realtime = require('./realtime');
const { notify } = require('./notifications');
const { sendSms } = require('./sms/gateway');

const state = new Map(); // tripId -> { offered:Set, radius, timer, current }

const VEHICLE_FOR_SERVICE = {
  ride_car: ['car'], ride_comfort: ['car'], moto_taxi: ['moto'], tricycle: ['tricycle'],
  package: ['moto', 'car', 'van', 'tricycle'], food: ['moto', 'car'], shopping: ['moto', 'car', 'van'],
};

async function settings() {
  const row = await db.one(`SELECT value FROM app_settings WHERE key = 'dispatch'`);
  return { search_radius_m: 4000, max_radius_m: 8000, offer_timeout_s: 20, max_offers: 6, ...(row?.value || {}) };
}

async function startDispatch(tripId) {
  const s = await settings();
  const trip = await db.one(
    `UPDATE trips SET status='searching', driver_id=NULL, vehicle_id=NULL, accepted_at=NULL
      WHERE id=$1 AND status IN ('requested','accepted','driver_arriving','cancelled_by_driver') RETURNING *`, [tripId]);
  if (!trip) return;
  await db.query(`INSERT INTO trip_events (trip_id, status, meta) VALUES ($1,'searching','{"by":"dispatch"}')`, [tripId]);
  state.set(tripId, { offered: new Set(), radius: s.search_radius_m, timer: null, current: null });
  realtime.emitToTrip(tripId, 'trip:updated', { id: tripId, status: 'searching' });
  await nextOffer(tripId);
}

async function findCandidates(trip, radius, exclude) {
  const point = { lat: trip.pickup_lat, lng: trip.pickup_lng };
  let near = await cache.geoNearby(trip.service, point, radius, 15);
  if (!near.length) {
    // Fallback to the durable copy in Postgres (cache restart / single instance)
    const bb = boundingBox(point, radius);
    near = (await db.many(
      `SELECT user_id AS "driverId", round(haversine_m($1,$2,current_lat,current_lng))::int AS "distanceM"
         FROM drivers WHERE is_online AND status='approved' AND $7 = ANY(services)
          AND current_lat BETWEEN $3 AND $4 AND current_lng BETWEEN $5 AND $6
          AND location_updated_at > now() - interval '2 minutes'
        ORDER BY 2 LIMIT 15`,
      [point.lat, point.lng, bb.minLat, bb.maxLat, bb.minLng, bb.maxLng, trip.service],
    )).filter((d) => d.distanceM <= radius);
  }
  const ids = near.map((n) => n.driverId).filter((id) => !exclude.has(id));
  if (!ids.length) return [];

  const eligible = await db.many(
    `SELECT d.user_id, v.id AS vehicle_id
       FROM drivers d
       JOIN vehicles v ON v.driver_id = d.user_id AND v.is_active AND v.verified AND v.kind = ANY($3::vehicle_kind[])
       LEFT JOIN wallets w ON w.owner_user = d.user_id
      WHERE d.user_id = ANY($1) AND d.status='approved' AND d.is_online AND $2 = ANY(d.services)
        AND ($4 <> 'cash' OR (d.accepts_cash AND coalesce(w.balance,0) > -d.cash_limit))
        AND NOT EXISTS (SELECT 1 FROM trips x WHERE x.driver_id = d.user_id
                         AND x.status IN ('accepted','driver_arriving','arrived','in_progress'))`,
    [ids, trip.service, VEHICLE_FOR_SERVICE[trip.service], trip.payment_method],
  );
  const byId = new Map(eligible.map((e) => [e.user_id, e]));
  return near.filter((n) => byId.has(n.driverId)).map((n) => ({ ...n, vehicleId: byId.get(n.driverId).vehicle_id }));
}

async function nextOffer(tripId) {
  const st = state.get(tripId);
  if (!st) return;
  const s = await settings();
  const trip = await db.one('SELECT * FROM trips WHERE id=$1', [tripId]);
  if (!trip || trip.status !== 'searching') { clear(tripId); return; }

  if (st.offered.size >= s.max_offers) return fail(trip);
  let candidates = await findCandidates(trip, st.radius, st.offered);
  while (!candidates.length && st.radius < s.max_radius_m) {
    st.radius = Math.min(st.radius * 1.5, s.max_radius_m);
    candidates = await findCandidates(trip, st.radius, st.offered);
  }
  if (!candidates.length) return fail(trip);

  const pick = candidates[0];
  st.offered.add(pick.driverId);
  st.current = pick.driverId;
  const expiresAt = new Date(Date.now() + s.offer_timeout_s * 1000);
  await db.query('INSERT INTO trip_offers (trip_id, driver_id, distance_m) VALUES ($1,$2,$3)', [tripId, pick.driverId, pick.distanceM]);
  await cache.set(`offer:${tripId}`, pick.driverId, s.offer_timeout_s + 5);

  const offer = {
    tripId, code: trip.code, service: trip.service, expiresAt,
    pickup: { address: trip.pickup_address, landmark: trip.pickup_landmark, lat: trip.pickup_lat, lng: trip.pickup_lng },
    dropoff: { address: trip.dropoff_address, landmark: trip.dropoff_landmark, lat: trip.dropoff_lat, lng: trip.dropoff_lng },
    distanceToPickupM: pick.distanceM, tripDistanceM: trip.distance_m, fare: trip.estimated_fare,
    driverEarning: trip.estimated_fare - Math.round(trip.estimated_fare * trip.commission_pct / 100),
    paymentMethod: trip.payment_method,
  };
  realtime.emitToUser(pick.driverId, 'trip:offer', offer);
  notify(pick.driverId, 'trip.offer', {
    service: t('fr', `service.${trip.service}`), distance: ((trip.distance_m || 0) / 1000).toFixed(1), fare: formatGnf(trip.estimated_fare),
  }, { data: { tripId, screen: 'offer' } });

  st.timer = setTimeout(() => respond(tripId, pick.driverId, 'expired').catch((err) => logger.error({ err }, 'offer expiry failed')), s.offer_timeout_s * 1000);
}

/** Driver accepts / declines; also called with 'expired' by the timer. */
async function respond(tripId, driverId, response) {
  const current = await cache.get(`offer:${tripId}`);
  if (current !== driverId) {
    const err = new Error('Offer no longer available'); err.status = 409; err.code = 'OFFER_GONE'; throw err;
  }
  const st = state.get(tripId);
  if (st?.timer) clearTimeout(st.timer);
  await cache.del(`offer:${tripId}`);
  await db.query(
    `UPDATE trip_offers SET response=$3, responded_at=now()
      WHERE id = (SELECT id FROM trip_offers WHERE trip_id=$1 AND driver_id=$2 AND response IS NULL ORDER BY offered_at DESC LIMIT 1)`,
    [tripId, driverId, response],
  );

  if (response === 'accepted') {
    const vehicle = await db.one('SELECT id FROM vehicles WHERE driver_id=$1 AND is_active AND verified ORDER BY created_at LIMIT 1', [driverId]);
    const trip = await db.one(
      `UPDATE trips SET status='accepted', driver_id=$2, vehicle_id=$3, accepted_at=now()
        WHERE id=$1 AND status='searching' RETURNING *`,
      [tripId, driverId, vehicle?.id || null],
    );
    if (!trip) { const err = new Error('Trip no longer searching'); err.status = 409; err.code = 'TRIP_TAKEN'; throw err; }
    clear(tripId);
    await db.query(`INSERT INTO trip_events (trip_id, status, actor_id) VALUES ($1,'accepted',$2)`, [tripId, driverId]);
    await updateAcceptanceRate(driverId);
    await announceAccepted(trip);
    return trip;
  }

  await updateAcceptanceRate(driverId);
  realtime.emitToUser(driverId, 'trip:offer_closed', { tripId, reason: response });
  await nextOffer(tripId);
  return null;
}

async function announceAccepted(trip) {
  const info = await db.one(
    `SELECT u.full_name, u.phone, u.rating_avg, v.make, v.model, v.color, v.plate_number, d.current_lat, d.current_lng
       FROM users u JOIN drivers d ON d.user_id=u.id LEFT JOIN vehicles v ON v.id=$2 WHERE u.id=$1`,
    [trip.driver_id, trip.vehicle_id],
  );
  const eta = info?.current_lat ? Math.max(1, Math.round(require('../lib/geo').estimateRoute(
    { lat: info.current_lat, lng: info.current_lng }, { lat: trip.pickup_lat, lng: trip.pickup_lng }).durationS / 60)) : 5;
  const vars = { driver: info.full_name, eta, vehicle: `${info.make} ${info.model} ${info.color}`, plate: info.plate_number, phone: info.phone, code: trip.code, pin: trip.safety_pin };

  realtime.emitToTrip(trip.id, 'trip:updated', { id: trip.id, status: 'accepted', driver: { name: info.full_name, phone: info.phone, rating: info.rating_avg, vehicle: vars.vehicle, plate: info.plate_number, lat: info.current_lat, lng: info.current_lng }, etaMin: eta });
  if (trip.channel === 'sms' || trip.channel === 'call_center') {
    const customer = await db.one('SELECT phone, language FROM users WHERE id=$1', [trip.customer_id]);
    await sendSms(customer.phone, t(customer.language, 'sms.driver_assigned', vars), { tripId: trip.id, intent: 'driver_assigned' });
  } else {
    await notify(trip.customer_id, 'trip.accepted', vars, { data: { tripId: trip.id, screen: 'trip' } });
  }
}

async function fail(trip) {
  clear(trip.id);
  const updated = await db.one(
    `UPDATE trips SET status='no_driver_found', cancelled_at=now() WHERE id=$1 AND status='searching' RETURNING *`, [trip.id]);
  if (!updated) return;
  await db.query(`INSERT INTO trip_events (trip_id, status) VALUES ($1,'no_driver_found')`, [trip.id]);
  realtime.emitToTrip(trip.id, 'trip:updated', { id: trip.id, status: 'no_driver_found' });
  const customer = await db.one('SELECT phone, language FROM users WHERE id=$1', [trip.customer_id]);
  if (trip.channel === 'sms' || trip.channel === 'call_center') {
    await sendSms(customer.phone, t(customer.language, 'sms.no_driver', { code: trip.code }), { tripId: trip.id });
  } else {
    await notify(trip.customer_id, 'trip.cancelled', { code: trip.code }, { data: { tripId: trip.id } });
  }
}

function clear(tripId) {
  const st = state.get(tripId);
  if (st?.timer) clearTimeout(st.timer);
  state.delete(tripId);
}

function cancelDispatch(tripId) {
  clear(tripId);
  return cache.del(`offer:${tripId}`);
}

async function updateAcceptanceRate(driverId) {
  await db.query(
    `UPDATE drivers SET acceptance_rate = coalesce((
        SELECT round(100.0 * count(*) FILTER (WHERE response='accepted') / nullif(count(*),0), 2)
          FROM (SELECT response FROM trip_offers WHERE driver_id=$1 AND response IS NOT NULL ORDER BY offered_at DESC LIMIT 50) s
      ), 100) WHERE user_id=$1`,
    [driverId],
  );
}

/** Recover searches orphaned by a restart (no in-memory state, no live offer). */
async function sweepStaleSearches() {
  const stale = await db.many(
    `SELECT id FROM trips WHERE status='searching' AND updated_at < now() - interval '45 seconds' LIMIT 20`);
  for (const { id } of stale) {
    if (state.has(id) || (await cache.get(`offer:${id}`))) continue;
    state.set(id, { offered: new Set((await db.many('SELECT driver_id FROM trip_offers WHERE trip_id=$1', [id])).map((r) => r.driver_id)), radius: (await settings()).search_radius_m, timer: null });
    await db.query('UPDATE trips SET updated_at=now() WHERE id=$1', [id]);
    await nextOffer(id).catch((err) => logger.error({ err: err.message }, 'sweep offer failed'));
  }
}

module.exports = { startDispatch, respond, cancelDispatch, sweepStaleSearches, findCandidates, VEHICLE_FOR_SERVICE };
