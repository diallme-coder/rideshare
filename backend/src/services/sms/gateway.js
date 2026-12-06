'use strict';

const config = require('../../config');
const logger = require('../../lib/logger');
const db = require('../../db');

/**
 * Outbound SMS with pluggable providers. All messages are logged to sms_messages.
 *   console        – dev: logs to stdout
 *   orange         – Orange SMS API (developer.orange.com, Guinea sender address)
 *   africastalking – Africa's Talking bulk SMS
 *   twilio         – Twilio Messaging
 */
let orangeToken = { value: null, exp: 0 };

async function orangeAccessToken() {
  if (orangeToken.value && orangeToken.exp > Date.now() + 60000) return orangeToken.value;
  const { clientId, clientSecret } = config.sms.orange;
  const res = await fetch('https://api.orange.com/oauth/v3/token', {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${clientId}:${clientSecret}`).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) throw new Error(`Orange SMS token HTTP ${res.status}`);
  const data = await res.json();
  orangeToken = { value: data.access_token, exp: Date.now() + data.expires_in * 1000 };
  return orangeToken.value;
}

const providers = {
  async console(phone, body) {
    logger.info({ to: phone, body }, '📱 SMS (console provider)');
    return { id: `console-${Date.now()}` };
  },

  async orange(phone, body) {
    const token = await orangeAccessToken();
    const sender = config.sms.orange.senderAddress;
    const res = await fetch(`https://api.orange.com/smsmessaging/v1/outbound/${encodeURIComponent(sender)}/requests`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        outboundSMSMessageRequest: {
          address: `tel:${phone}`,
          senderAddress: sender,
          senderName: config.sms.senderId,
          outboundSMSTextMessage: { message: body },
        },
      }),
    });
    if (!res.ok) throw new Error(`Orange SMS HTTP ${res.status}`);
    const data = await res.json();
    return { id: data.outboundSMSMessageRequest?.resourceURL || null };
  },

  async africastalking(phone, body) {
    const { username, apiKey } = config.sms.africastalking;
    const res = await fetch('https://api.africastalking.com/version1/messaging', {
      method: 'POST',
      headers: { apiKey, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ username, to: phone, message: body, from: config.sms.senderId }),
    });
    if (!res.ok) throw new Error(`Africa's Talking HTTP ${res.status}`);
    const data = await res.json();
    return { id: data.SMSMessageData?.Recipients?.[0]?.messageId || null };
  },

  async twilio(phone, body) {
    const { accountSid, authToken, from } = config.sms.twilio;
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: 'Basic ' + Buffer.from(`${accountSid}:${authToken}`).toString('base64'),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ To: phone, From: from, Body: body }),
    });
    if (!res.ok) throw new Error(`Twilio HTTP ${res.status}`);
    const data = await res.json();
    return { id: data.sid };
  },
};

async function sendSms(phone, body, { tripId = null, intent = null } = {}) {
  const provider = providers[config.sms.provider] || providers.console;
  let providerId = null;
  let status = 'sent';
  try {
    ({ id: providerId } = await provider(phone, body));
  } catch (err) {
    status = 'failed';
    logger.error({ err: err.message, provider: config.sms.provider }, 'sms send failed');
  }
  await db.query(
    `INSERT INTO sms_messages (direction, phone, body, intent, trip_id, provider, provider_id, delivery_status)
     VALUES ('outbound',$1,$2,$3,$4,$5,$6,$7)`,
    [phone, body, intent, tripId, config.sms.provider, providerId, status],
  ).catch((err) => logger.warn({ err: err.message }, 'sms log failed'));
  return { status, providerId };
}

module.exports = { sendSms };
