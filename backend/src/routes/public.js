'use strict';

const express = require('express');
const config = require('../config');
const db = require('../db');
const { ah, notFound } = require('../lib/errors');
const { LANDMARKS, matchLandmark, normalize, describePoint } = require('../lib/landmarks');
const { validate } = require('../middleware/common');
const { optionalAuth } = require('../middleware/auth');
const trips = require('../services/trips');
const maps = require('../services/maps');
const { z, point, service, uuid } = require('./schemas');

const router = express.Router();

const SERVICES = [
  { id: 'moto_taxi', icon: 'moto', seats: 1, label: { fr: 'Moto', en: 'Moto' }, tagline: { fr: 'Rapide dans les embouteillages', en: 'Beat the traffic' } },
  { id: 'ride_car', icon: 'car', seats: 4, label: { fr: 'Taxi', en: 'Taxi' }, tagline: { fr: 'Voiture climatisée', en: 'Air-conditioned car' } },
  { id: 'ride_comfort', icon: 'car_plus', seats: 4, label: { fr: 'Confort', en: 'Comfort' }, tagline: { fr: 'Véhicules récents, chauffeurs top notés', en: 'Newer cars, top-rated drivers' } },
  { id: 'tricycle', icon: 'tricycle', seats: 3, label: { fr: 'Tricycle', en: 'Tricycle' }, tagline: { fr: 'Économique, avec bagages', en: 'Budget, with luggage' } },
  { id: 'package', icon: 'package', label: { fr: 'Colis', en: 'Package' }, tagline: { fr: 'Livré en moins d\'une heure', en: 'Delivered within the hour' } },
  { id: 'food', icon: 'food', label: { fr: 'Repas', en: 'Food' }, tagline: { fr: 'Vos restaurants préférés', en: 'Your favourite restaurants' } },
  { id: 'shopping', icon: 'bag', label: { fr: 'Courses', en: 'Shopping' }, tagline: { fr: 'Marché, pharmacie, supermarché', en: 'Market, pharmacy, supermarket' } },
];

// Public client configuration (served to web & mobile apps at boot)
router.get('/config', ah(async (_req, res) => {
  const rows = await db.many(`SELECT key, value FROM app_settings WHERE key IN ('payments','call_center','sms','low_data','safety')`);
  const s = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  res.set('Cache-Control', 'public, max-age=300');
  res.json({
    mapsBrowserKey: config.maps.browserKey || null,
    currency: 'GNF',
    languages: ['fr', 'en'],
    services: SERVICES,
    paymentMethods: s.payments || { orange_money: true, mtn_momo: true, cash: true, wallet: true },
    callCenter: s.call_center || null,
    sms: s.sms ? { shortcode: s.sms.shortcode } : null,
    lowData: s.low_data || null,
    safety: s.safety || null,
    defaultCenter: { lat: 9.5370, lng: -13.6773 },
  });
}));

router.get('/services', (_req, res) => res.json({ services: SERVICES }));

router.get('/zones', ah(async (_req, res) => {
  res.json({ zones: await db.many('SELECT id, code, name, city, center_lat, center_lng, radius_m FROM zones WHERE is_active ORDER BY id') });
}));

// Landmark autocomplete (works offline-friendly, no Google quota)
router.get('/landmarks', validate({ query: z.object({ q: z.string().max(80).optional() }) }), (req, res) => {
  const q = normalize(req.query.q || '');
  const list = q ? LANDMARKS.filter((l) => [l.key, normalize(l.name), ...l.aliases].some((n) => n.includes(q))) : LANDMARKS;
  const best = q ? matchLandmark(q) : null;
  res.json({ landmarks: list.slice(0, 15).map(({ key, name, lat, lng }) => ({ key, name, lat, lng })), best: best?.key || null });
});

// Address for a point chosen on the map (the pin): Google street address when a server key is set,
// always with the nearest landmark, since that is how drivers find people in Conakry.
router.get('/locate', validate({
  query: z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180), lang: z.enum(['fr', 'en']).optional() }),
}), ah(async (req, res) => {
  const { lat, lng } = req.query;
  const lang = req.query.lang || (req.lang === 'en' ? 'en' : 'fr');
  const near = describePoint({ lat, lng }, lang);
  const street = await maps.reverseGeocode({ lat, lng });
  res.json({
    lat, lng,
    address: street ? street.replace(/, Guin[ée]e?$/i, '').replace(/, Guinea$/i, '') : near.address,
    landmark: near.landmark,
    landmarkDistanceM: near.distanceM,
    source: street ? 'google' : 'landmark',
  });
}));

// Fare estimates for all ride types
router.post('/quotes', optionalAuth, validate({
  body: z.object({ pickup: point, dropoff: point, promoCode: z.string().max(30).optional(), services: z.array(service).optional() }),
}), ah(async (req, res) => {
  const quotes = await trips.quoteAll({ ...req.body, userId: req.user?.id });
  res.json({ quotes, currency: 'GNF' });
}));

// Merchant browsing
router.get('/merchants', validate({
  query: z.object({
    category: z.enum(['restaurant', 'grocery', 'pharmacy', 'supermarket', 'electronics', 'fashion', 'other']).optional(),
    q: z.string().max(80).optional(),
    lat: z.coerce.number().optional(), lng: z.coerce.number().optional(),
  }),
}), ah(async (req, res) => {
  const { category, q, lat, lng } = req.query;
  const merchants = await db.many(
    `SELECT id, name, slug, category, description, address, landmark, lat, lng, logo_url, cover_url, is_open, prep_time_min,
            min_order, rating_avg, rating_count,
            CASE WHEN $3::float8 IS NOT NULL THEN round(haversine_m($3,$4,lat,lng)) END AS distance_m
       FROM merchants WHERE status='active' AND ($1::merchant_category IS NULL OR category=$1)
        AND ($2::text IS NULL OR name ILIKE '%' || $2 || '%')
      ORDER BY is_open DESC, ${lat !== undefined ? 'distance_m ASC,' : ''} rating_avg DESC LIMIT 60`,
    [category || null, q || null, lat ?? null, lng ?? null]);
  res.json({ merchants });
}));

router.get('/merchants/:id', validate({ params: z.object({ id: uuid }) }), ah(async (req, res) => {
  const merchant = await db.one(`SELECT * FROM merchants WHERE id=$1 AND status='active'`, [req.params.id]);
  if (!merchant) throw notFound('merchant');
  const categories = await db.many('SELECT * FROM product_categories WHERE merchant_id=$1 ORDER BY sort_order', [merchant.id]);
  const products = await db.many('SELECT * FROM products WHERE merchant_id=$1 AND is_available ORDER BY name_fr', [merchant.id]);
  delete merchant.payout_phone; delete merchant.commission_pct; delete merchant.owner_id;
  res.json({ merchant, categories, products });
}));

// Public trip tracking link shared with family/friends (token = trip id + share secret)
router.get('/track/:token', ah(async (req, res) => {
  const tripId = await require('../lib/cache').get(`share:${req.params.token}`);
  if (!tripId) throw notFound('link');
  const t = await db.one(
    `SELECT t.code, t.status, t.service, t.pickup_address, t.dropoff_address, t.pickup_lat, t.pickup_lng, t.dropoff_lat, t.dropoff_lng,
            d.current_lat AS driver_lat, d.current_lng AS driver_lng, u.full_name AS driver_name, v.plate_number, v.make, v.model, v.color
       FROM trips t LEFT JOIN drivers d ON d.user_id=t.driver_id LEFT JOIN users u ON u.id=t.driver_id LEFT JOIN vehicles v ON v.id=t.vehicle_id
      WHERE t.id=$1`, [tripId]);
  res.json({ trip: t });
}));

module.exports = router;
