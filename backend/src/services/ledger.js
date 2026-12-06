'use strict';

const { AppError } = require('../lib/errors');

/**
 * Wallet ledger. All writes happen inside the caller's transaction (client) and lock
 * the wallet row, so concurrent completions cannot corrupt balances.
 */
async function getOrCreateWallet(client, { userId = null, merchantId = null }) {
  const col = userId ? 'owner_user' : 'owner_merchant';
  const id = userId || merchantId;
  const existing = await client.query(`SELECT * FROM wallets WHERE ${col} = $1 FOR UPDATE`, [id]);
  if (existing.rows[0]) return existing.rows[0];
  const created = await client.query(
    `INSERT INTO wallets (${col}) VALUES ($1) ON CONFLICT (${col}) DO UPDATE SET updated_at = now() RETURNING *`,
    [id],
  );
  return created.rows[0];
}

/**
 * postEntry(client, { wallet, direction, reason, amount, tripId, orderId, paymentId, payoutId, memo, createdBy, allowNegative })
 */
async function postEntry(client, e) {
  if (!Number.isInteger(e.amount) || e.amount <= 0) throw new AppError(400, 'INVALID_AMOUNT', 'Amount must be a positive integer');
  const { rows } = await client.query('SELECT balance FROM wallets WHERE id = $1 FOR UPDATE', [e.wallet.id]);
  const current = Number(rows[0].balance);
  const next = e.direction === 'credit' ? current + e.amount : current - e.amount;
  if (next < 0 && !e.allowNegative) throw new AppError(402, 'INSUFFICIENT_FUNDS', 'Insufficient wallet balance');

  await client.query('UPDATE wallets SET balance = $1, updated_at = now() WHERE id = $2', [next, e.wallet.id]);
  const entry = await client.query(
    `INSERT INTO ledger_entries (wallet_id, direction, reason, amount, balance_after, trip_id, order_id, payment_id, payout_id, memo, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [e.wallet.id, e.direction, e.reason, e.amount, next, e.tripId || null, e.orderId || null, e.paymentId || null,
      e.payoutId || null, e.memo || null, e.createdBy || null],
  );
  return entry.rows[0];
}

/**
 * Settle a completed trip into the driver's wallet.
 *  - cash: driver already holds the fare → debit platform commission (may go negative;
 *    drivers settle via mobile money top-up, enforced by drivers.cash_limit).
 *  - mobile money / wallet: platform holds the fare → credit driver earning.
 */
async function settleTrip(client, trip, { paymentId = null } = {}) {
  const wallet = await getOrCreateWallet(client, { userId: trip.driver_id });
  const fare = Number(trip.final_fare);
  const commission = Math.round((fare * Number(trip.commission_pct)) / 100);
  if (trip.payment_method === 'cash') {
    if (commission > 0) {
      await postEntry(client, { wallet, direction: 'debit', reason: 'commission', amount: commission, tripId: trip.id, allowNegative: true, memo: `Commission ${trip.code} (espèces)` });
    }
  } else {
    const earning = fare - commission;
    if (earning > 0) await postEntry(client, { wallet, direction: 'credit', reason: 'trip_earning', amount: earning, tripId: trip.id, paymentId, memo: `Course ${trip.code}` });
  }
  if (Number(trip.tip) > 0) {
    await postEntry(client, { wallet, direction: 'credit', reason: 'tip', amount: Number(trip.tip), tripId: trip.id });
  }
  return wallet;
}

/** Settle a delivered order into the merchant wallet (subtotal minus commission). */
async function settleOrder(client, order, merchantCommissionPct) {
  const wallet = await getOrCreateWallet(client, { merchantId: order.merchant_id });
  const commission = Math.round((Number(order.subtotal) * Number(merchantCommissionPct)) / 100);
  const net = Number(order.subtotal) - commission;
  if (order.payment_method === 'cash') {
    // Driver collected cash for the whole order and pays the merchant at pickup → merchant owes commission.
    if (commission > 0) await postEntry(client, { wallet, direction: 'debit', reason: 'commission', amount: commission, orderId: order.id, allowNegative: true, memo: `Commission ${order.code}` });
  } else if (net > 0) {
    await postEntry(client, { wallet, direction: 'credit', reason: 'order_settlement', amount: net, orderId: order.id, memo: `Commande ${order.code}` });
  }
  return wallet;
}

module.exports = { getOrCreateWallet, postEntry, settleTrip, settleOrder };
