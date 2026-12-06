-- Complaints (disputes) are shown on the trip/order they concern, to the customer, the driver and the merchant.
-- Each message says who may read it besides staff: everyone involved, only the person who complained
-- ('opener'), or only the driver/merchant the complaint is about ('involved').
ALTER TABLE dispute_messages ADD COLUMN IF NOT EXISTS audience TEXT NOT NULL DEFAULT 'all';
ALTER TABLE dispute_messages DROP CONSTRAINT IF EXISTS dispute_messages_audience_check;
ALTER TABLE dispute_messages ADD CONSTRAINT dispute_messages_audience_check CHECK (audience IN ('all', 'opener', 'involved'));
-- Until now participants' own messages were only meant for staff and themselves
UPDATE dispute_messages m SET audience = 'opener'
  FROM disputes d
 WHERE m.dispute_id = d.id AND m.author_id = d.opened_by AND m.audience = 'all';

CREATE INDEX IF NOT EXISTS idx_disputes_trip ON disputes (trip_id) WHERE trip_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_disputes_order ON disputes (order_id) WHERE order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_disputes_against_user ON disputes (against_user) WHERE against_user IS NOT NULL;
