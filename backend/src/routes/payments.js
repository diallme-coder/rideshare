'use strict';

const express = require('express');
const db = require('../db');
const logger = require('../lib/logger');
const { ah, notFound } = require('../lib/errors');
const { validate, webhookLimiter } = require('../middleware/common');
const { authenticate } = require('../middleware/auth');
const payments = require('../services/payments');
const { normalizeGuineaPhone } = require('../lib/phone');
const { z, idParam } = require('./schemas');

const router = express.Router();

// ---- Provider webhooks (no auth; verified per provider) ----
router.post('/webhooks/orange-money', webhookLimiter, ah(async (req, res) => {
  try {
    await payments.handleOrangeWebhook(req.body);
  } catch (err) {
    logger.warn({ err: err.message }, 'orange webhook rejected');
  }
  // Always 200 so Orange doesn't retry forever; reconciliation job covers misses
  res.json({ received: true });
}));

const momoHandler = ah(async (req, res) => {
  try {
    await payments.handleMomoWebhook({ ...req.body, referenceId: req.body?.referenceId || req.query.ref }, req.query.secret);
  } catch (err) {
    logger.warn({ err: err.message }, 'momo webhook rejected');
  }
  res.json({ received: true });
});
router.post('/webhooks/mtn-momo', webhookLimiter, momoHandler);
router.put('/webhooks/mtn-momo', webhookLimiter, momoHandler);

// ---- Authenticated ----
router.get('/:id', authenticate, validate({ params: idParam }), ah(async (req, res) => {
  const p = await db.one('SELECT id, purpose, trip_id, order_id, method, status, amount, currency, created_at, completed_at, failure_reason, payer_id FROM payments WHERE id=$1', [req.params.id]);
  if (!p || (p.payer_id !== req.user.id && !req.perms.has('payments.read'))) throw notFound('payment');
  res.json({ payment: p });
}));

// Client polls this after the user approves on their phone / returns from the OM page
router.post('/:id/refresh', authenticate, validate({ params: idParam }), ah(async (req, res) => {
  const p = await db.one('SELECT payer_id FROM payments WHERE id=$1', [req.params.id]);
  if (!p || p.payer_id !== req.user.id) throw notFound('payment');
  const updated = await payments.refreshStatus(req.params.id);
  res.json({ payment: { id: updated.id, status: updated.status, amount: updated.amount, method: updated.method } });
}));

router.post('/top-up', authenticate, validate({
  body: z.object({ amount: z.number().int().min(1000).max(5000000), method: z.enum(['orange_money', 'mtn_momo']), msisdn: z.string().min(8).max(20) }),
}), ah(async (req, res) => {
  res.status(201).json(await payments.createTopUp({ userId: req.user.id, ...req.body, msisdn: normalizeGuineaPhone(req.body.msisdn) || req.body.msisdn, lang: req.lang }));
}));

module.exports = router;
