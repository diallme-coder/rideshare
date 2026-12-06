'use strict';

/**
 * Account lifecycle messages written by the legal team (table message_templates):
 *   received        application submitted — with the processing time
 *   info_requested  something is missing — review paused until the applicant fixes it
 *   approved        congratulations, the account is active
 *   rejected        not accepted — with the reason and how to contest
 *   deactivated     account suspended or banned — with the reason and how to contest
 *   reactivated     account active again
 * Sent by SMS (unless the template disables it), push and in-app, in the person's language.
 */
const db = require('../db');
const logger = require('../lib/logger');
const { deliver } = require('./notifications');

const EVENTS = ['received', 'info_requested', 'approved', 'rejected', 'deactivated', 'reactivated'];
const ACCOUNT_TYPES = ['customer', 'driver', 'merchant', 'staff'];

const COMMON = ['first_name', 'name', 'app_name', 'support_phone'];
const PLACEHOLDERS = {
  received: [...COMMON, 'reference', 'processing_time'],
  info_requested: [...COMMON, 'reference', 'reason'],
  approved: [...COMMON, 'reference'],
  rejected: [...COMMON, 'reference', 'reason'],
  deactivated: [...COMMON, 'reason'],
  reactivated: [...COMMON],
};
const EXTRA_BY_TYPE = { merchant: ['business_name'], staff: ['role'] };

function allowedPlaceholders(event, accountType) {
  return [...PLACEHOLDERS[event], ...(EXTRA_BY_TYPE[accountType] || [])];
}

/** Placeholders a text uses that are not allowed for this event/account type. */
function unknownPlaceholders(text, event, accountType) {
  const allowed = new Set(allowedPlaceholders(event, accountType));
  return [...new Set([...String(text).matchAll(/\{\{\s*([a-z_]+)\s*\}\}/g)].map((m) => m[1]))].filter((k) => !allowed.has(k));
}

function render(text, vars) {
  return String(text).replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_m, k) => (vars[k] === undefined || vars[k] === null ? '' : String(vars[k])))
    .replace(/[ \t]{2,}/g, ' ').trim();
}

// GSM 03.38 basic set (+ extension chars counted double). Anything else forces UCS-2 (70 chars per SMS).
const GSM = '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
const GSM_EXT = '^{}\\[~]|€';
/** SMS cost estimate: encoding, length and number of SMS parts. */
function smsInfo(text) {
  const chars = [...String(text)];
  const gsm = chars.every((c) => GSM.includes(c) || GSM_EXT.includes(c));
  const length = gsm ? chars.reduce((n, c) => n + (GSM_EXT.includes(c) ? 2 : 1), 0) : chars.length;
  const [single, multi] = gsm ? [160, 153] : [70, 67];
  const parts = length === 0 ? 0 : length <= single ? 1 : Math.ceil(length / multi);
  return { encoding: gsm ? 'GSM-7' : 'UCS-2', length, parts, nonGsmChars: gsm ? [] : [...new Set(chars.filter((c) => !GSM.includes(c) && !GSM_EXT.includes(c)))] };
}

const ROLE_NAMES = {
  fr: { support_agent: 'Support client', call_center_agent: "Centre d'appels", finance: 'Finance', legal: 'Juridique', admin: 'Administration', super_admin: 'Direction' },
  en: { support_agent: 'Customer support', call_center_agent: 'Call center', finance: 'Finance', legal: 'Legal', admin: 'Administration', super_admin: 'Management' },
};

async function supportPhone() {
  const s = await db.one(`SELECT value FROM app_settings WHERE key = 'call_center'`).catch(() => null);
  const phone = s?.value?.phone || '+224620000000';
  return phone.replace(/^\+224(\d{3})(\d{2})(\d{2})(\d{2})$/, '$1 $2 $3 $4');
}

/** "3 jours ouvrables" / "about 24 hours" from the remaining steps' SLA. */
function processingTime(hours, lang = 'fr') {
  if (!hours) return lang === 'en' ? 'a few minutes' : 'quelques minutes';
  if (hours <= 24) return lang === 'en' ? `${hours} hours` : `${hours} heures`;
  const days = Math.ceil(hours / 24);
  return lang === 'en' ? `${days} business days` : `${days} jours ouvrables`;
}

/** Sample values for the template preview. */
function sampleVars(accountType, lang = 'fr') {
  return {
    first_name: 'Mariama', name: 'Mariama Camara', app_name: 'ConakryGo', support_phone: '620 00 00 00',
    reference: 'CHA-7K2Q9M', processing_time: processingTime(144, lang),
    reason: lang === 'en' ? 'driving licence photo is unreadable' : 'la photo du permis est illisible',
    business_name: 'Chez Fatou', role: ROLE_NAMES[lang].support_agent,
  };
}

/**
 * Send the template for (event, accountType) to a user. Never throws: a message failure must
 * not undo an approval decision. Returns what was sent (for tests and the audit log).
 */
async function sendAccountMessage(userId, accountType, event, vars = {}) {
  try {
    const user = await db.one('SELECT id, phone, full_name, role, language FROM users WHERE id = $1', [userId]);
    if (!user) return null;
    const lang = user.language === 'en' ? 'en' : 'fr';
    const tpl = await db.one(
      `SELECT * FROM message_templates WHERE event=$1 AND account_type=$2 AND language IN ($3, 'fr')
        ORDER BY (language = $3) DESC LIMIT 1`, [event, accountType, lang]);
    if (!tpl || !tpl.is_active) return null;
    const all = {
      first_name: (user.full_name || '').split(' ')[0], name: user.full_name, app_name: 'ConakryGo',
      support_phone: await supportPhone(), role: ROLE_NAMES[lang][user.role] || user.role, ...vars,
    };
    if (all.processing_hours !== undefined) all.processing_time = processingTime(all.processing_hours, lang);
    const msg = {
      title: render(tpl.push_title, all),
      body: render(tpl.push_body, all),
      smsText: tpl.send_sms ? render(tpl.sms_body, all) : null,
    };
    await deliver(user, `account.${event}`, {
      ...msg,
      channels: tpl.send_sms ? ['push', 'in_app', 'sms'] : ['push', 'in_app'],
      data: { screen: 'account', event, accountType, ...(vars.reference ? { reference: vars.reference } : {}) },
    });
    return msg;
  } catch (err) {
    logger.error({ err: err.message, userId, accountType, event }, 'account message failed');
    return null;
  }
}

module.exports = {
  EVENTS, ACCOUNT_TYPES, allowedPlaceholders, unknownPlaceholders, render, smsInfo, processingTime, sampleVars, sendAccountMessage, ROLE_NAMES,
};
