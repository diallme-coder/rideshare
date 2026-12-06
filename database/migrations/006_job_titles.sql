-- Job title of a staff member (e.g. "Driver Success Manager"), shown in the consoles.
-- Access still comes from the system role (+ per-person permission overrides); see JOB_TITLES in rbac/permissions.js.
ALTER TABLE users ADD COLUMN IF NOT EXISTS job_title TEXT CHECK (job_title IS NULL OR length(job_title) BETWEEN 2 AND 80);
