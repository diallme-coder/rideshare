'use strict';

/**
 * Driver & merchant payouts.
 *  request → funds are held (wallet debited) → finance approves →
 *    MTN MoMo: automatic Disbursement transfer, then polled to paid/failed
 *    Orange Money: paid from the OM merchant back-office; finance records the reference
 *  reject / failure → funds returned to the wallet.
 */
const crypto = require('crypto');
const db = require('../db');
const logger = require('../lib/logger');
const { AppError } = require('../lib/errors');
const ledger = require('./ledger');
const mtnMomo = require('./payments/mtnMomo');

async function requestPayout({ userId = null, merchantId = null, amount, method, msisdn }) {
  return db.tx(async (client) => {
    const wallet = await ledger.getOrCreateWallet(client, { userId, merchantId });
    if (Number(wallet.balance) < amount) throw new AppError(402, 'INSUFFICIENT_FUNDS', 'Solde insuffisant');
    const pending = await client.query(`SELECT 1 FROM payouts WHERE wallet_id=$1 AND status IN ('requested','approved','processing')`, [wallet.id]);
    if (pending.rows.length) throw new AppError(409, 'PAYOUT_PENDING', 'Un retrait est déjà en cours');
    const { rows } = await client.query(
      `INSERT INTO payouts (wallet_id, amount, method, msisdn) VALUES ($1,$2,$3,$4) RETURNING *`, [wallet.id, amount, method, msisdn]);
    await ledger.postEntry(client, { wallet, direction: 'debit', reason: 'payout', amount, payoutId: rows[0].id, memo: 'Retrait demandé' });
    return rows[0];
  });
}

async function returnFunds(client, payout, memo) {
  const { rows } = await client.query('SELECT * FROM wallets WHERE id=$1', [payout.wallet_id]);
  await ledger.postEntry(client, { wallet: rows[0], direction: 'credit', reason: 'adjustment', amount: Number(payout.amount), payoutId: payout.id, memo });
}

async function reviewPayout(payoutId, actorId, { approve, reason, providerReference }) {
  const payout = await db.tx(async (client) => {
    const { rows } = await client.query('SELECT * FROM payouts WHERE id=$1 FOR UPDATE', [payoutId]);
    const p = rows[0];
    if (!p) throw new AppError(404, 'NOT_FOUND', 'payout not found');
    // Orange Money payouts are confirmed manually once paid from the OM back-office
    if (p.status === 'processing' && p.method === 'orange_money' && approve && providerReference) {
      const u = await client.query(`UPDATE payouts SET status='paid', provider_reference=$2 WHERE id=$1 RETURNING *`, [p.id, providerReference]);
      return u.rows[0];
    }
    if (p.status !== 'requested') throw new AppError(409, 'ALREADY_REVIEWED', `Payout is ${p.status}`);
    if (!approve) {
      await returnFunds(client, p, `Retrait refusé: ${reason || ''}`);
      const u = await client.query(`UPDATE payouts SET status='rejected', failure_reason=$2, reviewed_by=$3, reviewed_at=now() WHERE id=$1 RETURNING *`, [p.id, reason || null, actorId]);
      return u.rows[0];
    }
    const u = await client.query(`UPDATE payouts SET status=$2, reviewed_by=$3, reviewed_at=now() WHERE id=$1 RETURNING *`,
      [p.id, p.method === 'mtn_momo' ? 'approved' : 'processing', actorId]);
    return u.rows[0];
  });

  if (payout.status === 'approved' && payout.method === 'mtn_momo') {
    const referenceId = crypto.randomUUID();
    try {
      await mtnMomo.transfer({ referenceId, amount: Number(payout.amount), phone: payout.msisdn, externalId: payout.id, note: 'ConakryGo' });
      await db.query(`UPDATE payouts SET status='processing', provider_reference=$2 WHERE id=$1`, [payout.id, referenceId]);
    } catch (err) {
      logger.error({ err: err.message }, 'momo transfer failed');
      await failPayout(payout.id, err.message);
    }
  }
  return db.one('SELECT * FROM payouts WHERE id=$1', [payout.id]);
}

async function failPayout(id, reason) {
  await db.tx(async (client) => {
    const { rows } = await client.query(`UPDATE payouts SET status='failed', failure_reason=$2 WHERE id=$1 AND status IN ('approved','processing') RETURNING *`, [id, String(reason).slice(0, 300)]);
    if (rows[0]) await returnFunds(client, rows[0], 'Retrait échoué — fonds restitués');
  });
}

/** Poll MoMo disbursements in flight */
async function reconcilePayouts() {
  const inflight = await db.many(`SELECT * FROM payouts WHERE status='processing' AND method='mtn_momo' AND provider_reference IS NOT NULL LIMIT 30`);
  for (const p of inflight) {
    try {
      const r = await mtnMomo.transferStatus(p.provider_reference);
      const s = mtnMomo.mapStatus(r.status);
      if (s === 'succeeded') await db.query(`UPDATE payouts SET status='paid' WHERE id=$1`, [p.id]);
      else if (s === 'failed' || s === 'cancelled') await failPayout(p.id, r.reason || r.status);
    } catch (err) {
      logger.warn({ err: err.message, id: p.id }, 'payout reconcile failed');
    }
  }
}

module.exports = { requestPayout, reviewPayout, reconcilePayouts };
