'use strict';

const db = require('../db');
const { AppError } = require('../lib/errors');
const { inServiceArea, haversineMeters } = require('../lib/geo');
const { formatGnf, roundGnf } = require('../lib/money');
const { t } = require('../i18n');
const maps = require('./maps');
const pricing = require('./pricing');
const tripState = require('./tripState');
const { RESERVATION_DEFAULTS, reservationWindow, assertReservationWindow } = require('../lib/reservations');
const dispatch = require('./dispatch');
const realtime = require('./realtime');
const ledger = require('./ledger');
const payments = require('./payments');
const { notify } = require('./notifications');
const { sendSms } = require('./sms/gateway');

const MOTO_SERVICES = ['moto_taxi', 'package', 'food', 'shopping'];

async function zoneFor(point) {
  return db.one(
    `SELECT id, code FROM zones WHERE is_active AND haversine_m($1,$2,center_lat,center_lng) <= radius_m
      ORDER BY haversine_m($1,$2,center_lat,center_lng) LIMIT 1`,
    [point.lat, point.lng],
  );
}

async function pricingRule(service, zoneId) {
  const rule = await db.one(
    `SELECT * FROM pricing_rules WHERE service=$1 AND is_active AND (zone_id=$2 OR zone_id IS NULL)
      ORDER BY zone_id NULLS LAST LIMIT 1`,
    [service, zoneId || null],
  );
  if (!rule) throw new AppError(400, 'SERVICE_UNAVAILABLE', `Service ${service} unavailable`);
  return rule;
}

async function currentSurge(service, zoneId) {
  if (!zoneId) return 1;
  const r = await db.one(
    `SELECT (SELECT count(*) FROM trips WHERE status IN ('requested','searching') AND zone_id=$2 AND service=$1)::int AS open,
            (SELECT count(*) FROM drivers d JOIN zones z ON z.id=$2
              WHERE d.is_online AND d.status='approved' AND $1 = ANY(d.services)
                AND haversine_m(z.center_lat,z.center_lng,d.current_lat,d.current_lng) <= z.radius_m
                AND NOT EXISTS (SELECT 1 FROM trips x WHERE x.driver_id=d.user_id AND x.status IN ('accepted','driver_arriving','arrived','in_progress')))::int AS free`,
    [service, zoneId],
  );
  return pricing.surgeFromDemand({ openRequests: r.open, availableDrivers: r.free });
}

async function loadPromo(code, userId, service) {
  if (!code) return null;
  const promo = await db.one(
    `SELECT * FROM promo_codes WHERE code=$1 AND is_active AND starts_at <= now() AND (ends_at IS NULL OR ends_at > now())
       AND (cardinality(services)=0 OR $2 = ANY(services))`,
    [code, service],
  );
  if (!promo) throw new AppError(400, 'PROMO_INVALID', 'Code promo invalide');
  const used = await db.one('SELECT count(*)::int AS n FROM promo_redemptions WHERE promo_id=$1 AND user_id=$2', [promo.id, userId]);
  if (used.n >= promo.per_user_limit) throw new AppError(400, 'PROMO_USED', 'Code promo déjà utilisé');
  if (promo.usage_limit) {
    const total = await db.one('SELECT count(*)::int AS n FROM promo_redemptions WHERE promo_id=$1', [promo.id]);
    if (total.n >= promo.usage_limit) throw new AppError(400, 'PROMO_EXHAUSTED', 'Code promo épuisé');
  }
  return promo;
}

/** Price a trip. Used by the quote endpoint, SMS bot, call center and createTrip. */
async function quote({ service, pickup, dropoff, promoCode, userId, reservation = false }) {
  if (!inServiceArea(pickup) || !inServiceArea(dropoff)) throw new AppError(400, 'OUTSIDE_AREA', 'Adresse hors zone desservie');
  const zone = await zoneFor(pickup);
  const rule = await pricingRule(service, zone?.id);
  const route = await maps.route(pickup, dropoff, { vehicle: MOTO_SERVICES.includes(service) ? 'moto' : 'car' });
  const surge = reservation ? 1 : await currentSurge(service, zone?.id); // no surge on reservations
  const promo = userId ? await loadPromo(promoCode, userId, service) : null;
  const fare = pricing.computeFare(rule, route, { surge, promo });
  return { service, zone, rule, route, surge, promo, fare, etaPickupMin: null };
}

/** Quotes for every ride product at once (customer "choose a ride" sheet) */
async function quoteAll({ pickup, dropoff, userId, promoCode, services = ['moto_taxi', 'ride_car', 'ride_comfort', 'tricycle'] }) {
  const out = [];
  for (const service of services) {
    try {
      const q = await quote({ service, pickup, dropoff, userId, promoCode });
      out.push({ service, total: q.fare.total, subtotal: q.fare.subtotal, discount: q.fare.discount, surge: q.surge, distanceM: q.route.distanceM, durationS: q.route.durationS, polyline: q.route.polyline || null });
    } catch (err) {
      if (err.code === 'OUTSIDE_AREA') throw err;
    }
  }
  return out;
}

/**
 * Reservations: from the start of tomorrow (Conakry is UTC+0 all year) up to 7 days ahead.
 * Reserved rides are priced at booking time without surge and dispatched 15 min before pickup.
 */
async function reservationSettings() {
  const row = await db.one(`SELECT value FROM app_settings WHERE key = 'reservations'`).catch(() => null);
  return { ...RESERVATION_DEFAULTS, ...(row?.value || {}) };
}

async function createTrip(input) {
  const {
    customerId, service, pickup, dropoff, paymentMethod = 'cash', msisdn = null, channel = 'app', agentId = null,
    notes = null, scheduledFor = null, promoCode = null, packageDetails = null, stops = [], sharedWith = [],
  } = input;

  if (scheduledFor) {
    if (['food', 'shopping'].includes(service)) throw new AppError(400, 'NOT_RESERVABLE', 'Reservations are for rides & packages');
    const settings = await reservationSettings();
    assertReservationWindow(scheduledFor, settings);
    const upcoming = await db.one(
      `SELECT count(*)::int AS n FROM trips WHERE customer_id=$1 AND status='requested' AND scheduled_for > now()`, [customerId]);
    if (upcoming.n >= settings.max_upcoming_per_customer) throw new AppError(409, 'TOO_MANY_RESERVATIONS', `Maximum ${settings.max_upcoming_per_customer} réservations à venir`);
  } else {
    // Future reservations don't block booking a ride now
    const active = await db.one(
      `SELECT id FROM trips WHERE customer_id=$1 AND status = ANY($2) AND service NOT IN ('food','shopping')
          AND (scheduled_for IS NULL OR scheduled_for <= now() + interval '20 minutes') LIMIT 1`,
      [customerId, tripState.ACTIVE],
    );
    if (active && !['package'].includes(service)) throw new AppError(409, 'ACTIVE_TRIP', t('fr', 'error.active_trip'));
  }

  const q = await quote({ service, pickup, dropoff, promoCode, userId: customerId, reservation: Boolean(scheduledFor) });

  const trip = await db.tx(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO trips (service, channel, customer_id, booked_by_agent, zone_id,
          pickup_address, pickup_landmark, pickup_lat, pickup_lng,
          dropoff_address, dropoff_landmark, dropoff_lat, dropoff_lng, stops,
          route_polyline, distance_m, duration_s, estimated_fare, discount, surge_multiplier, commission_pct,
          promo_code_id, payment_method, payment_msisdn, scheduled_for, notes, is_shared)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27)
       RETURNING *`,
      [service, channel, customerId, agentId, q.zone?.id || null,
        pickup.address, pickup.landmark || null, pickup.lat, pickup.lng,
        dropoff.address, dropoff.landmark || null, dropoff.lat, dropoff.lng, JSON.stringify(stops),
        q.route.polyline || null, q.route.distanceM, q.route.durationS, q.fare.total, q.fare.discount, q.surge, q.rule.commission_pct,
        q.promo?.id || null, paymentMethod, msisdn, scheduledFor, notes, sharedWith.length > 0],
    );
    const trip = rows[0];
    await client.query(`INSERT INTO trip_events (trip_id, status, actor_id, meta) VALUES ($1,'requested',$2,$3)`,
      [trip.id, agentId || customerId, JSON.stringify({ channel, msisdn: msisdn ? 'provided' : null })]);
    if (q.promo) {
      await client.query('INSERT INTO promo_redemptions (promo_id, user_id, trip_id, amount) VALUES ($1,$2,$3,$4)',
        [q.promo.id, customerId, trip.id, q.fare.discount]);
    }
    if (service === 'package' && packageDetails) {
      const p = packageDetails;
      const { rows: pk } = await client.query(
        `INSERT INTO package_details (trip_id, sender_name, sender_phone, recipient_name, recipient_phone, size, weight_kg,
            description, is_fragile, declared_value, cash_on_delivery)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING delivery_otp`,
        [trip.id, p.senderName, p.senderPhone, p.recipientName, p.recipientPhone, p.size, p.weightKg || null,
          p.description || null, Boolean(p.isFragile), p.declaredValue || null, p.cashOnDelivery || 0],
      );
      trip.delivery_otp = pk[0].delivery_otp;
    }
    for (const uid of sharedWith) {
      await client.query('INSERT INTO trip_riders (trip_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [trip.id, uid]);
    }
    return trip;
  });

  // Package recipient gets the delivery code by SMS (works on any phone)
  if (service === 'package' && packageDetails) {
    await sendSms(packageDetails.recipientPhone, t('fr', 'sms.package_recipient', { sender: packageDetails.senderName, otp: trip.delivery_otp, code: trip.code }), { tripId: trip.id });
  }
  for (const uid of sharedWith) {
    const me = await db.one('SELECT full_name FROM users WHERE id=$1', [customerId]);
    await notify(uid, 'ride_invite', { name: me.full_name, to: dropoff.address }, { data: { tripId: trip.id, screen: 'ride_invite' } });
  }
  if (!scheduledFor) await dispatch.startDispatch(trip.id);
  else {
    const when = new Date(scheduledFor);
    const vars = { code: trip.code, date: when.toISOString().slice(0, 10), time: when.toISOString().slice(11, 16), pin: trip.safety_pin };
    if (channel === 'sms' || channel === 'call_center') {
      const c = await db.one('SELECT phone, language FROM users WHERE id=$1', [customerId]);
      await sendSms(c.phone, t(c.language, 'sms.reserved', vars), { tripId: trip.id, intent: 'reservation' });
    } else {
      await notify(customerId, 'trip.scheduled', vars, { data: { tripId: trip.id, screen: 'reservations' } });
    }
  }
  return { ...(await db.one('SELECT * FROM trips WHERE id=$1', [trip.id])), delivery_otp: trip.delivery_otp };
}

/**
 * Generic, role-checked state change. Side effects (notifications, settlement) here so
 * every entry point (app, admin, SMS, call center) behaves identically.
 */
async function transition(tripId, to, user, extra = {}) {
  const actor = extra.actor || tripState.actorFromRole(user?.role);
  const trip = await db.tx(async (client) => {
    const { rows } = await client.query('SELECT * FROM trips WHERE id=$1 FOR UPDATE', [tripId]);
    const trip = rows[0];
    if (!trip) throw new AppError(404, 'NOT_FOUND', 'trip not found');
    if (actor === 'driver' && trip.driver_id !== user.id) throw new AppError(403, 'NOT_YOUR_TRIP', 'Forbidden');
    if (actor === 'customer' && trip.customer_id !== user.id) throw new AppError(403, 'NOT_YOUR_TRIP', 'Forbidden');
    tripState.assertTransition(trip.status, to, actor);

    // Rides start only once the driver has typed the customer's 4-digit safety PIN
    if (to === 'in_progress' && !['package', 'food', 'shopping'].includes(trip.service) && String(extra.pin || '') !== trip.safety_pin) {
      throw new AppError(400, 'BAD_PIN', 'Code de sécurité incorrect');
    }
    if (to === 'completed' && trip.service === 'package') {
      const pk = await client.query('SELECT delivery_otp FROM package_details WHERE trip_id=$1', [tripId]);
      if (pk.rows[0] && extra.deliveryOtp !== pk.rows[0].delivery_otp) throw new AppError(400, 'BAD_DELIVERY_CODE', 'Code de livraison incorrect');
      if (extra.proofPhotoUrl) await client.query('UPDATE package_details SET proof_photo_url=$2, delivered_to=$3 WHERE trip_id=$1', [tripId, extra.proofPhotoUrl, extra.deliveredTo || null]);
    }

    const sets = ['status=$2'];
    const params = [tripId, to];
    const tsCol = tripState.TIMESTAMP_FOR[to];
    if (tsCol) sets.push(`${tsCol}=now()`);
    if (to.startsWith('cancelled')) { params.push(extra.reason || null); sets.push(`cancel_reason=$${params.length}`); }
    if (to === 'completed') {
      const final = await finalFare(client, trip);
      params.push(final); sets.push(`final_fare=$${params.length}`);
      if (extra.tip) { params.push(roundGnf(extra.tip)); sets.push(`tip=$${params.length}`); }
    }
    const upd = await client.query(`UPDATE trips SET ${sets.join(', ')} WHERE id=$1 RETURNING *`, params);
    await client.query('INSERT INTO trip_events (trip_id, status, actor_id, meta) VALUES ($1,$2,$3,$4)',
      [tripId, to, user?.id || null, JSON.stringify({ reason: extra.reason || undefined })]);

    const updated = upd.rows[0];
    if (to === 'completed') {
      await client.query('UPDATE drivers SET total_trips = total_trips + 1 WHERE user_id=$1', [updated.driver_id]);
      if (updated.payment_method === 'cash') {
        await client.query(
          `INSERT INTO payments (trip_id, payer_id, method, amount, status, idempotency_key, completed_at)
           VALUES ($1,$2,'cash',$3,'succeeded',$4, now()) ON CONFLICT (idempotency_key) DO NOTHING`,
          [tripId, updated.customer_id, Number(updated.final_fare) + Number(updated.tip), `cash:${tripId}`]);
        await client.query(`UPDATE trips SET payment_status='succeeded' WHERE id=$1`, [tripId]);
        updated.payment_status = 'succeeded';
        await ledger.settleTrip(client, updated);
      } else if (updated.payment_status === 'succeeded') {
        // Prepaid (e.g. food order delivery leg or wallet pre-payment): settle now
        await ledger.settleTrip(client, updated);
      }
    }
    if (to === 'cancelled_by_customer' && tripState.cancellationFeeApplies({ status: trip.status, acceptedAt: trip.accepted_at, arrivedAt: trip.arrived_at })) {
      const rule = await client.query('SELECT cancellation_fee FROM pricing_rules WHERE service=$1 ORDER BY zone_id NULLS LAST LIMIT 1', [trip.service]);
      const fee = Number(rule.rows[0]?.cancellation_fee || 0);
      if (fee > 0) {
        await client.query('UPDATE trips SET final_fare=$2 WHERE id=$1', [tripId, fee]);
        updated.cancellation_fee = fee;
      }
    }
    return updated;
  });

  if (['cancelled_by_customer', 'cancelled_by_admin', 'completed'].includes(to)) await dispatch.cancelDispatch(tripId);
  await afterTransition(trip, to, user, extra);
  return trip;
}

/**
 * Final fare: re-price with the distance actually driven (GPS breadcrumbs), capped at
 * +25% of the estimate so customers are protected from detours, never below the estimate's minimum.
 */
async function finalFare(client, trip) {
  if (['food', 'shopping'].includes(trip.service)) return Number(trip.estimated_fare); // delivery fee fixed at checkout
  const { rows } = await client.query('SELECT lat, lng, recorded_at FROM trip_locations WHERE trip_id=$1 ORDER BY recorded_at', [trip.id]);
  if (rows.length < 5) return Number(trip.estimated_fare);
  let meters = 0;
  for (let i = 1; i < rows.length; i++) meters += haversineMeters(rows[i - 1], rows[i]);
  const seconds = (new Date(rows[rows.length - 1].recorded_at) - new Date(trip.started_at || rows[0].recorded_at)) / 1000;
  const r = await client.query('SELECT * FROM pricing_rules WHERE service=$1 AND (zone_id=$2 OR zone_id IS NULL) ORDER BY zone_id NULLS LAST LIMIT 1', [trip.service, trip.zone_id]);
  const fare = pricing.computeFare(r.rows[0], { distanceM: Math.round(meters), durationS: Math.max(0, Math.round(seconds)) }, { surge: Number(trip.surge_multiplier) });
  const actual = Math.max(0, fare.total - Number(trip.discount));
  const cap = roundGnf(Number(trip.estimated_fare) * 1.25);
  return Math.min(Math.max(actual, roundGnf(Number(trip.estimated_fare) * 0.85)), cap);
}

async function afterTransition(trip, to, user, extra = {}) {
  realtime.emitToTrip(trip.id, 'trip:updated', { id: trip.id, status: to, finalFare: trip.final_fare });
  if (['food', 'shopping'].includes(trip.service)) await require('./orders').onDeliveryTripChange(trip, to);
  const customer = await db.one('SELECT phone, language FROM users WHERE id=$1', [trip.customer_id]);
  const viaSms = trip.channel === 'sms' || trip.channel === 'call_center';
  const driver = trip.driver_id ? await db.one('SELECT full_name FROM users WHERE id=$1', [trip.driver_id]) : null;
  const vars = { code: trip.code, pin: trip.safety_pin, driver: driver?.full_name, fare: formatGnf(Number(trip.final_fare || trip.estimated_fare)) };

  if (to === 'arrived') {
    if (viaSms) await sendSms(customer.phone, t(customer.language, 'sms.driver_arrived', vars), { tripId: trip.id });
    else await notify(trip.customer_id, 'trip.arrived', vars, { data: { tripId: trip.id } });
  }
  if (to === 'completed') {
    if (viaSms) await sendSms(customer.phone, t(customer.language, 'sms.completed', vars), { tripId: trip.id });
    else await notify(trip.customer_id, 'trip.completed', vars, { data: { tripId: trip.id, screen: 'rate' } });
  }
  if (to === 'cancelled_by_driver') {
    await db.query(
      `UPDATE drivers SET cancellation_rate = (SELECT round(100.0 * count(*) FILTER (WHERE status='cancelled_by_driver') / nullif(count(*),0), 2)
         FROM trip_events WHERE actor_id=$1 AND status IN ('cancelled_by_driver','completed')) WHERE user_id=$1`, [user.id]);
    // Driver bailed before pickup: put the trip back into dispatch. A no-show stays cancelled.
    if (extra.reason !== 'customer_no_show') await dispatch.startDispatch(trip.id);
    else if (!viaSms) await notify(trip.customer_id, 'trip.cancelled', vars, { data: { tripId: trip.id } });
  }
  if (to === 'cancelled_by_customer' || to === 'cancelled_by_admin') {
    if (trip.driver_id) realtime.emitToUser(trip.driver_id, 'trip:cancelled', { tripId: trip.id });
    if (viaSms && user?.role !== 'customer') await sendSms(customer.phone, t(customer.language, 'sms.cancelled', vars), { tripId: trip.id });
  }
}

/** After completion, collect a mobile-money / wallet payment for the final fare. */
async function collectPayment(trip, { msisdn = trip.payment_msisdn, lang } = {}) {
  if (trip.payment_method === 'cash' || trip.payment_status === 'succeeded') return { action: { type: 'none' } };
  const amount = Number(trip.final_fare) + Number(trip.tip || 0);
  return payments.createPayment({
    tripId: trip.id, payerId: trip.customer_id, method: trip.payment_method, amount, msisdn, lang,
    idempotencyKey: `trip:${trip.id}:${trip.payment_method}:${amount}`,
  });
}

/** Trip view tailored to the requester (customer sees PIN; driver sees package OTP only after arrival...) */
async function getTripForUser(tripId, user, perms) {
  const trip = await db.one(
    `SELECT t.*, cu.full_name AS customer_name, cu.phone AS customer_phone, cu.rating_avg AS customer_rating,
            du.full_name AS driver_name, du.phone AS driver_phone, du.rating_avg AS driver_rating, du.avatar_url AS driver_avatar,
            v.make, v.model, v.color, v.plate_number, v.kind AS vehicle_kind, d.current_lat AS driver_lat, d.current_lng AS driver_lng,
            row_to_json(pk) AS package
       FROM trips t
       JOIN users cu ON cu.id = t.customer_id
       LEFT JOIN users du ON du.id = t.driver_id
       LEFT JOIN drivers d ON d.user_id = t.driver_id
       LEFT JOIN vehicles v ON v.id = t.vehicle_id
       LEFT JOIN package_details pk ON pk.trip_id = t.id
      WHERE t.id = $1`,
    [tripId],
  );
  if (!trip) throw new AppError(404, 'NOT_FOUND', 'trip not found');
  const isCustomer = trip.customer_id === user.id;
  const isDriver = trip.driver_id === user.id;
  const isRider = !isCustomer && !isDriver && (await db.one('SELECT 1 FROM trip_riders WHERE trip_id=$1 AND user_id=$2', [tripId, user.id]));
  if (!isCustomer && !isDriver && !isRider && !perms?.has('trips.read')) throw new AppError(403, 'FORBIDDEN', 'Forbidden');
  if (isDriver) {
    delete trip.safety_pin;
    if (trip.package) delete trip.package.delivery_otp;
  }
  if (!isCustomer && !isDriver && !perms?.has('trips.read')) { delete trip.safety_pin; delete trip.customer_phone; }
  return trip;
}

module.exports = { reservationSettings, reservationWindow, assertReservationWindow, quote, quoteAll, createTrip, transition, collectPayment, getTripForUser, zoneFor, pricingRule, MOTO_SERVICES };
