'use strict';

const config = require('../config');
const logger = require('../lib/logger');
const cache = require('../lib/cache');
const { estimateRoute } = require('../lib/geo');
const { matchLandmark } = require('../lib/landmarks');

const GOOGLE = 'https://maps.googleapis.com/maps/api';

async function fetchJson(url, timeoutMs = 6000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Road route between two points. Cached 10 min per rounded origin/destination pair to
 * save Directions quota. Falls back to a straight-line estimate if Google is unavailable.
 */
async function route(origin, destination, { vehicle = 'car' } = {}) {
  if (!config.maps.serverKey) return estimateRoute(origin, destination, { vehicle });
  const r = (n) => n.toFixed(4);
  const key = `route:${vehicle}:${r(origin.lat)},${r(origin.lng)}:${r(destination.lat)},${r(destination.lng)}`;
  const hit = await cache.get(key);
  if (hit) return JSON.parse(hit);

  const params = new URLSearchParams({
    origin: `${origin.lat},${origin.lng}`,
    destination: `${destination.lat},${destination.lng}`,
    mode: 'driving',
    departure_time: 'now',
    region: 'gn',
    key: config.maps.serverKey,
  });
  if (vehicle === 'moto') params.set('avoid', 'highways');
  try {
    const data = await fetchJson(`${GOOGLE}/directions/json?${params}`);
    if (data.status !== 'OK' || !data.routes?.length) throw new Error(data.status);
    const leg = data.routes[0].legs[0];
    let durationS = (leg.duration_in_traffic || leg.duration).value;
    if (vehicle === 'moto') durationS = Math.round(durationS * 0.75); // motos filter through traffic
    const result = { distanceM: leg.distance.value, durationS, polyline: data.routes[0].overview_polyline.points, estimated: false };
    await cache.set(key, JSON.stringify(result), 600);
    return result;
  } catch (err) {
    logger.warn({ err: err.message }, 'directions failed, using estimate');
    return estimateRoute(origin, destination, { vehicle });
  }
}

/**
 * Free-text place → coordinates. Tries known Conakry landmarks first (works offline and
 * for SMS), then Google Geocoding biased to Guinea.
 */
async function geocode(text) {
  const lm = matchLandmark(text);
  if (lm) return { lat: lm.lat, lng: lm.lng, address: lm.name, source: 'landmark' };
  if (!config.maps.serverKey) return null;
  const params = new URLSearchParams({ address: `${text}, Conakry`, components: 'country:GN', language: 'fr', key: config.maps.serverKey });
  try {
    const data = await fetchJson(`${GOOGLE}/geocode/json?${params}`);
    const r = data.results?.[0];
    if (!r) return null;
    return { lat: r.geometry.location.lat, lng: r.geometry.location.lng, address: r.formatted_address, source: 'google' };
  } catch (err) {
    logger.warn({ err: err.message }, 'geocode failed');
    return null;
  }
}

async function reverseGeocode({ lat, lng }) {
  if (!config.maps.serverKey) return null;
  const params = new URLSearchParams({ latlng: `${lat},${lng}`, language: 'fr', key: config.maps.serverKey });
  try {
    const data = await fetchJson(`${GOOGLE}/geocode/json?${params}`);
    return data.results?.[0]?.formatted_address || null;
  } catch {
    return null;
  }
}

module.exports = { route, geocode, reverseGeocode };
