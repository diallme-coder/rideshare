'use strict';

const { t } = require('../i18n');
const logger = require('./logger');

class AppError extends Error {
  constructor(status, code, message, details) {
    super(message || code);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const notFound = (what = 'resource') => new AppError(404, 'NOT_FOUND', `${what} not found`);
const forbidden = (msg) => new AppError(403, 'FORBIDDEN', msg || 'Forbidden');
const badRequest = (code, msg, details) => new AppError(400, code, msg, details);
const conflict = (code, msg) => new AppError(409, code, msg);

/** Wrap async route handlers so rejections reach the error middleware */
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function errorHandler(err, req, res, _next) {
  // Postgres constraint violations → 409/400
  if (err.code === '23505') err = new AppError(409, 'DUPLICATE', 'Already exists', { constraint: err.constraint });
  else if (err.code === '23503') err = new AppError(400, 'INVALID_REFERENCE', 'Referenced record does not exist');
  else if (err.code === '23514') err = new AppError(400, 'CONSTRAINT_FAILED', 'Value rejected by constraint', { constraint: err.constraint });

  const status = err.status || 500;
  if (status >= 500) logger.error({ err, path: req.path }, 'unhandled error');

  const lang = req.lang || 'fr';
  const keyMap = { 401: 'error.unauthorized', 403: 'error.forbidden', 404: 'error.not_found' };
  res.status(status).json({
    error: {
      code: err.code || 'INTERNAL',
      message: status >= 500 ? 'Internal error' : (keyMap[status] ? t(lang, keyMap[status]) : err.message),
      details: status >= 500 ? undefined : err.details,
    },
  });
}

module.exports = { AppError, notFound, forbidden, badRequest, conflict, ah, errorHandler };
