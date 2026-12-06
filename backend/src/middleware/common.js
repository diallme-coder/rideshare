'use strict';

const rateLimit = require('express-rate-limit');
const { AppError } = require('../lib/errors');
const { pickLanguage } = require('../i18n');
const db = require('../db');

/** zod validation: validate({ body, query, params }) replaces req.* with parsed values */
function validate(schemas) {
  return (req, _res, next) => {
    for (const part of ['params', 'query', 'body']) {
      if (!schemas[part]) continue;
      const result = schemas[part].safeParse(req[part]);
      if (!result.success) {
        return next(new AppError(400, 'VALIDATION_ERROR', 'Invalid data', {
          part,
          issues: result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        }));
      }
      if (part === 'query') Object.defineProperty(req, 'query', { value: result.data, writable: true });
      else req[part] = result.data;
    }
    next();
  };
}

/** Language + low-data negotiation (header X-Low-Data: 1, or saved user preference) */
function clientContext(req, res, next) {
  req.lang = pickLanguage(req.headers['accept-language']);
  req.lowData = req.headers['x-low-data'] === '1' || req.query?.lowData === '1';
  res.setHeader('Vary', 'Accept-Language, X-Low-Data');
  next();
}

/** Strip heavy fields from JSON when low-data mode is on */
function lowDataJson(req, res, next) {
  const original = res.json.bind(res);
  res.json = (body) => {
    if (req.lowData && body && typeof body === 'object') return original(stripHeavy(body));
    return original(body);
  };
  next();
}

const HEAVY_KEYS = new Set(['route_polyline', 'cover_url', 'image_url', 'raw_response', 'evidence_urls', 'avatar_url', 'logo_url']);
function stripHeavy(value, depth = 0) {
  if (depth > 6 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => stripHeavy(v, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (HEAVY_KEYS.has(k)) continue;
    out[k] = stripHeavy(v, depth + 1);
  }
  return out;
}

const otpLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: (req) => `${req.ip}:${String(req.body?.phone || req.body?.login || '').toLowerCase()}` });
const apiLimiter = rateLimit({ windowMs: 60 * 1000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false });
const webhookLimiter = rateLimit({ windowMs: 60 * 1000, limit: 1200, standardHeaders: 'draft-7', legacyHeaders: false });

/** Append to audit_logs. Never throws (auditing must not break the request). */
async function audit(req, action, entityType, entityId, before, after) {
  try {
    await db.query(
      `INSERT INTO audit_logs (actor_id, actor_role, action, entity_type, entity_id, before, after, ip)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [req.user?.id || null, req.user?.role || null, action, entityType, entityId ? String(entityId) : null,
        before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null, req.ip || null],
    );
  } catch (err) {
    require('../lib/logger').warn({ err: err.message, action }, 'audit write failed');
  }
}

module.exports = { validate, clientContext, lowDataJson, stripHeavy, otpLimiter, apiLimiter, webhookLimiter, audit };
