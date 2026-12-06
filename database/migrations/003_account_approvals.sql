-- Account approvals: each account type (customer, driver, merchant, staff) goes through its own ordered
-- review steps; every decision is recorded; the legal team writes the messages sent at each stage.

-- Legal team ("Juriste"): reviews legal steps and owns the message templates
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'legal';

-- Workflow definition, editable by super admins. A step is decided by anyone holding `permission`.
CREATE TABLE IF NOT EXISTS approval_steps (
  id           SERIAL PRIMARY KEY,
  account_type TEXT NOT NULL CHECK (account_type IN ('customer', 'driver', 'merchant', 'staff')),
  position     INT NOT NULL,
  step_key     TEXT NOT NULL CHECK (step_key ~ '^[a-z][a-z0-9_]{1,39}$'),
  name_fr      TEXT NOT NULL,
  name_en      TEXT NOT NULL,
  permission   TEXT NOT NULL REFERENCES permissions(code),
  sla_hours    INT NOT NULL DEFAULT 48 CHECK (sla_hours BETWEEN 1 AND 720),
  is_active    BOOLEAN NOT NULL DEFAULT true,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_type, step_key)
);
CREATE INDEX IF NOT EXISTS idx_approval_steps_type ON approval_steps (account_type, position);

-- One application per account (or per store for merchants)
CREATE TABLE IF NOT EXISTS applications (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference       TEXT NOT NULL UNIQUE,                 -- shown to the applicant, e.g. CHA-7K2Q9M
  account_type    TEXT NOT NULL CHECK (account_type IN ('customer', 'driver', 'merchant', 'staff')),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  merchant_id     UUID REFERENCES merchants(id) ON DELETE CASCADE,
  status          TEXT NOT NULL DEFAULT 'in_review' CHECK (status IN ('in_review', 'info_requested', 'approved', 'rejected', 'withdrawn')),
  current_step    TEXT,
  step_started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reason          TEXT,                                 -- rejection reason or information requested
  created_by      UUID REFERENCES users(id),            -- staff who invited (staff accounts)
  submitted_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at      TIMESTAMPTZ,
  decided_by      UUID REFERENCES users(id),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_applications_open
  ON applications (account_type, user_id, coalesce(merchant_id, '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE status IN ('in_review', 'info_requested');
CREATE INDEX IF NOT EXISTS idx_applications_queue ON applications (status, account_type, step_started_at);

CREATE TABLE IF NOT EXISTS application_decisions (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  step_key       TEXT NOT NULL,
  decision       TEXT NOT NULL CHECK (decision IN ('approved', 'rejected', 'info_requested', 'resubmitted', 'auto_approved')),
  note           TEXT,
  decided_by     UUID REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_application_decisions_app ON application_decisions (application_id, created_at);

-- Messages sent at each stage, per account type and language. Written by the legal team.
CREATE TABLE IF NOT EXISTS message_templates (
  id           SERIAL PRIMARY KEY,
  event        TEXT NOT NULL CHECK (event IN ('received', 'info_requested', 'approved', 'rejected', 'deactivated', 'reactivated')),
  account_type TEXT NOT NULL CHECK (account_type IN ('customer', 'driver', 'merchant', 'staff')),
  language     app_language NOT NULL,
  sms_body     TEXT NOT NULL CHECK (length(sms_body) BETWEEN 1 AND 640),
  push_title   TEXT NOT NULL CHECK (length(push_title) BETWEEN 1 AND 80),
  push_body    TEXT NOT NULL CHECK (length(push_body) BETWEEN 1 AND 400),
  send_sms     BOOLEAN NOT NULL DEFAULT true,
  is_active    BOOLEAN NOT NULL DEFAULT true,
  version      INT NOT NULL DEFAULT 1,
  updated_by   UUID REFERENCES users(id),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (event, account_type, language)
);

-- Every saved version, so the legal team can see who changed what and restore an earlier wording
CREATE TABLE IF NOT EXISTS message_template_versions (
  id          SERIAL PRIMARY KEY,
  template_id INT NOT NULL REFERENCES message_templates(id) ON DELETE CASCADE,
  version     INT NOT NULL,
  sms_body    TEXT NOT NULL,
  push_title  TEXT NOT NULL,
  push_body   TEXT NOT NULL,
  send_sms    BOOLEAN NOT NULL,
  is_active   BOOLEAN NOT NULL,
  changed_by  UUID REFERENCES users(id),
  changed_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (template_id, version)
);

-- Drivers can now be asked for more information during review
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS rejected_reason TEXT;
