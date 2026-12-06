'use strict';

const { normalize } = require('../../lib/landmarks');
const { normalizeGuineaPhone } = require('../../lib/phone');

/**
 * SMS command grammar (case/accent insensitive, French or English):
 *
 *   TAXI <départ> A <destination>        → car ride        (EN: TAXI <from> TO <to>)
 *   CONFORT <départ> A <destination>     → comfort ride
 *   MOTO <départ> A <destination>        → moto-taxi
 *   COLIS <départ> A <destination> <tel> → package delivery to <tel>
 *   TAXI <départ> A <destination> DEMAIN 8H30   → reservation (also APRES DEMAIN, LE 12/12 9H15; max 7 days)
 *   OUI / YES                            → confirm the quote
 *   NON / NO                             → reject the quote
 *   STATUT [code] / STATUS [code]        → trip status
 *   ANNULER [code] / CANCEL [code]       → cancel trip
 *   LANGUE EN|FR / LANG EN|FR            → change language
 *   AIDE / HELP                          → help
 */
const SERVICE_WORDS = {
  TAXI: 'ride_car', VOITURE: 'ride_car', CAR: 'ride_car', RIDE: 'ride_car',
  CONFORT: 'ride_comfort', COMFORT: 'ride_comfort',
  MOTO: 'moto_taxi', TAXIMOTO: 'moto_taxi', OKADA: 'moto_taxi',
  TRICYCLE: 'tricycle',
  COLIS: 'package', PACKAGE: 'package', PARCEL: 'package', LIVRAISON: 'package',
};
const SEPARATORS = [' A ', ' TO ', ' VERS ', ' JUSQU A ', ' POUR '];
const EN_EXTRA = new Set(['TOMORROW']);
const EN_WORDS = new Set(['TO', 'YES', 'NO', 'STATUS', 'CANCEL', 'HELP', 'CAR', 'RIDE', 'PACKAGE', 'PARCEL', 'COMFORT']);

function detectLang(tokens) {
  return tokens.some((t) => EN_WORDS.has(t) || EN_EXTRA.has(t)) ? 'en' : 'fr';
}

function parseSms(raw) {
  const text = normalize(String(raw || '').replace(/->|→/g, ' A '));
  if (!text) return { intent: 'unknown', lang: 'fr' };
  const tokens = text.split(' ');
  const head = tokens[0];
  const lang = detectLang(tokens);

  if (['OUI', 'YES', 'OK', 'Y', 'O'].includes(text)) return { intent: 'confirm', lang };
  if (['NON', 'NO', 'N'].includes(text)) return { intent: 'reject', lang };
  if (['AIDE', 'HELP', 'MENU', '?'].includes(head)) return { intent: 'help', lang: head === 'HELP' ? 'en' : lang };

  if (['STATUT', 'STATUS', 'OU', 'WHERE'].includes(head)) {
    return { intent: 'status', code: extractCode(tokens.slice(1)), lang: head === 'STATUS' || head === 'WHERE' ? 'en' : 'fr' };
  }
  if (['ANNULER', 'CANCEL', 'STOP'].includes(head)) {
    return { intent: 'cancel', code: extractCode(tokens.slice(1)), lang: head === 'CANCEL' ? 'en' : lang };
  }
  if (['LANGUE', 'LANG', 'LANGUAGE'].includes(head)) {
    const target = tokens[1] === 'EN' || tokens[1] === 'ENGLISH' || tokens[1] === 'ANGLAIS' ? 'en' : 'fr';
    return { intent: 'language', language: target, lang: target };
  }

  const service = SERVICE_WORDS[head];
  if (service) {
    const rest = ' ' + tokens.slice(1).join(' ') + ' ';
    const sep = SEPARATORS.find((s) => rest.includes(s));
    if (!sep) return { intent: 'book', service, error: 'missing_destination', lang };
    const idx = rest.indexOf(sep);
    const pickupText = rest.slice(0, idx).trim();
    let dropoffText = rest.slice(idx + sep.length).trim();
    let recipientPhone = null;

    if (service === 'package') {
      // Trailing recipient number, possibly written with spaces: "622 12 34 56"
      const m = dropoffText.match(/((?:224 ?)?6(?: ?\d){8})\s*$/);
      if (m) {
        recipientPhone = normalizeGuineaPhone(m[1]);
        dropoffText = dropoffText.slice(0, m.index).trim();
      }
      if (!recipientPhone) return { intent: 'book', service, pickupText, dropoffText, error: 'missing_recipient', lang };
    }
    // Optional reservation suffix: "DEMAIN 8H30", "TOMORROW 08:30", "APRES DEMAIN 7H", "LE 12/12 9H15"
    let schedule = null;
    if (service !== 'package') {
      const sm = dropoffText.match(/\s*(?:(DEMAIN|TOMORROW)|(APRES DEMAIN)|LE (\d{1,2}) (\d{1,2}))\s+(\d{1,2})(?:\s*H\s*|\s+)?(\d{2})?\s*$/);
      if (sm) {
        const hour = Number(sm[5]), minute = Number(sm[6] || 0);
        if (hour > 23 || minute > 59) return { intent: 'book', service, pickupText, error: 'bad_time', lang };
        schedule = { day: sm[1] ? 'tomorrow' : sm[2] ? 'after_tomorrow' : { d: Number(sm[3]), m: Number(sm[4]) }, hour, minute };
        dropoffText = dropoffText.slice(0, sm.index).trim();
      }
    }
    if (!pickupText) return { intent: 'book', service, error: 'missing_pickup', lang };
    if (!dropoffText) return { intent: 'book', service, pickupText, error: 'missing_destination', lang };
    return { intent: 'book', service, pickupText, dropoffText, recipientPhone, ...(schedule ? { schedule } : {}), lang };
  }

  return { intent: 'unknown', lang };
}

function extractCode(tokens) {
  const joined = tokens.join('');
  const m = joined.match(/(CG)?([A-Z0-9]{6})$/);
  return m ? `CG-${m[2]}` : null;
}

module.exports = { parseSms };
