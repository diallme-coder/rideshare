'use strict';

const crypto = require('crypto');
const express = require('express');
const config = require('../config');
const { ah, AppError } = require('../lib/errors');
const { webhookLimiter } = require('../middleware/common');
const bot = require('../services/sms/bot');

const router = express.Router();

function secretOk(given) {
  const expected = Buffer.from(config.sms.webhookSecret || '');
  const g = Buffer.from(String(given || ''));
  return expected.length > 0 && expected.length === g.length && crypto.timingSafeEqual(expected, g);
}

/**
 * Inbound SMS webhook. Accepts the payload shapes of the supported gateways:
 *   Africa's Talking: from, text      Twilio: From, Body
 *   Orange SMS API:   inboundSMSMessageNotification.inboundSMSMessage.{senderAddress,message}
 *   Generic:          phone, message
 * Configure the gateway URL as  {PUBLIC_BASE_URL}/api/v1/sms/inbound?secret=SMS_WEBHOOK_SECRET
 */
router.post('/inbound', webhookLimiter, express.urlencoded({ extended: false }), ah(async (req, res) => {
  if (!secretOk(req.query.secret || req.headers['x-webhook-secret'])) throw new AppError(401, 'BAD_SECRET', 'invalid secret');
  const b = req.body || {};
  const orange = b.inboundSMSMessageNotification?.inboundSMSMessage;
  const phone = b.from || b.From || b.phone || orange?.senderAddress?.replace(/^tel:/, '');
  const text = b.text || b.Body || b.message || orange?.message;
  if (!phone || !text) throw new AppError(400, 'BAD_PAYLOAD', 'phone and text required');
  const reply = await bot.handleInbound(phone, text);
  // Twilio expects TwiML; others accept JSON. The reply is also sent via the outbound gateway.
  if (b.From && b.Body) return res.type('text/xml').send('<Response></Response>');
  res.json({ ok: true, reply });
}));

module.exports = router;
