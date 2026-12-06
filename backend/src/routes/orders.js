'use strict';

const express = require('express');
const db = require('../db');
const { ah, AppError, notFound } = require('../lib/errors');
const { validate } = require('../middleware/common');
const { authenticate } = require('../middleware/auth');
const orders = require('../services/orders');
const { normalizeGuineaPhone } = require('../lib/phone');
const { z, point, paymentMethod, idParam, uuid } = require('./schemas');

const router = express.Router();
router.use(authenticate);

const orderBody = z.object({
  merchantId: uuid,
  kind: z.enum(['food', 'shopping']).default('food'),
  items: z.array(z.object({ productId: uuid, quantity: z.number().int().min(1).max(50), options: z.array(z.any()).max(10).optional() })).max(50).default([]),
  shoppingList: z.string().max(1000).optional(),
  delivery: point,
  paymentMethod: paymentMethod.default('cash'),
  msisdn: z.string().min(8).max(20).optional(),
  notes: z.string().max(300).optional(),
}).refine((b) => b.items.length > 0 || b.shoppingList, { message: 'items or shoppingList required' });

router.post('/quote', validate({ body: orderBody }), ah(async (req, res) => {
  const q = await orders.quoteOrder(req.body);
  res.json({ subtotal: q.subtotal, deliveryFee: q.deliveryFee, serviceFee: q.serviceFee, total: q.total, etaMin: Math.round(q.route.durationS / 60) + q.merchant.prep_time_min });
}));

router.post('/', validate({ body: orderBody }), ah(async (req, res) => {
  const b = req.body;
  const result = await orders.createOrder({
    ...b, customerId: req.user.id, lang: req.lang, msisdn: b.msisdn ? normalizeGuineaPhone(b.msisdn) || b.msisdn : null,
  });
  res.status(201).json(result);
}));

router.get('/:id', validate({ params: idParam }), ah(async (req, res) => {
  const order = await db.one(
    `SELECT o.*, m.name AS merchant_name, m.phone AS merchant_phone, m.lat AS merchant_lat, m.lng AS merchant_lng
       FROM orders o JOIN merchants m ON m.id=o.merchant_id WHERE o.id=$1 AND o.customer_id=$2`, [req.params.id, req.user.id]);
  if (!order) throw notFound('order');
  const items = await db.many('SELECT * FROM order_items WHERE order_id=$1', [order.id]);
  const complaints = await require('../services/complaints').forOrder(order.id, req.user, req.perms, req.lang);
  res.json({ order, items, complaints });
}));

router.post('/:id/cancel', validate({ params: idParam, body: z.object({ reason: z.string().max(200).optional() }) }), ah(async (req, res) => {
  const order = await db.one(`SELECT * FROM orders WHERE id=$1 AND customer_id=$2`, [req.params.id, req.user.id]);
  if (!order) throw notFound('order');
  if (order.status !== 'pending') throw new AppError(409, 'TOO_LATE', 'Le commerce a déjà accepté la commande. Contactez le support.');
  const updated = await db.one(`UPDATE orders SET status='cancelled', cancelled_at=now(), cancel_reason=$2 WHERE id=$1 RETURNING *`,
    [order.id, req.body.reason || 'customer']);
  if (order.payment_status === 'succeeded') {
    const p = await db.one(`SELECT id, amount FROM payments WHERE order_id=$1 AND status='succeeded'`, [order.id]);
    if (p) await require('../services/payments').refundToWallet(p.id, Number(p.amount), req.user.id, `Annulation ${order.code}`);
  }
  res.json({ order: updated });
}));

router.post('/:id/rate', validate({
  params: idParam, body: z.object({ stars: z.number().int().min(1).max(5), comment: z.string().max(500).optional(), tags: z.array(z.string()).max(6).optional() }),
}), ah(async (req, res) => {
  const order = await db.one(`SELECT * FROM orders WHERE id=$1 AND customer_id=$2 AND status='delivered'`, [req.params.id, req.user.id]);
  if (!order) throw notFound('order');
  const rating = await db.one(
    `INSERT INTO ratings (order_id, rater_id, ratee_merchant, stars, tags, comment) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [order.id, req.user.id, order.merchant_id, req.body.stars, req.body.tags || [], req.body.comment || null]);
  res.status(201).json({ rating });
}));

module.exports = router;
