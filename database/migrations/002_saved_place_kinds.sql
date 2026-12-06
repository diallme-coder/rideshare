-- Saved places get a kind: one 'home' and one 'work' per customer (predefined slots) plus any number of 'other'.
-- The label stays free text, so a customer can rename "Maison" to "Chez maman" and it is still the home slot.
ALTER TABLE saved_places ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'other';
ALTER TABLE saved_places ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE saved_places DROP CONSTRAINT IF EXISTS saved_places_kind_check;
ALTER TABLE saved_places ADD CONSTRAINT saved_places_kind_check CHECK (kind IN ('home', 'work', 'other'));

-- Existing places named like home/work become those slots (oldest one per customer)
UPDATE saved_places s SET kind = 'home'
 WHERE s.id IN (SELECT DISTINCT ON (user_id) id FROM saved_places
                 WHERE lower(label) IN ('maison', 'home', 'domicile') ORDER BY user_id, created_at);
UPDATE saved_places s SET kind = 'work'
 WHERE kind = 'other' AND s.id IN (SELECT DISTINCT ON (user_id) id FROM saved_places
                 WHERE kind = 'other' AND lower(label) IN ('bureau', 'work', 'travail', 'office') ORDER BY user_id, created_at);

CREATE UNIQUE INDEX IF NOT EXISTS uq_saved_places_home_work ON saved_places (user_id, kind) WHERE kind IN ('home', 'work');
CREATE INDEX IF NOT EXISTS idx_saved_places_user ON saved_places (user_id);
