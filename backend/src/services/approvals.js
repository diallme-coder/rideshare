'use strict';

/**
 * Account approval workflow.
 *
 * Each account type has ordered steps (table approval_steps, editable by super admins). An application
 * moves one step at a time; each step is decided by someone holding that step's permission:
 *   approve         → next step, or the account is activated when it was the last step
 *   request info    → paused until the applicant resubmits (message 'info_requested')
 *   reject          → closed with a reason (message 'rejected')
 * With no active step (customers by default) the account is approved straight away.
 * Messages come from the legal team's templates (services/accountMessages).
 */
const crypto = require('crypto');
const db = require('../db');
const { AppError, notFound } = require('../lib/errors');
const { invalidatePrincipal } = require('../middleware/auth');
const { sendAccountMessage } = require('./accountMessages');

const REF_PREFIX = { customer: 'CLI', driver: 'CHA', merchant: 'MAR', staff: 'EQU' };
const OPEN = ['in_review', 'info_requested'];
const REQUIRED_DRIVER_DOCS = ['driver_license', 'national_id', 'profile_photo', 'vehicle_registration', 'insurance'];

function newReference(accountType) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I to avoid confusion when read aloud
  const bytes = crypto.randomBytes(6);
  return `${REF_PREFIX[accountType]}-${[...bytes].map((b) => alphabet[b % alphabet.length]).join('')}`;
}

async function activeSteps(accountType, client = db) {
  const q = client.query ? (sql, p) => client.query(sql, p).then((r) => r.rows) : db.many;
  return q(`SELECT * FROM approval_steps WHERE account_type=$1 AND is_active ORDER BY position, id`, [accountType]);
}

function remainingHours(steps, fromKey) {
  const i = Math.max(0, steps.findIndex((s) => s.step_key === fromKey));
  return steps.slice(i).reduce((h, s) => h + s.sla_hours, 0);
}

async function messageVars(app, extra = {}) {
  const vars = { reference: app.reference, ...extra };
  if (app.merchant_id) {
    const m = await db.one('SELECT name FROM merchants WHERE id=$1', [app.merchant_id]);
    vars.business_name = m?.name;
  }
  return vars;
}

/** Turn the account on once the last step is approved. */
async function activate(client, app, actorId) {
  switch (app.account_type) {
    case 'driver':
      await client.query(`UPDATE drivers SET status='approved', approved_by=$2, approved_at=now(), rejected_reason=NULL WHERE user_id=$1`, [app.user_id, actorId]);
      await client.query('UPDATE vehicles SET verified=true WHERE driver_id=$1', [app.user_id]);
      await client.query(`UPDATE users SET status='active' WHERE id=$1 AND status='pending'`, [app.user_id]);
      break;
    case 'merchant':
      await client.query(`UPDATE merchants SET status='active' WHERE id=$1`, [app.merchant_id]);
      await client.query(`UPDATE users SET status='active' WHERE id=$1 AND status='pending'`, [app.user_id]);
      break;
    case 'staff':
    case 'customer':
      await client.query(`UPDATE users SET status='active' WHERE id=$1 AND status='pending'`, [app.user_id]);
      break;
    default:
  }
}

async function closeRejected(client, app, reason) {
  if (app.account_type === 'driver') await client.query(`UPDATE drivers SET status='rejected', rejected_reason=$2, is_online=false WHERE user_id=$1`, [app.user_id, reason]);
  if (app.account_type === 'staff') await client.query(`UPDATE users SET status='suspended' WHERE id=$1 AND status='pending'`, [app.user_id]);
  // merchants stay 'pending' (not visible); customers keep their account
}

/**
 * Open (or return the already-open) application and send the "received" message — or approve
 * immediately when the account type has no active step.
 */
async function submit({ accountType, userId, merchantId = null, createdBy = null }) {
  const existing = await db.one(
    `SELECT * FROM applications WHERE account_type=$1 AND user_id=$2 AND merchant_id IS NOT DISTINCT FROM $3 AND status = ANY($4) LIMIT 1`,
    [accountType, userId, merchantId, OPEN]);
  if (existing) return existing;

  const steps = await activeSteps(accountType);
  const result = await db.tx(async (client) => {
    const { rows: [app] } = await client.query(
      `INSERT INTO applications (reference, account_type, user_id, merchant_id, created_by, status, current_step, decided_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [newReference(accountType), accountType, userId, merchantId, createdBy,
        steps.length ? 'in_review' : 'approved', steps[0]?.step_key || null, steps.length ? null : new Date()]);
    if (!steps.length) {
      await client.query(`INSERT INTO application_decisions (application_id, step_key, decision, note) VALUES ($1,'automatic','auto_approved',$2)`,
        [app.id, accountType === 'customer' ? 'Phone number verified by SMS code' : 'No review step configured']);
      await activate(client, app, null);
    }
    return app;
  });
  invalidatePrincipal(userId);
  const vars = await messageVars(result, { processing_hours: remainingHours(steps, steps[0]?.step_key) });
  await sendAccountMessage(userId, accountType, steps.length ? 'received' : 'approved', vars);
  return result;
}

/** Steps (with names) and decisions for display. */
async function detail(id) {
  const app = await db.one(
    `SELECT a.*, u.full_name, u.phone, u.email, u.role, u.language, u.status AS user_status, m.name AS merchant_name, m.category AS merchant_category,
            m.address AS merchant_address, inv.full_name AS created_by_name
       FROM applications a JOIN users u ON u.id=a.user_id LEFT JOIN merchants m ON m.id=a.merchant_id LEFT JOIN users inv ON inv.id=a.created_by
      WHERE a.id=$1`, [id]);
  if (!app) throw notFound('application');
  const steps = await db.many(`SELECT step_key, position, name_fr, name_en, permission, sla_hours, is_active FROM approval_steps WHERE account_type=$1 ORDER BY position, id`, [app.account_type]);
  const decisions = await db.many(
    `SELECT d.*, u.full_name AS decided_by_name, u.role AS decided_by_role FROM application_decisions d LEFT JOIN users u ON u.id=d.decided_by
      WHERE d.application_id=$1 ORDER BY d.created_at`, [id]);
  let documents = null;
  if (app.account_type === 'driver') {
    documents = await db.many(`SELECT id, doc_type, status, rejection_reason, expires_on FROM driver_documents WHERE driver_id=$1 ORDER BY created_at`, [app.user_id]);
  }
  return { application: app, steps, decisions, documents };
}

/**
 * Decide the current step. `perms` is the actor's permission Set.
 * decision: 'approved' | 'rejected' | 'info_requested'
 */
async function decide(id, { decision, note, actor, perms }) {
  const outcome = await db.tx(async (client) => {
    const { rows: [app] } = await client.query('SELECT * FROM applications WHERE id=$1 FOR UPDATE', [id]);
    if (!app) throw notFound('application');
    if (app.status !== 'in_review') {
      throw new AppError(409, 'NOT_IN_REVIEW', app.status === 'info_requested' ? 'Waiting for the applicant to send the requested information' : `Application is ${app.status}`);
    }
    const steps = await activeSteps(app.account_type, client);
    const idx = steps.findIndex((s) => s.step_key === app.current_step);
    const step = steps[idx];
    if (!step) throw new AppError(409, 'STEP_MISSING', 'The current step no longer exists; ask a super admin to check the approval steps');
    if (!perms.has(step.permission)) throw new AppError(403, 'STEP_FORBIDDEN', `This step needs the permission ${step.permission}`);
    if (app.user_id === actor.id) throw new AppError(403, 'OWN_APPLICATION', 'You cannot decide your own application');
    if (decision !== 'approved' && !(note && note.trim().length >= 3)) throw new AppError(400, 'REASON_REQUIRED', 'A reason is required (it is sent to the applicant)');

    if (decision === 'approved' && app.account_type === 'driver' && step.step_key === 'documents') {
      const { rows: [m] } = await client.query(
        `SELECT array_agg(t) AS missing FROM unnest($2::document_type[]) t
          WHERE NOT EXISTS (SELECT 1 FROM driver_documents d WHERE d.driver_id=$1 AND d.doc_type=t AND d.status='approved')`,
        [app.user_id, REQUIRED_DRIVER_DOCS]);
      if (m.missing?.length) throw new AppError(409, 'DOCUMENTS_MISSING', 'All required documents must be approved first', { missing: m.missing });
    }

    await client.query(`INSERT INTO application_decisions (application_id, step_key, decision, note, decided_by) VALUES ($1,$2,$3,$4,$5)`,
      [id, step.step_key, decision, note || null, actor.id]);

    if (decision === 'rejected') {
      const { rows: [u] } = await client.query(
        `UPDATE applications SET status='rejected', reason=$2, decided_at=now(), decided_by=$3, updated_at=now() WHERE id=$1 RETURNING *`, [id, note, actor.id]);
      await closeRejected(client, u, note);
      return { app: u, event: 'rejected', vars: { reason: note } };
    }
    if (decision === 'info_requested') {
      const { rows: [u] } = await client.query(
        `UPDATE applications SET status='info_requested', reason=$2, updated_at=now() WHERE id=$1 RETURNING *`, [id, note]);
      return { app: u, event: 'info_requested', vars: { reason: note } };
    }
    const next = steps[idx + 1];
    if (next) {
      const { rows: [u] } = await client.query(
        `UPDATE applications SET current_step=$2, step_started_at=now(), reason=NULL, updated_at=now() WHERE id=$1 RETURNING *`, [id, next.step_key]);
      return { app: u, event: null };
    }
    const { rows: [u] } = await client.query(
      `UPDATE applications SET status='approved', current_step=NULL, reason=NULL, decided_at=now(), decided_by=$2, updated_at=now() WHERE id=$1 RETURNING *`, [id, actor.id]);
    await activate(client, u, actor.id);
    return { app: u, event: 'approved' };
  });
  invalidatePrincipal(outcome.app.user_id);
  if (outcome.event) await sendAccountMessage(outcome.app.user_id, outcome.app.account_type, outcome.event, await messageVars(outcome.app, outcome.vars));
  return outcome.app;
}

/** The applicant (or staff on their behalf) sent the missing information: review resumes on the same step. */
async function resubmit(id, { actorId, note }) {
  const app = await db.one(
    `UPDATE applications SET status='in_review', step_started_at=now(), updated_at=now() WHERE id=$1 AND status='info_requested' RETURNING *`, [id]);
  if (!app) throw new AppError(409, 'NOT_WAITING', 'This application is not waiting for information');
  await db.query(`INSERT INTO application_decisions (application_id, step_key, decision, note, decided_by) VALUES ($1,$2,'resubmitted',$3,$4)`,
    [id, app.current_step, note || null, actorId]);
  return app;
}

/** Resume a driver's application when they upload a document after being asked for information. */
async function resumeForUser(accountType, userId, actorId = userId) {
  const app = await db.one(`SELECT id FROM applications WHERE account_type=$1 AND user_id=$2 AND status='info_requested' LIMIT 1`, [accountType, userId]);
  if (app) await resubmit(app.id, { actorId, note: 'Updated by the applicant' });
}

/** Messages for account deactivation / reactivation (decided elsewhere: suspend, ban, reinstate). */
async function accountStatusChanged({ userId, accountType, from, to, reason, merchantId = null }) {
  const off = ['suspended', 'banned'];
  let event = null;
  if (off.includes(to) && !off.includes(from)) event = 'deactivated';
  else if (to === 'active' && off.includes(from)) event = 'reactivated';
  else if (to === 'approved' && from === 'suspended') event = 'reactivated'; // drivers
  if (!event) return null;
  const vars = { reason: reason || '' };
  if (merchantId) vars.business_name = (await db.one('SELECT name FROM merchants WHERE id=$1', [merchantId]))?.name;
  return sendAccountMessage(userId, accountType, event, vars);
}

/** Account type of a user, from their role. */
function accountTypeOf(role) {
  if (role === 'customer' || role === 'driver') return role;
  if (role === 'merchant_owner' || role === 'merchant_staff') return 'merchant';
  return 'staff';
}

module.exports = { submit, decide, detail, resubmit, resumeForUser, accountStatusChanged, accountTypeOf, activeSteps, remainingHours, OPEN };
