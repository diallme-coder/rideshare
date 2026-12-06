'use strict';

/**
 * Customer complaints (disputes) attached to the trip or order they concern.
 *
 * Who sees what (staff always see everything):
 *   - the person who complained ('opener'): the complaint, their own messages, staff replies meant for them;
 *   - the people it is about ('involved'): the driver of the trip — or of the order's delivery — and the
 *     merchant's owner/staff: the complaint, their own messages, staff replies meant for them.
 * The other side's messages stay between them and support. Safety reports are not shown in detail to the
 * person reported (only that a report is under review), so the reporter is protected.
 */
const db = require('../db');

const CATEGORY = {
  fr: { overcharge: 'Prix facturé', lost_item: 'Objet perdu', safety: 'Sécurité', driver_behavior: 'Comportement du chauffeur', customer_behavior: 'Comportement du client',
    payment_issue: 'Paiement', damaged_package: 'Colis endommagé', missing_items: 'Articles manquants', late_delivery: 'Retard de livraison', other: 'Autre' },
  en: { overcharge: 'Fare charged', lost_item: 'Lost item', safety: 'Safety', driver_behavior: 'Driver behaviour', customer_behavior: 'Customer behaviour',
    payment_issue: 'Payment', damaged_package: 'Damaged package', missing_items: 'Missing items', late_delivery: 'Late delivery', other: 'Other' },
};

/** How `userId` relates to a dispute: 'staff' | 'opener' | 'involved' | null. */
async function relation(dispute, user, perms) {
  if (perms?.has?.('disputes.read')) return 'staff';
  if (dispute.opened_by === user.id) return 'opener';
  if (dispute.against_user === user.id) return 'involved';
  const r = await db.one(
    `SELECT 1 AS ok WHERE
       EXISTS (SELECT 1 FROM trips t WHERE t.id = $1 AND t.driver_id = $3)
    OR EXISTS (SELECT 1 FROM orders o JOIN trips t ON t.id = o.trip_id WHERE o.id = $2 AND t.driver_id = $3)
    OR EXISTS (SELECT 1 FROM merchants m LEFT JOIN merchant_staff s ON s.merchant_id = m.id AND s.user_id = $3
                WHERE m.id = $4 AND (m.owner_id = $3 OR s.user_id IS NOT NULL))`,
    [dispute.trip_id, dispute.order_id, user.id, dispute.against_merchant]);
  return r ? 'involved' : null;
}

/** Messages a relation may read. */
function messageFilter(rel) {
  if (rel === 'staff') return 'TRUE';
  if (rel === 'opener') return `NOT m.is_internal AND m.audience IN ('all','opener')`;
  return `NOT m.is_internal AND m.audience IN ('all','involved')`;
}

async function messagesFor(dispute, rel, viewerId) {
  return db.many(
    `SELECT m.id, m.body, m.attachments, m.audience, m.is_internal, m.created_at, u.full_name AS author, u.role AS author_role,
            (m.author_id = $2) AS mine, (u.role NOT IN ('customer','driver','merchant_owner','merchant_staff')) AS is_staff
       FROM dispute_messages m JOIN users u ON u.id = m.author_id
      WHERE m.dispute_id = $1 AND (${messageFilter(rel)}) ORDER BY m.created_at`, [dispute.id, viewerId]);
}

/** A dispute as `rel` may see it. */
async function present(d, rel, viewerId, lang = 'fr') {
  const hidden = rel === 'involved' && d.category === 'safety';
  return {
    id: d.id, code: d.code, trip_id: d.trip_id, order_id: d.order_id, category: d.category,
    category_label: CATEGORY[lang === 'en' ? 'en' : 'fr'][d.category] || d.category,
    status: d.status, priority: rel === 'staff' ? d.priority : undefined,
    description: hidden ? null : d.description,
    evidence_urls: hidden || rel === 'involved' ? [] : d.evidence_urls,
    protected: hidden,
    resolution: d.resolution, refund_amount: rel === 'involved' ? undefined : d.refund_amount,
    created_at: d.created_at, resolved_at: d.resolved_at,
    side: rel, opened_by_role: d.opened_by_role,
    can_reply: !hidden && rel !== 'staff' && !['resolved', 'rejected'].includes(d.status),
    messages: hidden ? [] : await messagesFor(d, rel, viewerId),
  };
}

const BASE = `SELECT d.*, ou.role AS opened_by_role FROM disputes d JOIN users ou ON ou.id = d.opened_by`;

/** Complaints about a trip, including those on the order it delivers. */
async function forTrip(tripId, user, perms, lang) {
  const rows = await db.many(`${BASE} WHERE d.trip_id = $1 OR d.order_id IN (SELECT id FROM orders WHERE trip_id = $1) ORDER BY d.created_at`, [tripId]);
  const out = [];
  for (const d of rows) {
    const rel = await relation(d, user, perms);
    if (rel) out.push(await present(d, rel, user.id, lang));
  }
  return out;
}

/** Complaints about an order, including those on its delivery trip. */
async function forOrder(orderId, user, perms, lang) {
  const rows = await db.many(
    `${BASE} WHERE d.order_id = $1 OR d.trip_id = (SELECT trip_id FROM orders WHERE id = $1) ORDER BY d.created_at`, [orderId]);
  const out = [];
  for (const d of rows) {
    const rel = await relation(d, user, perms);
    if (rel) out.push(await present(d, rel, user.id, lang));
  }
  return out;
}

/** Driver(s)/merchant user ids a new complaint is about (for notifications). */
async function involvedUsers(d) {
  const rows = await db.many(
    `SELECT DISTINCT uid FROM (
        SELECT d.against_user AS uid FROM disputes d WHERE d.id = $1 AND d.against_user IS NOT NULL
        UNION SELECT t.driver_id FROM disputes d JOIN orders o ON o.id = d.order_id JOIN trips t ON t.id = o.trip_id WHERE d.id = $1 AND t.driver_id IS NOT NULL
        UNION SELECT m.owner_id FROM disputes d JOIN merchants m ON m.id = d.against_merchant WHERE d.id = $1
      ) x WHERE uid IS NOT NULL AND uid <> (SELECT opened_by FROM disputes WHERE id = $1)`, [d.id]);
  return rows.map((r) => r.uid);
}

module.exports = { relation, present, forTrip, forOrder, involvedUsers, messagesFor, CATEGORY };
