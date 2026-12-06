'use strict';

const path = require('path');
const fs = require('fs');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');
const pinoHttp = require('pino-http');
const config = require('./config');
const db = require('./db');
const logger = require('./lib/logger');
const { errorHandler, AppError } = require('./lib/errors');
const { clientContext, lowDataJson, apiLimiter } = require('./middleware/common');

function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'script-src': ["'self'", 'https://maps.googleapis.com', 'https://maps.gstatic.com', "'unsafe-inline'"],
        'img-src': ["'self'", 'data:', 'blob:', 'https://*.googleapis.com', 'https://*.gstatic.com', 'https://*.ggpht.com', 'https://images.unsplash.com', 'https://firebasestorage.googleapis.com'],
        'connect-src': ["'self'", 'https://maps.googleapis.com', 'wss:', 'ws:'],
        'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
        'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        'frame-src': ["'self'"],
      },
    },
    crossOriginEmbedderPolicy: false,
  }));
  app.use(cors({ origin: config.corsOrigins.length ? config.corsOrigins : true, credentials: true }));
  app.use(compression());           // big win on 2G/3G
  app.use(express.json({ limit: '512kb' })); // room for one resized product photo
  app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === '/health' } }));
  app.use(clientContext);

  app.get('/health', async (_req, res) => {
    const ok = await db.query('SELECT 1').then(() => true).catch(() => false);
    res.status(ok ? 200 : 503).json({ status: ok ? 'ok' : 'degraded', db: ok, uptime: Math.round(process.uptime()) });
  });

  // Runtime config for the static web apps (keeps keys out of the repository)
  app.get('/config.js', (_req, res) => {
    res.type('application/javascript').set('Cache-Control', 'no-cache').send(
      `window.CONAKRYGO_CONFIG = ${JSON.stringify({ apiBase: '/api/v1', mapsKey: config.maps.browserKey || '', env: config.env })};`);
  });

  const api = express.Router();
  api.use(apiLimiter, lowDataJson);
  api.use('/auth', require('./routes/auth').router);
  api.use('/me', require('./routes/me'));
  api.use('/trips', require('./routes/trips'));
  api.use('/orders', require('./routes/orders'));
  api.use('/driver', require('./routes/driver').router);
  api.use('/merchant', require('./routes/merchant'));
  api.use('/payments', require('./routes/payments'));
  api.use('/disputes', require('./routes/disputes'));
  api.use('/sms', require('./routes/sms'));
  api.use('/callcenter', require('./routes/callcenter'));
  api.use('/admin', require('./routes/admin'));
  api.use('/super', require('./routes/superadmin'));
  api.use('/', require('./routes/public'));
  api.use((req, _res, next) => next(new AppError(404, 'NOT_FOUND', `No route ${req.method} ${req.path}`)));
  app.use('/api/v1', api);

  // Product photos (uploaded from the merchant portal). URLs carry ?v=, so they can be cached for a year.
  app.get('/media/products/:id', async (req, res, next) => {
    try {
      if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(404).end();
      const img = await db.one('SELECT mime, data, updated_at FROM product_images WHERE product_id=$1', [req.params.id]);
      if (!img) return res.status(404).end();
      res.set({ 'Content-Type': img.mime, 'Cache-Control': 'public, max-age=31536000, immutable', 'Last-Modified': new Date(img.updated_at).toUTCString() });
      res.send(img.data);
    } catch (err) { next(err); }
  });

  // Static web apps (customer web app, driver web, merchant portal, admin, super admin)
  const webDir = path.resolve(__dirname, '../../web');
  if (fs.existsSync(webDir)) {
    // HTML/JS/CSS keep their names across releases, so browsers must revalidate them (a 304 costs a few bytes);
    // images and fonts can be reused for a day.
    app.use(express.static(webDir, {
      index: 'index.html',
      setHeaders: (res, filePath) => {
        res.set('Cache-Control', /\.(html|js|css|webmanifest)$/.test(filePath) || !config.isProd ? 'no-cache' : 'public, max-age=86400');
      },
    }));
    app.get('/t/:token', (_req, res) => res.sendFile(path.join(webDir, 'track.html')));
    app.get(['/pay/return', '/pay/cancel'], (_req, res) => res.sendFile(path.join(webDir, 'pay-return.html')));
  }

  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
