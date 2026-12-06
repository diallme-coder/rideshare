'use strict';

const config = require('../config');
const db = require('../db');
const logger = require('../lib/logger');
const { t } = require('../i18n');
const realtime = require('./realtime');
const { sendSms } = require('./sms/gateway');

let messaging = null;
function firebaseMessaging() {
  if (messaging !== null) return messaging;
  if (!config.firebase.serviceAccount) { messaging = false; return messaging; }
  try {
    const admin = require('firebase-admin');
    const raw = config.firebase.serviceAccount.trim();
    const json = JSON.parse(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
    if (!admin.apps.length) {
      admin.initializeApp({ credential: admin.credential.cert(json), storageBucket: config.firebase.storageBucket || undefined });
    }
    messaging = admin.messaging();
  } catch (err) {
    logger.error({ err: err.message }, 'firebase init failed — push disabled');
    messaging = false;
  }
  return messaging;
}

/**
 * Notification types → default channels. Time-critical trip events also go by SMS to
 * customers without the app (SMS/call-center bookings) or in low-data mode.
 */
const DEFAULT_CHANNELS = {
  'trip.accepted': ['push', 'in_app'],
  'trip.arrived': ['push', 'in_app'],
  'trip.completed': ['push', 'in_app'],
  'trip.cancelled': ['push', 'in_app'],
  'trip.offer': ['push'],
  'trip.scheduled': ['push', 'in_app'],
  'trip.reminder': ['push', 'in_app', 'sms'],
  'order.new': ['push', 'in_app'],
  'order.status': ['push', 'in_app'],
  'payment.succeeded': ['push', 'in_app'],
  'payment.failed': ['push', 'in_app', 'sms'],
  'driver.approved': ['push', 'in_app', 'sms'],
  'driver.document_rejected': ['push', 'in_app', 'sms'],
  'dispute.update': ['push', 'in_app'],
  'dispute.involved': ['push', 'in_app'],
  'ride_invite': ['push', 'in_app'],
};

/**
 * notify(userId, type, vars, opts)
 *   opts.channels  override channels
 *   opts.data      extra data for deep links ({ tripId, orderId, screen })
 *   opts.sms       explicit SMS text key (defaults to none unless channel 'sms')
 */
async function notify(userId, type, vars = {}, opts = {}) {
  try {
    const user = await db.one('SELECT id, phone, language, low_data_mode FROM users WHERE id = $1', [userId]);
    if (!user) return;
    const lang = user.language || 'fr';
    const title = t(lang, `push.${type}.title`, vars);
    const body = t(lang, `push.${type}.body`, vars);
    let channels = opts.channels || DEFAULT_CHANNELS[type] || ['in_app'];
    if (user.low_data_mode && opts.smsKey && !channels.includes('sms')) channels = [...channels, 'sms'];
    const smsText = opts.smsKey ? t(lang, opts.smsKey, vars) : `${title}: ${body}`;
    await deliver(user, type, { title, body, smsText, channels, data: opts.data });
  } catch (err) {
    logger.error({ err: err.message, type, userId }, 'notify failed');
  }
}

/**
 * Sends already-written text (e.g. a legal-team template) on the given channels and records it.
 * `user` is a users row or an id.
 */
async function deliver(user, type, { title, body, smsText, channels = ['push', 'in_app'], data = {} }) {
  if (typeof user === 'string') user = await db.one('SELECT id, phone FROM users WHERE id = $1', [user]);
  if (!user) return;
  const strData = Object.fromEntries(Object.entries(data || {}).map(([k, v]) => [k, String(v)]));
  const row = await db.one(
    `INSERT INTO notifications (user_id, type, title, body, data, channels, sent_at)
     VALUES ($1,$2,$3,$4,$5,$6, now()) RETURNING id, created_at`,
    [user.id, type, title, body, JSON.stringify(strData), channels],
  );
  if (channels.includes('in_app')) {
    realtime.emitToUser(user.id, 'notification', { id: row.id, type, title, body, data: strData, createdAt: row.created_at });
  }
  if (channels.includes('push')) await sendPush(user.id, { title, body, data: { ...strData, type } });
  if (channels.includes('sms') && smsText) await sendSms(user.phone, smsText, { tripId: data?.tripId || null, intent: type });
}

async function sendPush(userId, { title, body, data }) {
  const fcm = firebaseMessaging();
  if (!fcm) return;
  const tokens = (await db.many('SELECT fcm_token FROM device_tokens WHERE user_id = $1', [userId])).map((r) => r.fcm_token);
  if (!tokens.length) return;
  const res = await fcm.sendEachForMulticast({
    tokens,
    notification: { title, body },
    data,
    android: { priority: 'high', notification: { channelId: data.type === 'trip.offer' ? 'trip_offers' : 'default', sound: 'default' } },
    apns: { payload: { aps: { sound: 'default' } } },
  });
  // Clean up dead tokens
  const dead = res.responses
    .map((r, i) => (!r.success && ['messaging/registration-token-not-registered', 'messaging/invalid-registration-token'].includes(r.error?.code) ? tokens[i] : null))
    .filter(Boolean);
  if (dead.length) await db.query('DELETE FROM device_tokens WHERE fcm_token = ANY($1)', [dead]);
}

/** Broadcast to a segment (admin "notifications.broadcast") */
async function broadcast({ role, zoneId, title, body }) {
  const users = await db.many(
    `SELECT id FROM users WHERE status = 'active' AND ($1::user_role IS NULL OR role = $1) AND ($2::int IS NULL OR home_zone_id = $2)`,
    [role || null, zoneId || null],
  );
  for (const u of users) {
    await db.query(
      `INSERT INTO notifications (user_id, type, title, body, channels, sent_at) VALUES ($1,'broadcast',$2,$3,'{push,in_app}',now())`,
      [u.id, title, body],
    );
    await sendPush(u.id, { title, body, data: { type: 'broadcast' } }).catch(() => {});
  }
  return users.length;
}

/** Short-lived signed URL for a private Storage object (driver documents) */
async function signedUrl(path, minutes = 10) {
  if (!firebaseMessaging()) return null;
  const admin = require('firebase-admin');
  const [url] = await admin.storage().bucket().file(path).getSignedUrl({ action: 'read', expires: Date.now() + minutes * 60000 });
  return url;
}

module.exports = { notify, deliver, sendPush, broadcast, signedUrl, initFirebase: firebaseMessaging };
