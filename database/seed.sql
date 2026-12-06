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
-- Account approvals: default steps per account type (customers: none, the phone check is enough)
-- and the messages written by the legal team. Existing rows are never overwritten.
-- ---------------------------------------------------------------------
INSERT INTO approval_steps (account_type, position, step_key, name_fr, name_en, permission, sla_hours) VALUES
  ('driver', 1, 'documents', 'Vérification des documents', 'Document check', 'drivers.verify', 48),
  ('driver', 2, 'legal_check', 'Contrôle juridique (permis, casier, assurance)', 'Legal check (licence, record, insurance)', 'applications.legal_review', 72),
  ('driver', 3, 'final', 'Validation finale', 'Final approval', 'applications.approve', 24),
  ('merchant', 1, 'legal_documents', 'Documents légaux (RCCM, NIF, contrat)', 'Legal documents (RCCM, tax ID, contract)', 'applications.legal_review', 72),
  ('merchant', 2, 'store_check', 'Vérification de la boutique', 'Store check', 'merchants.approve', 48),
  ('merchant', 3, 'final', 'Validation finale', 'Final approval', 'applications.approve', 24),
  ('staff', 1, 'contract', 'Contrat et confidentialité signés', 'Contract and confidentiality signed', 'applications.legal_review', 48),
  ('staff', 2, 'final', 'Validation par la direction', 'Management approval', 'roles.manage', 24)
ON CONFLICT (account_type, step_key) DO NOTHING;

-- Templates: SMS starts with the brand (SMS has no sender name on some networks); push/in-app bodies do not.
INSERT INTO message_templates (event, account_type, language, sms_body, push_title, push_body, send_sms) VALUES
  ('received', 'customer', 'fr', 'ConakryGo : bonjour {{first_name}}, nous avons bien reçu votre inscription (réf. {{reference}}). Délai de traitement : {{processing_time}}. Vous serez informé(e) par SMS.', 'Inscription reçue', 'bonjour {{first_name}}, nous avons bien reçu votre inscription (réf. {{reference}}). Délai de traitement : {{processing_time}}. Vous serez informé(e) par SMS.', true),
  ('received', 'customer', 'en', 'ConakryGo: hello {{first_name}}, we have received your sign-up (ref. {{reference}}). Processing time: {{processing_time}}. We will let you know by SMS.', 'Sign-up received', 'hello {{first_name}}, we have received your sign-up (ref. {{reference}}). Processing time: {{processing_time}}. We will let you know by SMS.', true),
  ('info_requested', 'customer', 'fr', 'ConakryGo : {{first_name}}, il manque une information pour votre dossier {{reference}} : {{reason}}. Mettez-la à jour dans l''application. Aide : {{support_phone}}', 'Information manquante', '{{first_name}}, il manque une information pour votre dossier {{reference}} : {{reason}}. Mettez-la à jour dans l''application. Aide : {{support_phone}}', true),
  ('info_requested', 'customer', 'en', 'ConakryGo: {{first_name}}, we need one more thing for your file {{reference}}: {{reason}}. Please update it in the app. Help: {{support_phone}}', 'Information needed', '{{first_name}}, we need one more thing for your file {{reference}}: {{reason}}. Please update it in the app. Help: {{support_phone}}', true),
  ('approved', 'customer', 'fr', 'ConakryGo : Félicitations {{first_name}} ! Votre compte ConakryGo est activé. Commandez une course, une moto, un colis ou un repas dès maintenant. Bienvenue !', 'Bienvenue sur ConakryGo !', 'Félicitations {{first_name}} ! Votre compte ConakryGo est activé. Commandez une course, une moto, un colis ou un repas dès maintenant. Bienvenue !', true),
  ('approved', 'customer', 'en', 'ConakryGo: Congratulations {{first_name}}! Your ConakryGo account is active. Book a ride, a moto, a package or a meal right now. Welcome!', 'Welcome to ConakryGo!', 'Congratulations {{first_name}}! Your ConakryGo account is active. Book a ride, a moto, a package or a meal right now. Welcome!', true),
  ('rejected', 'customer', 'fr', 'ConakryGo : {{first_name}}, votre inscription (réf. {{reference}}) n''a pas pu être acceptée. Motif : {{reason}}. Vous pouvez contester cette décision sous 15 jours au {{support_phone}}.', 'Inscription non acceptée', '{{first_name}}, votre inscription (réf. {{reference}}) n''a pas pu être acceptée. Motif : {{reason}}. Vous pouvez contester cette décision sous 15 jours au {{support_phone}}.', true),
  ('rejected', 'customer', 'en', 'ConakryGo: {{first_name}}, your sign-up (ref. {{reference}}) could not be accepted. Reason: {{reason}}. You may contest this decision within 15 days on {{support_phone}}.', 'Sign-up not accepted', '{{first_name}}, your sign-up (ref. {{reference}}) could not be accepted. Reason: {{reason}}. You may contest this decision within 15 days on {{support_phone}}.', true),
  ('deactivated', 'customer', 'fr', 'ConakryGo : {{first_name}}, votre compte a été désactivé. Motif : {{reason}}. Vous pouvez contester cette décision sous 15 jours au {{support_phone}}.', 'Compte désactivé', '{{first_name}}, votre compte a été désactivé. Motif : {{reason}}. Vous pouvez contester cette décision sous 15 jours au {{support_phone}}.', true),
  ('deactivated', 'customer', 'en', 'ConakryGo: {{first_name}}, your account has been deactivated. Reason: {{reason}}. You may contest this decision within 15 days on {{support_phone}}.', 'Account deactivated', '{{first_name}}, your account has been deactivated. Reason: {{reason}}. You may contest this decision within 15 days on {{support_phone}}.', true),
  ('reactivated', 'customer', 'fr', 'ConakryGo : Bonne nouvelle {{first_name}} : votre compte est de nouveau actif. Merci de votre confiance.', 'Compte réactivé', 'Bonne nouvelle {{first_name}} : votre compte est de nouveau actif. Merci de votre confiance.', true),
  ('reactivated', 'customer', 'en', 'ConakryGo: Good news {{first_name}}: your account is active again. Thank you for your trust.', 'Account reactivated', 'Good news {{first_name}}: your account is active again. Thank you for your trust.', true),
  ('received', 'driver', 'fr', 'ConakryGo : {{first_name}}, nous avons bien reçu votre candidature chauffeur (réf. {{reference}}). Nous vérifions votre dossier. Délai de traitement : {{processing_time}}. Vous serez informé par SMS.', 'Candidature reçue', '{{first_name}}, nous avons bien reçu votre candidature chauffeur (réf. {{reference}}). Nous vérifions votre dossier. Délai de traitement : {{processing_time}}. Vous serez informé par SMS.', true),
  ('received', 'driver', 'en', 'ConakryGo: {{first_name}}, we have received your driver application (ref. {{reference}}). We are reviewing your file. Processing time: {{processing_time}}. We will let you know by SMS.', 'Application received', '{{first_name}}, we have received your driver application (ref. {{reference}}). We are reviewing your file. Processing time: {{processing_time}}. We will let you know by SMS.', true),
  ('info_requested', 'driver', 'fr', 'ConakryGo : {{first_name}}, votre dossier chauffeur {{reference}} est incomplet : {{reason}}. Corrigez-le dans l''application Chauffeur ; le traitement reprend dès réception.', 'Dossier incomplet', '{{first_name}}, votre dossier chauffeur {{reference}} est incomplet : {{reason}}. Corrigez-le dans l''application Chauffeur ; le traitement reprend dès réception.', true),
  ('info_requested', 'driver', 'en', 'ConakryGo: {{first_name}}, your driver file {{reference}} is incomplete: {{reason}}. Please fix it in the Driver app; review resumes as soon as we receive it.', 'Application incomplete', '{{first_name}}, your driver file {{reference}} is incomplete: {{reason}}. Please fix it in the Driver app; review resumes as soon as we receive it.', true),
  ('approved', 'driver', 'fr', 'ConakryGo : Félicitations {{first_name}} ! Votre compte chauffeur ConakryGo est approuvé. Ouvrez l''application, passez en ligne et commencez à gagner dès aujourd''hui. Bienvenue dans l''équipe !', 'Félicitations, vous êtes chauffeur !', 'Félicitations {{first_name}} ! Votre compte chauffeur ConakryGo est approuvé. Ouvrez l''application, passez en ligne et commencez à gagner dès aujourd''hui. Bienvenue dans l''équipe !', true),
  ('approved', 'driver', 'en', 'ConakryGo: Congratulations {{first_name}}! Your ConakryGo driver account is approved. Open the app, go online and start earning today. Welcome to the team!', 'Congratulations, you''re a driver!', 'Congratulations {{first_name}}! Your ConakryGo driver account is approved. Open the app, go online and start earning today. Welcome to the team!', true),
  ('rejected', 'driver', 'fr', 'ConakryGo : {{first_name}}, votre candidature chauffeur (réf. {{reference}}) n''a pas été retenue. Motif : {{reason}}. Vous pouvez la contester sous 15 jours au {{support_phone}} ou postuler à nouveau dans 30 jours.', 'Candidature non retenue', '{{first_name}}, votre candidature chauffeur (réf. {{reference}}) n''a pas été retenue. Motif : {{reason}}. Vous pouvez la contester sous 15 jours au {{support_phone}} ou postuler à nouveau dans 30 jours.', true),
  ('rejected', 'driver', 'en', 'ConakryGo: {{first_name}}, your driver application (ref. {{reference}}) was not accepted. Reason: {{reason}}. You may contest it within 15 days on {{support_phone}} or apply again in 30 days.', 'Application not accepted', '{{first_name}}, your driver application (ref. {{reference}}) was not accepted. Reason: {{reason}}. You may contest it within 15 days on {{support_phone}} or apply again in 30 days.', true),
  ('deactivated', 'driver', 'fr', 'ConakryGo : {{first_name}}, votre compte chauffeur est désactivé à compter de ce jour et vous ne recevrez plus de courses. Motif : {{reason}}. Les gains dus restent payables. Contestation possible sous 15 jours au {{support_phone}}.', 'Compte chauffeur désactivé', '{{first_name}}, votre compte chauffeur est désactivé à compter de ce jour et vous ne recevrez plus de courses. Motif : {{reason}}. Les gains dus restent payables. Contestation possible sous 15 jours au {{support_phone}}.', true),
  ('deactivated', 'driver', 'en', 'ConakryGo: {{first_name}}, your driver account is deactivated as of today and you will not receive rides. Reason: {{reason}}. Earnings owed remain payable. You may contest within 15 days on {{support_phone}}.', 'Driver account deactivated', '{{first_name}}, your driver account is deactivated as of today and you will not receive rides. Reason: {{reason}}. Earnings owed remain payable. You may contest within 15 days on {{support_phone}}.', true),
  ('reactivated', 'driver', 'fr', 'ConakryGo : {{first_name}}, votre compte chauffeur est réactivé. Vous pouvez de nouveau passer en ligne et recevoir des courses.', 'Compte chauffeur réactivé', '{{first_name}}, votre compte chauffeur est réactivé. Vous pouvez de nouveau passer en ligne et recevoir des courses.', true),
  ('reactivated', 'driver', 'en', 'ConakryGo: {{first_name}}, your driver account is active again. You can go online and receive rides.', 'Driver account reactivated', '{{first_name}}, your driver account is active again. You can go online and receive rides.', true),
  ('received', 'merchant', 'fr', 'ConakryGo : Nous avons bien reçu la demande d''inscription de {{business_name}} (réf. {{reference}}). Délai de traitement : {{processing_time}}. Notre équipe pourra vous appeler pour vérifier vos documents.', 'Demande reçue', 'Nous avons bien reçu la demande d''inscription de {{business_name}} (réf. {{reference}}). Délai de traitement : {{processing_time}}. Notre équipe pourra vous appeler pour vérifier vos documents.', true),
  ('received', 'merchant', 'en', 'ConakryGo: We have received the sign-up request for {{business_name}} (ref. {{reference}}). Processing time: {{processing_time}}. Our team may call you to check your documents.', 'Request received', 'We have received the sign-up request for {{business_name}} (ref. {{reference}}). Processing time: {{processing_time}}. Our team may call you to check your documents.', true),
  ('info_requested', 'merchant', 'fr', 'ConakryGo : Le dossier de {{business_name}} ({{reference}}) est incomplet : {{reason}}. Merci de nous transmettre ces éléments ; le traitement reprend dès réception. Aide : {{support_phone}}', 'Dossier incomplet', 'Le dossier de {{business_name}} ({{reference}}) est incomplet : {{reason}}. Merci de nous transmettre ces éléments ; le traitement reprend dès réception. Aide : {{support_phone}}', true),
  ('info_requested', 'merchant', 'en', 'ConakryGo: The file for {{business_name}} ({{reference}}) is incomplete: {{reason}}. Please send us these items; review resumes as soon as we receive them. Help: {{support_phone}}', 'File incomplete', 'The file for {{business_name}} ({{reference}}) is incomplete: {{reason}}. Please send us these items; review resumes as soon as we receive them. Help: {{support_phone}}', true),
  ('approved', 'merchant', 'fr', 'ConakryGo : Félicitations ! {{business_name}} est désormais en ligne sur ConakryGo. Ouvrez le portail marchand pour ajouter vos produits et recevoir vos premières commandes.', 'Félicitations, votre boutique est en ligne !', 'Félicitations ! {{business_name}} est désormais en ligne sur ConakryGo. Ouvrez le portail marchand pour ajouter vos produits et recevoir vos premières commandes.', true),
  ('approved', 'merchant', 'en', 'ConakryGo: Congratulations! {{business_name}} is now live on ConakryGo. Open the merchant portal to add your products and receive your first orders.', 'Congratulations, your store is live!', 'Congratulations! {{business_name}} is now live on ConakryGo. Open the merchant portal to add your products and receive your first orders.', true),
  ('rejected', 'merchant', 'fr', 'ConakryGo : La demande d''inscription de {{business_name}} (réf. {{reference}}) n''a pas été acceptée. Motif : {{reason}}. Vous pouvez la contester sous 15 jours au {{support_phone}} ou déposer une nouvelle demande dans 30 jours.', 'Demande non acceptée', 'La demande d''inscription de {{business_name}} (réf. {{reference}}) n''a pas été acceptée. Motif : {{reason}}. Vous pouvez la contester sous 15 jours au {{support_phone}} ou déposer une nouvelle demande dans 30 jours.', true),
  ('rejected', 'merchant', 'en', 'ConakryGo: The sign-up request for {{business_name}} (ref. {{reference}}) was not accepted. Reason: {{reason}}. You may contest it within 15 days on {{support_phone}} or apply again in 30 days.', 'Request not accepted', 'The sign-up request for {{business_name}} (ref. {{reference}}) was not accepted. Reason: {{reason}}. You may contest it within 15 days on {{support_phone}} or apply again in 30 days.', true),
  ('deactivated', 'merchant', 'fr', 'ConakryGo : La boutique {{business_name}} est désactivée et n''est plus visible des clients. Motif : {{reason}}. Les sommes dues restent payables. Contestation possible sous 15 jours au {{support_phone}}.', 'Boutique désactivée', 'La boutique {{business_name}} est désactivée et n''est plus visible des clients. Motif : {{reason}}. Les sommes dues restent payables. Contestation possible sous 15 jours au {{support_phone}}.', true),
  ('deactivated', 'merchant', 'en', 'ConakryGo: The store {{business_name}} is deactivated and no longer visible to customers. Reason: {{reason}}. Amounts owed remain payable. You may contest within 15 days on {{support_phone}}.', 'Store deactivated', 'The store {{business_name}} is deactivated and no longer visible to customers. Reason: {{reason}}. Amounts owed remain payable. You may contest within 15 days on {{support_phone}}.', true),
  ('reactivated', 'merchant', 'fr', 'ConakryGo : {{business_name}} est de nouveau visible sur ConakryGo et peut recevoir des commandes.', 'Boutique réactivée', '{{business_name}} est de nouveau visible sur ConakryGo et peut recevoir des commandes.', true),
  ('reactivated', 'merchant', 'en', 'ConakryGo: {{business_name}} is visible again on ConakryGo and can receive orders.', 'Store reactivated', '{{business_name}} is visible again on ConakryGo and can receive orders.', true),
  ('received', 'staff', 'fr', 'ConakryGo : {{first_name}}, votre compte équipe ConakryGo ({{role}}) a été créé et est en cours de validation (réf. {{reference}}). Délai : {{processing_time}}.', 'Accès en cours de validation', '{{first_name}}, votre compte équipe ConakryGo ({{role}}) a été créé et est en cours de validation (réf. {{reference}}). Délai : {{processing_time}}.', true),
  ('received', 'staff', 'en', 'ConakryGo: {{first_name}}, your ConakryGo team account ({{role}}) has been created and is being reviewed (ref. {{reference}}). Processing time: {{processing_time}}.', 'Access being reviewed', '{{first_name}}, your ConakryGo team account ({{role}}) has been created and is being reviewed (ref. {{reference}}). Processing time: {{processing_time}}.', true),
  ('info_requested', 'staff', 'fr', 'ConakryGo : {{first_name}}, il manque un élément pour valider votre accès ({{reference}}) : {{reason}}. Merci de contacter votre responsable.', 'Information demandée', '{{first_name}}, il manque un élément pour valider votre accès ({{reference}}) : {{reason}}. Merci de contacter votre responsable.', true),
  ('info_requested', 'staff', 'en', 'ConakryGo: {{first_name}}, one item is missing to approve your access ({{reference}}): {{reason}}. Please contact your manager.', 'Information needed', '{{first_name}}, one item is missing to approve your access ({{reference}}): {{reason}}. Please contact your manager.', true),
  ('approved', 'staff', 'fr', 'ConakryGo : Félicitations {{first_name}} et bienvenue dans l''équipe ConakryGo ! Votre accès {{role}} est activé : connectez-vous à la console avec votre email.', 'Bienvenue dans l''équipe !', 'Félicitations {{first_name}} et bienvenue dans l''équipe ConakryGo ! Votre accès {{role}} est activé : connectez-vous à la console avec votre email.', true),
  ('approved', 'staff', 'en', 'ConakryGo: Congratulations {{first_name}} and welcome to the ConakryGo team! Your {{role}} access is active: sign in to the console with your email.', 'Welcome to the team!', 'Congratulations {{first_name}} and welcome to the ConakryGo team! Your {{role}} access is active: sign in to the console with your email.', true),
  ('rejected', 'staff', 'fr', 'ConakryGo : {{first_name}}, votre accès à la console ConakryGo ({{reference}}) n''a pas été validé. Motif : {{reason}}.', 'Accès non validé', '{{first_name}}, votre accès à la console ConakryGo ({{reference}}) n''a pas été validé. Motif : {{reason}}.', true),
  ('rejected', 'staff', 'en', 'ConakryGo: {{first_name}}, your ConakryGo console access ({{reference}}) was not approved. Reason: {{reason}}.', 'Access not approved', '{{first_name}}, your ConakryGo console access ({{reference}}) was not approved. Reason: {{reason}}.', true),
  ('deactivated', 'staff', 'fr', 'ConakryGo : {{first_name}}, votre accès à la console ConakryGo est désactivé. Motif : {{reason}}. Pour toute question, contactez la direction.', 'Accès désactivé', '{{first_name}}, votre accès à la console ConakryGo est désactivé. Motif : {{reason}}. Pour toute question, contactez la direction.', true),
  ('deactivated', 'staff', 'en', 'ConakryGo: {{first_name}}, your ConakryGo console access is deactivated. Reason: {{reason}}. For any question, contact management.', 'Access deactivated', '{{first_name}}, your ConakryGo console access is deactivated. Reason: {{reason}}. For any question, contact management.', true),
  ('reactivated', 'staff', 'fr', 'ConakryGo : {{first_name}}, votre accès à la console ConakryGo est rétabli.', 'Accès rétabli', '{{first_name}}, votre accès à la console ConakryGo est rétabli.', true),
  ('reactivated', 'staff', 'en', 'ConakryGo: {{first_name}}, your ConakryGo console access is restored.', 'Access restored', '{{first_name}}, your ConakryGo console access is restored.', true)
ON CONFLICT (event, account_type, language) DO NOTHING;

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
