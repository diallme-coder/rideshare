'use strict';

/**
 * Orange Money Web Payment (Orange Developer API).
 *
 * Flow:
 *  1. POST /oauth/v3/token (client credentials) → access_token (~1h)
 *  2. POST /orange-money-webpay/{country}/v1/webpayment → { payment_url, pay_token, notif_token }
 *  3. Customer confirms on payment_url (in-app WebView / browser) with their OM PIN
 *  4. Orange POSTs { status, notif_token, txnid } to notif_url
 *  5. We verify notif_token AND re-check with /transactionstatus before marking paid.
 *     Never trust the browser return_url alone.
 */
const config = require('../../config');

let token = { value: null, exp: 0 };

async function accessToken() {
  if (token.value && token.exp > Date.now() + 60000) return token.value;
  const { baseUrl, clientId, clientSecret } = config.orangeMoney;
  if (!clientId || !clientSecret) throw new Error('Orange Money is not configured');
  const res = await fetch(`${baseUrl}/oauth/v3/token`, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${clientId}:${clientSecret}`).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Orange token HTTP ${res.status}`);
  const data = await res.json();
  token = { value: data.access_token, exp: Date.now() + Number(data.expires_in || 3600) * 1000 };
  return token.value;
}

function endpoint(path) {
  const { baseUrl, countryPath } = config.orangeMoney;
  return `${baseUrl}/orange-money-webpay/${countryPath}/v1/${path}`;
}

/** Start a web payment. orderId must be unique per attempt (we use the payment id). */
async function initiate({ orderId, amount, lang = 'fr', reference = 'ConakryGo' }) {
  const t = await accessToken();
  const base = config.publicBaseUrl;
  const res = await fetch(endpoint('webpayment'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      merchant_key: config.orangeMoney.merchantKey,
      currency: config.orangeMoney.currency,
      order_id: orderId,
      amount,
      return_url: `${base}/pay/return?pid=${orderId}`,
      cancel_url: `${base}/pay/cancel?pid=${orderId}`,
      notif_url: `${base}/api/v1/payments/webhooks/orange-money`,
      lang,
      reference,
    }),
    signal: AbortSignal.timeout(20000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.payment_url) {
    const err = new Error(data.message || `Orange webpayment HTTP ${res.status}`);
    err.raw = data;
    throw err;
  }
  return { paymentUrl: data.payment_url, payToken: data.pay_token, notifToken: data.notif_token, raw: data };
}

/** Authoritative status check: INITIATED | PENDING | EXPIRED | SUCCESS | FAILED */
async function transactionStatus({ orderId, amount, payToken }) {
  const t = await accessToken();
  const res = await fetch(endpoint('transactionstatus'), {
    method: 'POST',
    headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ order_id: orderId, amount, pay_token: payToken }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Orange status HTTP ${res.status}`);
  return { status: data.status, txnid: data.txnid, raw: data };
}

function mapStatus(s) {
  switch (String(s || '').toUpperCase()) {
    case 'SUCCESS': return 'succeeded';
    case 'FAILED': return 'failed';
    case 'EXPIRED': return 'cancelled';
    default: return 'processing';
  }
}

module.exports = { initiate, transactionStatus, mapStatus };
