'use strict';

const crypto = require('crypto');
const db = require('../../db');
const logger = require('../../lib/logger');
const { AppError } = require('../../lib/errors');
const { formatGnf } = require('../../lib/money');
const orangeMoney = require('./orangeMoney');
const mtnMomo = require('./mtnMomo');
const ledger = require('../ledger');
const { notify } = require('../notifications');
const realtime = require('../realtime');

const METHOD_LABEL = { orange_money: 'Orange Money', mtn_momo: 'MTN MoMo', cash: 'Espèces', wallet: 'Portefeuille' };

/**
 * Create and start a payment. Returns the next action for the client:
 *   { type: 'redirect', url }      Orange Money web payment page
 *   { type: 'approve_on_phone' }   MTN MoMo USSD push — customer enters PIN on their phone
 *   { type: 'none' }               cash / wallet (already settled or collected by driver)
 */
async function createPayment({ tripId = null, orderId = null, payerId, method, amount, msisdn = null, lang = 'fr', idempotencyKey, purpose }) {
  purpose = purpose || (tripId ? 'trip' : orderId ? 'order' : 'top_up');
  if (purpose === 'top_up' && !['orange_money', 'mtn_momo'].includes(method)) throw new AppError(400, 'INVALID_METHOD', 'Top-ups use mobile money');
  if (!Number.isInteger(amount) || amount <= 0) throw new AppError(400, 'INVALID_AMOUNT', 'Invalid amount');
  if (['orange_money', 'mtn_momo'].includes(method) && !msisdn) throw new AppError(400, 'MSISDN_REQUIRED', 'Mobile money number required');

  const key = idempotencyKey || `${tripId || orderId}:${method}:${amount}:${crypto.randomUUID()}`;
  const existing = await db.one('SELECT * FROM payments WHERE idempotency_key = $1', [key]);
  if (existing) return { payment: existing, action: existing.raw_response?.action || { type: 'none' } };

  const payment = await db.one(
    `INSERT INTO payments (purpose, trip_id, order_id, payer_id, method, amount, msisdn, idempotency_key, status)
     VALUES ($8,$1,$2,$3,$4,$5,$6,$7,'pending') RETURNING *`,
    [tripId, orderId, payerId, method, amount, msisdn, key, purpose],
  );

  try {
    if (method === 'orange_money') {
      const r = await orangeMoney.initiate({ orderId: payment.id, amount, lang, reference: 'ConakryGo' });
      const action = { type: 'redirect', url: r.paymentUrl };
      await db.query(
        `UPDATE payments SET status='processing', provider_reference=$2, raw_response=$3 WHERE id=$1`,
        [payment.id, r.payToken, JSON.stringify({ notif_token: r.notifToken, action })],
      );
      return { payment: { ...payment, status: 'processing' }, action };
    }
    if (method === 'mtn_momo') {
      await mtnMomo.requestToPay({ referenceId: payment.id, amount, phone: msisdn, externalId: payment.id, message: 'ConakryGo' });
      const action = { type: 'approve_on_phone' };
      await db.query(`UPDATE payments SET status='processing', provider_reference=$2, raw_response=$3 WHERE id=$1`,
        [payment.id, payment.id, JSON.stringify({ action })]);
      return { payment: { ...payment, status: 'processing' }, action };
    }
    if (method === 'wallet') {
      await db.tx(async (client) => {
        const wallet = await ledger.getOrCreateWallet(client, { userId: payerId });
        await ledger.postEntry(client, { wallet, direction: 'debit', reason: 'purchase', amount, tripId, orderId, paymentId: payment.id, memo: 'Paiement portefeuille' });
        await client.query(`UPDATE payments SET status='succeeded', completed_at=now() WHERE id=$1`, [payment.id]);
      });
      await onPaymentFinal(payment.id);
      return { payment: { ...payment, status: 'succeeded' }, action: { type: 'none' } };
    }
    // cash: collected by the driver; confirmed when the driver completes the trip
    return { payment, action: { type: 'none' } };
  } catch (err) {
    logger.error({ err: err.message, method }, 'payment initiation failed');
    await db.query(`UPDATE payments SET status='failed', failure_reason=$2, raw_response=$3 WHERE id=$1`,
      [payment.id, err.message.slice(0, 300), JSON.stringify(err.raw || {})]);
    throw new AppError(502, 'PAYMENT_PROVIDER_ERROR', 'Le paiement n\'a pas pu être initié. Réessayez ou choisissez espèces.');
  }
}

/** Ask the provider for the authoritative status and apply it. Safe to call repeatedly. */
async function refreshStatus(paymentId) {
  const p = await db.one('SELECT * FROM payments WHERE id = $1', [paymentId]);
  if (!p) throw new AppError(404, 'NOT_FOUND', 'payment not found');
  if (!['pending', 'processing'].includes(p.status)) return p;

  let status = p.status, providerStatus = null, raw = null;
  if (p.method === 'orange_money' && p.provider_reference) {
    const r = await orangeMoney.transactionStatus({ orderId: p.id, amount: Number(p.amount), payToken: p.provider_reference });
    status = orangeMoney.mapStatus(r.status); providerStatus = r.status; raw = r.raw;
  } else if (p.method === 'mtn_momo') {
    const r = await mtnMomo.requestToPayStatus(p.id);
    status = mtnMomo.mapStatus(r.status); providerStatus = r.status; raw = r;
  } else {
    return p;
  }
  return applyStatus(p, status, providerStatus, raw);
}

async function applyStatus(p, status, providerStatus, raw) {
  if (status === p.status) return p;
  const updated = await db.one(
    `UPDATE payments SET status=$2::payment_status, provider_status=$3,
       raw_response = coalesce(raw_response,'{}'::jsonb) || jsonb_build_object('last', $4::jsonb),
       completed_at = CASE WHEN $2::payment_status IN ('succeeded','failed','cancelled') THEN now() ELSE completed_at END,
       failure_reason = CASE WHEN $2::payment_status = 'failed' THEN coalesce($3::text, 'failed') ELSE failure_reason END
     WHERE id=$1 AND status IN ('pending','processing') RETURNING *`,
    [p.id, status, providerStatus, JSON.stringify(raw || {})],
  );
  if (updated && ['succeeded', 'failed', 'cancelled'].includes(status)) await onPaymentFinal(p.id);
  return updated || p;
}

/** Side effects once a payment reaches a final state */
async function onPaymentFinal(paymentId) {
  const p = await db.one('SELECT * FROM payments WHERE id = $1', [paymentId]);
  const vars = { amount: formatGnf(Number(p.amount)), method: METHOD_LABEL[p.method] };
  if (p.status === 'succeeded') {
    if (p.purpose === 'top_up') {
      await db.tx(async (client) => {
        const already = await client.query(`SELECT 1 FROM ledger_entries WHERE payment_id=$1 AND reason='top_up'`, [p.id]);
        if (already.rows.length) return;
        const wallet = await ledger.getOrCreateWallet(client, { userId: p.payer_id });
        await ledger.postEntry(client, { wallet, direction: 'credit', reason: 'top_up', amount: Number(p.amount), paymentId: p.id, memo: `Recharge ${METHOD_LABEL[p.method]}` });
      });
    }
    if (p.trip_id) {
      await db.tx(async (client) => {
        const { rows } = await client.query(`UPDATE trips SET payment_status='succeeded' WHERE id=$1 RETURNING *`, [p.trip_id]);
        const trip = rows[0];
        // Settle into the driver wallet once both the trip is completed and payment succeeded
        if (trip?.status === 'completed' && trip.driver_id) await ledger.settleTrip(client, trip, { paymentId: p.id });
      });
      realtime.emitToTrip(p.trip_id, 'payment:updated', { paymentId: p.id, status: p.status });
    }
    if (p.order_id) {
      await db.query(`UPDATE orders SET payment_status='succeeded' WHERE id=$1`, [p.order_id]);
      const order = await db.one('SELECT id, code, merchant_id, total FROM orders WHERE id=$1', [p.order_id]);
      realtime.emitToMerchant(order.merchant_id, 'order:new', { orderId: order.id, code: order.code });
    }
    await notify(p.payer_id, 'payment.succeeded', vars, { data: { paymentId: p.id, tripId: p.trip_id || '', orderId: p.order_id || '' } });
  } else if (p.status === 'failed' || p.status === 'cancelled') {
    if (p.trip_id) await db.query(`UPDATE trips SET payment_status='failed' WHERE id=$1`, [p.trip_id]);
    if (p.order_id) await db.query(`UPDATE orders SET payment_status='failed' WHERE id=$1`, [p.order_id]);
    await notify(p.payer_id, 'payment.failed', vars, { data: { paymentId: p.id } });
  }
}

/** Orange Money notification: { status, notif_token, txnid } — verify token, then re-check */
async function handleOrangeWebhook(body) {
  const notifToken = body?.notif_token;
  if (!notifToken) throw new AppError(400, 'BAD_WEBHOOK', 'missing notif_token');
  const p = await db.one(`SELECT * FROM payments WHERE method='orange_money' AND raw_response->>'notif_token' = $1`, [notifToken]);
  await db.query(
    `INSERT INTO payment_webhooks (provider, event_id, payload, signature_ok, processed_at) VALUES ('orange_money',$1,$2,$3,now())
     ON CONFLICT (provider, event_id) DO NOTHING`,
    [body.txnid || notifToken, JSON.stringify(body), Boolean(p)],
  );
  if (!p) throw new AppError(404, 'NOT_FOUND', 'payment not found');
  return refreshStatus(p.id);
}

/** MTN MoMo callback: { referenceId?, externalId, status, financialTransactionId } */
async function handleMomoWebhook(body, secret) {
  const config = require('../../config');
  const expected = Buffer.from(config.momo.callbackSecret || '');
  const given = Buffer.from(String(secret || ''));
  const ok = expected.length > 0 && expected.length === given.length && crypto.timingSafeEqual(expected, given);
  const ref = body?.referenceId || body?.externalId;
  await db.query(
    `INSERT INTO payment_webhooks (provider, event_id, payload, signature_ok, processed_at) VALUES ('mtn_momo',$1,$2,$3,now())
     ON CONFLICT (provider, event_id) DO NOTHING`,
    [body?.financialTransactionId || ref || crypto.randomUUID(), JSON.stringify(body || {}), Boolean(ok)],
  );
  if (!ok) throw new AppError(401, 'BAD_SIGNATURE', 'invalid callback secret');
  if (!ref) throw new AppError(400, 'BAD_WEBHOOK', 'missing reference');
  // Never trust the callback body: fetch the status from MTN
  return refreshStatus(ref);
}

/** Wallet top-up (customers prepaying, drivers settling cash commissions) */
async function createTopUp({ userId, amount, method, msisdn, lang }) {
  return createPayment({ payerId: userId, method, amount, msisdn, lang, purpose: 'top_up' });
}

/** Refund to the customer's ConakryGo wallet (instant, no provider fees). */
async function refundToWallet(paymentId, amount, actorId, memo) {
  return db.tx(async (client) => {
    const { rows } = await client.query('SELECT * FROM payments WHERE id=$1 FOR UPDATE', [paymentId]);
    const p = rows[0];
    if (!p) throw new AppError(404, 'NOT_FOUND', 'payment not found');
    if (!['succeeded', 'partially_refunded'].includes(p.status)) throw new AppError(409, 'NOT_REFUNDABLE', 'Payment not refundable');
    const remaining = Number(p.amount) - Number(p.refunded_amount);
    if (amount > remaining) throw new AppError(400, 'REFUND_TOO_LARGE', `Max refundable ${remaining}`);
    const wallet = await ledger.getOrCreateWallet(client, { userId: p.payer_id });
    await ledger.postEntry(client, { wallet, direction: 'credit', reason: 'refund', amount, tripId: p.trip_id, orderId: p.order_id, paymentId, memo, createdBy: actorId });
    const refunded = Number(p.refunded_amount) + amount;
    const status = refunded >= Number(p.amount) ? 'refunded' : 'partially_refunded';
    const { rows: upd } = await client.query(`UPDATE payments SET refunded_amount=$2, status=$3 WHERE id=$1 RETURNING *`, [paymentId, refunded, status]);
    return upd[0];
  });
}

/** Background reconciliation for payments whose webhook never arrived */
async function reconcilePending() {
  const stale = await db.many(
    `SELECT id FROM payments WHERE status IN ('pending','processing') AND method IN ('orange_money','mtn_momo')
       AND created_at < now() - interval '45 seconds' AND created_at > now() - interval '2 hours' LIMIT 50`,
  );
  for (const { id } of stale) {
    await refreshStatus(id).catch((err) => logger.warn({ err: err.message, id }, 'reconcile failed'));
  }
  // Expire very old pending payments
  await db.query(`UPDATE payments SET status='cancelled', failure_reason='expired' WHERE status IN ('pending','processing')
                  AND method IN ('orange_money','mtn_momo') AND created_at < now() - interval '2 hours'`);
}

module.exports = { createPayment, createTopUp, refreshStatus, handleOrangeWebhook, handleMomoWebhook, refundToWallet, reconcilePending, onPaymentFinal, METHOD_LABEL };
