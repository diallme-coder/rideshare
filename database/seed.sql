-- =====================================================================
-- ConakryGo — reference data + demo data
-- Run after schema.sql. Permissions & role mappings are seeded by
-- backend/scripts/seed.js from backend/src/rbac/permissions.js (single
-- source of truth), so they are not duplicated here.
-- =====================================================================

-- Conakry communes + nearby cities
INSERT INTO zones (code, name, city, center_lat, center_lng, radius_m) VALUES
  ('KALOUM',  'Kaloum',  'Conakry', 9.5092, -13.7122, 3500),
  ('DIXINN',  'Dixinn',  'Conakry', 9.5470, -13.6750, 3500),
  ('MATAM',   'Matam',   'Conakry', 9.5330, -13.6550, 3500),
  ('RATOMA',  'Ratoma',  'Conakry', 9.5900, -13.6400, 6000),
  ('MATOTO',  'Matoto',  'Conakry', 9.5650, -13.6150, 6000),
  ('DUBREKA', 'Dubréka', 'Dubréka', 9.7910, -13.5230, 8000),
  ('COYAH',   'Coyah',   'Coyah',   9.7066, -13.3870, 8000)
ON CONFLICT (code) DO NOTHING;

-- Default pricing (GNF). zone_id NULL = applies everywhere unless overridden.
INSERT INTO pricing_rules (service, zone_id, base_fare, per_km, per_minute, minimum_fare, booking_fee, cancellation_fee, commission_pct, max_surge) VALUES
  ('ride_car',     NULL,  5000, 2500, 200, 10000, 1000, 5000, 15.00, 2.00),
  ('ride_comfort', NULL,  8000, 3500, 300, 15000, 1500, 7000, 18.00, 2.00),
  ('moto_taxi',    NULL,  3000, 1500, 100,  5000,  500, 2000, 12.00, 1.80),
  ('tricycle',     NULL,  4000, 2000, 150,  7000,  500, 3000, 12.00, 1.80),
  ('package',      NULL,  5000, 1800, 100, 10000,  500, 3000, 15.00, 1.50),
  ('food',         NULL,  5000, 1500,   0,  8000,    0, 3000, 15.00, 1.50),
  ('shopping',     NULL,  7000, 1500,   0, 10000,    0, 3000, 15.00, 1.50)
ON CONFLICT (service, zone_id) DO NOTHING;

-- Kaloum (business district) has heavier traffic: higher per-minute
INSERT INTO pricing_rules (service, zone_id, base_fare, per_km, per_minute, minimum_fare, booking_fee, cancellation_fee, commission_pct)
SELECT 'ride_car', id, 6000, 2500, 300, 12000, 1000, 5000, 15.00 FROM zones WHERE code = 'KALOUM'
ON CONFLICT (service, zone_id) DO NOTHING;

INSERT INTO app_settings (key, value, description) VALUES
  ('dispatch',      '{"search_radius_m": 4000, "max_radius_m": 8000, "offer_timeout_s": 20, "max_offers": 6}', 'Driver matching parameters'),
  ('reservations',  '{"min_days_ahead": 1, "max_days_ahead": 7, "dispatch_lead_min": 15, "reminder_lead_min": 60, "max_upcoming_per_customer": 3}', 'Ride reservations window'),
  ('low_data',      '{"map_tiles": false, "image_quality": "low", "poll_interval_s": 15}', 'Defaults applied when a user enables low-data mode'),
  ('sms',           '{"shortcode": "1414", "sender_id": "ConakryGo", "session_ttl_min": 15}', 'SMS booking configuration'),
  ('call_center',   '{"phone": "+224620000000", "hours": "06:00-23:00"}', 'Call center contact'),
  ('payments',      '{"orange_money": true, "mtn_momo": true, "cash": true, "wallet": true}', 'Payment methods enabled'),
  ('support',       '{"sla_hours": {"urgent": 2, "high": 12, "normal": 48, "low": 96}}', 'Dispute SLA targets'),
  ('safety',        '{"sos_number": "117", "share_trip": true}', 'Safety features')
ON CONFLICT (key) DO NOTHING;

INSERT INTO promo_codes (code, description, discount_pct, max_discount, per_user_limit, usage_limit)
VALUES ('BIENVENUE', 'Bienvenue sur ConakryGo — 50% sur la première course', 50, 20000, 1, 100000)
ON CONFLICT (code) DO NOTHING;

-- ---------------------------------------------------------------------
-- Demo data (skip in production by not running the block below)
-- ---------------------------------------------------------------------
DO $$
DECLARE
  v_owner UUID; v_merchant UUID; v_cat UUID; v_driver UUID; v_moto_driver UUID;
BEGIN
  IF current_setting('conakrygo.skip_demo', true) = 'on' THEN RETURN; END IF;

  INSERT INTO users (phone, full_name, role, language) VALUES ('+224622100001', 'Aïssatou Bah', 'customer', 'fr')
    ON CONFLICT (phone) DO NOTHING;
  INSERT INTO saved_places (user_id, kind, label, address, landmark, lat, lng)
    SELECT u.id, v.kind, v.label, v.address, v.landmark, v.lat, v.lng
      FROM users u, (VALUES ('home', 'Maison', 'Kipé, Ratoma', 'Près du carrefour Kipé', 9.5960, -13.6550),
                            ('work', 'Bureau', 'Almamya, Kaloum', 'Face à la BCRG', 9.5092, -13.7122)) AS v(kind, label, address, landmark, lat, lng)
     WHERE u.phone = '+224622100001'
    ON CONFLICT (user_id, kind) WHERE kind IN ('home', 'work') DO NOTHING;

  INSERT INTO users (phone, full_name, role, language, status) VALUES ('+224622200001', 'Mamadou Diallo', 'driver', 'fr', 'active')
    ON CONFLICT (phone) DO NOTHING RETURNING id INTO v_driver;
  IF v_driver IS NOT NULL THEN
    INSERT INTO drivers (user_id, status, services, license_number, is_online, current_lat, current_lng, approved_at)
      VALUES (v_driver, 'approved', '{ride_car,ride_comfort,package}', 'GN-DL-448812', true, 9.5370, -13.6780, now());
    INSERT INTO vehicles (driver_id, kind, make, model, color, year, plate_number, verified)
      VALUES (v_driver, 'car', 'Toyota', 'Corolla', 'Vert', 2016, 'RC 4521 B', true);
  END IF;

  INSERT INTO users (phone, full_name, role, language, status) VALUES ('+224622200002', 'Ibrahima Camara', 'driver', 'fr', 'active')
    ON CONFLICT (phone) DO NOTHING RETURNING id INTO v_moto_driver;
  IF v_moto_driver IS NOT NULL THEN
    INSERT INTO drivers (user_id, status, services, license_number, is_online, current_lat, current_lng, approved_at)
      VALUES (v_moto_driver, 'approved', '{moto_taxi,package,food,shopping}', 'GN-DL-559023', true, 9.5410, -13.6650, now());
    INSERT INTO vehicles (driver_id, kind, make, model, color, year, plate_number, seats, verified)
      VALUES (v_moto_driver, 'moto', 'Haojue', 'HJ125', 'Rouge', 2021, 'MC 7788 A', 1, true);
  END IF;

  INSERT INTO users (phone, full_name, role, language) VALUES ('+224622300001', 'Fatoumata Sylla', 'merchant_owner', 'fr')
    ON CONFLICT (phone) DO NOTHING RETURNING id INTO v_owner;
  IF v_owner IS NOT NULL THEN
    INSERT INTO merchants (owner_id, name, slug, category, description, phone, address, landmark, zone_id, lat, lng, is_open, status, payout_phone,
                           opening_hours)
      VALUES (v_owner, 'Chez Fatou — Saveurs de Guinée', 'chez-fatou', 'restaurant', 'Riz gras, sauce feuille, poulet yassa',
              '+224622300001', 'Route du Niger, Dixinn', 'En face de la Mosquée de Dixinn',
              (SELECT id FROM zones WHERE code = 'DIXINN'), 9.5480, -13.6745, true, 'active', '+224622300001',
              '{"mon":[["08:00","22:00"]],"tue":[["08:00","22:00"]],"wed":[["08:00","22:00"]],"thu":[["08:00","22:00"]],"fri":[["14:00","23:00"]],"sat":[["08:00","23:00"]],"sun":[["10:00","22:00"]]}')
      RETURNING id INTO v_merchant;
    INSERT INTO product_categories (merchant_id, name_fr, name_en, sort_order) VALUES (v_merchant, 'Plats', 'Mains', 1) RETURNING id INTO v_cat;
    INSERT INTO products (merchant_id, category_id, name_fr, name_en, price) VALUES
      (v_merchant, v_cat, 'Riz gras au poulet', 'Jollof rice with chicken', 35000),
      (v_merchant, v_cat, 'Sauce feuille (manioc)', 'Cassava leaf stew', 30000),
      (v_merchant, v_cat, 'Poulet yassa', 'Chicken yassa', 40000),
      (v_merchant, v_cat, 'Fonio au lait', 'Fonio with milk', 15000),
      (v_merchant, v_cat, 'Jus de bissap', 'Hibiscus juice', 8000);
  END IF;
END $$;
