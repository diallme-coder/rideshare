'use strict';

/**
 * MTN Mobile Money Open API (momodeveloper.mtn.com).
 *  Collections:   POST /collection/v1_0/requesttopay  (202 Accepted, async)
 *                 GET  /collection/v1_0/requesttopay/{referenceId}
 *  Disbursements: POST /disbursement/v1_0/transfer     (driver / merchant payouts)
 *                 GET  /disbursement/v1_0/transfer/{referenceId}
 * X-Target-Environment is 'sandbox' for testing and 'mtnguineaconakry' in production.
 * The customer approves the push prompt on their phone with their MoMo PIN.
 */
const config = require('../../config');

const tokens = { collection: { value: null, exp: 0 }, disbursement: { value: null, exp: 0 } };

function product(name) {
  const p = config.momo[name];
  if (!p.subscriptionKey || !p.apiUser || !p.apiKey) throw new Error(`MTN MoMo ${name} is not configured`);
  return p;
}

async function accessToken(name) {
  const cached = tokens[name];
  if (cached.value && cached.exp > Date.now() + 60000) return cached.value;
  const p = product(name);
  const res = await fetch(`${config.momo.baseUrl}/${name}/token/`, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${p.apiUser}:${p.apiKey}`).toString('base64'),
      'Ocp-Apim-Subscription-Key': p.subscriptionKey,
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`MoMo ${name} token HTTP ${res.status}`);
  const data = await res.json();
  tokens[name] = { value: data.access_token, exp: Date.now() + Number(data.expires_in || 3600) * 1000 };
  return tokens[name].value;
}

function headers(name, t, referenceId) {
  const h = {
    Authorization: `Bearer ${t}`,
    'X-Target-Environment': config.momo.targetEnv,
    'Ocp-Apim-Subscription-Key': product(name).subscriptionKey,
    'Content-Type': 'application/json',
  };
  if (referenceId) h['X-Reference-Id'] = referenceId;
  // Callback URL must match the host registered with MTN and must not be sent in sandbox
  if (referenceId && config.momo.targetEnv !== 'sandbox') {
    h['X-Callback-Url'] = `${config.publicBaseUrl}/api/v1/payments/webhooks/mtn-momo?secret=${encodeURIComponent(config.momo.callbackSecret)}`;
  }
  return h;
}

/** MSISDN without '+' as MTN expects (e.g. 224661234567) */
const msisdn = (e164) => String(e164).replace(/^\+/, '');

async function requestToPay({ referenceId, amount, phone, externalId, message }) {
  const t = await accessToken('collection');
  const res = await fetch(`${config.momo.baseUrl}/collection/v1_0/requesttopay`, {
    method: 'POST',
    headers: headers('collection', t, referenceId),
    body: JSON.stringify({
      amount: String(amount),
      currency: config.momo.currency,
      externalId,
      payer: { partyIdType: 'MSISDN', partyId: msisdn(phone) },
      payerMessage: (message || 'ConakryGo').slice(0, 160),
      payeeNote: `ConakryGo ${externalId}`.slice(0, 160),
    }),
    signal: AbortSignal.timeout(20000),
  });
  if (res.status !== 202) {
    const body = await res.text();
    throw new Error(`MoMo requesttopay HTTP ${res.status}: ${body.slice(0, 200)}`);
  }
  return { referenceId };
}

/** → { status: PENDING | SUCCESSFUL | FAILED, financialTransactionId, reason } */
async function requestToPayStatus(referenceId) {
  const t = await accessToken('collection');
  const res = await fetch(`${config.momo.baseUrl}/collection/v1_0/requesttopay/${referenceId}`, {
    headers: headers('collection', t), signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`MoMo status HTTP ${res.status}`);
  return res.json();
}

async function transfer({ referenceId, amount, phone, externalId, note }) {
  const t = await accessToken('disbursement');
  const res = await fetch(`${config.momo.baseUrl}/disbursement/v1_0/transfer`, {
    method: 'POST',
    headers: headers('disbursement', t, referenceId),
    body: JSON.stringify({
      amount: String(amount),
      currency: config.momo.currency,
      externalId,
      payee: { partyIdType: 'MSISDN', partyId: msisdn(phone) },
      payerMessage: (note || 'ConakryGo payout').slice(0, 160),
      payeeNote: (note || 'ConakryGo payout').slice(0, 160),
    }),
    signal: AbortSignal.timeout(20000),
  });
  if (res.status !== 202) throw new Error(`MoMo transfer HTTP ${res.status}`);
  return { referenceId };
}

async function transferStatus(referenceId) {
  const t = await accessToken('disbursement');
  const res = await fetch(`${config.momo.baseUrl}/disbursement/v1_0/transfer/${referenceId}`, {
    headers: headers('disbursement', t), signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`MoMo transfer status HTTP ${res.status}`);
  return res.json();
}

function mapStatus(s) {
  switch (String(s || '').toUpperCase()) {
    case 'SUCCESSFUL': return 'succeeded';
    case 'FAILED': case 'REJECTED': return 'failed';
    case 'TIMEOUT': case 'EXPIRED': return 'cancelled';
    default: return 'processing';
  }
}

module.exports = { requestToPay, requestToPayStatus, transfer, transferStatus, mapStatus };
