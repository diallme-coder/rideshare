-- Staff roles by access level (see backend/src/rbac/permissions.js ROLE_INFO):
--   operations_manager  drivers & trips        marketing_manager  promotions & referrals
--   driver_manager      driver onboarding      merchant_manager   stores & restaurants
-- Existing roles keep their codes: support_agent = Customer Support, call_center_agent = Dispatcher,
-- finance = Finance Manager.
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'operations_manager';
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'marketing_manager';
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'driver_manager';
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'merchant_manager';
