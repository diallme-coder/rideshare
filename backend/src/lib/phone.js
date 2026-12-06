'use strict';

/**
 * Guinean phone number helpers.
 * Mobile numbers are 9 digits starting with 6 (e.g. 622 12 34 56); country code +224.
 * Prefixes (indicative): Orange 610-612/620-629, MTN 660-669, Cellcom 650-657.
 * Numbers are portable, so the prefix only suggests a default mobile-money provider.
 */

function normalizeGuineaPhone(input) {
  if (input === undefined || input === null) return null;
  let digits = String(input).replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('224')) digits = digits.slice(3);
  if (digits.length === 10 && digits.startsWith('0')) digits = digits.slice(1);
  if (!/^6\d{8}$/.test(digits)) return null;
  return `+224${digits}`;
}

function isValidE164(phone) {
  return typeof phone === 'string' && /^\+[1-9]\d{7,14}$/.test(phone);
}

/** Best-effort default wallet suggestion for the payment sheet. */
function guessMobileMoneyProvider(e164) {
  const n = normalizeGuineaPhone(e164);
  if (!n) return null;
  const prefix = Number(n.slice(4, 6));
  if (prefix === 61 || prefix === 62) return 'orange_money';
  if (prefix === 66) return 'mtn_momo';
  return null;
}

function maskPhone(e164) {
  if (!e164) return '';
  return e164.slice(0, -6) + '••••' + e164.slice(-2);
}

module.exports = { normalizeGuineaPhone, isValidE164, guessMobileMoneyProvider, maskPhone };
