'use strict';

/**
 * Lightweight in-process jobs. Each job takes a Redis/in-memory lock so that with
 * several API instances only one runs a given tick.
 */
const db = require('../db');
const cache = require('../lib/cache');
const logger = require('../lib/logger');
const payments = require('../services/payments');
const payouts = require('../services/payouts');
const dispatch = require('../services/dispatch');
const realtime = require('../services/realtime');

const jobs = [
  { name: 'reconcile-payments', everyS: 30, run: () => payments.reconcilePending() },
  { name: 'reconcile-payouts', everyS: 60, run: () => payouts.reconcilePayouts() },
  { name: 'sweep-dispatch', everyS: 20, run: () => dispatch.sweepStaleSearches() },
  {
    name: 'scheduled-trips', everyS: 60,
    run: async () => {
      // Release reservations to dispatch `dispatch_lead_min` minutes before pickup time
      const { reservationSettings } = require('../services/trips');
      const s = await reservationSettings();
      const due = await db.many(
        `SELECT id FROM trips WHERE status='requested' AND scheduled_for IS NOT NULL AND scheduled_for <= now() + ($1 || ' minutes')::interval LIMIT 20`,
        [String(s.dispatch_lead_min)]);
      for (const t of due) await dispatch.startDispatch(t.id);
    },
  },
  {
    name: 'reservation-reminders', everyS: 60,
    run: async () => {
      const { reservationSettings } = require('../services/trips');
      const { notify } = require('../services/notifications');
      const { sendSms } = require('../services/sms/gateway');
      const { t } = require('../i18n');
      const s = await reservationSettings();
      const due = await db.many(
        `UPDATE trips SET reminder_sent_at=now()
          WHERE status='requested' AND scheduled_for IS NOT NULL AND reminder_sent_at IS NULL
            AND scheduled_for <= now() + ($1 || ' minutes')::interval
          RETURNING id, code, customer_id, channel, scheduled_for, safety_pin`, [String(s.reminder_lead_min)]);
      for (const trip of due) {
        const vars = { code: trip.code, time: new Date(trip.scheduled_for).toISOString().slice(11, 16), pin: trip.safety_pin };
        if (trip.channel === 'sms' || trip.channel === 'call_center') {
          const c = await db.one('SELECT phone, language FROM users WHERE id=$1', [trip.customer_id]);
          await sendSms(c.phone, t(c.language, 'sms.reservation_reminder', vars), { tripId: trip.id, intent: 'reminder' });
        } else {
          await notify(trip.customer_id, 'trip.reminder', vars, { data: { tripId: trip.id, screen: 'reservations' } });
        }
      }
    },
  },
  {
    name: 'stale-drivers', everyS: 60,
    run: async () => {
      // Drivers whose app stopped reporting for 5 min are taken offline
      const stale = await db.many(`UPDATE drivers SET is_online=false WHERE is_online AND location_updated_at < now() - interval '5 minutes' RETURNING user_id, services`);
      for (const d of stale) for (const s of d.services) await cache.geoRemove(s, d.user_id);
    },
  },
  {
    name: 'dispute-sla', everyS: 300,
    run: async () => {
      const breached = await db.many(`UPDATE disputes SET status='escalated', priority='urgent'
        WHERE status IN ('open','investigating') AND sla_due_at < now() RETURNING id, code`);
      for (const d of breached) realtime.emitToStaff('dispute:sla_breached', d);
    },
  },
  {
    name: 'expire-documents', everyS: 3600,
    run: () => db.query(`UPDATE driver_documents SET status='expired' WHERE status='approved' AND expires_on < current_date`),
  },
  {
    name: 'cleanup', everyS: 3600,
    run: async () => {
      await db.query(`DELETE FROM otp_codes WHERE created_at < now() - interval '1 day'`);
      await db.query(`DELETE FROM sms_sessions WHERE expires_at < now()`);
      await db.query(`DELETE FROM refresh_tokens WHERE expires_at < now() - interval '7 days'`);
    },
  },
];

function startScheduler() {
  const timers = jobs.map((job) => setInterval(async () => {
    if (!(await cache.acquireLock(`job:${job.name}`, Math.max(5, job.everyS - 2)))) return;
    try {
      await job.run();
    } catch (err) {
      logger.error({ err: err.message, job: job.name }, 'job failed');
    }
  }, job.everyS * 1000));
  return () => timers.forEach(clearInterval);
}

module.exports = { startScheduler, jobs };
