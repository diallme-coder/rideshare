'use strict';

const express = require('express');
const db = require('../db');
const { ah, AppError, notFound } = require('../lib/errors');
const { validate } = require('../middleware/common');
const { authenticate } = require('../middleware/auth');
const realtime = require('../services/realtime');
const complaints = require('../services/complaints');
const { notify } = require('../services/notifications');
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
  // The driver / merchant concerned sees it in the trip or order details and can give their side.
  // Safety reports are reviewed by support first: no notification to the person reported.
  if (d.category !== 'safety') {
    for (const uid of await complaints.involvedUsers(d)) {
      notify(uid, 'dispute.involved', { code: d.code, category: complaints.CATEGORY.fr[d.category] || d.category },
        { data: { disputeId: d.id, ...(d.trip_id ? { tripId: d.trip_id } : {}), ...(d.order_id ? { orderId: d.order_id } : {}) } });
    }
  }
  res.status(201).json({ dispute: d });
}));

// Complaints I opened and complaints about my trips / orders / store
router.get('/', ah(async (req, res) => {
  const rows = await db.many(
    `SELECT d.*, ou.role AS opened_by_role FROM disputes d JOIN users ou ON ou.id = d.opened_by
      WHERE d.opened_by = $1 OR d.against_user = $1
         OR d.trip_id IN (SELECT id FROM trips WHERE driver_id = $1)
         OR d.order_id IN (SELECT o.id FROM orders o JOIN trips t ON t.id = o.trip_id WHERE t.driver_id = $1)
         OR d.against_merchant IN (SELECT m.id FROM merchants m LEFT JOIN merchant_staff s ON s.merchant_id = m.id AND s.user_id = $1 WHERE m.owner_id = $1 OR s.user_id IS NOT NULL)
      ORDER BY d.created_at DESC LIMIT 50`, [req.user.id]);
  const out = [];
  for (const d of rows) out.push(await complaints.present(d, d.opened_by === req.user.id ? 'opener' : 'involved', req.user.id, req.lang));
  res.json({ disputes: out });
}));

async function loadVisible(req) {
  const d = await db.one('SELECT d.*, ou.role AS opened_by_role FROM disputes d JOIN users ou ON ou.id = d.opened_by WHERE d.id=$1', [req.params.id]);
  const rel = d && await complaints.relation(d, req.user, null);
  if (!rel) throw notFound('dispute');
  return { d, rel };
}

router.get('/:id', validate({ params: idParam }), ah(async (req, res) => {
  const { d, rel } = await loadVisible(req);
  const view = await complaints.present(d, rel, req.user.id, req.lang);
  res.json({ dispute: view, messages: view.messages });
}));

// The person who complained adds details; the driver / merchant concerned gives their side.
// Each side's messages are read by support, not by the other side.
router.post('/:id/messages', validate({ params: idParam, body: z.object({ body: z.string().min(1).max(2000), attachments: z.array(z.string().max(500)).max(4).optional() }) }), ah(async (req, res) => {
  const { d, rel } = await loadVisible(req);
  if (['resolved', 'rejected'].includes(d.status)) throw new AppError(409, 'CLOSED', 'Litige clôturé');
  if (rel === 'involved' && d.category === 'safety') throw new AppError(403, 'UNDER_REVIEW', 'This report is being reviewed by support');
  const m = await db.one('INSERT INTO dispute_messages (dispute_id, author_id, body, attachments, audience) VALUES ($1,$2,$3,$4,$5) RETURNING *',
    [d.id, req.user.id, req.body.body, req.body.attachments || [], rel === 'opener' ? 'opener' : 'involved']);
  if (rel === 'involved') realtime.emitToStaff('dispute:reply', { id: d.id, code: d.code, side: 'involved' });
  if (d.status === 'awaiting_reply') await db.query(`UPDATE disputes SET status='investigating' WHERE id=$1`, [d.id]);
  if (d.assigned_to) realtime.emitToUser(d.assigned_to, 'dispute:message', { disputeId: d.id });
  res.status(201).json({ message: m });
}));

module.exports = router;
