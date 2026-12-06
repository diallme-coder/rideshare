'use strict';


/**
 * Ride reservations: bookable from the start of tomorrow up to 7 days ahead.
 * Guinea uses GMT (UTC+0) all year without DST, so calendar days are computed in UTC.
 */
const RESERVATION_DEFAULTS = { min_days_ahead: 1, max_days_ahead: 7, dispatch_lead_min: 15, reminder_lead_min: 60, max_upcoming_per_customer: 3 };

function reservationWindow(settings = RESERVATION_DEFAULTS, now = new Date()) {
  const startOfToday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return {
    min: new Date(startOfToday + settings.min_days_ahead * 86400000),
    max: new Date(now.getTime() + settings.max_days_ahead * 86400000),
  };
}

function assertReservationWindow(when, settings = RESERVATION_DEFAULTS, now = new Date()) {
  const { min, max } = reservationWindow(settings, now);
  const d = new Date(when);
  if (Number.isNaN(d.getTime()) || d < min || d > max) {
    const err = new Error(`Réservation possible du ${min.toISOString().slice(0, 10)} au ${max.toISOString().slice(0, 16).replace('T', ' ')} (heure de Conakry)`);
    Object.assign(err, { status: 400, code: 'RESERVATION_WINDOW', details: { min, max } });
    throw err;
  }
  return d;
}

/**
 * Turn the SMS form { day: 'tomorrow' | 'after_tomorrow' | {d, m}, hour, minute } into a Date (UTC = Conakry time).
 */
function smsScheduleToDate(sched, now = new Date()) {
  if (!sched) return null;
  const base = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  let day;
  if (sched.day === 'tomorrow') day = new Date(base + 86400000);
  else if (sched.day === 'after_tomorrow') day = new Date(base + 2 * 86400000);
  else {
    day = new Date(Date.UTC(now.getUTCFullYear(), sched.day.m - 1, sched.day.d));
    if (day.getTime() < base) day = new Date(Date.UTC(now.getUTCFullYear() + 1, sched.day.m - 1, sched.day.d));
  }
  return new Date(day.getTime() + (sched.hour * 60 + (sched.minute || 0)) * 60000);
}

module.exports = { RESERVATION_DEFAULTS, reservationWindow, assertReservationWindow, smsScheduleToDate };
