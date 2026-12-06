'use strict';

const express = require('express');
const db = require('../db');
const { ah, AppError, notFound } = require('../lib/errors');
const { validate } = require('../middleware/common');
const { authenticate } = require('../middleware/auth');
const realtime = require('../services/realtime');
const { z, idParam, uuid } = require('./schemas');

const router = express.Router();
router.use(authenticate);

const CATEGORY_PRIORITY = { safety: 'urgent', payment_issue: 'high', lost_item: 'high', overcharge: 'normal', damaged_package: 'high' };

router.post('/', validate({
  body: z.object({
    tripId: uuid.optional(), orderId: uuid.optional(),
    category: z.enum(['overcharge', 'lost_item', 'safety', 'driver_behavior', 'customer_behavior', 'payment_issue', 'damaged_package', 'missing_items', 'late_delivery', 'other']),
    description: z.string().min(10).max(2000), evidenceUrls: z.array(z.string().max(500)).max(6).optional(),
  }).refine((b) => b.tripId || b.orderId, 'tripId or orderId required'),
}), ah(async (req, res) => {
  const b = req.body;
  let againstUser = null, againstMerchant = null;
  if (b.tripId) {
    const t = await db.one('SELECT customer_id, driver_id FROM trips WHERE id=$1 AND (customer_id=$2 OR driver_id=$2)', [b.tripId, req.user.id]);
    if (!t) throw notFound('trip');
    againstUser = t.customer_id === req.user.id ? t.driver_id : t.customer_id;
  }
  if (b.orderId) {
    const o = await db.one(`SELECT o.merchant_id FROM orders o LEFT JOIN merchants m ON m.id=o.merchant_id
       WHERE o.id=$1 AND (o.customer_id=$2 OR m.owner_id=$2)`, [b.orderId, req.user.id]);
    if (!o) throw notFound('order');
    againstMerchant = o.merchant_id;
  }
  const priority = CATEGORY_PRIORITY[b.category] || 'normal';
  const sla = await db.one(`SELECT value FROM app_settings WHERE key='support'`);
  const hours = sla?.value?.sla_hours?.[priority] || 48;
  const d = await db.one(
    `INSERT INTO disputes (trip_id, order_id, opened_by, against_user, against_merchant, category, priority, description, evidence_urls, sla_due_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, now() + ($10 || ' hours')::interval) RETURNING *`,
    [b.tripId || null, b.orderId || null, req.user.id, againstUser, againstMerchant, b.category, priority, b.description, b.evidenceUrls || [], String(hours)]);
  realtime.emitToStaff('dispute:new', { id: d.id, code: d.code, priority, category: d.category });
  res.status(201).json({ dispute: d });
}));

router.get('/', ah(async (req, res) => {
  res.json({ disputes: await db.many('SELECT * FROM disputes WHERE opened_by=$1 ORDER BY created_at DESC LIMIT 50', [req.user.id]) });
}));

router.get('/:id', validate({ params: idParam }), ah(async (req, res) => {
  const d = await db.one('SELECT * FROM disputes WHERE id=$1 AND opened_by=$2', [req.params.id, req.user.id]);
  if (!d) throw notFound('dispute');
  const messages = await db.many(
    `SELECT m.id, m.body, m.attachments, m.created_at, u.full_name AS author, (u.role <> 'customer' AND u.role <> 'driver') AS is_staff
       FROM dispute_messages m JOIN users u ON u.id=m.author_id WHERE m.dispute_id=$1 AND NOT m.is_internal ORDER BY m.created_at`, [d.id]);
  res.json({ dispute: d, messages });
}));

router.post('/:id/messages', validate({ params: idParam, body: z.object({ body: z.string().min(1).max(2000), attachments: z.array(z.string().max(500)).max(4).optional() }) }), ah(async (req, res) => {
  const d = await db.one('SELECT * FROM disputes WHERE id=$1 AND opened_by=$2', [req.params.id, req.user.id]);
  if (!d) throw notFound('dispute');
  if (['resolved', 'rejected'].includes(d.status)) throw new AppError(409, 'CLOSED', 'Litige clôturé');
  const m = await db.one('INSERT INTO dispute_messages (dispute_id, author_id, body, attachments) VALUES ($1,$2,$3,$4) RETURNING *',
    [d.id, req.user.id, req.body.body, req.body.attachments || []]);
  if (d.status === 'awaiting_reply') await db.query(`UPDATE disputes SET status='investigating' WHERE id=$1`, [d.id]);
  if (d.assigned_to) realtime.emitToUser(d.assigned_to, 'dispute:message', { disputeId: d.id });
  res.status(201).json({ message: m });
}));

module.exports = router;
