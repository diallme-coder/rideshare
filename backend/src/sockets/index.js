'use strict';

const { Server } = require('socket.io');
const config = require('../config');
const db = require('../db');
const cache = require('../lib/cache');
const logger = require('../lib/logger');
const { verifyToken, loadPrincipal } = require('../middleware/auth');
const { STAFF_ROLES } = require('../rbac/permissions');
const realtime = require('../services/realtime');

/**
 * Events (client → server)
 *   trip:join { tripId }                 subscribe to a trip's live updates
 *   trip:leave { tripId }
 *   driver:location { lat, lng, heading } driver position (throttled server-side to 1 / 2s)
 *
 * Events (server → client)
 *   trip:offer, trip:offer_closed, trip:updated, trip:cancelled, driver:location,
 *   payment:action, payment:updated, order:new, order:updated, notification,
 *   sos:new, dispute:new (staff)
 */
function initSockets(httpServer) {
  const io = new Server(httpServer, {
    cors: { origin: config.corsOrigins.length ? config.corsOrigins : true, credentials: true },
    pingInterval: 25000,
    pingTimeout: 30000,          // tolerant of flaky 3G links
    transports: ['websocket', 'polling'],
    perMessageDeflate: { threshold: 512 },
  });

  if (cache.redis) {
    const { createAdapter } = require('@socket.io/redis-adapter');
    const pub = cache.redis.duplicate();
    const sub = cache.redis.duplicate();
    io.adapter(createAdapter(pub, sub));
  }

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token || socket.handshake.query?.token;
      const payload = verifyToken(String(token || ''));
      const principal = await loadPrincipal(payload.sub);
      if (!principal || principal.user.status !== 'active') return next(new Error('unauthorized'));
      socket.data.user = principal.user;
      socket.data.perms = principal.perms;
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', async (socket) => {
    const user = socket.data.user;
    socket.join(`user:${user.id}`);
    if (STAFF_ROLES.includes(user.role) && socket.data.perms.has('trips.read')) socket.join('staff:ops');
    if (['merchant_owner', 'merchant_staff'].includes(user.role)) {
      const merchants = await db.many(
        'SELECT id FROM merchants WHERE owner_id=$1 UNION SELECT merchant_id FROM merchant_staff WHERE user_id=$1', [user.id]);
      merchants.forEach((m) => socket.join(`merchant:${m.id}`));
    }

    socket.on('trip:join', async ({ tripId } = {}, ack) => {
      try {
        const trip = await db.one('SELECT customer_id, driver_id FROM trips WHERE id=$1', [tripId]);
        const rider = await db.one('SELECT 1 FROM trip_riders WHERE trip_id=$1 AND user_id=$2', [tripId, user.id]);
        const allowed = trip && (trip.customer_id === user.id || trip.driver_id === user.id || rider || socket.data.perms.has('trips.read'));
        if (!allowed) return ack?.({ ok: false });
        socket.join(`trip:${tripId}`);
        ack?.({ ok: true });
      } catch {
        ack?.({ ok: false });
      }
    });
    socket.on('trip:leave', ({ tripId } = {}) => socket.leave(`trip:${tripId}`));

    let lastLocationAt = 0;
    socket.on('driver:location', async (p = {}) => {
      if (user.role !== 'driver') return;
      const now = Date.now();
      if (now - lastLocationAt < 2000) return;
      lastLocationAt = now;
      if (typeof p.lat !== 'number' || typeof p.lng !== 'number') return;
      try {
        const driver = await db.one('SELECT * FROM drivers WHERE user_id=$1', [user.id]);
        await require('../routes/driver').updateLocation(driver, p);
      } catch (err) {
        logger.warn({ err: err.message }, 'socket location failed');
      }
    });
  });

  realtime.setIo(io);
  return io;
}

module.exports = { initSockets };
