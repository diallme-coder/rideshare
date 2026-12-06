'use strict';

const express = require('express');
const db = require('../db');
const { ah, notFound, AppError } = require('../lib/errors');
const { validate } = require('../middleware/common');
const { authenticate, invalidatePrincipal } = require('../middleware/auth');
const { z, idParam, pagination } = require('./schemas');
const { publicUser } = require('./auth');

const router = express.Router();
router.use(authenticate);

router.get('/', ah(async (req, res) => {
  const user = await db.one('SELECT * FROM users WHERE id=$1', [req.user.id]);
  const wallet = await db.one('SELECT balance, currency FROM wallets WHERE owner_user=$1', [req.user.id]);
  res.json({ user: publicUser(user), permissions: [...req.perms], wallet: wallet || { balance: 0, currency: 'GNF' }, referralCode: user.referral_code });
}));

router.patch('/', validate({
  body: z.object({
    fullName: z.string().min(2).max(80).optional(),
    email: z.string().email().max(120).optional(),
    language: z.enum(['fr', 'en']).optional(),
    lowDataMode: z.boolean().optional(),
    avatarUrl: z.string().url().max(500).optional(),
  }),
}), ah(async (req, res) => {
  const b = req.body;
  const user = await db.one(
    `UPDATE users SET full_name=coalesce($2,full_name), email=coalesce($3,email), language=coalesce($4,language),
       low_data_mode=coalesce($5,low_data_mode), avatar_url=coalesce($6,avatar_url) WHERE id=$1 RETURNING *`,
    [req.user.id, b.fullName, b.email, b.language, b.lowDataMode, b.avatarUrl],
  );
  invalidatePrincipal(req.user.id);
  res.json({ user: publicUser(user) });
}));

// Push tokens
router.post('/devices', validate({
  body: z.object({ fcmToken: z.string().min(20).max(4096), platform: z.enum(['android', 'ios', 'web']), app: z.enum(['customer', 'driver', 'merchant', 'admin']) }),
}), ah(async (req, res) => {
  await db.query(
    `INSERT INTO device_tokens (user_id, fcm_token, platform, app) VALUES ($1,$2,$3,$4)
     ON CONFLICT (fcm_token) DO UPDATE SET user_id=EXCLUDED.user_id, last_seen_at=now()`,
    [req.user.id, req.body.fcmToken, req.body.platform, req.body.app]);
  res.status(201).json({ ok: true });
}));
router.delete('/devices', validate({ body: z.object({ fcmToken: z.string() }) }), ah(async (req, res) => {
  await db.query('DELETE FROM device_tokens WHERE user_id=$1 AND fcm_token=$2', [req.user.id, req.body.fcmToken]);
  res.json({ ok: true });
}));

// Saved places: one "home" and one "work" slot per customer (renameable) plus any number of "other" places
const PLACE_ORDER = "CASE kind WHEN 'home' THEN 0 WHEN 'work' THEN 1 ELSE 2 END, created_at";
const MAX_OTHER_PLACES = 20;
const DEFAULT_PLACE_LABEL = { home: { fr: 'Maison', en: 'Home' }, work: { fr: 'Bureau', en: 'Work' } };
const placeLabel = z.string().trim().min(1).max(40);

router.get('/places', ah(async (req, res) => {
  res.json({ places: await db.many(`SELECT * FROM saved_places WHERE user_id=$1 ORDER BY ${PLACE_ORDER}`, [req.user.id]) });
}));

// Home/work: sets (or replaces) that slot's address, keeping a name the customer already chose.
router.post('/places', validate({
  body: z.object({
    kind: z.enum(['home', 'work', 'other']).default('other'),
    label: placeLabel.optional(),
    address: z.string().trim().min(1).max(300),
    landmark: z.string().max(200).optional(),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
}), ah(async (req, res) => {
  const b = req.body;
  const lang = req.user.language === 'en' ? 'en' : 'fr';
  if (b.kind === 'other') {
    const { n } = await db.one(`SELECT count(*)::int AS n FROM saved_places WHERE user_id=$1 AND kind='other'`, [req.user.id]);
    if (n >= MAX_OTHER_PLACES) throw new AppError(409, 'TOO_MANY_PLACES', `At most ${MAX_OTHER_PLACES} saved places`);
    const place = await db.one(
      `INSERT INTO saved_places (user_id, kind, label, address, landmark, lat, lng) VALUES ($1,'other',$2,$3,$4,$5,$6) RETURNING *`,
      [req.user.id, b.label || b.address.slice(0, 40), b.address, b.landmark || null, b.lat, b.lng]);
    return res.status(201).json({ place });
  }
  const place = await db.one(
    `INSERT INTO saved_places (user_id, kind, label, address, landmark, lat, lng) VALUES ($1,$2,$3,$4,$5,$6,$7)
     ON CONFLICT (user_id, kind) WHERE kind IN ('home','work') DO UPDATE
       SET address=EXCLUDED.address, landmark=EXCLUDED.landmark, lat=EXCLUDED.lat, lng=EXCLUDED.lng, updated_at=now(),
           label=COALESCE($8, saved_places.label)
     RETURNING *`,
    [req.user.id, b.kind, b.label || DEFAULT_PLACE_LABEL[b.kind][lang], b.address, b.landmark || null, b.lat, b.lng, b.label || null]);
  res.status(201).json({ place });
}));

// Rename and/or move a place (any kind)
router.patch('/places/:id', validate({
  params: idParam,
  body: z.object({
    label: placeLabel.optional(),
    address: z.string().trim().min(1).max(300).optional(),
    landmark: z.string().max(200).nullable().optional(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
  }).refine((b) => Object.keys(b).length > 0, 'Nothing to update')
    .refine((b) => (b.lat === undefined) === (b.lng === undefined), 'lat and lng go together')
    .refine((b) => b.address === undefined || b.lat !== undefined, 'A new address needs lat and lng'),
}), ah(async (req, res) => {
  const b = req.body;
  const place = await db.one(
    `UPDATE saved_places SET label=COALESCE($3,label), address=COALESCE($4,address),
       landmark=CASE WHEN $5::boolean THEN $6 ELSE landmark END, lat=COALESCE($7,lat), lng=COALESCE($8,lng), updated_at=now()
     WHERE id=$1 AND user_id=$2 RETURNING *`,
    [req.params.id, req.user.id, b.label ?? null, b.address ?? null, b.landmark !== undefined, b.landmark ?? null, b.lat ?? null, b.lng ?? null]);
  if (!place) throw notFound('place');
  res.json({ place });
}));

router.delete('/places/:id', validate({ params: idParam }), ah(async (req, res) => {
  await db.query('DELETE FROM saved_places WHERE id=$1 AND user_id=$2', [req.params.id, req.user.id]);
  res.json({ ok: true });
}));

// Emergency contacts (shared live trip link on SOS)
router.get('/emergency-contacts', ah(async (req, res) => {
  res.json({ contacts: await db.many('SELECT * FROM emergency_contacts WHERE user_id=$1', [req.user.id]) });
}));
router.post('/emergency-contacts', validate({ body: z.object({ name: z.string().min(1).max(80), phone: z.string().min(8).max(20) }) }), ah(async (req, res) => {
  const c = await db.one('INSERT INTO emergency_contacts (user_id, name, phone) VALUES ($1,$2,$3) RETURNING *', [req.user.id, req.body.name, req.body.phone]);
  res.status(201).json({ contact: c });
}));
router.delete('/emergency-contacts/:id', validate({ params: idParam }), ah(async (req, res) => {
  await db.query('DELETE FROM emergency_contacts WHERE id=$1 AND user_id=$2', [req.params.id, req.user.id]);
  res.json({ ok: true });
}));

// Wallet & ledger
router.get('/wallet', validate({ query: pagination }), ah(async (req, res) => {
  const wallet = await db.one('SELECT * FROM wallets WHERE owner_user=$1', [req.user.id]);
  const entries = wallet ? await db.many('SELECT * FROM ledger_entries WHERE wallet_id=$1 ORDER BY created_at DESC LIMIT $2 OFFSET $3',
    [wallet.id, req.query.limit, req.query.offset]) : [];
  res.json({ balance: wallet?.balance || 0, currency: 'GNF', entries });
}));

// Notifications inbox
router.get('/notifications', validate({ query: pagination }), ah(async (req, res) => {
  const items = await db.many('SELECT * FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT $2 OFFSET $3',
    [req.user.id, req.query.limit, req.query.offset]);
  const unread = await db.one('SELECT count(*)::int AS n FROM notifications WHERE user_id=$1 AND read_at IS NULL', [req.user.id]);
  res.json({ items, unread: unread.n });
}));
router.post('/notifications/read-all', ah(async (req, res) => {
  await db.query('UPDATE notifications SET read_at=now() WHERE user_id=$1 AND read_at IS NULL', [req.user.id]);
  res.json({ ok: true });
}));
router.post('/notifications/:id/read', validate({ params: idParam }), ah(async (req, res) => {
  const r = await db.one('UPDATE notifications SET read_at=now() WHERE id=$1 AND user_id=$2 RETURNING id', [req.params.id, req.user.id]);
  if (!r) throw notFound('notification');
  res.json({ ok: true });
}));

// History
router.get('/trips', validate({ query: pagination }), ah(async (req, res) => {
  const col = req.user.role === 'driver' ? 'driver_id' : 'customer_id';
  const trips = await db.many(
    `SELECT t.id, t.code, t.service, t.status, t.pickup_address, t.dropoff_address, t.estimated_fare, t.final_fare,
            t.payment_method, t.payment_status, t.requested_at, t.completed_at, u.full_name AS other_party
       FROM trips t LEFT JOIN users u ON u.id = ${col === 'driver_id' ? 't.customer_id' : 't.driver_id'}
      WHERE t.${col} = $1 ORDER BY t.requested_at DESC LIMIT $2 OFFSET $3`,
    [req.user.id, req.query.limit, req.query.offset]);
  res.json({ trips });
}));
router.get('/orders', validate({ query: pagination }), ah(async (req, res) => {
  const orders = await db.many(
    `SELECT o.*, m.name AS merchant_name FROM orders o JOIN merchants m ON m.id=o.merchant_id
      WHERE o.customer_id=$1 ORDER BY o.created_at DESC LIMIT $2 OFFSET $3`,
    [req.user.id, req.query.limit, req.query.offset]);
  res.json({ orders });
}));

// Firebase custom token so the apps can upload to private Storage paths (driver-documents/{uid}/...)
router.post('/firebase-token', ah(async (req, res) => {
  const config = require('../config');
  if (!config.firebase.serviceAccount) throw new (require('../lib/errors').AppError)(503, 'FIREBASE_DISABLED', 'Firebase not configured');
  require('../services/notifications').initFirebase();
  const admin = require('firebase-admin');
  const token = await admin.auth().createCustomToken(req.user.id, { role: req.user.role });
  res.json({ token });
}));

// Account deletion (soft delete, anonymised)
router.delete('/', ah(async (req, res) => {
  await db.query(`UPDATE users SET status='deleted', deleted_at=now(), full_name='Compte supprimé', email=NULL,
                  phone = '+9' || lpad(abs(hashtext(id::text))::text, 10, '0') WHERE id=$1`, [req.user.id]);
  await db.query('UPDATE refresh_tokens SET revoked_at=now() WHERE user_id=$1', [req.user.id]);
  invalidatePrincipal(req.user.id);
  res.json({ ok: true });
}));

module.exports = router;
