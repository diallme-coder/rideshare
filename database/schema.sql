-- =====================================================================
-- ConakryGo — PostgreSQL schema (PostgreSQL 14+)
-- Rides · Moto-taxi · Package delivery · Food · Shopping
--
-- Conventions
--   * Primary keys are UUIDs (gen_random_uuid()).
--   * Money is stored as BIGINT in Guinean Francs (GNF has no minor unit).
--   * Coordinates are DOUBLE PRECISION lat/lng. Live driver positions live
--     in Redis GEO; Postgres keeps the durable copy + trip breadcrumbs.
--   * Every mutable table has created_at / updated_at maintained by trigger.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pgcrypto;   -- gen_random_bytes for short codes

-- ---------------------------------------------------------------------
-- Enumerations
-- ---------------------------------------------------------------------
CREATE TYPE user_role AS ENUM (
  'customer', 'driver', 'merchant_owner', 'merchant_staff',
  'support_agent', 'call_center_agent', 'finance', 'admin', 'super_admin'
);
CREATE TYPE account_status   AS ENUM ('active', 'pending', 'suspended', 'banned', 'deleted');
CREATE TYPE app_language     AS ENUM ('fr', 'en');
CREATE TYPE service_type     AS ENUM ('ride_car', 'ride_comfort', 'moto_taxi', 'tricycle', 'package', 'food', 'shopping');
CREATE TYPE vehicle_kind     AS ENUM ('car', 'moto', 'tricycle', 'van');
CREATE TYPE driver_status    AS ENUM ('pending_documents', 'under_review', 'approved', 'rejected', 'suspended');
CREATE TYPE document_type    AS ENUM ('driver_license', 'national_id', 'vehicle_registration', 'insurance', 'criminal_record', 'profile_photo', 'vehicle_photo');
CREATE TYPE review_status    AS ENUM ('pending', 'approved', 'rejected', 'expired');
CREATE TYPE booking_channel  AS ENUM ('app', 'web', 'sms', 'ussd', 'call_center');
CREATE TYPE trip_status      AS ENUM (
  'requested', 'searching', 'accepted', 'driver_arriving', 'arrived',
  'in_progress', 'completed', 'cancelled_by_customer', 'cancelled_by_driver',
  'cancelled_by_admin', 'no_driver_found'
);
CREATE TYPE payment_method   AS ENUM ('orange_money', 'mtn_momo', 'cash', 'wallet');
CREATE TYPE payment_status   AS ENUM ('pending', 'processing', 'succeeded', 'failed', 'cancelled', 'refunded', 'partially_refunded');
CREATE TYPE order_status     AS ENUM ('pending', 'accepted', 'preparing', 'ready', 'picked_up', 'delivered', 'rejected', 'cancelled');
CREATE TYPE merchant_category AS ENUM ('restaurant', 'grocery', 'pharmacy', 'supermarket', 'electronics', 'fashion', 'other');
CREATE TYPE dispute_category AS ENUM ('overcharge', 'lost_item', 'safety', 'driver_behavior', 'customer_behavior', 'payment_issue', 'damaged_package', 'missing_items', 'late_delivery', 'other');
CREATE TYPE dispute_status   AS ENUM ('open', 'investigating', 'awaiting_reply', 'resolved', 'rejected', 'escalated');
CREATE TYPE priority_level   AS ENUM ('low', 'normal', 'high', 'urgent');
CREATE TYPE notif_channel    AS ENUM ('push', 'sms', 'in_app', 'email');
CREATE TYPE ledger_direction AS ENUM ('credit', 'debit');
CREATE TYPE ledger_reason    AS ENUM ('trip_earning', 'commission', 'tip', 'top_up', 'payout', 'refund', 'adjustment', 'cash_collected', 'promo', 'order_settlement', 'purchase');
CREATE TYPE payout_status    AS ENUM ('requested', 'approved', 'processing', 'paid', 'failed', 'rejected');
CREATE TYPE sms_direction    AS ENUM ('inbound', 'outbound');

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Great-circle distance in metres (used for SQL fallback matching & analytics)
CREATE OR REPLACE FUNCTION haversine_m(lat1 double precision, lng1 double precision,
                                       lat2 double precision, lng2 double precision)
RETURNS double precision AS $$
  SELECT 2 * 6371000 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
  ));
$$ LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE;

-- Short human-friendly reference codes (e.g. CG-7K2PQX) used in SMS & call center
CREATE OR REPLACE FUNCTION short_code(prefix text) RETURNS text AS $$
  SELECT prefix || '-' || upper(substr(translate(encode(gen_random_bytes(6), 'base64'), '+/=0O1Il', ''), 1, 6));
$$ LANGUAGE sql VOLATILE;

-- ---------------------------------------------------------------------
-- Geography: zones (Conakry communes + expansion cities)
-- ---------------------------------------------------------------------
CREATE TABLE zones (
  id            SERIAL PRIMARY KEY,
  code          TEXT UNIQUE NOT NULL,              -- 'KALOUM', 'RATOMA'...
  name          TEXT NOT NULL,
  city          TEXT NOT NULL DEFAULT 'Conakry',
  center_lat    DOUBLE PRECISION NOT NULL,
  center_lng    DOUBLE PRECISION NOT NULL,
  radius_m      INTEGER NOT NULL DEFAULT 5000,
  is_active     BOOLEAN NOT NULL DEFAULT true,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Identity & access
-- ---------------------------------------------------------------------
CREATE TABLE users (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone            TEXT UNIQUE NOT NULL CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),  -- E.164, e.g. +224622000000
  email            CITEXT UNIQUE,
  full_name        TEXT NOT NULL,
  password_hash    TEXT,                            -- staff accounts; customers/drivers use OTP
  role             user_role NOT NULL DEFAULT 'customer',
  status           account_status NOT NULL DEFAULT 'active',
  language         app_language NOT NULL DEFAULT 'fr',
  low_data_mode    BOOLEAN NOT NULL DEFAULT false,
  avatar_url       TEXT,
  home_zone_id     INTEGER REFERENCES zones(id),
  referral_code    TEXT UNIQUE,
  referred_by      UUID REFERENCES users(id),
  rating_avg       NUMERIC(3,2) NOT NULL DEFAULT 5.00,
  rating_count     INTEGER NOT NULL DEFAULT 0,
  last_login_at    TIMESTAMPTZ,
  deleted_at       TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_users_role ON users(role) WHERE deleted_at IS NULL;

-- Fine-grained RBAC: roles map to permissions; super admins may grant extras per user.
CREATE TABLE permissions (
  code         TEXT PRIMARY KEY,                    -- 'drivers.verify', 'disputes.resolve'...
  description  TEXT NOT NULL
);
CREATE TABLE role_permissions (
  role             user_role NOT NULL,
  permission_code  TEXT NOT NULL REFERENCES permissions(code) ON DELETE CASCADE,
  PRIMARY KEY (role, permission_code)
);
CREATE TABLE user_permission_overrides (
  user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission_code  TEXT NOT NULL REFERENCES permissions(code) ON DELETE CASCADE,
  granted          BOOLEAN NOT NULL,                -- true = grant, false = revoke
  granted_by       UUID REFERENCES users(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, permission_code)
);

CREATE TABLE otp_codes (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone        TEXT NOT NULL,
  code_hash    TEXT NOT NULL,
  purpose      TEXT NOT NULL DEFAULT 'login',
  attempts     SMALLINT NOT NULL DEFAULT 0,
  expires_at   TIMESTAMPTZ NOT NULL,
  consumed_at  TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_otp_phone ON otp_codes(phone, created_at DESC);

CREATE TABLE refresh_tokens (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash   TEXT NOT NULL UNIQUE,
  user_agent   TEXT,
  ip           INET,
  expires_at   TIMESTAMPTZ NOT NULL,
  revoked_at   TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_refresh_user ON refresh_tokens(user_id);

CREATE TABLE device_tokens (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  fcm_token    TEXT NOT NULL UNIQUE,
  platform     TEXT NOT NULL CHECK (platform IN ('android', 'ios', 'web')),
  app          TEXT NOT NULL CHECK (app IN ('customer', 'driver', 'merchant', 'admin')),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_device_tokens_user ON device_tokens(user_id);

CREATE TABLE emergency_contacts (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  phone       TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE saved_places (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label       TEXT NOT NULL,                        -- 'Maison', 'Bureau', 'Marché Madina'
  address     TEXT NOT NULL,
  landmark    TEXT,                                 -- landmarks matter more than street numbers in Conakry
  lat         DOUBLE PRECISION NOT NULL,
  lng         DOUBLE PRECISION NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Pricing
-- ---------------------------------------------------------------------
CREATE TABLE pricing_rules (
  id                 SERIAL PRIMARY KEY,
  service            service_type NOT NULL,
  zone_id            INTEGER REFERENCES zones(id),   -- NULL = default for all zones
  base_fare          BIGINT NOT NULL,
  per_km             BIGINT NOT NULL,
  per_minute         BIGINT NOT NULL,
  minimum_fare       BIGINT NOT NULL,
  booking_fee        BIGINT NOT NULL DEFAULT 0,
  cancellation_fee   BIGINT NOT NULL DEFAULT 0,
  commission_pct     NUMERIC(5,2) NOT NULL DEFAULT 15.00,
  max_surge          NUMERIC(4,2) NOT NULL DEFAULT 2.00,
  is_active          BOOLEAN NOT NULL DEFAULT true,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (service, zone_id)
);

CREATE TABLE promo_codes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code            CITEXT UNIQUE NOT NULL,
  description     TEXT,
  discount_pct    NUMERIC(5,2),
  discount_flat   BIGINT,
  max_discount    BIGINT,
  services        service_type[] NOT NULL DEFAULT '{}',   -- empty = all services
  usage_limit     INTEGER,
  per_user_limit  INTEGER NOT NULL DEFAULT 1,
  starts_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at         TIMESTAMPTZ,
  is_active       BOOLEAN NOT NULL DEFAULT true,
  created_by      UUID REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (discount_pct IS NOT NULL OR discount_flat IS NOT NULL)
);

-- ---------------------------------------------------------------------
-- Drivers, vehicles & verification
-- ---------------------------------------------------------------------
CREATE TABLE drivers (
  user_id            UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  status             driver_status NOT NULL DEFAULT 'pending_documents',
  services           service_type[] NOT NULL DEFAULT '{ride_car}',
  license_number     TEXT,
  license_expires_on DATE,
  is_online          BOOLEAN NOT NULL DEFAULT false,
  current_lat        DOUBLE PRECISION,
  current_lng        DOUBLE PRECISION,
  heading            SMALLINT,
  location_updated_at TIMESTAMPTZ,
  acceptance_rate    NUMERIC(5,2) NOT NULL DEFAULT 100.00,
  cancellation_rate  NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  total_trips        INTEGER NOT NULL DEFAULT 0,
  accepts_cash       BOOLEAN NOT NULL DEFAULT true,
  cash_limit         BIGINT NOT NULL DEFAULT 500000,   -- max unremitted cash commission before auto-offline
  approved_by        UUID REFERENCES users(id),
  approved_at        TIMESTAMPTZ,
  suspended_reason   TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_drivers_online ON drivers(is_online, status) WHERE is_online;
CREATE INDEX idx_drivers_geo ON drivers(current_lat, current_lng) WHERE is_online;

CREATE TABLE vehicles (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id     UUID NOT NULL REFERENCES drivers(user_id) ON DELETE CASCADE,
  kind          vehicle_kind NOT NULL,
  make          TEXT NOT NULL,
  model         TEXT NOT NULL,
  color         TEXT NOT NULL,
  year          SMALLINT CHECK (year BETWEEN 1980 AND 2100),
  plate_number  TEXT UNIQUE NOT NULL,
  seats         SMALLINT NOT NULL DEFAULT 4,
  is_active     BOOLEAN NOT NULL DEFAULT true,
  verified      BOOLEAN NOT NULL DEFAULT false,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_vehicles_driver ON vehicles(driver_id);

CREATE TABLE driver_documents (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id        UUID NOT NULL REFERENCES drivers(user_id) ON DELETE CASCADE,
  vehicle_id       UUID REFERENCES vehicles(id) ON DELETE SET NULL,
  doc_type         document_type NOT NULL,
  file_url         TEXT NOT NULL,                  -- Firebase Storage path (private bucket)
  status           review_status NOT NULL DEFAULT 'pending',
  expires_on       DATE,
  reviewed_by      UUID REFERENCES users(id),
  reviewed_at      TIMESTAMPTZ,
  rejection_reason TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_driver_docs_review ON driver_documents(status, created_at) WHERE status = 'pending';

-- ---------------------------------------------------------------------
-- Merchants & catalogue
-- ---------------------------------------------------------------------
CREATE TABLE merchants (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id         UUID NOT NULL REFERENCES users(id),
  name             TEXT NOT NULL,
  slug             TEXT UNIQUE NOT NULL,
  category         merchant_category NOT NULL,
  description      TEXT,
  phone            TEXT NOT NULL,
  address          TEXT NOT NULL,
  landmark         TEXT,
  zone_id          INTEGER REFERENCES zones(id),
  lat              DOUBLE PRECISION NOT NULL,
  lng              DOUBLE PRECISION NOT NULL,
  logo_url         TEXT,
  cover_url        TEXT,
  opening_hours    JSONB NOT NULL DEFAULT '{}'::jsonb,  -- {"mon":[["08:00","22:00"]],...}
  is_open          BOOLEAN NOT NULL DEFAULT false,
  prep_time_min    SMALLINT NOT NULL DEFAULT 20,
  min_order        BIGINT NOT NULL DEFAULT 0,
  commission_pct   NUMERIC(5,2) NOT NULL DEFAULT 12.00,
  status           account_status NOT NULL DEFAULT 'pending',
  rating_avg       NUMERIC(3,2) NOT NULL DEFAULT 5.00,
  rating_count     INTEGER NOT NULL DEFAULT 0,
  payout_method    payment_method NOT NULL DEFAULT 'orange_money',
  payout_phone     TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_merchants_zone ON merchants(zone_id, category) WHERE status = 'active';

CREATE TABLE merchant_staff (
  merchant_id  UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  can_manage_menu BOOLEAN NOT NULL DEFAULT false,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (merchant_id, user_id)
);

CREATE TABLE product_categories (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id  UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  name_fr      TEXT NOT NULL,
  name_en      TEXT NOT NULL,
  sort_order   SMALLINT NOT NULL DEFAULT 0
);

CREATE TABLE products (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id    UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  category_id    UUID REFERENCES product_categories(id) ON DELETE SET NULL,
  name_fr        TEXT NOT NULL,
  name_en        TEXT NOT NULL,
  description_fr TEXT,
  description_en TEXT,
  price          BIGINT NOT NULL CHECK (price >= 0),
  image_url      TEXT,
  is_available   BOOLEAN NOT NULL DEFAULT true,
  stock          INTEGER,                          -- NULL = not tracked
  options        JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_products_merchant ON products(merchant_id) WHERE is_available;

-- ---------------------------------------------------------------------
-- Trips: one table for rides, moto-taxi, package, food & shopping legs
-- ---------------------------------------------------------------------
CREATE TABLE trips (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code              TEXT UNIQUE NOT NULL DEFAULT short_code('CG'),
  service           service_type NOT NULL,
  status            trip_status NOT NULL DEFAULT 'requested',
  channel           booking_channel NOT NULL DEFAULT 'app',
  customer_id       UUID NOT NULL REFERENCES users(id),
  driver_id         UUID REFERENCES drivers(user_id),
  vehicle_id        UUID REFERENCES vehicles(id),
  booked_by_agent   UUID REFERENCES users(id),      -- call-center agent
  zone_id           INTEGER REFERENCES zones(id),
  pickup_address    TEXT NOT NULL,
  pickup_landmark   TEXT,
  pickup_lat        DOUBLE PRECISION NOT NULL,
  pickup_lng        DOUBLE PRECISION NOT NULL,
  dropoff_address   TEXT NOT NULL,
  dropoff_landmark  TEXT,
  dropoff_lat       DOUBLE PRECISION NOT NULL,
  dropoff_lng       DOUBLE PRECISION NOT NULL,
  stops             JSONB NOT NULL DEFAULT '[]'::jsonb,
  route_polyline    TEXT,                           -- encoded polyline from Google Directions
  distance_m        INTEGER,
  duration_s        INTEGER,
  estimated_fare    BIGINT NOT NULL,
  final_fare        BIGINT,
  discount          BIGINT NOT NULL DEFAULT 0,
  tip               BIGINT NOT NULL DEFAULT 0,
  surge_multiplier  NUMERIC(4,2) NOT NULL DEFAULT 1.00,
  commission_pct    NUMERIC(5,2) NOT NULL,
  promo_code_id     UUID REFERENCES promo_codes(id),
  payment_method    payment_method NOT NULL DEFAULT 'cash',
  payment_msisdn    TEXT,                           -- mobile money wallet to charge at completion
  payment_status    payment_status NOT NULL DEFAULT 'pending',
  safety_pin        CHAR(4) NOT NULL DEFAULT lpad((floor(random() * 10000))::int::text, 4, '0'),
  is_shared         BOOLEAN NOT NULL DEFAULT false,
  scheduled_for     TIMESTAMPTZ,                    -- reservation: tomorrow .. +7 days, dispatched 15 min before
  reminder_sent_at  TIMESTAMPTZ,
  notes             TEXT,
  requested_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  accepted_at       TIMESTAMPTZ,
  arrived_at        TIMESTAMPTZ,
  started_at        TIMESTAMPTZ,
  completed_at      TIMESTAMPTZ,
  cancelled_at      TIMESTAMPTZ,
  cancel_reason     TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (driver_id IS NOT NULL OR status IN ('requested','searching','cancelled_by_customer','cancelled_by_admin','no_driver_found'))
);
CREATE INDEX idx_trips_customer ON trips(customer_id, requested_at DESC);
CREATE INDEX idx_trips_driver   ON trips(driver_id, requested_at DESC);
CREATE INDEX idx_trips_status   ON trips(status) WHERE status IN ('requested','searching','accepted','driver_arriving','arrived','in_progress');
CREATE INDEX idx_trips_day      ON trips(requested_at);
CREATE INDEX idx_trips_reservations ON trips(scheduled_for) WHERE status = 'requested' AND scheduled_for IS NOT NULL;
-- A driver can only be on one active job at a time
CREATE UNIQUE INDEX uq_driver_active_trip ON trips(driver_id)
  WHERE status IN ('accepted','driver_arriving','arrived','in_progress');

-- Shared rides ("Select a fellow rider")
CREATE TABLE trip_riders (
  trip_id      UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id      UUID NOT NULL REFERENCES users(id),
  status       TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited','accepted','declined','dropped_off')),
  fare_share   BIGINT,
  invited_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  responded_at TIMESTAMPTZ,
  PRIMARY KEY (trip_id, user_id)
);

CREATE TABLE trip_events (
  id          BIGSERIAL PRIMARY KEY,
  trip_id     UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  status      trip_status NOT NULL,
  actor_id    UUID REFERENCES users(id),
  meta        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_trip_events_trip ON trip_events(trip_id, created_at);

-- Driver offers sent during dispatch (for acceptance-rate & audit)
CREATE TABLE trip_offers (
  id           BIGSERIAL PRIMARY KEY,
  trip_id      UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  driver_id    UUID NOT NULL REFERENCES drivers(user_id),
  distance_m   INTEGER,
  response     TEXT CHECK (response IN ('accepted','declined','expired')),
  offered_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  responded_at TIMESTAMPTZ
);
CREATE INDEX idx_trip_offers_driver ON trip_offers(driver_id, offered_at DESC);

-- GPS breadcrumbs (consider monthly partitioning above ~50M rows)
CREATE TABLE trip_locations (
  id          BIGSERIAL PRIMARY KEY,
  trip_id     UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  lat         DOUBLE PRECISION NOT NULL,
  lng         DOUBLE PRECISION NOT NULL,
  speed_kmh   REAL,
  heading     SMALLINT,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_trip_locations_trip ON trip_locations(trip_id, recorded_at);

CREATE TABLE package_details (
  trip_id          UUID PRIMARY KEY REFERENCES trips(id) ON DELETE CASCADE,
  sender_name      TEXT NOT NULL,
  sender_phone     TEXT NOT NULL,
  recipient_name   TEXT NOT NULL,
  recipient_phone  TEXT NOT NULL,
  size             TEXT NOT NULL CHECK (size IN ('small','medium','large')),
  weight_kg        NUMERIC(6,2),
  description      TEXT,
  is_fragile       BOOLEAN NOT NULL DEFAULT false,
  declared_value   BIGINT,
  cash_on_delivery BIGINT NOT NULL DEFAULT 0,
  delivery_otp     CHAR(4) NOT NULL DEFAULT lpad((floor(random() * 10000))::int::text, 4, '0'),
  pickup_photo_url TEXT,
  proof_photo_url  TEXT,
  delivered_to     TEXT
);

-- ---------------------------------------------------------------------
-- Orders (food & shopping). Delivery leg is a trip.
-- ---------------------------------------------------------------------
CREATE TABLE orders (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code            TEXT UNIQUE NOT NULL DEFAULT short_code('CMD'),
  merchant_id     UUID NOT NULL REFERENCES merchants(id),
  customer_id     UUID NOT NULL REFERENCES users(id),
  trip_id         UUID UNIQUE REFERENCES trips(id),
  kind            service_type NOT NULL CHECK (kind IN ('food','shopping')),
  status          order_status NOT NULL DEFAULT 'pending',
  channel         booking_channel NOT NULL DEFAULT 'app',
  subtotal        BIGINT NOT NULL,
  delivery_fee    BIGINT NOT NULL,
  service_fee     BIGINT NOT NULL DEFAULT 0,
  discount        BIGINT NOT NULL DEFAULT 0,
  total           BIGINT NOT NULL,
  payment_method  payment_method NOT NULL,
  payment_status  payment_status NOT NULL DEFAULT 'pending',
  delivery_address TEXT NOT NULL,
  delivery_lat    DOUBLE PRECISION NOT NULL,
  delivery_lng    DOUBLE PRECISION NOT NULL,
  notes           TEXT,
  shopping_list   TEXT,                             -- free text list for "buy for me" shopping
  accepted_at     TIMESTAMPTZ,
  ready_at        TIMESTAMPTZ,
  delivered_at    TIMESTAMPTZ,
  cancelled_at    TIMESTAMPTZ,
  cancel_reason   TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (total = subtotal + delivery_fee + service_fee - discount)
);
CREATE INDEX idx_orders_merchant ON orders(merchant_id, created_at DESC);
CREATE INDEX idx_orders_customer ON orders(customer_id, created_at DESC);

CREATE TABLE order_items (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id  UUID REFERENCES products(id),
  name        TEXT NOT NULL,                        -- snapshot at order time
  unit_price  BIGINT NOT NULL,
  quantity    INTEGER NOT NULL CHECK (quantity > 0),
  options     JSONB NOT NULL DEFAULT '[]'::jsonb,
  line_total  BIGINT GENERATED ALWAYS AS (unit_price * quantity) STORED
);

-- ---------------------------------------------------------------------
-- Payments, wallets & payouts
-- ---------------------------------------------------------------------
CREATE TABLE payments (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purpose             TEXT NOT NULL DEFAULT 'trip' CHECK (purpose IN ('trip','order','top_up')),
  trip_id             UUID REFERENCES trips(id),
  order_id            UUID REFERENCES orders(id),
  payer_id            UUID NOT NULL REFERENCES users(id),
  method              payment_method NOT NULL,
  status              payment_status NOT NULL DEFAULT 'pending',
  amount              BIGINT NOT NULL CHECK (amount > 0),
  currency            CHAR(3) NOT NULL DEFAULT 'GNF',
  msisdn              TEXT,                         -- mobile money wallet number
  provider_reference  TEXT,
  provider_status     TEXT,
  idempotency_key     TEXT UNIQUE NOT NULL,
  raw_response        JSONB,
  failure_reason      TEXT,
  refunded_amount     BIGINT NOT NULL DEFAULT 0,
  completed_at        TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (purpose = 'top_up' OR trip_id IS NOT NULL OR order_id IS NOT NULL)
);
CREATE INDEX idx_payments_provider_ref ON payments(method, provider_reference);
CREATE INDEX idx_payments_status ON payments(status, created_at);

CREATE TABLE payment_webhooks (
  id           BIGSERIAL PRIMARY KEY,
  provider     payment_method NOT NULL,
  event_id     TEXT,
  payload      JSONB NOT NULL,
  signature_ok BOOLEAN NOT NULL,
  processed_at TIMESTAMPTZ,
  received_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (provider, event_id)
);

CREATE TABLE wallets (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user  UUID UNIQUE REFERENCES users(id),
  owner_merchant UUID UNIQUE REFERENCES merchants(id),
  balance     BIGINT NOT NULL DEFAULT 0,             -- may go negative for drivers owing cash commission
  currency    CHAR(3) NOT NULL DEFAULT 'GNF',
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((owner_user IS NULL) <> (owner_merchant IS NULL))
);

-- Append-only double-entry style ledger; balance is derived & cached in wallets
CREATE TABLE ledger_entries (
  id           BIGSERIAL PRIMARY KEY,
  wallet_id    UUID NOT NULL REFERENCES wallets(id),
  direction    ledger_direction NOT NULL,
  reason       ledger_reason NOT NULL,
  amount       BIGINT NOT NULL CHECK (amount > 0),
  balance_after BIGINT NOT NULL,
  trip_id      UUID REFERENCES trips(id),
  order_id     UUID REFERENCES orders(id),
  payment_id   UUID REFERENCES payments(id),
  payout_id    UUID,
  memo         TEXT,
  created_by   UUID REFERENCES users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_ledger_wallet ON ledger_entries(wallet_id, created_at DESC);

CREATE TABLE payouts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id     UUID NOT NULL REFERENCES wallets(id),
  amount        BIGINT NOT NULL CHECK (amount > 0),
  method        payment_method NOT NULL CHECK (method IN ('orange_money','mtn_momo')),
  msisdn        TEXT NOT NULL,
  status        payout_status NOT NULL DEFAULT 'requested',
  provider_reference TEXT,
  reviewed_by   UUID REFERENCES users(id),
  reviewed_at   TIMESTAMPTZ,
  failure_reason TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE ledger_entries ADD CONSTRAINT fk_ledger_payout FOREIGN KEY (payout_id) REFERENCES payouts(id);

CREATE TABLE promo_redemptions (
  promo_id    UUID NOT NULL REFERENCES promo_codes(id),
  user_id     UUID NOT NULL REFERENCES users(id),
  trip_id     UUID REFERENCES trips(id),
  order_id    UUID REFERENCES orders(id),
  amount      BIGINT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_promo_redemptions ON promo_redemptions(promo_id, user_id);

-- ---------------------------------------------------------------------
-- Ratings
-- ---------------------------------------------------------------------
CREATE TABLE ratings (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id      UUID REFERENCES trips(id),
  order_id     UUID REFERENCES orders(id),
  rater_id     UUID NOT NULL REFERENCES users(id),
  ratee_user   UUID REFERENCES users(id),
  ratee_merchant UUID REFERENCES merchants(id),
  stars        SMALLINT NOT NULL CHECK (stars BETWEEN 1 AND 5),
  tags         TEXT[] NOT NULL DEFAULT '{}',          -- 'clean_car','safe_driving','polite'...
  comment      TEXT,
  is_hidden    BOOLEAN NOT NULL DEFAULT false,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((ratee_user IS NULL) <> (ratee_merchant IS NULL))
);
CREATE UNIQUE INDEX uq_rating_trip_rater ON ratings(trip_id, rater_id) WHERE trip_id IS NOT NULL;
CREATE UNIQUE INDEX uq_rating_order_rater ON ratings(order_id, rater_id, ratee_merchant) WHERE order_id IS NOT NULL;

-- ---------------------------------------------------------------------
-- Support: disputes, SOS, call center, SMS
-- ---------------------------------------------------------------------
CREATE TABLE disputes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code            TEXT UNIQUE NOT NULL DEFAULT short_code('LIT'),
  trip_id         UUID REFERENCES trips(id),
  order_id        UUID REFERENCES orders(id),
  opened_by       UUID NOT NULL REFERENCES users(id),
  against_user    UUID REFERENCES users(id),
  against_merchant UUID REFERENCES merchants(id),
  category        dispute_category NOT NULL,
  status          dispute_status NOT NULL DEFAULT 'open',
  priority        priority_level NOT NULL DEFAULT 'normal',
  description     TEXT NOT NULL,
  evidence_urls   TEXT[] NOT NULL DEFAULT '{}',
  assigned_to     UUID REFERENCES users(id),
  resolution      TEXT,
  refund_amount   BIGINT NOT NULL DEFAULT 0,
  sla_due_at      TIMESTAMPTZ NOT NULL DEFAULT now() + interval '48 hours',
  resolved_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_disputes_queue ON disputes(status, priority, created_at);

CREATE TABLE dispute_messages (
  id           BIGSERIAL PRIMARY KEY,
  dispute_id   UUID NOT NULL REFERENCES disputes(id) ON DELETE CASCADE,
  author_id    UUID NOT NULL REFERENCES users(id),
  body         TEXT NOT NULL,
  attachments  TEXT[] NOT NULL DEFAULT '{}',
  is_internal  BOOLEAN NOT NULL DEFAULT false,       -- staff-only notes
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE sos_alerts (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id      UUID REFERENCES trips(id),
  user_id      UUID NOT NULL REFERENCES users(id),
  lat          DOUBLE PRECISION,
  lng          DOUBLE PRECISION,
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','acknowledged','closed')),
  handled_by   UUID REFERENCES users(id),
  notes        TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at    TIMESTAMPTZ
);

CREATE TABLE call_center_calls (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id      UUID NOT NULL REFERENCES users(id),
  caller_phone  TEXT NOT NULL,
  customer_id   UUID REFERENCES users(id),
  trip_id       UUID REFERENCES trips(id),
  order_id      UUID REFERENCES orders(id),
  direction     TEXT NOT NULL DEFAULT 'inbound' CHECK (direction IN ('inbound','outbound')),
  outcome       TEXT NOT NULL CHECK (outcome IN ('booked','info','complaint','cancelled','no_answer','other')),
  language      app_language NOT NULL DEFAULT 'fr',
  duration_s    INTEGER,
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_calls_agent ON call_center_calls(agent_id, created_at DESC);

CREATE TABLE sms_messages (
  id            BIGSERIAL PRIMARY KEY,
  direction     sms_direction NOT NULL,
  phone         TEXT NOT NULL,
  body          TEXT NOT NULL,
  intent        TEXT,                               -- 'book','status','cancel','help'...
  parsed        JSONB,
  trip_id       UUID REFERENCES trips(id),
  provider      TEXT,
  provider_id   TEXT,
  delivery_status TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_sms_phone ON sms_messages(phone, created_at DESC);

-- Short-lived SMS conversation state (multi-step booking over SMS)
CREATE TABLE sms_sessions (
  phone        TEXT PRIMARY KEY,
  state        TEXT NOT NULL,
  data         JSONB NOT NULL DEFAULT '{}'::jsonb,
  expires_at   TIMESTAMPTZ NOT NULL,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Notifications, settings, audit
-- ---------------------------------------------------------------------
CREATE TABLE notifications (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type         TEXT NOT NULL,                       -- 'trip.accepted','payment.succeeded'...
  title        TEXT NOT NULL,
  body         TEXT NOT NULL,
  data         JSONB NOT NULL DEFAULT '{}'::jsonb,
  channels     notif_channel[] NOT NULL DEFAULT '{in_app}',
  read_at      TIMESTAMPTZ,
  sent_at      TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_notifications_user ON notifications(user_id, created_at DESC);
CREATE INDEX idx_notifications_unread ON notifications(user_id) WHERE read_at IS NULL;

CREATE TABLE app_settings (
  key          TEXT PRIMARY KEY,
  value        JSONB NOT NULL,
  description  TEXT,
  updated_by   UUID REFERENCES users(id),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE audit_logs (
  id           BIGSERIAL PRIMARY KEY,
  actor_id     UUID REFERENCES users(id),
  actor_role   user_role,
  action       TEXT NOT NULL,                       -- 'driver.approve','dispute.resolve'...
  entity_type  TEXT NOT NULL,
  entity_id    TEXT,
  before       JSONB,
  after        JSONB,
  ip           INET,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX idx_audit_actor ON audit_logs(actor_id, created_at DESC);

-- ---------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'zones','users','pricing_rules','drivers','vehicles','driver_documents','merchants',
    'products','trips','orders','payments','payouts','disputes'
  ] LOOP
    EXECUTE format('CREATE TRIGGER trg_%s_updated BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t, t);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------
-- Rating aggregates
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION apply_rating() RETURNS trigger AS $$
BEGIN
  IF NEW.ratee_user IS NOT NULL THEN
    UPDATE users SET
      rating_avg   = ((rating_avg * rating_count) + NEW.stars) / (rating_count + 1),
      rating_count = rating_count + 1
    WHERE id = NEW.ratee_user;
  ELSE
    UPDATE merchants SET
      rating_avg   = ((rating_avg * rating_count) + NEW.stars) / (rating_count + 1),
      rating_count = rating_count + 1
    WHERE id = NEW.ratee_merchant;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER trg_ratings_apply AFTER INSERT ON ratings FOR EACH ROW EXECUTE FUNCTION apply_rating();

-- ---------------------------------------------------------------------
-- Analytics views
-- ---------------------------------------------------------------------
CREATE VIEW v_daily_kpis AS
SELECT
  date_trunc('day', requested_at AT TIME ZONE 'Africa/Conakry')::date AS day,
  service,
  count(*)                                                     AS requests,
  count(*) FILTER (WHERE status = 'completed')                 AS completed,
  count(*) FILTER (WHERE status::text LIKE 'cancelled%')       AS cancelled,
  count(*) FILTER (WHERE status = 'no_driver_found')           AS unfulfilled,
  coalesce(sum(final_fare) FILTER (WHERE status = 'completed'), 0) AS gmv,
  coalesce(sum(round(final_fare * commission_pct / 100)) FILTER (WHERE status = 'completed'), 0)::bigint AS commission,
  avg(extract(epoch FROM accepted_at - requested_at)) FILTER (WHERE accepted_at IS NOT NULL) AS avg_accept_s
FROM trips
GROUP BY 1, 2;

CREATE VIEW v_payment_mix AS
SELECT date_trunc('day', created_at)::date AS day, method,
       count(*) AS payments, sum(amount) FILTER (WHERE status = 'succeeded') AS collected,
       count(*) FILTER (WHERE status = 'failed') AS failed
FROM payments GROUP BY 1, 2;

CREATE VIEW v_channel_mix AS
SELECT date_trunc('day', requested_at)::date AS day, channel, count(*) AS trips
FROM trips GROUP BY 1, 2;
