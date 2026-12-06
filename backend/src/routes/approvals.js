'use strict';

/**
 * Staff endpoints (mounted inside /admin, after the staff check):
 *   approvals queue and step decisions, the legal team's message templates, and approval steps (read).
 * Super admins edit the steps in routes/superadmin.js.
 */
const express = require('express');
const db = require('../db');
const { ah, AppError, notFound } = require('../lib/errors');
const { validate, audit } = require('../middleware/common');
const { requirePermission, requireAnyPermission } = require('../middleware/auth');
const approvals = require('../services/approvals');
const msgs = require('../services/accountMessages');
const { z, idParam, pagination } = require('./schemas');

const router = express.Router();
const accountType = z.enum(['customer', 'driver', 'merchant', 'staff']);

// ---------- Approvals queue ----------
router.get('/approvals', requirePermission('applications.read'), validate({
  query: pagination.extend({
    status: z.enum(['open', 'in_review', 'info_requested', 'approved', 'rejected', 'all']).default('open'),
    accountType: accountType.optional(),
    mine: z.enum(['1', 'true', '0', 'false']).optional(),
    q: z.string().max(80).optional(),
  }),
}), ah(async (req, res) => {
  const { status, q } = req.query;
  const mine = ['1', 'true'].includes(req.query.mine);
  const statuses = status === 'open' ? approvals.OPEN : status === 'all' ? null : [status];
  const rows = await db.many(
    `SELECT a.id, a.reference, a.account_type, a.status, a.current_step, a.reason, a.submitted_at, a.step_started_at, a.decided_at,
            u.full_name, u.phone, m.name AS merchant_name, s.name_fr AS step_name_fr, s.name_en AS step_name_en, s.permission AS step_permission,
            s.sla_hours, round(extract(epoch FROM now() - a.step_started_at) / 3600)::int AS waiting_hours,
            (a.status = 'in_review' AND extract(epoch FROM now() - a.step_started_at) / 3600 > s.sla_hours) AS overdue
       FROM applications a JOIN users u ON u.id = a.user_id
       LEFT JOIN merchants m ON m.id = a.merchant_id
       LEFT JOIN approval_steps s ON s.account_type = a.account_type AND s.step_key = a.current_step
      WHERE ($1::text[] IS NULL OR a.status = ANY($1))
        AND ($2::text IS NULL OR a.account_type = $2)
        AND (NOT $3 OR (a.status = 'in_review' AND s.permission = ANY($4) AND a.user_id <> $5))
        AND ($6::text IS NULL OR u.full_name ILIKE '%' || $6 || '%' OR u.phone LIKE '%' || $6 || '%' OR a.reference ILIKE '%' || $6 || '%' OR m.name ILIKE '%' || $6 || '%')
      ORDER BY (a.status = 'in_review') DESC, overdue DESC NULLS LAST, a.step_started_at ASC
      LIMIT $7 OFFSET $8`,
    [statuses, req.query.accountType || null, mine, [...req.perms], req.user.id, q || null, req.query.limit, req.query.offset]);
  const { rows: [counts] } = await db.query(
    `SELECT count(*) FILTER (WHERE a.status = 'in_review' AND s.permission = ANY($1) AND a.user_id <> $2)::int AS mine,
            count(*) FILTER (WHERE a.status IN ('in_review', 'info_requested'))::int AS open,
            count(*) FILTER (WHERE a.status = 'in_review' AND extract(epoch FROM now() - a.step_started_at) / 3600 > s.sla_hours)::int AS overdue
       FROM applications a LEFT JOIN approval_steps s ON s.account_type = a.account_type AND s.step_key = a.current_step`,
    [[...req.perms], req.user.id]);
  res.json({ applications: rows, counts });
}));

router.get('/approvals/:id', requirePermission('applications.read'), validate({ params: idParam }), ah(async (req, res) => {
  const d = await approvals.detail(req.params.id);
  const step = d.steps.find((s) => s.step_key === d.application.current_step);
  d.canDecide = d.application.status === 'in_review' && !!step && req.perms.has(step.permission) && d.application.user_id !== req.user.id;
  res.json(d);
}));

router.post('/approvals/:id/decide', requirePermission('applications.read'), validate({
  params: idParam,
  body: z.object({ decision: z.enum(['approved', 'rejected', 'info_requested']), note: z.string().trim().max(500).optional() }),
}), ah(async (req, res) => {
  const app = await approvals.decide(req.params.id, { ...req.body, actor: req.user, perms: req.perms });
  await audit(req, `application.${req.body.decision}`, 'application', app.id, null, { status: app.status, step: app.current_step, note: req.body.note });
  res.json({ application: app });
}));

// Staff received the missing information on the applicant's behalf (e.g. a merchant brought papers)
router.post('/approvals/:id/resume', requirePermission('applications.read'), validate({
  params: idParam, body: z.object({ note: z.string().trim().min(3).max(500) }),
}), ah(async (req, res) => {
  const app = await approvals.resubmit(req.params.id, { actorId: req.user.id, note: req.body.note });
  await audit(req, 'application.resumed', 'application', app.id, null, { note: req.body.note });
  res.json({ application: app });
}));

router.get('/approval-steps', requireAnyPermission('applications.read', 'roles.manage'), ah(async (_req, res) => {
  res.json({ steps: await db.many('SELECT * FROM approval_steps ORDER BY account_type, position, id') });
}));

// ---------- Message templates (legal team) ----------
const tplBody = z.object({
  smsBody: z.string().trim().min(1).max(640),
  pushTitle: z.string().trim().min(1).max(80),
  pushBody: z.string().trim().min(1).max(400),
  sendSms: z.boolean(),
  isActive: z.boolean(),
});

function checkPlaceholders(event, type, texts) {
  const bad = [...new Set(texts.flatMap((t) => msgs.unknownPlaceholders(t, event, type)))];
  if (bad.length) {
    throw new AppError(400, 'UNKNOWN_PLACEHOLDER', `Unknown placeholder(s): ${bad.map((b) => `{{${b}}}`).join(', ')}`,
      { unknown: bad, allowed: msgs.allowedPlaceholders(event, type) });
  }
}

router.get('/templates', requireAnyPermission('templates.manage', 'applications.read'), ah(async (_req, res) => {
  const rows = await db.many(
    `SELECT t.*, u.full_name AS updated_by_name FROM message_templates t LEFT JOIN users u ON u.id = t.updated_by
      ORDER BY array_position(ARRAY['customer','driver','merchant','staff'], t.account_type),
               array_position(ARRAY['received','info_requested','approved','rejected','deactivated','reactivated'], t.event), t.language`);
  res.json({
    // SMS size of the message as people receive it (sample values), not of the raw text with {{fields}}
    templates: rows.map((t) => ({ ...t, sms: msgs.smsInfo(msgs.render(t.sms_body, msgs.sampleVars(t.account_type, t.language))), placeholders: msgs.allowedPlaceholders(t.event, t.account_type) })),
    events: msgs.EVENTS,
  });
}));

router.put('/templates/:id', requirePermission('templates.manage'), validate({
  params: z.object({ id: z.coerce.number().int().positive() }), body: tplBody,
}), ah(async (req, res) => {
  const b = req.body;
  const cur = await db.one('SELECT * FROM message_templates WHERE id=$1', [req.params.id]);
  if (!cur) throw notFound('template');
  checkPlaceholders(cur.event, cur.account_type, [b.smsBody, b.pushTitle, b.pushBody]);
  const tpl = await db.tx(async (client) => {
    // keep the wording being replaced, so it can be compared or restored later
    await client.query(
      `INSERT INTO message_template_versions (template_id, version, sms_body, push_title, push_body, send_sms, is_active, changed_by, changed_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (template_id, version) DO NOTHING`,
      [cur.id, cur.version, cur.sms_body, cur.push_title, cur.push_body, cur.send_sms, cur.is_active, cur.updated_by, cur.updated_at]);
    const { rows: [t] } = await client.query(
      `UPDATE message_templates SET sms_body=$2, push_title=$3, push_body=$4, send_sms=$5, is_active=$6, version=version+1, updated_by=$7, updated_at=now()
        WHERE id=$1 RETURNING *`, [cur.id, b.smsBody, b.pushTitle, b.pushBody, b.sendSms, b.isActive, req.user.id]);
    return t;
  });
  await audit(req, 'template.update', 'message_template', tpl.id, { version: cur.version, sms_body: cur.sms_body }, { version: tpl.version, sms_body: tpl.sms_body });
  res.json({ template: { ...tpl, sms: msgs.smsInfo(msgs.render(tpl.sms_body, msgs.sampleVars(tpl.account_type, tpl.language))), placeholders: msgs.allowedPlaceholders(tpl.event, tpl.account_type) } });
}));

router.get('/templates/:id/versions', requireAnyPermission('templates.manage', 'applications.read'), validate({
  params: z.object({ id: z.coerce.number().int().positive() }),
}), ah(async (req, res) => {
  res.json({ versions: await db.many(
    `SELECT v.*, u.full_name AS changed_by_name FROM message_template_versions v LEFT JOIN users u ON u.id = v.changed_by
      WHERE v.template_id=$1 ORDER BY v.version DESC LIMIT 50`, [req.params.id]) });
}));

router.post('/templates/preview', requireAnyPermission('templates.manage', 'applications.read'), validate({
  body: z.object({
    accountType, event: z.enum(msgs.EVENTS), language: z.enum(['fr', 'en']),
    smsBody: z.string().max(640), pushTitle: z.string().max(80), pushBody: z.string().max(400),
  }),
}), ah(async (req, res) => {
  const b = req.body;
  const vars = msgs.sampleVars(b.accountType, b.language);
  const sms = msgs.render(b.smsBody, vars);
  res.json({
    sms, pushTitle: msgs.render(b.pushTitle, vars), pushBody: msgs.render(b.pushBody, vars),
    smsInfo: msgs.smsInfo(sms),
    unknown: [...new Set([b.smsBody, b.pushTitle, b.pushBody].flatMap((t) => msgs.unknownPlaceholders(t, b.event, b.accountType)))],
    placeholders: msgs.allowedPlaceholders(b.event, b.accountType),
  });
}));

module.exports = router;
