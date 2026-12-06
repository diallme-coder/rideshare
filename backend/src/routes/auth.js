'use strict';

const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const config = require('../config');
const db = require('../db');
const logger = require('../lib/logger');
const { ah, AppError } = require('../lib/errors');
const { normalizeGuineaPhone, isValidE164 } = require('../lib/phone');
const { validate, otpLimiter, audit } = require('../middleware/common');
const { signAccessToken } = require('../middleware/auth');
const { sendSms } = require('../services/sms/gateway');
const { t } = require('../i18n');

const router = express.Router();

const hmac = (v) => crypto.createHmac('sha256', config.auth.jwtSecret).update(v).digest('hex');
const phoneSchema = z.string().min(8).max(20).transform((v, ctx) => {
  const n = normalizeGuineaPhone(v) || (isValidE164(v) ? v : null);
  if (!n) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Numéro invalide (ex: 622 12 34 56)' });
  return n;
});

async function issueTokens(user, req) {
  const refresh = crypto.randomBytes(48).toString('base64url');
  await db.query(
    `INSERT INTO refresh_tokens (user_id, token_hash, user_agent, ip, expires_at)
     VALUES ($1,$2,$3,$4, now() + ($5 || ' days')::interval)`,
    [user.id, hmac(refresh), (req.headers['user-agent'] || '').slice(0, 200), req.ip || null, String(config.auth.refreshTtlDays)],
  );
  await db.query('UPDATE users SET last_login_at = now() WHERE id=$1', [user.id]);
  return { accessToken: signAccessToken(user), refreshToken: refresh, expiresIn: config.auth.accessTtl };
}

function publicUser(u) {
  return { id: u.id, phone: u.phone, fullName: u.full_name, email: u.email, role: u.role, language: u.language,
    lowDataMode: u.low_data_mode, avatarUrl: u.avatar_url, rating: u.rating_avg, status: u.status, jobTitle: u.job_title || null };
}

// POST /auth/otp/request — send a 6-digit login code by SMS
router.post('/otp/request', otpLimiter, validate({ body: z.object({ phone: phoneSchema, language: z.enum(['fr', 'en']).optional() }) }), ah(async (req, res) => {
  const { phone } = req.body;
  const recent = await db.one(`SELECT count(*)::int AS n FROM otp_codes WHERE phone=$1 AND created_at > now() - interval '1 hour'`, [phone]);
  if (recent.n >= 6) throw new AppError(429, 'TOO_MANY_CODES', 'Trop de codes demandés. Réessayez plus tard.');
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  await db.query(`INSERT INTO otp_codes (phone, code_hash, expires_at) VALUES ($1,$2, now() + ($3 || ' seconds')::interval)`,
    [phone, hmac(`${phone}:${code}`), String(config.auth.otpTtlSeconds)]);
  const lang = req.body.language || req.lang;
  if (config.auth.otpDevEcho) logger.info({ phone }, `DEV OTP ${code}`);
  else await sendSms(phone, t(lang, 'sms.otp', { code }), { intent: 'otp' });
  res.json({ sent: true, expiresIn: config.auth.otpTtlSeconds, ...(config.auth.otpDevEcho ? { devCode: code } : {}) });
}));

// POST /auth/otp/verify — customers & drivers sign in / sign up with OTP
router.post('/otp/verify', otpLimiter, validate({
  body: z.object({
    phone: phoneSchema,
    code: z.string().regex(/^\d{6}$/),
    fullName: z.string().min(2).max(80).optional(),
    role: z.enum(['customer', 'driver', 'merchant_owner']).default('customer'),
    language: z.enum(['fr', 'en']).optional(),
    referralCode: z.string().max(20).optional(),
  }),
}), ah(async (req, res) => {
  const { phone, code, fullName, role, language, referralCode } = req.body;
  const otp = await db.one(
    `SELECT * FROM otp_codes WHERE phone=$1 AND consumed_at IS NULL AND expires_at > now() ORDER BY created_at DESC LIMIT 1`, [phone]);
  if (!otp || otp.attempts >= 5) throw new AppError(400, 'OTP_INVALID', t(req.lang, 'error.otp_invalid'));
  const ok = crypto.timingSafeEqual(Buffer.from(otp.code_hash), Buffer.from(hmac(`${phone}:${code}`)));
  if (!ok) {
    await db.query('UPDATE otp_codes SET attempts = attempts + 1 WHERE id=$1', [otp.id]);
    throw new AppError(400, 'OTP_INVALID', t(req.lang, 'error.otp_invalid'));
  }
  await db.query('UPDATE otp_codes SET consumed_at = now() WHERE id=$1', [otp.id]);

  let user = await db.one('SELECT * FROM users WHERE phone=$1', [phone]);
  let isNew = false;
  if (!user) {
    isNew = true;
    const referrer = referralCode ? await db.one('SELECT id FROM users WHERE referral_code=$1', [referralCode.toUpperCase()]) : null;
    user = await db.one(
      `INSERT INTO users (phone, full_name, role, language, referral_code, referred_by, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [phone, fullName || 'Nouveau client', role, language || req.lang, `CG${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        referrer?.id || null, role === 'customer' ? 'active' : 'pending'],
    );
    if (role === 'driver') await db.query('INSERT INTO drivers (user_id) VALUES ($1)', [user.id]);
  } else if (user.role === 'customer' && role === 'driver') {
    // A customer can become a driver with the same phone (one account, driver role)
    user = await db.one(`UPDATE users SET role='driver', status='pending' WHERE id=$1 RETURNING *`, [user.id]);
    await db.query('INSERT INTO drivers (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [user.id]);
  }
  if (['suspended', 'banned', 'deleted'].includes(user.status)) throw new AppError(403, 'ACCOUNT_DISABLED', `Account ${user.status}`);
  // New customers: approval workflow (automatic by default → welcome message). Drivers apply when they send documents.
  if (isNew && user.role === 'customer') await require('../services/approvals').submit({ accountType: 'customer', userId: user.id }).catch(() => {});
  res.json({ user: publicUser(user), isNew, ...(await issueTokens(user, req)) });
}));

// POST /auth/login — any account that has a password (staff, and demo accounts when DEMO_PASSWORD is set)
router.post('/login', otpLimiter, validate({
  body: z.object({ login: z.string().min(3).max(120), password: z.string().min(1).max(200) }),
}), ah(async (req, res) => {
  const { login, password } = req.body;
  const phone = normalizeGuineaPhone(login);
  const user = await db.one('SELECT * FROM users WHERE (email = $1 OR phone = $2) AND password_hash IS NOT NULL AND deleted_at IS NULL',
    [login, phone || login]);
  const valid = user && (await bcrypt.compare(password, user.password_hash));
  if (!valid) {
    await audit(req, 'auth.login_failed', 'user', user?.id || login);
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Identifiants invalides');
  }
  if (user.status !== 'active') throw new AppError(403, 'ACCOUNT_DISABLED', `Account ${user.status}`);
  req.user = user;
  await audit(req, 'auth.login', 'user', user.id);
  res.json({ user: publicUser(user), ...(await issueTokens(user, req)) });
}));

// POST /auth/refresh — rotate refresh token
router.post('/refresh', validate({ body: z.object({ refreshToken: z.string().min(20) }) }), ah(async (req, res) => {
  const hash = hmac(req.body.refreshToken);
  const row = await db.one(
    `UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash=$1 AND revoked_at IS NULL AND expires_at > now() RETURNING user_id`, [hash]);
  if (!row) throw new AppError(401, 'REFRESH_INVALID', 'Session expirée');
  const user = await db.one('SELECT * FROM users WHERE id=$1', [row.user_id]);
  if (!user || ['suspended', 'banned', 'deleted'].includes(user.status)) throw new AppError(403, 'ACCOUNT_DISABLED', 'Account disabled');
  res.json({ user: publicUser(user), ...(await issueTokens(user, req)) });
}));

router.post('/logout', validate({ body: z.object({ refreshToken: z.string().min(20) }) }), ah(async (req, res) => {
  await db.query('UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash=$1', [hmac(req.body.refreshToken)]);
  res.json({ ok: true });
}));

module.exports = { router, publicUser, phoneSchema };
