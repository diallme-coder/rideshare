'use strict';

/**
 * SMS booking bot — lets customers on basic phones (no data) book rides, moto-taxis and
 * package deliveries by texting the short code. Conversation state lives in sms_sessions.
 */
const db = require('../../db');
const logger = require('../../lib/logger');
const { formatGnf } = require('../../lib/money');
const { normalizeGuineaPhone } = require('../../lib/phone');
const { t } = require('../../i18n');
const { parseSms } = require('./parser');
const { sendSms } = require('./gateway');
const maps = require('../maps');
const tripState = require('../tripState');
const { smsScheduleToDate, assertReservationWindow } = require('../../lib/reservations');

const SESSION_TTL_MIN = 15;

async function findOrCreateCustomer(phone, lang) {
  const existing = await db.one('SELECT * FROM users WHERE phone=$1', [phone]);
  if (existing) return existing;
  return db.one(
    `INSERT INTO users (phone, full_name, role, language) VALUES ($1,$2,'customer',$3) RETURNING *`,
    [phone, `Client SMS ${phone.slice(-4)}`, lang],
  );
}

async function getSession(phone) {
  return db.one('SELECT * FROM sms_sessions WHERE phone=$1 AND expires_at > now()', [phone]);
}
async function saveSession(phone, stateName, data) {
  await db.query(
    `INSERT INTO sms_sessions (phone, state, data, expires_at) VALUES ($1,$2,$3, now() + ($4 || ' minutes')::interval)
     ON CONFLICT (phone) DO UPDATE SET state=EXCLUDED.state, data=EXCLUDED.data, expires_at=EXCLUDED.expires_at, updated_at=now()`,
    [phone, stateName, JSON.stringify(data), String(SESSION_TTL_MIN)],
  );
}
const clearSession = (phone) => db.query('DELETE FROM sms_sessions WHERE phone=$1', [phone]);

async function activeTrip(userId, code) {
  if (code) return db.one('SELECT * FROM trips WHERE customer_id=$1 AND code=$2', [userId, code]);
  return db.one(`SELECT * FROM trips WHERE customer_id=$1 AND status = ANY($2) ORDER BY requested_at DESC LIMIT 1`, [userId, tripState.ACTIVE]);
}

/** Entry point from the SMS webhook. Returns the reply text (also sent). */
async function handleInbound(rawPhone, body) {
  const phone = normalizeGuineaPhone(rawPhone) || rawPhone;
  const parsed = parseSms(body);
  await db.query(`INSERT INTO sms_messages (direction, phone, body, intent, parsed) VALUES ('inbound',$1,$2,$3,$4)`,
    [phone, String(body).slice(0, 640), parsed.intent, JSON.stringify(parsed)]);

  const user = await findOrCreateCustomer(phone, parsed.lang);
  let lang = user.language || parsed.lang;
  let reply;

  try {
    switch (parsed.intent) {
      case 'help':
        reply = t(lang, 'sms.help');
        break;

      case 'language':
        await db.query('UPDATE users SET language=$2 WHERE id=$1', [user.id, parsed.language]);
        lang = parsed.language;
        reply = t(lang, 'sms.language');
        break;

      case 'book': {
        if (parsed.error) { reply = t(lang, `sms.${parsed.error}`); break; }
        const pickup = await maps.geocode(parsed.pickupText);
        if (!pickup) { reply = t(lang, 'sms.place_not_found', { place: parsed.pickupText }); break; }
        const dropoff = await maps.geocode(parsed.dropoffText);
        if (!dropoff) { reply = t(lang, 'sms.place_not_found', { place: parsed.dropoffText }); break; }
        const { quote } = require('../trips');
        const scheduledFor = parsed.schedule ? assertReservationWindow(smsScheduleToDate(parsed.schedule)) : null;
        const q = await quote({ service: parsed.service, pickup, dropoff, userId: user.id, reservation: Boolean(scheduledFor) });
        await saveSession(phone, 'awaiting_confirm', {
          service: parsed.service, recipientPhone: parsed.recipientPhone, scheduledFor,
          pickup: { ...pickup, landmark: parsed.pickupText }, dropoff: { ...dropoff, landmark: parsed.dropoffText }, fare: q.fare.total,
        });
        const vars = {
          service: t(lang, `service.${parsed.service}`), from: pickup.address, to: dropoff.address,
          fare: formatGnf(q.fare.total, lang), min: Math.max(1, Math.round(q.route.durationS / 60)),
        };
        reply = scheduledFor
          ? t(lang, 'sms.quote_reserved', { ...vars, date: scheduledFor.toISOString().slice(0, 10), time: scheduledFor.toISOString().slice(11, 16) })
          : t(lang, 'sms.quote', vars);
        break;
      }

      case 'confirm': {
        const session = await getSession(phone);
        if (!session || session.state !== 'awaiting_confirm') { reply = t(lang, 'sms.help'); break; }
        const d = session.data;
        const { createTrip } = require('../trips');
        const trip = await createTrip({
          customerId: user.id, service: d.service, pickup: d.pickup, dropoff: d.dropoff, paymentMethod: 'cash', channel: 'sms',
          scheduledFor: d.scheduledFor || null,
          packageDetails: d.service === 'package' ? {
            senderName: user.full_name, senderPhone: phone, recipientName: d.recipientPhone, recipientPhone: d.recipientPhone, size: 'small',
          } : null,
        });
        await clearSession(phone);
        // Reservations are confirmed by createTrip itself (sms.reserved); no second SMS here
        if (d.scheduledFor) return null;
        reply = t(lang, 'sms.booked', { code: trip.code, pin: trip.safety_pin });
        break;
      }

      case 'reject':
        await clearSession(phone);
        reply = t(lang, 'sms.rejected');
        break;

      case 'status': {
        const trip = await activeTrip(user.id, parsed.code);
        reply = trip ? t(lang, 'sms.status', { code: trip.code, status: t(lang, `status.${trip.status}`) }) : t(lang, 'sms.no_active');
        break;
      }

      case 'cancel': {
        const trip = await activeTrip(user.id, parsed.code);
        if (!trip || !tripState.canTransition(trip.status, 'cancelled_by_customer', 'customer')) { reply = t(lang, 'sms.nothing_to_cancel'); break; }
        const { transition } = require('../trips');
        await transition(trip.id, 'cancelled_by_customer', user, { reason: 'sms_cancel' });
        reply = t(lang, 'sms.cancelled', { code: trip.code });
        break;
      }

      default:
        reply = t(lang, 'sms.unknown');
    }
  } catch (err) {
    logger.warn({ err: err.message, intent: parsed.intent }, 'sms bot error');
    reply = err.code === 'RESERVATION_WINDOW' ? t(lang, 'sms.reservation_window')
      : err.code === 'TOO_MANY_RESERVATIONS' ? t(lang, 'sms.too_many_reservations')
      : err.code === 'OUTSIDE_AREA' ? t(lang, 'sms.place_not_found', { place: parsed.dropoffText || '' })
      : err.code === 'ACTIVE_TRIP' ? t(lang, 'sms.status', { code: '-', status: t(lang, 'status.accepted') })
        : t(lang, 'sms.unknown');
  }

  await sendSms(phone, reply, { intent: parsed.intent });
  return reply;
}

module.exports = { handleInbound };
