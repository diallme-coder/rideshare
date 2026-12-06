'use strict';

const EARTH_RADIUS_M = 6371000;
const toRad = (d) => (d * Math.PI) / 180;

function haversineMeters(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** Bounding box for a radius, used to pre-filter SQL queries before exact distance. */
function boundingBox({ lat, lng }, radiusM) {
  const dLat = radiusM / 111320;
  const dLng = radiusM / (111320 * Math.cos(toRad(lat)));
  return { minLat: lat - dLat, maxLat: lat + dLat, minLng: lng - dLng, maxLng: lng + dLng };
}

/**
 * Rough road distance/duration when Google Directions is unavailable (low data / quota).
 * Conakry's peninsula road network makes routes ~1.35x the straight line; average
 * urban speed ~18 km/h for cars in traffic and ~24 km/h for motos.
 */
function estimateRoute(a, b, { vehicle = 'car' } = {}) {
  const straight = haversineMeters(a, b);
  const distanceM = Math.round(straight * 1.35);
  const speedKmh = vehicle === 'moto' ? 24 : 18;
  const durationS = Math.round((distanceM / 1000 / speedKmh) * 3600);
  return { distanceM, durationS, estimated: true };
}

/** Greater Conakry service area check (peninsula + Dubréka/Coyah). */
const SERVICE_AREA = { minLat: 9.38, maxLat: 9.95, minLng: -13.80, maxLng: -13.25 };
function inServiceArea({ lat, lng }) {
  return lat >= SERVICE_AREA.minLat && lat <= SERVICE_AREA.maxLat && lng >= SERVICE_AREA.minLng && lng <= SERVICE_AREA.maxLng;
}

/** Decode a Google encoded polyline into [{lat,lng}] */
function decodePolyline(str) {
  const points = [];
  let index = 0, lat = 0, lng = 0;
  while (index < str.length) {
    let b, shift = 0, result = 0;
    do { b = str.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;
    shift = 0; result = 0;
    do { b = str.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;
    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return points;
}

module.exports = { haversineMeters, boundingBox, estimateRoute, inServiceArea, decodePolyline, SERVICE_AREA };
