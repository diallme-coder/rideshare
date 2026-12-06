'use strict';

/**
 * Thin Redis wrapper with an in-memory fallback so the API runs on a single
 * instance without Redis (dev, small deployments). Multi-instance deployments
 * MUST set REDIS_URL: live driver locations, dispatch locks and socket fan-out
 * are shared through it.
 */
const config = require('../config');
const logger = require('./logger');
const { haversineMeters } = require('./geo');

let redis = null;
if (config.redisUrl) {
  const Redis = require('ioredis');
  redis = new Redis(config.redisUrl, { maxRetriesPerRequest: 3, lazyConnect: false });
  redis.on('error', (err) => logger.error({ err: err.message }, 'redis error'));
}

const mem = { kv: new Map(), geo: new Map() };

async function get(key) {
  if (redis) return redis.get(key);
  const e = mem.kv.get(key);
  if (!e) return null;
  if (e.exp && e.exp < Date.now()) { mem.kv.delete(key); return null; }
  return e.v;
}

async function set(key, value, ttlSeconds) {
  if (redis) return ttlSeconds ? redis.set(key, value, 'EX', ttlSeconds) : redis.set(key, value);
  mem.kv.set(key, { v: String(value), exp: ttlSeconds ? Date.now() + ttlSeconds * 1000 : null });
  return 'OK';
}

/** SET NX with TTL — used as a distributed lock (e.g. one driver accepting one offer) */
async function acquireLock(key, ttlSeconds) {
  if (redis) return (await redis.set(key, '1', 'EX', ttlSeconds, 'NX')) === 'OK';
  const existing = await get(key);
  if (existing) return false;
  await set(key, '1', ttlSeconds);
  return true;
}

async function del(key) {
  if (redis) return redis.del(key);
  mem.kv.delete(key);
  return 1;
}

async function incr(key, ttlSeconds) {
  if (redis) {
    const n = await redis.incr(key);
    if (n === 1 && ttlSeconds) await redis.expire(key, ttlSeconds);
    return n;
  }
  const n = Number((await get(key)) || 0) + 1;
  await set(key, n, ttlSeconds);
  return n;
}

// ---- Live driver positions (GEO) ----
const GEO_KEY = (service) => `drivers:geo:${service}`;

async function geoAdd(service, driverId, { lat, lng }) {
  if (redis) return redis.geoadd(GEO_KEY(service), lng, lat, driverId);
  if (!mem.geo.has(service)) mem.geo.set(service, new Map());
  mem.geo.get(service).set(driverId, { lat, lng, at: Date.now() });
  return 1;
}

async function geoRemove(service, driverId) {
  if (redis) return redis.zrem(GEO_KEY(service), driverId);
  mem.geo.get(service)?.delete(driverId);
  return 1;
}

/** Returns [{ driverId, distanceM }] sorted by distance */
async function geoNearby(service, { lat, lng }, radiusM, limit = 10) {
  if (redis) {
    const res = await redis.geosearch(GEO_KEY(service), 'FROMLONLAT', lng, lat, 'BYRADIUS', radiusM, 'm', 'ASC', 'COUNT', limit, 'WITHDIST');
    return res.map(([id, dist]) => ({ driverId: id, distanceM: Math.round(Number(dist)) }));
  }
  const set = mem.geo.get(service);
  if (!set) return [];
  const staleBefore = Date.now() - 2 * 60 * 1000;
  return [...set.entries()]
    .filter(([, p]) => p.at >= staleBefore)
    .map(([id, p]) => ({ driverId: id, distanceM: Math.round(haversineMeters({ lat, lng }, p)) }))
    .filter((d) => d.distanceM <= radiusM)
    .sort((a, b) => a.distanceM - b.distanceM)
    .slice(0, limit);
}

module.exports = { redis, get, set, del, incr, acquireLock, geoAdd, geoRemove, geoNearby };
