'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { computeFare, surgeFromDemand, computeDiscount, deliveryFee } = require('../src/services/pricing');
const tripState = require('../src/services/tripState');
const { parseSms } = require('../src/services/sms/parser');
const { normalizeGuineaPhone, guessMobileMoneyProvider, maskPhone } = require('../src/lib/phone');
const { roundGnf, formatGnf } = require('../src/lib/money');
const { haversineMeters, estimateRoute, inServiceArea, decodePolyline } = require('../src/lib/geo');
const { matchLandmark, describePoint, nearestLandmark } = require('../src/lib/landmarks');
const { effectivePermissions, ROLE_PERMISSIONS, PERMISSIONS } = require('../src/rbac/permissions');
const { t } = require('../src/i18n');

const carRule = { base_fare: 5000, per_km: 2500, per_minute: 200, minimum_fare: 10000, booking_fee: 1000, commission_pct: 15, max_surge: 2 };

test('pricing: metered fare is rounded to 500 GNF and split driver/commission', () => {
  const f = computeFare(carRule, { distanceM: 8000, durationS: 1200 });
  // 5000 + 8*2500 + 20*200 = 29000 + 1000 booking = 30000
  assert.equal(f.subtotal, 30000);
  assert.equal(f.total, 30000);
  assert.equal(f.commission, 4500);
  assert.equal(f.driverEarning, 25500);
  assert.equal(f.total % 500, 0);
});

test('pricing: minimum fare applies to very short trips', () => {
  const f = computeFare(carRule, { distanceM: 300, durationS: 60 });
  assert.equal(f.breakdown.minimumApplied, true);
  assert.equal(f.subtotal, 11000); // 10000 minimum + 1000 booking fee
});

test('pricing: surge is clamped to max_surge and promo capped', () => {
  const f = computeFare(carRule, { distanceM: 10000, durationS: 1800 }, { surge: 5, promo: { discount_pct: 50, max_discount: 5000 } });
  assert.equal(f.breakdown.surgeMultiplier, 2);
  assert.equal(f.discount, 5000);
  assert.equal(f.total, f.subtotal - 5000);
});

test('pricing: invalid surge falls back to 1; flat promo never exceeds subtotal', () => {
  assert.equal(computeFare(carRule, { distanceM: 1000, durationS: 0 }, { surge: 'abc' }).breakdown.surgeMultiplier, 1);
  assert.equal(computeDiscount(8000, { discount_flat: 20000 }), 8000);
});

test('pricing: surge from demand is gentle', () => {
  assert.equal(surgeFromDemand({ openRequests: 3, availableDrivers: 10 }), 1);
  assert.equal(surgeFromDemand({ openRequests: 15, availableDrivers: 10 }), 1.2);
  assert.equal(surgeFromDemand({ openRequests: 50, availableDrivers: 10 }), 1.6);
  assert.equal(surgeFromDemand({ openRequests: 2, availableDrivers: 0 }), 1.5);
});

test('pricing: small basket fee for food orders', () => {
  const rule = { base_fare: 5000, per_km: 1500, per_minute: 0, minimum_fare: 8000, booking_fee: 0, commission_pct: 15 };
  assert.deepEqual(deliveryFee(rule, 2000, 20000), { deliveryFee: 8000, serviceFee: 2000 });
  assert.deepEqual(deliveryFee(rule, 2000, 50000), { deliveryFee: 8000, serviceFee: 0 });
});

test('trip state machine: allowed and forbidden transitions', () => {
  assert.ok(tripState.canTransition('searching', 'accepted', 'driver'));
  assert.ok(!tripState.canTransition('searching', 'accepted', 'customer'));
  assert.ok(tripState.canTransition('arrived', 'in_progress', 'driver'));
  assert.ok(!tripState.canTransition('in_progress', 'cancelled_by_customer', 'customer'));
  assert.ok(tripState.canTransition('in_progress', 'completed', 'admin'));
  assert.ok(!tripState.canTransition('completed', 'in_progress', 'admin'));
  assert.throws(() => tripState.assertTransition('completed', 'cancelled_by_customer', 'customer'), { code: 'INVALID_TRANSITION' });
  assert.equal(tripState.actorFromRole('call_center_agent'), 'agent');
});

test('trip state machine: cancellation fee after waiting grace', () => {
  const now = new Date('2026-01-01T10:10:00Z');
  assert.equal(tripState.cancellationFeeApplies({ status: 'arrived', arrivedAt: '2026-01-01T10:09:00Z', now }), false);
  assert.equal(tripState.cancellationFeeApplies({ status: 'arrived', arrivedAt: '2026-01-01T10:05:00Z', now }), true);
  assert.equal(tripState.cancellationFeeApplies({ status: 'searching', now }), false);
});

test('sms parser: French ride booking', () => {
  assert.deepEqual(parseSms('Taxi Bambeto à Kaloum'), { intent: 'book', service: 'ride_car', pickupText: 'BAMBETO', dropoffText: 'KALOUM', recipientPhone: null, lang: 'fr' });
  const moto = parseSms('moto rond-point bambeto a marché madina');
  assert.equal(moto.service, 'moto_taxi');
  assert.equal(moto.pickupText, 'ROND POINT BAMBETO');
  assert.equal(moto.dropoffText, 'MARCHE MADINA');
});

test('sms parser: English, package, confirm, status, cancel, language, errors', () => {
  const en = parseSms('TAXI Kipe TO Airport');
  assert.equal(en.lang, 'en');
  assert.equal(en.dropoffText, 'AIRPORT');
  const pkg = parseSms('COLIS Madina A Kipe 622 12 34 56');
  assert.equal(pkg.service, 'package');
  assert.equal(pkg.recipientPhone, '+224622123456');
  assert.equal(pkg.dropoffText, 'KIPE');
  assert.equal(parseSms('COLIS Madina A Kipe').error, 'missing_recipient');
  assert.equal(parseSms('oui').intent, 'confirm');
  assert.equal(parseSms('NO').intent, 'reject');
  assert.deepEqual(parseSms('statut CG-ZEMT5O'), { intent: 'status', code: 'CG-ZEMT5O', lang: 'fr' });
  assert.equal(parseSms('ANNULER').intent, 'cancel');
  assert.equal(parseSms('lang en').language, 'en');
  assert.equal(parseSms('TAXI Kipe').error, 'missing_destination');
  assert.equal(parseSms('bonjour').intent, 'unknown');
});

test('phone: Guinean number normalisation & provider hint', () => {
  assert.equal(normalizeGuineaPhone('622 12 34 56'), '+224622123456');
  assert.equal(normalizeGuineaPhone('+224 664-12-34-56'), '+224664123456');
  assert.equal(normalizeGuineaPhone('00224622123456'), '+224622123456');
  assert.equal(normalizeGuineaPhone('0622123456'), '+224622123456');
  assert.equal(normalizeGuineaPhone('12345'), null);
  assert.equal(guessMobileMoneyProvider('+224622123456'), 'orange_money');
  assert.equal(guessMobileMoneyProvider('+224664123456'), 'mtn_momo');
  assert.equal(maskPhone('+224622123456'), '+224622••••56');
});

test('money: rounding and formatting', () => {
  assert.equal(roundGnf(12249), 12000);
  assert.equal(roundGnf(12250), 12500);
  assert.equal(formatGnf(1250000), '1 250 000 GNF');
  assert.equal(formatGnf(1250000, 'en'), '1,250,000 GNF');
});

test('geo: distances, estimates, service area, polyline', () => {
  const kaloum = { lat: 9.5092, lng: -13.7122 }, ratoma = { lat: 9.59, lng: -13.64 };
  const d = haversineMeters(kaloum, ratoma);
  assert.ok(d > 11500 && d < 12500, `got ${d}`);
  const r = estimateRoute(kaloum, ratoma, { vehicle: 'moto' });
  assert.ok(r.distanceM > d && r.durationS > 0 && r.estimated);
  assert.ok(inServiceArea(kaloum));
  assert.ok(!inServiceArea({ lat: 14.69, lng: -17.44 })); // Dakar
  assert.deepEqual(decodePolyline('_p~iF~ps|U_ulLnnqC'), [{ lat: 38.5, lng: -120.2 }, { lat: 40.7, lng: -120.95 }]);
});

test('landmarks: fuzzy match of Conakry places', () => {
  assert.equal(matchLandmark('rond point Bambeto').key, 'BAMBETO');
  assert.equal(matchLandmark('aéroport').key, 'AEROPORT');
  assert.equal(matchLandmark('Gbessia').key, 'AEROPORT');
  assert.equal(matchLandmark('chu donka').key, 'DONKA');
  assert.equal(matchLandmark('zzzz'), null);
});

test('rbac: role defaults, overrides and DB-edited role permissions', () => {
  const admin = effectivePermissions('admin');
  assert.ok(admin.has('drivers.verify'));
  assert.ok(!admin.has('roles.manage'));
  assert.ok(effectivePermissions('super_admin').has('roles.manage'));
  assert.equal(effectivePermissions('customer').size, 0);
  const withOverride = effectivePermissions('support_agent', [{ permission_code: 'payments.refund', granted: true }, { permission_code: 'sos.handle', granted: false }]);
  assert.ok(withOverride.has('payments.refund'));
  assert.ok(!withOverride.has('sos.handle'));
  assert.deepEqual([...effectivePermissions('finance', [], ['payments.read'])], ['payments.read']);
  for (const perms of Object.values(ROLE_PERMISSIONS)) for (const p of perms) assert.ok(PERMISSIONS[p], `unknown permission ${p}`);
});

test('i18n: interpolation, fallback, SMS length', () => {
  assert.equal(t('en', 'sms.cancelled', { code: 'CG-ABC123' }), 'Trip CG-ABC123 cancelled.');
  assert.equal(t('fr', 'sms.cancelled', { code: 'CG-ABC123' }), 'Course CG-ABC123 annulee.');
  assert.equal(t('xx', 'sms.rejected'), t('fr', 'sms.rejected'));
  const booked = t('fr', 'sms.booked', { code: 'CG-ABC123', pin: '1234' });
  assert.ok(booked.length <= 160, `SMS too long: ${booked.length}`);
  assert.ok(/^[\x20-\x7E]*$/.test(booked), 'SMS template should be GSM-7/ASCII');
});

const { reservationWindow, assertReservationWindow, smsScheduleToDate } = require('../src/lib/reservations');

test('reservations: window is tomorrow 00:00 .. now + 7 days', () => {
  const now = new Date('2026-12-05T21:30:00Z');
  const { min, max } = reservationWindow(undefined, now);
  assert.equal(min.toISOString(), '2026-12-06T00:00:00.000Z');
  assert.equal(max.toISOString(), '2026-12-12T21:30:00.000Z');
  assert.throws(() => assertReservationWindow('2026-12-05T23:00:00Z', undefined, now), { code: 'RESERVATION_WINDOW' }); // later today
  assert.throws(() => assertReservationWindow('2026-12-13T08:00:00Z', undefined, now), { code: 'RESERVATION_WINDOW' }); // > 7 days
  assert.equal(assertReservationWindow('2026-12-06T07:30:00Z', undefined, now).toISOString(), '2026-12-06T07:30:00.000Z');
  assert.ok(assertReservationWindow('2026-12-12T21:00:00Z', undefined, now));
});

test('sms parser: reservation suffix', () => {
  const now = new Date('2026-12-05T21:30:00Z');
  const p = parseSms('TAXI Kipe A Kaloum demain 8h30');
  assert.equal(p.dropoffText, 'KALOUM');
  assert.deepEqual(p.schedule, { day: 'tomorrow', hour: 8, minute: 30 });
  assert.equal(smsScheduleToDate(p.schedule, now).toISOString(), '2026-12-06T08:30:00.000Z');
  const en = parseSms('MOTO Madina TO Airport tomorrow 07:15');
  assert.equal(en.lang, 'en');
  assert.deepEqual(en.schedule, { day: 'tomorrow', hour: 7, minute: 15 });
  const d = parseSms('CONFORT Taouyah A Aeroport le 10/12 6h');
  assert.equal(d.dropoffText, 'AEROPORT');
  assert.equal(smsScheduleToDate(d.schedule, now).toISOString(), '2026-12-10T06:00:00.000Z');
  assert.deepEqual(parseSms('TAXI Kipe A Kaloum apres demain 9h').schedule, { day: 'after_tomorrow', hour: 9, minute: 0 });
  assert.equal(parseSms('TAXI Kipe A Kaloum demain 25h').error, 'bad_time');
  assert.equal(parseSms('TAXI Kipe A Kaloum').schedule, undefined);
});

test('landmarks: a map pin is described by its nearest landmark', () => {
  // On the Marché Madina centroid → the landmark itself
  assert.deepEqual(describePoint({ lat: 9.5450, lng: -13.6660 }, 'fr'), { address: 'Marché Madina', landmark: 'Marché Madina', distanceM: 0 });
  // ~1 km north-east of Kipé → "near" wording, in the customer's language
  const far = describePoint({ lat: 9.6040, lng: -13.6480 }, 'en');
  assert.ok(far.address.startsWith('Near '), far.address);
  assert.ok(far.distanceM > 350);
  assert.equal(describePoint({ lat: 9.6040, lng: -13.6480 }, 'fr').address, `Près de ${far.landmark}`);
  assert.equal(nearestLandmark({ lat: 9.5769, lng: -13.6120 }).landmark.key, 'AEROPORT');
});
