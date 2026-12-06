'use strict';

const jwt = require('jsonwebtoken');
const config = require('../config');
const db = require('../db');
const { AppError } = require('../lib/errors');
const { effectivePermissions } = require('../rbac/permissions');

const permCache = new Map(); // userId -> { perms, user, exp }
const CACHE_MS = 60 * 1000;

function signAccessToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, config.auth.jwtSecret, {
    expiresIn: config.auth.accessTtl,
    issuer: 'conakrygo',
  });
}

function verifyToken(token) {
  return jwt.verify(token, config.auth.jwtSecret, { issuer: 'conakrygo' });
}

async function loadPrincipal(userId) {
  const cached = permCache.get(userId);
  if (cached && cached.exp > Date.now()) return cached;
  const user = await db.one(
    `SELECT id, phone, full_name, role, status, language, low_data_mode FROM users WHERE id = $1 AND deleted_at IS NULL`,
    [userId],
  );
  if (!user) return null;
  const overrides = await db.many(
    'SELECT permission_code, granted FROM user_permission_overrides WHERE user_id = $1',
    [userId],
  );
  // Role → permissions as edited by super admins (role_permissions); falls back to code defaults
  const rolePerms = (await db.many('SELECT permission_code FROM role_permissions WHERE role = $1', [user.role])).map((r) => r.permission_code);
  const entry = { user, perms: effectivePermissions(user.role, overrides, rolePerms), exp: Date.now() + CACHE_MS };
  permCache.set(userId, entry);
  return entry;
}

function invalidatePrincipal(userId) {
  if (userId) permCache.delete(userId);
  else permCache.clear();
}

async function resolve(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return null;
  let payload;
  try {
    payload = verifyToken(token);
  } catch {
    throw new AppError(401, 'TOKEN_INVALID', 'Invalid or expired token');
  }
  const principal = await loadPrincipal(payload.sub);
  if (!principal) throw new AppError(401, 'USER_NOT_FOUND', 'User not found');
  if (['suspended', 'banned', 'deleted'].includes(principal.user.status)) {
    throw new AppError(403, 'ACCOUNT_DISABLED', `Account ${principal.user.status}`);
  }
  return principal;
}

function authenticate(req, _res, next) {
  resolve(req)
    .then((p) => {
      if (!p) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required');
      req.user = p.user;
      req.perms = p.perms;
      req.lang = req.headers['accept-language'] ? req.lang : p.user.language;
      if (p.user.low_data_mode) req.lowData = true;
      next();
    })
    .catch(next);
}

function optionalAuth(req, _res, next) {
  resolve(req)
    .then((p) => {
      if (p) { req.user = p.user; req.perms = p.perms; }
      next();
    })
    .catch(() => next());
}

/** Require ALL listed permissions */
function requirePermission(...codes) {
  return (req, _res, next) => {
    if (!req.perms) return next(new AppError(401, 'UNAUTHENTICATED', 'Authentication required'));
    const missing = codes.filter((c) => !req.perms.has(c));
    if (missing.length) return next(new AppError(403, 'MISSING_PERMISSION', 'Forbidden', { missing }));
    next();
  };
}

/** Require ANY of the listed permissions */
function requireAnyPermission(...codes) {
  return (req, _res, next) => {
    if (!req.perms) return next(new AppError(401, 'UNAUTHENTICATED', 'Authentication required'));
    if (!codes.some((c) => req.perms.has(c))) return next(new AppError(403, 'MISSING_PERMISSION', 'Forbidden', { anyOf: codes }));
    next();
  };
}

function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(new AppError(401, 'UNAUTHENTICATED', 'Authentication required'));
    if (!roles.includes(req.user.role)) return next(new AppError(403, 'WRONG_ROLE', 'Forbidden', { required: roles }));
    next();
  };
}

module.exports = {
  signAccessToken, verifyToken, loadPrincipal, invalidatePrincipal,
  authenticate, optionalAuth, requirePermission, requireAnyPermission, requireRole,
};
