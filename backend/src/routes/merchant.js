'use strict';

const express = require('express');
const db = require('../db');
const { ah, AppError, notFound } = require('../lib/errors');
const { validate } = require('../middleware/common');
const { authenticate, requireAnyPermission, requirePermission } = require('../middleware/auth');
const orders = require('../services/orders');
const { normalizeGuineaPhone } = require('../lib/phone');
const { z, idParam, uuid, pagination } = require('./schemas');

const router = express.Router();
router.use(authenticate, requireAnyPermission('merchant.own.orders', 'merchant.own.manage'));

/** Resolve the merchant the user works for (owner or staff). ?merchantId= selects among several. */
router.use(ah(async (req, _res, next) => {
  const wanted = req.query.merchantId || req.headers['x-merchant-id'] || null;
  const m = await db.one(
    `SELECT m.* FROM merchants m LEFT JOIN merchant_staff s ON s.merchant_id=m.id AND s.user_id=$1
      WHERE (m.owner_id=$1 OR s.user_id IS NOT NULL) AND ($2::uuid IS NULL OR m.id=$2) ORDER BY m.created_at LIMIT 1`,
    [req.user.id, wanted]);
  if (!m && req.method === 'POST' && req.path === '/register') return next();
  if (!m) throw notFound('merchant');
  req.merchant = m;
  next();
}));

// Owners register their store (pending approval by admins)
router.post('/register', requirePermission('merchant.own.manage'), validate({
  body: z.object({
    name: z.string().min(2).max(80), category: z.enum(['restaurant', 'grocery', 'pharmacy', 'supermarket', 'electronics', 'fashion', 'other']),
    phone: z.string().min(8).max(20), address: z.string().min(3).max(200), landmark: z.string().max(200).optional(),
    lat: z.number(), lng: z.number(), description: z.string().max(500).optional(),
  }),
}), ah(async (req, res) => {
  const b = req.body;
  const slug = `${b.name}`.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + Date.now().toString(36);
  const zone = await require('../services/trips').zoneFor(b);
  const m = await db.one(
    `INSERT INTO merchants (owner_id, name, slug, category, phone, address, landmark, lat, lng, description, zone_id, payout_phone)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$5) RETURNING *`,
    [req.user.id, b.name, slug, b.category, normalizeGuineaPhone(b.phone) || b.phone, b.address, b.landmark || null, b.lat, b.lng, b.description || null, zone?.id || null]);
  const application = await require('../services/approvals').submit({ accountType: 'merchant', userId: req.user.id, merchantId: m.id });
  res.status(201).json({ merchant: m, application: { id: application.id, reference: application.reference, status: application.status } });
}));

router.get('/me', (req, res) => res.json({ merchant: req.merchant }));

router.patch('/me', requirePermission('merchant.own.manage'), validate({
  body: z.object({
    isOpen: z.boolean().optional(), description: z.string().max(500).optional(), prepTimeMin: z.number().int().min(5).max(120).optional(),
    minOrder: z.number().int().min(0).optional(), openingHours: z.record(z.array(z.tuple([z.string(), z.string()]))).optional(),
    logoUrl: z.string().max(500).optional(), coverUrl: z.string().max(500).optional(),
    payoutMethod: z.enum(['orange_money', 'mtn_momo']).optional(), payoutPhone: z.string().min(8).max(20).optional(),
  }),
}), ah(async (req, res) => {
  const b = req.body;
  const m = await db.one(
    `UPDATE merchants SET is_open=coalesce($2,is_open), description=coalesce($3,description), prep_time_min=coalesce($4,prep_time_min),
       min_order=coalesce($5,min_order), opening_hours=coalesce($6,opening_hours), logo_url=coalesce($7,logo_url),
       cover_url=coalesce($8,cover_url), payout_method=coalesce($9,payout_method), payout_phone=coalesce($10,payout_phone)
     WHERE id=$1 RETURNING *`,
    [req.merchant.id, b.isOpen, b.description, b.prepTimeMin, b.minOrder, b.openingHours ? JSON.stringify(b.openingHours) : null,
      b.logoUrl, b.coverUrl, b.payoutMethod, b.payoutPhone ? normalizeGuineaPhone(b.payoutPhone) : null]);
  res.json({ merchant: m });
}));

// ---- Catalogue ----
router.get('/categories', ah(async (req, res) => {
  res.json({ categories: await db.many('SELECT * FROM product_categories WHERE merchant_id=$1 ORDER BY sort_order', [req.merchant.id]) });
}));
router.post('/categories', requirePermission('merchant.own.menu'), validate({
  body: z.object({ nameFr: z.string().min(1).max(60), nameEn: z.string().min(1).max(60), sortOrder: z.number().int().optional() }),
}), ah(async (req, res) => {
  const c = await db.one('INSERT INTO product_categories (merchant_id, name_fr, name_en, sort_order) VALUES ($1,$2,$3,$4) RETURNING *',
    [req.merchant.id, req.body.nameFr, req.body.nameEn, req.body.sortOrder || 0]);
  res.status(201).json({ category: c });
}));

const productBody = z.object({
  categoryId: uuid.nullable().optional(), nameFr: z.string().min(1).max(100), nameEn: z.string().min(1).max(100),
  descriptionFr: z.string().max(500).optional(), descriptionEn: z.string().max(500).optional(),
  price: z.number().int().min(0).max(100000000), imageUrl: z.string().max(500).optional(), isAvailable: z.boolean().optional(),
  stock: z.number().int().min(0).nullable().optional(), options: z.array(z.any()).max(20).optional(),
  compareAtPrice: z.number().int().min(0).max(100000000).nullable().optional(), // "was" price, shown struck through
});
router.get('/products', ah(async (req, res) => {
  res.json({ products: await db.many('SELECT * FROM products WHERE merchant_id=$1 ORDER BY name_fr', [req.merchant.id]) });
}));
router.post('/products', requirePermission('merchant.own.menu'), validate({ body: productBody }), ah(async (req, res) => {
  const b = req.body;
  const p = await db.one(
    `INSERT INTO products (merchant_id, category_id, name_fr, name_en, description_fr, description_en, price, image_url, is_available, stock, options, compare_at_price)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,coalesce($9,true),$10,$11,$12) RETURNING *`,
    [req.merchant.id, b.categoryId || null, b.nameFr, b.nameEn, b.descriptionFr || null, b.descriptionEn || null, b.price, b.imageUrl || null,
      b.isAvailable, b.stock ?? null, JSON.stringify(b.options || []), b.compareAtPrice > b.price ? b.compareAtPrice : null]);
  res.status(201).json({ product: p });
}));
router.patch('/products/:id', requirePermission('merchant.own.menu'), validate({ params: idParam, body: productBody.partial() }), ah(async (req, res) => {
  const b = req.body;
  const p = await db.one(
    `UPDATE products SET category_id=coalesce($3,category_id), name_fr=coalesce($4,name_fr), name_en=coalesce($5,name_en),
        description_fr=coalesce($6,description_fr), description_en=coalesce($7,description_en), price=coalesce($8,price),
        image_url=coalesce($9,image_url), is_available=coalesce($10,is_available), stock=CASE WHEN $11::boolean THEN $12 ELSE stock END,
        compare_at_price=CASE WHEN $13::boolean THEN $14 ELSE compare_at_price END
      WHERE id=$1 AND merchant_id=$2 RETURNING *`,
    [req.params.id, req.merchant.id, b.categoryId, b.nameFr, b.nameEn, b.descriptionFr, b.descriptionEn, b.price, b.imageUrl, b.isAvailable,
      b.stock !== undefined, b.stock ?? null, b.compareAtPrice !== undefined, b.compareAtPrice ?? null]);
  if (!p) throw notFound('product');
  res.json({ product: p });
}));
// Photo: the portal resizes it in the browser (≤ 800 px) and sends a data URL (≤ 300 KB)
router.put('/products/:id/image', requirePermission('merchant.own.menu'), validate({
  params: idParam, body: z.object({ dataUrl: z.string().max(420000).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/) }),
}), ah(async (req, res) => {
  const owned = await db.one('SELECT id FROM products WHERE id=$1 AND merchant_id=$2', [req.params.id, req.merchant.id]);
  if (!owned) throw notFound('product');
  const [, mime, b64] = req.body.dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
  const data = Buffer.from(b64, 'base64');
  if (data.length > 307200) throw new AppError(413, 'IMAGE_TOO_LARGE', 'Image too large (max 300 KB after resizing)');
  const isImage = (mime === 'image/jpeg' && data[0] === 0xff && data[1] === 0xd8) || (mime === 'image/png' && data[0] === 0x89 && data[1] === 0x50)
    || (mime === 'image/webp' && data.slice(8, 12).toString() === 'WEBP');
  if (!isImage) throw new AppError(400, 'NOT_AN_IMAGE', 'The file is not a valid image');
  await db.query(
    `INSERT INTO product_images (product_id, mime, data, bytes) VALUES ($1,$2,$3,$4)
     ON CONFLICT (product_id) DO UPDATE SET mime=EXCLUDED.mime, data=EXCLUDED.data, bytes=EXCLUDED.bytes, updated_at=now()`,
    [owned.id, mime, data, data.length]);
  const url = `${require('../config').publicBaseUrl.replace(/\/$/, '')}/media/products/${owned.id}?v=${Date.now().toString(36)}`;
  const p = await db.one('UPDATE products SET image_url=$2 WHERE id=$1 RETURNING *', [owned.id, url]);
  res.json({ product: p });
}));
router.delete('/products/:id/image', requirePermission('merchant.own.menu'), validate({ params: idParam }), ah(async (req, res) => {
  const p = await db.one('UPDATE products SET image_url=NULL WHERE id=$1 AND merchant_id=$2 RETURNING *', [req.params.id, req.merchant.id]);
  if (!p) throw notFound('product');
  await db.query('DELETE FROM product_images WHERE product_id=$1', [p.id]);
  res.json({ product: p });
}));

// Dashboard: live counts, deliveries on the road, order trends, popular items, recent orders
router.get('/dashboard', ah(async (req, res) => {
  const mid = req.merchant.id;
  const k = await db.one(
    `SELECT count(*) FILTER (WHERE status IN ('accepted','preparing'))::int AS preparing,
            count(*) FILTER (WHERE status = 'pending')::int AS pending,
            count(*) FILTER (WHERE status = 'ready')::int AS ready,
            count(*) FILTER (WHERE status = 'picked_up')::int AS out,
            count(*) FILTER (WHERE delivered_at >= date_trunc('day', now()))::int AS delivered_today,
            count(*) FILTER (WHERE delivered_at >= date_trunc('day', now()) - interval '1 day' AND delivered_at < now() - interval '1 day')::int AS delivered_yday,
            count(*) FILTER (WHERE accepted_at >= date_trunc('day', now()))::int AS accepted_today,
            count(*) FILTER (WHERE accepted_at >= date_trunc('day', now()) - interval '1 day' AND accepted_at < now() - interval '1 day')::int AS accepted_yday,
            count(*) FILTER (WHERE ready_at >= date_trunc('day', now()))::int AS ready_today,
            count(*) FILTER (WHERE ready_at >= date_trunc('day', now()) - interval '1 day' AND ready_at < now() - interval '1 day')::int AS ready_yday
       FROM orders WHERE merchant_id=$1 AND created_at > now() - interval '3 days'`, [mid]);
  const deliveries = await db.many(
    `SELECT o.id, o.code, o.status, o.delivery_address, o.delivery_lat, o.delivery_lng, du.full_name AS rider_name, d.current_lat AS rider_lat, d.current_lng AS rider_lng
       FROM orders o LEFT JOIN trips t ON t.id=o.trip_id LEFT JOIN users du ON du.id=t.driver_id LEFT JOIN drivers d ON d.user_id=t.driver_id
      WHERE o.merchant_id=$1 AND o.status IN ('ready','picked_up') ORDER BY o.ready_at NULLS LAST LIMIT 10`, [mid]);
  const { distanceM } = require('../lib/landmarks');
  for (const d of deliveries) {
    const from = d.rider_lat ? { lat: d.rider_lat, lng: d.rider_lng } : { lat: req.merchant.lat, lng: req.merchant.lng };
    d.eta_min = Math.max(3, Math.round((distanceM(from, { lat: d.delivery_lat, lng: d.delivery_lng }) * 1.35) / 1000 / 20 * 60) + (d.status === 'ready' ? 5 : 0));
  }
  const monthly = await db.many(
    `SELECT to_char(m, 'YYYY-MM') AS period, coalesce(count(o.id), 0)::int AS orders
       FROM generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') m
       LEFT JOIN orders o ON o.merchant_id=$1 AND date_trunc('month', o.created_at)=m AND o.status NOT IN ('rejected','cancelled')
      GROUP BY m ORDER BY m`, [mid]);
  const weekly = await db.many(
    `SELECT to_char(w, 'IYYY-"S"IW') AS period, w::date AS start, coalesce(count(o.id), 0)::int AS orders
       FROM generate_series(date_trunc('week', now()) - interval '11 weeks', date_trunc('week', now()), interval '1 week') w
       LEFT JOIN orders o ON o.merchant_id=$1 AND date_trunc('week', o.created_at)=w AND o.status NOT IN ('rejected','cancelled')
      GROUP BY w ORDER BY w`, [mid]);
  let popular = await db.many(
    `SELECT p.*, coalesce(s.sold, 0)::int AS sold FROM products p
       LEFT JOIN (SELECT i.product_id, sum(i.quantity) AS sold FROM order_items i JOIN orders o ON o.id=i.order_id
                   WHERE o.merchant_id=$1 AND o.status='delivered' AND o.created_at > now() - interval '30 days' GROUP BY 1) s ON s.product_id=p.id
      WHERE p.merchant_id=$1 ORDER BY coalesce(s.sold,0) DESC, p.created_at DESC LIMIT 12`, [mid]);
  const recent = await db.many(
    `SELECT o.id, o.code, o.status, o.subtotal, o.created_at, u.full_name AS customer_name,
            coalesce((SELECT json_agg(json_build_object('name', i.name, 'quantity', i.quantity, 'line_total', i.line_total, 'image_url', p.image_url) ORDER BY i.name)
                        FROM order_items i LEFT JOIN products p ON p.id=i.product_id WHERE i.order_id=o.id), '[]') AS items
       FROM orders o JOIN users u ON u.id=o.customer_id WHERE o.merchant_id=$1 ORDER BY o.created_at DESC LIMIT 6`, [mid]);
  const pct = (a, b) => Math.round(((a - b) / Math.max(1, b)) * 1000) / 10;
  res.json({
    kpis: {
      preparing: k.preparing, pending: k.pending, ready: k.ready, out: k.out, delivered: k.delivered_today,
      preparing_delta: pct(k.accepted_today, k.accepted_yday), out_delta: pct(k.ready_today, k.ready_yday), delivered_delta: pct(k.delivered_today, k.delivered_yday),
    },
    deliveries, trends: { monthly, weekly }, popular, recent,
    store: { lat: req.merchant.lat, lng: req.merchant.lng, name: req.merchant.name },
  });
}));

router.delete('/products/:id', requirePermission('merchant.own.menu'), validate({ params: idParam }), ah(async (req, res) => {
  // Soft-hide: products referenced by past orders must remain
  await db.query('UPDATE products SET is_available=false WHERE id=$1 AND merchant_id=$2', [req.params.id, req.merchant.id]);
  res.json({ ok: true });
}));

// ---- Orders ----
router.get('/orders', validate({ query: pagination.extend({ status: z.string().optional() }) }), ah(async (req, res) => {
  const statuses = req.query.status ? req.query.status.split(',') : null;
  const list = await db.many(
    `SELECT o.*, u.full_name AS customer_name, u.phone AS customer_phone,
            (SELECT json_agg(json_build_object('name', i.name, 'quantity', i.quantity, 'unit_price', i.unit_price)) FROM order_items i WHERE i.order_id=o.id) AS items,
            t.status AS delivery_status, du.full_name AS rider_name, du.phone AS rider_phone,
            (SELECT count(*) FROM disputes d WHERE d.order_id=o.id OR (o.trip_id IS NOT NULL AND d.trip_id=o.trip_id))::int AS complaints,
            (SELECT count(*) FROM disputes d WHERE (d.order_id=o.id OR (o.trip_id IS NOT NULL AND d.trip_id=o.trip_id)) AND d.status NOT IN ('resolved','rejected'))::int AS open_complaints
       FROM orders o JOIN users u ON u.id=o.customer_id LEFT JOIN trips t ON t.id=o.trip_id LEFT JOIN users du ON du.id=t.driver_id
      WHERE o.merchant_id=$1 AND ($2::order_status[] IS NULL OR o.status = ANY($2::order_status[]))
        AND (o.payment_method='cash' OR o.payment_status='succeeded' OR o.status <> 'pending')
      ORDER BY o.created_at DESC LIMIT $3 OFFSET $4`,
    [req.merchant.id, statuses, req.query.limit, req.query.offset]);
  res.json({ orders: list });
}));
// One order with the complaints attached to it (the merchant can answer them)
router.get('/orders/:id', validate({ params: idParam }), ah(async (req, res) => {
  const order = await db.one(
    `SELECT o.*, u.full_name AS customer_name, t.status AS delivery_status, du.full_name AS rider_name
       FROM orders o JOIN users u ON u.id=o.customer_id LEFT JOIN trips t ON t.id=o.trip_id LEFT JOIN users du ON du.id=t.driver_id
      WHERE o.id=$1 AND o.merchant_id=$2`, [req.params.id, req.merchant.id]);
  if (!order) throw notFound('order');
  const items = await db.many('SELECT * FROM order_items WHERE order_id=$1', [order.id]);
  const complaints = await require('../services/complaints').forOrder(order.id, req.user, req.perms, req.lang);
  res.json({ order, items, complaints });
}));

router.post('/orders/:id/status', requirePermission('merchant.own.orders'), validate({
  params: idParam, body: z.object({ status: z.enum(['accepted', 'rejected', 'preparing', 'ready', 'cancelled']), reason: z.string().max(200).optional() }),
}), ah(async (req, res) => {
  const order = await orders.merchantTransition(req.params.id, req.merchant.id, req.body.status, req.user, { reason: req.body.reason });
  res.json({ order });
}));

// ---- Analytics, wallet, staff ----
router.get('/analytics', requirePermission('merchant.own.analytics'), validate({ query: z.object({ days: z.coerce.number().int().min(1).max(365).default(30) }) }), ah(async (req, res) => {
  const p = [req.merchant.id, req.query.days];
  const summary = await db.one(
    `SELECT count(*)::int AS orders, count(*) FILTER (WHERE status='delivered')::int AS delivered,
            count(*) FILTER (WHERE status IN ('rejected','cancelled'))::int AS lost,
            coalesce(sum(subtotal) FILTER (WHERE status='delivered'),0)::bigint AS sales,
            coalesce(avg(extract(epoch FROM ready_at-accepted_at)/60) FILTER (WHERE ready_at IS NOT NULL),0)::float AS avg_prep_min
       FROM orders WHERE merchant_id=$1 AND created_at > now() - ($2 || ' days')::interval`, p);
  const daily = await db.many(
    `SELECT created_at::date AS day, count(*)::int AS orders, coalesce(sum(subtotal) FILTER (WHERE status='delivered'),0)::bigint AS sales
       FROM orders WHERE merchant_id=$1 AND created_at > now() - ($2 || ' days')::interval GROUP BY 1 ORDER BY 1`, p);
  const top = await db.many(
    `SELECT i.name, sum(i.quantity)::int AS qty, sum(i.line_total)::bigint AS revenue FROM order_items i JOIN orders o ON o.id=i.order_id
      WHERE o.merchant_id=$1 AND o.status='delivered' AND o.created_at > now() - ($2 || ' days')::interval GROUP BY 1 ORDER BY 2 DESC LIMIT 10`, p);
  const hours = await db.many(
    `SELECT extract(hour FROM created_at AT TIME ZONE 'Africa/Conakry')::int AS hour, count(*)::int AS orders
       FROM orders WHERE merchant_id=$1 AND created_at > now() - ($2 || ' days')::interval GROUP BY 1 ORDER BY 1`, p);
  res.json({ summary: { ...summary, rating: req.merchant.rating_avg, ratingCount: req.merchant.rating_count }, daily, topProducts: top, ordersByHour: hours });
}));

router.get('/wallet', requirePermission('merchant.own.analytics'), ah(async (req, res) => {
  const w = await db.one('SELECT * FROM wallets WHERE owner_merchant=$1', [req.merchant.id]);
  const entries = w ? await db.many('SELECT * FROM ledger_entries WHERE wallet_id=$1 ORDER BY created_at DESC LIMIT 100', [w.id]) : [];
  const payouts = w ? await db.many('SELECT * FROM payouts WHERE wallet_id=$1 ORDER BY created_at DESC LIMIT 20', [w.id]) : [];
  res.json({ balance: w?.balance || 0, entries, payouts });
}));
router.post('/payouts', requirePermission('merchant.own.manage'), validate({ body: z.object({ amount: z.number().int().min(10000) }) }), ah(async (req, res) => {
  if (!req.merchant.payout_phone) throw new AppError(400, 'NO_PAYOUT_PHONE', 'Configurez un numéro de retrait');
  const payout = await require('../services/payouts').requestPayout({
    merchantId: req.merchant.id, amount: req.body.amount, method: req.merchant.payout_method === 'mtn_momo' ? 'mtn_momo' : 'orange_money', msisdn: req.merchant.payout_phone });
  res.status(201).json({ payout });
}));

router.get('/staff', requirePermission('merchant.own.manage'), ah(async (req, res) => {
  res.json({ staff: await db.many(`SELECT u.id, u.full_name, u.phone, s.can_manage_menu FROM merchant_staff s JOIN users u ON u.id=s.user_id WHERE s.merchant_id=$1`, [req.merchant.id]) });
}));
router.post('/staff', requirePermission('merchant.own.manage'), validate({
  body: z.object({ phone: z.string().min(8).max(20), fullName: z.string().min(2).max(80), canManageMenu: z.boolean().default(false) }),
}), ah(async (req, res) => {
  const phone = normalizeGuineaPhone(req.body.phone);
  if (!phone) throw new AppError(400, 'INVALID_PHONE', 'Numéro invalide');
  const user = await db.one(
    `INSERT INTO users (phone, full_name, role) VALUES ($1,$2,'merchant_staff')
     ON CONFLICT (phone) DO UPDATE SET role = CASE WHEN users.role='customer' THEN 'merchant_staff'::user_role ELSE users.role END RETURNING *`,
    [phone, req.body.fullName]);
  await db.query('INSERT INTO merchant_staff (merchant_id, user_id, can_manage_menu) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [req.merchant.id, user.id, req.body.canManageMenu]);
  res.status(201).json({ staff: { id: user.id, fullName: user.full_name, phone } });
}));

module.exports = router;
