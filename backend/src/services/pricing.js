'use strict';

const { roundGnf, percentOf } = require('../lib/money');

/**
 * Pure fare calculation. All amounts in GNF.
 *
 * rule: { base_fare, per_km, per_minute, minimum_fare, booking_fee, commission_pct, max_surge }
 * trip: { distanceM, durationS }
 * opts: { surge, promo: { discount_pct, discount_flat, max_discount }, tip }
 */
function computeFare(rule, { distanceM, durationS }, opts = {}) {
  if (!rule) throw new Error('No pricing rule');
  if (distanceM < 0 || durationS < 0) throw new RangeError('distance/duration must be >= 0');

  const surge = clampSurge(opts.surge ?? 1, Number(rule.max_surge ?? 2));
  const km = distanceM / 1000;
  const minutes = durationS / 60;

  const metered = Number(rule.base_fare) + km * Number(rule.per_km) + minutes * Number(rule.per_minute);
  const surged = metered * surge;
  const beforeFees = Math.max(surged, Number(rule.minimum_fare));
  const subtotal = roundGnf(beforeFees + Number(rule.booking_fee || 0));

  const discount = computeDiscount(subtotal, opts.promo);
  const total = Math.max(0, roundGnf(subtotal - discount));
  const commission = percentOf(total, rule.commission_pct ?? 15);

  return {
    currency: 'GNF',
    breakdown: {
      base: Number(rule.base_fare),
      distance: Math.round(km * Number(rule.per_km)),
      time: Math.round(minutes * Number(rule.per_minute)),
      bookingFee: Number(rule.booking_fee || 0),
      surgeMultiplier: surge,
      minimumApplied: surged < Number(rule.minimum_fare),
    },
    subtotal,
    discount,
    total,
    commission,
    driverEarning: total - commission,
  };
}

function clampSurge(surge, max) {
  const s = Number(surge);
  if (!Number.isFinite(s) || s < 1) return 1;
  return Math.min(Math.round(s * 100) / 100, max);
}

function computeDiscount(subtotal, promo) {
  if (!promo) return 0;
  let d = 0;
  if (promo.discount_pct) d = percentOf(subtotal, promo.discount_pct);
  else if (promo.discount_flat) d = Number(promo.discount_flat);
  if (promo.max_discount) d = Math.min(d, Number(promo.max_discount));
  return Math.min(roundGnf(d), subtotal);
}

/**
 * Demand-based surge: ratio of open requests to available drivers in a zone.
 * Kept deliberately gentle — affordability matters more than yield in this market.
 */
function surgeFromDemand({ openRequests, availableDrivers }) {
  if (availableDrivers <= 0) return openRequests > 0 ? 1.5 : 1;
  const ratio = openRequests / availableDrivers;
  if (ratio < 1.2) return 1;
  if (ratio < 2) return 1.2;
  if (ratio < 3) return 1.4;
  return 1.6;
}

/** Delivery fee for food/shopping orders (fixed fee by distance band, plus small-basket fee). */
function deliveryFee(rule, distanceM, subtotal, { smallBasketThreshold = 30000, smallBasketFee = 2000 } = {}) {
  const fare = computeFare(rule, { distanceM, durationS: 0 });
  const small = subtotal < smallBasketThreshold ? smallBasketFee : 0;
  return { deliveryFee: fare.total, serviceFee: small };
}

module.exports = { computeFare, computeDiscount, clampSurge, surgeFromDemand, deliveryFee };
