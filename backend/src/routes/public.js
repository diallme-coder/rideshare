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
    `SELECT m.id, m.name, m.slug, m.category, m.description, m.address, m.landmark, m.lat, m.lng, m.logo_url, m.cover_url, m.is_open, m.prep_time_min,
            m.min_order, m.rating_avg, m.rating_count,
            CASE WHEN $3::float8 IS NOT NULL THEN round(haversine_m($3,$4,m.lat,m.lng)) END AS distance_m,
            -- what the store looks like and sells: up to 3 dish photos, a starting price, whether something is on promotion
            coalesce((SELECT array_agg(x.image_url) FROM (SELECT image_url FROM products WHERE merchant_id=m.id AND is_available AND image_url IS NOT NULL
                       ORDER BY (compare_at_price > price) DESC NULLS LAST, created_at LIMIT 3) x), '{}') AS photos,
            (SELECT min(price) FROM products WHERE merchant_id=m.id AND is_available) AS from_price,
            EXISTS (SELECT 1 FROM products WHERE merchant_id=m.id AND is_available AND compare_at_price > price) AS has_promo
       FROM merchants m WHERE m.status='active' AND ($1::merchant_category IS NULL OR m.category=$1)
        AND ($2::text IS NULL OR m.name ILIKE '%' || $2 || '%' OR m.description ILIKE '%' || $2 || '%'
             OR EXISTS (SELECT 1 FROM products p WHERE p.merchant_id=m.id AND p.is_available AND (p.name_fr ILIKE '%' || $2 || '%' OR p.name_en ILIKE '%' || $2 || '%')))
      ORDER BY m.is_open DESC, ${lat !== undefined ? 'distance_m ASC,' : ''} m.rating_avg DESC LIMIT 60`,
    [category || null, q || null, lat ?? null, lng ?? null]);
  res.json({ merchants });
}));

router.get('/merchants/:id', validate({ params: z.object({ id: uuid }) }), ah(async (req, res) => {
  const merchant = await db.one(`SELECT * FROM merchants WHERE id=$1 AND status='active'`, [req.params.id]);
  if (!merchant) throw notFound('merchant');
  const categories = await db.many('SELECT * FROM product_categories WHERE merchant_id=$1 ORDER BY sort_order', [merchant.id]);
  // "sold" (last 30 days) lets the app show the popular dishes first
  const products = await db.many(
    `SELECT p.*, coalesce(s.sold, 0)::int AS sold FROM products p
       LEFT JOIN (SELECT i.product_id, sum(i.quantity) AS sold FROM order_items i JOIN orders o ON o.id=i.order_id
                   WHERE o.merchant_id=$1 AND o.status='delivered' AND o.created_at > now() - interval '30 days' GROUP BY 1) s ON s.product_id=p.id
      WHERE p.merchant_id=$1 AND p.is_available ORDER BY p.name_fr`, [merchant.id]);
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
