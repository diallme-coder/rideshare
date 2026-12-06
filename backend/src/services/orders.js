'use strict';

/**
 * Food & shopping orders.
 *   customer places order → (pays by mobile money/wallet, or cash on delivery)
 *   merchant accepts → delivery trip is created and dispatched while the food is prepared
 *   driver picks up (trip in_progress → order picked_up) → delivers (trip completed → order delivered)
 */
const db = require('../db');
const { AppError } = require('../lib/errors');
const { formatGnf } = require('../lib/money');
const maps = require('./maps');
const pricing = require('./pricing');
const ledger = require('./ledger');
const payments = require('./payments');
const realtime = require('./realtime');
const { notify } = require('./notifications');

const MERCHANT_TRANSITIONS = {
  pending: ['accepted', 'rejected'],
  accepted: ['preparing', 'ready', 'cancelled'],
  preparing: ['ready', 'cancelled'],
};

async function quoteOrder({ merchantId, items, delivery, kind }) {
  const merchant = await db.one(`SELECT * FROM merchants WHERE id=$1 AND status='active'`, [merchantId]);
  if (!merchant) throw new AppError(404, 'NOT_FOUND', 'merchant not found');
  if (!merchant.is_open) throw new AppError(409, 'MERCHANT_CLOSED', 'Ce commerce est fermé');

  let subtotal = 0;
  const lines = [];
  if (items?.length) {
    const products = await db.many(
      'SELECT * FROM products WHERE merchant_id=$1 AND id = ANY($2) AND is_available', [merchantId, items.map((i) => i.productId)]);
    const byId = new Map(products.map((p) => [p.id, p]));
    for (const it of items) {
      const p = byId.get(it.productId);
      if (!p) throw new AppError(400, 'PRODUCT_UNAVAILABLE', 'Un article n\'est plus disponible', { productId: it.productId });
      if (p.stock !== null && p.stock < it.quantity) throw new AppError(409, 'OUT_OF_STOCK', `${p.name_fr}: stock insuffisant`);
      subtotal += Number(p.price) * it.quantity;
      lines.push({ product: p, quantity: it.quantity, options: it.options || [] });
    }
  }
  if (kind === 'food' && subtotal < Number(merchant.min_order)) {
    throw new AppError(400, 'BELOW_MIN_ORDER', `Commande minimum ${formatGnf(Number(merchant.min_order))}`);
  }
  const rule = await db.one(`SELECT * FROM pricing_rules WHERE service=$1 AND zone_id IS NULL AND is_active`, [kind]);
  const route = await maps.route({ lat: merchant.lat, lng: merchant.lng }, delivery, { vehicle: 'moto' });
  const { deliveryFee, serviceFee } = pricing.deliveryFee(rule, route.distanceM, subtotal);
  return { merchant, lines, subtotal, deliveryFee, serviceFee, total: subtotal + deliveryFee + serviceFee, route };
}

async function createOrder({ customerId, merchantId, items, delivery, paymentMethod, msisdn, notes, shoppingList, kind = 'food', lang = 'fr', channel = 'app' }) {
  const q = await quoteOrder({ merchantId, items, delivery, kind });
  const order = await db.tx(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO orders (merchant_id, customer_id, kind, channel, subtotal, delivery_fee, service_fee, total, payment_method,
          delivery_address, delivery_lat, delivery_lng, notes, shopping_list)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
      [merchantId, customerId, kind, channel, q.subtotal, q.deliveryFee, q.serviceFee, q.total, paymentMethod,
        delivery.address, delivery.lat, delivery.lng, notes || null, shoppingList || null],
    );
    for (const l of q.lines) {
      await client.query(
        `INSERT INTO order_items (order_id, product_id, name, unit_price, quantity, options) VALUES ($1,$2,$3,$4,$5,$6)`,
        [rows[0].id, l.product.id, lang === 'en' ? l.product.name_en : l.product.name_fr, l.product.price, l.quantity, JSON.stringify(l.options)],
      );
      if (l.product.stock !== null) await client.query('UPDATE products SET stock = stock - $2 WHERE id=$1', [l.product.id, l.quantity]);
    }
    return rows[0];
  });

  let action = { type: 'none' };
  if (paymentMethod !== 'cash') {
    ({ action } = await payments.createPayment({
      orderId: order.id, payerId: customerId, method: paymentMethod, amount: q.total, msisdn, lang,
      idempotencyKey: `order:${order.id}:${paymentMethod}`,
    }));
  } else {
    await announceToMerchant(order);
  }
  return { order, action };
}

async function announceToMerchant(order) {
  realtime.emitToMerchant(order.merchant_id, 'order:new', { orderId: order.id, code: order.code, total: order.total });
  const staff = await db.many(
    `SELECT owner_id AS id FROM merchants WHERE id=$1 UNION SELECT user_id FROM merchant_staff WHERE merchant_id=$1`, [order.merchant_id]);
  for (const s of staff) await notify(s.id, 'order.new', { code: order.code, total: formatGnf(Number(order.total)) }, { data: { orderId: order.id } });
}

/** Merchant portal status changes */
async function merchantTransition(orderId, merchantId, to, user, { reason } = {}) {
  const order = await db.one('SELECT * FROM orders WHERE id=$1 AND merchant_id=$2', [orderId, merchantId]);
  if (!order) throw new AppError(404, 'NOT_FOUND', 'order not found');
  if (!MERCHANT_TRANSITIONS[order.status]?.includes(to)) throw new AppError(409, 'INVALID_TRANSITION', `${order.status} → ${to}`);
  if (order.payment_method !== 'cash' && order.payment_status !== 'succeeded' && to === 'accepted') {
    throw new AppError(409, 'AWAITING_PAYMENT', 'Paiement en attente');
  }

  const col = { accepted: 'accepted_at', ready: 'ready_at', rejected: 'cancelled_at', cancelled: 'cancelled_at' }[to];
  const updated = await db.one(
    `UPDATE orders SET status=$2 ${col ? `, ${col}=now()` : ''}, cancel_reason = coalesce($3, cancel_reason) WHERE id=$1 RETURNING *`,
    [orderId, to, reason || null],
  );

  if (to === 'accepted') await createDeliveryTrip(updated);
  if (['rejected', 'cancelled'].includes(to)) await refundIfPaid(updated, user);
  await notify(order.customer_id, 'order.status', { code: order.code, status: statusLabel(to) }, { data: { orderId } });
  realtime.emitToUser(order.customer_id, 'order:updated', { orderId, status: to });
  return updated;
}

async function createDeliveryTrip(order) {
  const merchant = await db.one('SELECT * FROM merchants WHERE id=$1', [order.merchant_id]);
  const { createTrip } = require('./trips');
  const prepaid = order.payment_method !== 'cash';
  const trip = await createTrip({
    customerId: order.customer_id, service: order.kind, channel: order.channel,
    pickup: { address: merchant.address, landmark: merchant.landmark || merchant.name, lat: merchant.lat, lng: merchant.lng },
    dropoff: { address: order.delivery_address, lat: order.delivery_lat, lng: order.delivery_lng },
    paymentMethod: order.payment_method, notes: `Commande ${order.code} — ${merchant.name}`,
  });
  await db.query('UPDATE orders SET trip_id=$2 WHERE id=$1', [order.id, trip.id]);
  // Delivery fee is part of the prepaid order: the trip itself is already paid
  if (prepaid) await db.query(`UPDATE trips SET payment_status='succeeded', estimated_fare=$2 WHERE id=$1`, [trip.id, order.delivery_fee]);
  else await db.query('UPDATE trips SET estimated_fare=$2 WHERE id=$1', [trip.id, order.delivery_fee]);
  return trip;
}

/** Called by trips.afterTransition for delivery legs */
async function onDeliveryTripChange(trip, to) {
  const order = await db.one('SELECT * FROM orders WHERE trip_id=$1', [trip.id]);
  if (!order) return;
  let status = null;
  if (to === 'in_progress') status = 'picked_up';
  if (to === 'completed') status = 'delivered';
  if (to === 'no_driver_found') status = null; // ops gets alerted; merchant keeps the order
  if (!status) return;

  await db.tx(async (client) => {
    await client.query(`UPDATE orders SET status=$2 ${status === 'delivered' ? ', delivered_at=now()' : ''} WHERE id=$1`, [order.id, status]);
    if (status === 'delivered') {
      if (order.payment_method === 'cash') {
        await client.query(
          `INSERT INTO payments (order_id, payer_id, method, amount, status, idempotency_key, completed_at)
           VALUES ($1,$2,'cash',$3,'succeeded',$4,now()) ON CONFLICT (idempotency_key) DO NOTHING`,
          [order.id, order.customer_id, Number(order.total) - Number(order.delivery_fee), `cash:order:${order.id}`]);
        await client.query(`UPDATE orders SET payment_status='succeeded' WHERE id=$1`, [order.id]);
      }
      const m = await client.query('SELECT commission_pct FROM merchants WHERE id=$1', [order.merchant_id]);
      await ledger.settleOrder(client, order, m.rows[0].commission_pct);
    }
  });
  realtime.emitToMerchant(order.merchant_id, 'order:updated', { orderId: order.id, status });
  await notify(order.customer_id, 'order.status', { code: order.code, status: statusLabel(status) }, { data: { orderId: order.id } });
}

async function refundIfPaid(order, user) {
  if (order.payment_status !== 'succeeded') return;
  const p = await db.one(`SELECT id, amount FROM payments WHERE order_id=$1 AND status='succeeded' LIMIT 1`, [order.id]);
  if (p) await payments.refundToWallet(p.id, Number(p.amount), user?.id || null, `Commande ${order.code} annulée`);
}

function statusLabel(s) {
  return { accepted: 'Commande acceptée', preparing: 'En préparation', ready: 'Prête — un livreur arrive', picked_up: 'En route vers vous',
    delivered: 'Livrée. Bon appétit !', rejected: 'Refusée par le commerce', cancelled: 'Annulée' }[s] || s;
}

module.exports = { quoteOrder, createOrder, merchantTransition, onDeliveryTripChange, announceToMerchant, MERCHANT_TRANSITIONS };
