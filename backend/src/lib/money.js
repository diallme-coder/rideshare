'use strict';

/** GNF has no minor unit and small coins are not in circulation: round to the nearest 500 GNF. */
const ROUNDING_STEP = 500;

function roundGnf(amount, step = ROUNDING_STEP) {
  if (!Number.isFinite(amount)) throw new TypeError('amount must be a finite number');
  return Math.round(amount / step) * step;
}

function ceilGnf(amount, step = ROUNDING_STEP) {
  return Math.ceil(amount / step) * step;
}

function formatGnf(amount, locale = 'fr') {
  const n = new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR', { maximumFractionDigits: 0 }).format(amount);
  return `${n.replace(/ | /g, ' ')} GNF`;
}

function percentOf(amount, pct) {
  return Math.round((amount * Number(pct)) / 100);
}

module.exports = { roundGnf, ceilGnf, formatGnf, percentOf, ROUNDING_STEP };
