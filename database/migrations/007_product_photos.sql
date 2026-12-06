-- Product photos uploaded from the merchant portal (stored here, served at /media/products/:id with long caching)
-- and an optional "was" price to show a discount (struck through next to the price).
ALTER TABLE products ADD COLUMN IF NOT EXISTS compare_at_price BIGINT CHECK (compare_at_price IS NULL OR compare_at_price >= 0);

CREATE TABLE IF NOT EXISTS product_images (
  product_id  UUID PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
  mime        TEXT NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp')),
  data        BYTEA NOT NULL,
  bytes       INT NOT NULL CHECK (bytes BETWEEN 1 AND 409600),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
