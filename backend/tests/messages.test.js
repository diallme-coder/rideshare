'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const msgs = require('../src/services/accountMessages');

test('templates: placeholders render and unknown ones are reported per event', () => {
  assert.equal(msgs.render('Bonjour {{first_name}}, réf. {{ reference }}', { first_name: 'Awa', reference: 'CHA-AB12CD' }), 'Bonjour Awa, réf. CHA-AB12CD');
  assert.deepEqual(msgs.unknownPlaceholders('{{first_name}} {{reason}}', 'approved', 'driver'), ['reason']);
  assert.deepEqual(msgs.unknownPlaceholders('{{business_name}} {{reason}}', 'deactivated', 'merchant'), []);
  assert.deepEqual(msgs.unknownPlaceholders('{{business_name}}', 'deactivated', 'driver'), ['business_name']);
});

test('templates: SMS length and parts follow GSM-7 / UCS-2 rules', () => {
  assert.deepEqual(msgs.smsInfo('a'.repeat(160)), { encoding: 'GSM-7', length: 160, parts: 1, nonGsmChars: [] });
  assert.equal(msgs.smsInfo('a'.repeat(161)).parts, 2);
  assert.equal(msgs.smsInfo('Félicitations à vous').encoding, 'GSM-7'); // é and à are in the GSM set
  const ucs = msgs.smsInfo('Vous êtes approuvé');                     // ê is not
  assert.equal(ucs.encoding, 'UCS-2');
  assert.deepEqual(ucs.nonGsmChars, ['ê']);
  assert.equal(msgs.smsInfo('€').length, 2);                           // extension character counts double
});

test('templates: processing time wording', () => {
  assert.equal(msgs.processingTime(144, 'fr'), '6 jours ouvrables');
  assert.equal(msgs.processingTime(24, 'en'), '24 hours');
  assert.equal(msgs.processingTime(0, 'fr'), 'quelques minutes');
});
