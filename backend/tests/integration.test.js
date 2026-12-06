'use strict';

/**
 * End-to-end API test against a real PostgreSQL database.
 * Runs in CI (see .github/workflows/ci.yml) or locally with:
 *   DATABASE_URL=postgres://... npm run db:setup && INTEGRATION=1 npm test
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { URL } = require('node:url');

const enabled = process.env.INTEGRATION === '1';

test('end-to-end flows', { skip: !enabled && 'set INTEGRATION=1 with a migrated + seeded DATABASE_URL' }, async (t) => {
  const request = require('supertest');
  const bcrypt = require('bcryptjs');
  const db = require('../src/db');
  const { createApp } = require('../src/app');
  const app = createApp();
  const api = (method, path, token) => {
    const r = request(app)[method](`/api/v1${path}`);
    return token ? r.set('Authorization', `Bearer ${token}`) : r;
  };
  t.after(() => db.pool.end());

  async function otpLogin(phone, role = 'customer', fullName = 'Test User') {
    const r1 = await api('post', '/auth/otp/request').send({ phone });
    assert.equal(r1.status, 200, JSON.stringify(r1.body));
    const r2 = await api('post', '/auth/otp/verify').send({ phone, code: r1.body.devCode, role, fullName });
    assert.equal(r2.status, 200, JSON.stringify(r2.body));
    return r2.body;
  }

  const pickup = { lat: 9.5375, lng: -13.6775, address: 'Dixinn, Conakry', landmark: 'Université Gamal' };
  const dropoff = { lat: 9.5880, lng: -13.6450, address: 'Bambeto, Ratoma' };

  await t.test('staff roles: each access level reaches its own area only', async () => {
    if (process.env.DEMO_PASSWORD !== 'demo') return;
    const login = async (email) => (await api('post', '/auth/login').send({ login: email, password: 'demo' })).body.accessToken;
    const expect = {
      'operations@demo.gn': { ok: ['/admin/trips', '/admin/drivers', '/admin/sos', '/admin/disputes'], no: ['/admin/payments', '/admin/promos', '/admin/payouts'] },
      'dispatcher@demo.gn': { ok: ['/admin/trips', '/admin/sos'], no: ['/admin/drivers', '/admin/payments', '/admin/promos'] },
      'finance@demo.gn': { ok: ['/admin/payments', '/admin/commissions', '/admin/payouts'], no: ['/admin/promos', '/admin/referrals', '/admin/sos'] },
      'marketing@demo.gn': { ok: ['/admin/promos', '/admin/referrals'], no: ['/admin/payments', '/admin/drivers', '/admin/commissions'] },
      'drivermanager@demo.gn': { ok: ['/admin/drivers', '/admin/approvals'], no: ['/admin/payments', '/admin/merchants', '/admin/promos'] },
      'merchantmanager@demo.gn': { ok: ['/admin/merchants', '/admin/approvals'], no: ['/admin/payments', '/admin/drivers', '/admin/commissions'] },
      'support@demo.gn': { ok: ['/admin/disputes', '/admin/users'], no: ['/admin/payouts', '/admin/promos', '/admin/commissions'] },
    };
    for (const [email, { ok, no }] of Object.entries(expect)) {
      const tok = await login(email);
      for (const path of ok) assert.equal((await api('get', path, tok)).status, 200, `${email} should open ${path}`);
      for (const path of no) assert.equal((await api('get', path, tok)).status, 403, `${email} should not open ${path}`);
    }
    // Commission rates belong to finance; the merchant team manages stores but not commissions
    const fin = await login('finance@demo.gn');
    const mm = await login('merchantmanager@demo.gn');
    let r = await api('put', '/admin/commissions/services/moto_taxi', fin).send({ commissionPct: 11 });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(Number(r.body.rule.commission_pct), 11);
    const merchant = await db.one(`SELECT id FROM merchants WHERE status='active' LIMIT 1`);
    assert.equal((await api('patch', `/admin/merchants/${merchant.id}`, mm).send({ commissionPct: 5 })).status, 403);
    assert.equal((await api('patch', `/admin/merchants/${merchant.id}`, fin).send({ commissionPct: 12 })).status, 200);
    // Roles page shows every role with its access level
    const sa = await login('superadmin@demo.gn');
    const roles = (await api('get', '/super/roles', sa)).body;
    assert.equal(roles.roleInfo.marketing_manager.access_en, 'Promotions & referrals');
    assert.ok(roles.staffRoles.includes('legal') && roles.staffRoles.includes('driver_manager'));
    // Job titles map to a system role and add the job's extra permissions
    r = await api('post', '/super/staff', sa).send({ fullName: 'Customer Success', phone: '620009931', email: 'csm@test.gn', password: 'a strong password here', jobTitle: 'customer_success_manager' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.staff.role, 'support_agent');
    assert.equal(r.body.staff.job_title, 'Customer Success Manager');
    const extra = (await db.many('SELECT permission_code FROM user_permission_overrides WHERE user_id=$1 AND granted', [r.body.staff.id])).map((x) => x.permission_code).sort();
    assert.deepEqual(extra, ['disputes.resolve', 'payments.refund', 'users.manage']);
    r = await api('patch', `/super/staff/${r.body.staff.id}`, sa).send({ jobTitle: 'Responsable VIP' });
    assert.equal(r.body.staff.job_title, 'Responsable VIP');
    assert.equal((await api('post', '/super/staff', sa).send({ fullName: 'No role', phone: '620009932', email: 'nr@test.gn', password: 'a strong password here', jobTitle: 'Stagiaire' })).status, 400);
  });

  await t.test('approvals: driver goes through documents → legal → final, with legal-team messages', async () => {
    const hash = await bcrypt.hash('approvals test password', 4);
    await db.query(`INSERT INTO users (phone, email, full_name, role, password_hash) VALUES
      ('+224620000911','admin@appr.gn','Ops Admin','admin',$1), ('+224620000912','legal@appr.gn','Legal Counsel','legal',$1)
      ON CONFLICT (phone) DO NOTHING`, [hash]);
    const adm = (await api('post', '/auth/login').send({ login: 'admin@appr.gn', password: 'approvals test password' })).body.accessToken;
    const legal = (await api('post', '/auth/login').send({ login: 'legal@appr.gn', password: 'approvals test password' })).body.accessToken;
    assert.ok(adm && legal);

    // New driver: the first document submits the application ("received" with the processing time)
    const d = await otpLogin('+224622777101', 'driver', 'Alpha Bah');
    const docs = ['driver_license', 'national_id', 'profile_photo', 'vehicle_registration', 'insurance'];
    for (const docType of docs) {
      const r = await api('post', '/driver/documents', d.accessToken).send({ docType, fileUrl: `drivers/x/${docType}.jpg` });
      assert.equal(r.status, 201, JSON.stringify(r.body));
    }
    const list = (await api('get', '/admin/approvals?accountType=driver&q=Alpha', adm)).body.applications;
    assert.equal(list.length, 1);
    const app = list[0];
    assert.match(app.reference, /^CHA-[A-Z2-9]{6}$/);
    assert.equal(app.current_step, 'documents');
    const received = await db.one(`SELECT title, body FROM notifications WHERE user_id=$1 AND type='account.received'`, [d.user.id]);
    assert.ok(received, 'received message sent');
    assert.match(received.body, /6 jours ouvrables/);
    assert.ok(received.body.includes(app.reference));

    // Documents step needs every document approved first
    let r = await api('post', `/admin/approvals/${app.id}/decide`, adm).send({ decision: 'approved' });
    assert.equal(r.status, 409);
    assert.equal(r.body.error.code, 'DOCUMENTS_MISSING');
    // Ask for information: paused until the driver uploads again
    r = await api('post', `/admin/approvals/${app.id}/decide`, adm).send({ decision: 'info_requested', note: 'photo du permis illisible' });
    assert.equal(r.body.application.status, 'info_requested');
    const info = await db.one(`SELECT body FROM notifications WHERE user_id=$1 AND type='account.info_requested'`, [d.user.id]);
    assert.match(info.body, /photo du permis illisible/);
    await api('post', '/driver/documents', d.accessToken).send({ docType: 'driver_license', fileUrl: 'drivers/x/driver_license2.jpg' });
    assert.equal((await api('get', `/admin/approvals/${app.id}`, adm)).body.application.status, 'in_review');
    await db.query(`UPDATE driver_documents SET status='approved' WHERE driver_id=$1`, [d.user.id]);
    r = await api('post', `/admin/approvals/${app.id}/decide`, adm).send({ decision: 'approved' });
    assert.equal(r.body.application.current_step, 'legal_check');

    // The legal step belongs to the legal team: admin cannot decide it
    let detail = (await api('get', `/admin/approvals/${app.id}`, adm)).body;
    assert.equal(detail.canDecide, false);
    r = await api('post', `/admin/approvals/${app.id}/decide`, adm).send({ decision: 'approved' });
    assert.equal(r.status, 403);
    r = await api('post', `/admin/approvals/${app.id}/decide`, legal).send({ decision: 'approved', note: 'Casier vierge' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.application.current_step, 'final');
    // A reason is required to reject
    assert.equal((await api('post', `/admin/approvals/${app.id}/decide`, adm).send({ decision: 'rejected' })).status, 400);
    r = await api('post', `/admin/approvals/${app.id}/decide`, adm).send({ decision: 'approved' });
    assert.equal(r.body.application.status, 'approved');
    const drv = await db.one('SELECT status FROM drivers WHERE user_id=$1', [d.user.id]);
    assert.equal(drv.status, 'approved');
    const welcome = await db.one(`SELECT title, body FROM notifications WHERE user_id=$1 AND type='account.approved'`, [d.user.id]);
    assert.match(welcome.body, /Félicitations Alpha/);
    detail = (await api('get', `/admin/approvals/${app.id}`, adm)).body;
    assert.deepEqual(detail.decisions.map((x) => x.decision), ['info_requested', 'resubmitted', 'approved', 'approved', 'approved']);

    // Deactivation and reactivation send the legal team's messages with the reason
    r = await api('post', `/admin/drivers/${d.user.id}/suspend`, adm).send({ reason: 'Plaintes répétées de clients' });
    assert.equal(r.status, 200);
    const off = await db.one(`SELECT body FROM notifications WHERE user_id=$1 AND type='account.deactivated'`, [d.user.id]);
    assert.match(off.body, /Plaintes répétées de clients/);
    assert.match(off.body, /15 jours/);
    await api('post', `/admin/drivers/${d.user.id}/reinstate`, adm).send({});
    assert.ok(await db.one(`SELECT 1 AS ok FROM notifications WHERE user_id=$1 AND type='account.reactivated'`, [d.user.id]));
  });

  await t.test('approvals: customers are approved at once; staff wait for legal + management', async () => {
    const c = await otpLogin('+224622777201', 'customer', 'Kadiatou Sow');
    const capp = await db.one(`SELECT status, reference FROM applications WHERE user_id=$1`, [c.user.id]);
    assert.equal(capp.status, 'approved');
    assert.match(capp.reference, /^CLI-/);
    assert.ok(await db.one(`SELECT 1 AS ok FROM notifications WHERE user_id=$1 AND type='account.approved'`, [c.user.id]));

    const hash = await bcrypt.hash('approvals test password', 4);
    await db.query(`INSERT INTO users (phone, email, full_name, role, password_hash) VALUES ('+224620000913','boss@appr.gn','Boss','super_admin',$1)
      ON CONFLICT (phone) DO NOTHING`, [hash]);
    const sa = (await api('post', '/auth/login').send({ login: 'boss@appr.gn', password: 'approvals test password' })).body.accessToken;
    const legal = (await api('post', '/auth/login').send({ login: 'legal@appr.gn', password: 'approvals test password' })).body.accessToken;
    let r = await api('post', '/super/staff', sa).send({ fullName: 'Ibrahima Kaba', phone: '620009914', email: 'ik@appr.gn', role: 'support_agent', password: 'a strong password here' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.staff.status, 'pending');
    // Pending staff cannot sign in yet
    assert.equal((await api('post', '/auth/login').send({ login: 'ik@appr.gn', password: 'a strong password here' })).status, 403);
    const id = r.body.application.id;
    assert.equal((await api('post', `/admin/approvals/${id}/decide`, legal).send({ decision: 'approved', note: 'Contrat signé' })).status, 200);
    assert.equal((await api('post', `/admin/approvals/${id}/decide`, legal).send({ decision: 'approved' })).status, 403); // management step
    assert.equal((await api('post', `/admin/approvals/${id}/decide`, sa).send({ decision: 'approved' })).body.application.status, 'approved');
    assert.equal((await api('post', '/auth/login').send({ login: 'ik@appr.gn', password: 'a strong password here' })).status, 200);

    // Super admins cannot remove a step that open applications wait on
    const m = await otpLogin('+224622777301', 'merchant_owner', 'Owner Test');
    r = await api('post', '/merchant/register', m.accessToken).send({ name: 'Boutique Test', category: 'grocery', phone: '622777301', address: 'Kipé', lat: 9.596, lng: -13.655 });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.match(r.body.application.reference, /^MAR-/);
    r = await api('put', '/super/approval-steps/merchant', sa).send({ steps: [
      { stepKey: 'store_check', nameFr: 'Boutique', nameEn: 'Store', permission: 'merchants.approve', slaHours: 48, isActive: true },
    ] });
    assert.equal(r.status, 409);
    assert.equal(r.body.error.code, 'STEP_IN_USE');
  });

  await t.test('templates: the legal team edits wording; placeholders are checked; versions are kept', async () => {
    const legal = (await api('post', '/auth/login').send({ login: 'legal@appr.gn', password: 'approvals test password' })).body.accessToken;
    const adm = (await api('post', '/auth/login').send({ login: 'admin@appr.gn', password: 'approvals test password' })).body.accessToken;
    const all = (await api('get', '/admin/templates', legal)).body.templates;
    assert.equal(all.length, 48);
    const tpl = all.find((x) => x.account_type === 'driver' && x.event === 'approved' && x.language === 'fr');
    const body = { smsBody: 'ConakryGo : Bravo {{first_name}} !', pushTitle: 'Bravo', pushBody: 'Bravo {{first_name}}, vous êtes chauffeur.', sendSms: true, isActive: true };
    assert.equal((await api('put', `/admin/templates/${tpl.id}`, adm).send(body)).status, 403); // admins cannot edit wording
    let r = await api('put', `/admin/templates/${tpl.id}`, legal).send({ ...body, smsBody: 'Motif : {{reason}}' });
    assert.equal(r.status, 400);
    assert.equal(r.body.error.code, 'UNKNOWN_PLACEHOLDER');
    r = await api('put', `/admin/templates/${tpl.id}`, legal).send(body);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.template.version, tpl.version + 1);
    const versions = (await api('get', `/admin/templates/${tpl.id}/versions`, legal)).body.versions;
    assert.equal(versions[0].version, tpl.version);
    assert.equal(versions[0].sms_body, tpl.sms_body);
    const prev = (await api('post', '/admin/templates/preview', legal).send({ accountType: 'driver', event: 'approved', language: 'fr', smsBody: body.smsBody, pushTitle: 'x', pushBody: 'y' })).body;
    assert.equal(prev.sms, 'ConakryGo : Bravo Mariama !');
    assert.equal(prev.smsInfo.parts, 1);
  });

  await t.test('locate: a map pin gets an address from the nearest landmark', async () => {
    const r = await api('get', '/locate?lat=9.5452&lng=-13.6662&lang=fr');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.landmark, 'Marché Madina');
    assert.equal(r.body.source, 'landmark');
    assert.ok(r.body.address.length > 0);
    assert.equal((await api('get', '/locate?lat=abc&lng=1')).status, 400);
  });

  await t.test('saved places: home and work slots, rename, move, other places', async () => {
    const c = await otpLogin('+224622777001', 'customer', 'Places Tester');
    const tok = c.accessToken;
    // Home: first save uses the default name, a second save moves it and keeps a single home
    let r = await api('post', '/me/places', tok).send({ kind: 'home', address: 'Kipé, Ratoma', lat: 9.596, lng: -13.655 });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.place.label, 'Maison');
    const homeId = r.body.place.id;
    r = await api('patch', `/me/places/${homeId}`, tok).send({ label: 'Chez maman' });
    assert.equal(r.status, 200);
    assert.equal(r.body.place.label, 'Chez maman');
    r = await api('post', '/me/places', tok).send({ kind: 'home', address: 'Lambanyi, Ratoma', lat: 9.64, lng: -13.62 });
    assert.equal(r.body.place.id, homeId, 'home is replaced, not duplicated');
    assert.equal(r.body.place.label, 'Chez maman', 'a chosen name survives an address change');
    assert.equal(r.body.place.address, 'Lambanyi, Ratoma');
    // Work and another place; listing order is home, work, others
    r = await api('post', '/me/places', tok).send({ kind: 'work', label: 'Ministère', address: 'Kaloum', lat: 9.509, lng: -13.712 });
    assert.equal(r.body.place.label, 'Ministère');
    r = await api('post', '/me/places', tok).send({ label: 'Marché Madina', address: 'Madina, Matam', lat: 9.55, lng: -13.66 });
    assert.equal(r.body.place.kind, 'other');
    const otherId = r.body.place.id;
    r = await api('patch', `/me/places/${otherId}`, tok).send({ address: 'Madina centre', lat: 9.551, lng: -13.661 });
    assert.equal(r.body.place.address, 'Madina centre');
    assert.equal(r.body.place.label, 'Marché Madina');
    const list = (await api('get', '/me/places', tok)).body.places;
    assert.deepEqual(list.map((p) => p.kind), ['home', 'work', 'other']);
    // Invalid edits and someone else's place
    assert.equal((await api('patch', `/me/places/${otherId}`, tok).send({ address: 'No coordinates' })).status, 400);
    assert.equal((await api('patch', `/me/places/${otherId}`, tok).send({})).status, 400);
    const other = await otpLogin('+224622777002', 'customer', 'Someone Else');
    assert.equal((await api('patch', `/me/places/${homeId}`, other.accessToken).send({ label: 'Mine' })).status, 404);
    // Removing home frees the slot
    await api('delete', `/me/places/${homeId}`, tok);
    r = await api('post', '/me/places', tok).send({ kind: 'home', address: 'Kipé', lat: 9.596, lng: -13.655 });
    assert.notEqual(r.body.place.id, homeId);
  });

  await t.test('demo accounts sign in with the shared demo password', async () => {
    const { ACCOUNTS } = require('../scripts/demo-accounts');
    if (process.env.DEMO_PASSWORD !== 'demo') return;
    for (const a of ACCOUNTS) {
      const r = await api('post', '/auth/login').send({ login: a.email, password: 'demo' });
      assert.equal(r.status, 200, `${a.email}: ${JSON.stringify(r.body)}`);
      assert.equal(r.body.user.role, a.role);
    }
    const bad = await api('post', '/auth/login').send({ login: 'admin@demo.gn', password: 'wrong' });
    assert.equal(bad.status, 401);
  });

  await t.test('public config, landmarks, quotes', async () => {
    const c = await api('get', '/config');
    assert.equal(c.status, 200);
    assert.equal(c.body.currency, 'GNF');
    const l = await api('get', '/landmarks?q=bambeto');
    assert.equal(l.body.best, 'BAMBETO');
    const q = await api('post', '/quotes').send({ pickup, dropoff });
    assert.equal(q.status, 200, JSON.stringify(q.body));
    assert.ok(q.body.quotes.find((x) => x.service === 'moto_taxi').total < q.body.quotes.find((x) => x.service === 'ride_car').total);
    const out = await api('post', '/quotes').send({ pickup, dropoff: { lat: 14.69, lng: -17.44, address: 'Dakar' } });
    assert.equal(out.status, 400);
  });

  let customer, driver;
  await t.test('ride: book → dispatch → accept → PIN → complete → rate → settle', async () => {
    customer = await otpLogin('+224622999001', 'customer', 'Kadiatou Test');
    driver = await otpLogin('+224622200001', 'driver'); // seeded, approved, car
    const on = await api('post', '/driver/status', driver.accessToken).send({ online: true, lat: 9.5370, lng: -13.6780 });
    assert.equal(on.status, 200, JSON.stringify(on.body));

    const create = await api('post', '/trips', customer.accessToken).send({ service: 'ride_car', pickup, dropoff, paymentMethod: 'cash', promoCode: 'BIENVENUE' });
    assert.equal(create.status, 201, JSON.stringify(create.body));
    const trip = create.body.trip;
    assert.equal(trip.status, 'searching');
    assert.ok(trip.discount > 0, 'welcome promo applied');

    const offer = await api('get', '/driver/offers/current', driver.accessToken);
    assert.equal(offer.body.offer?.trip_id, trip.id);
    const acc = await api('post', `/driver/offers/${trip.id}/accept`, driver.accessToken);
    assert.equal(acc.status, 200, JSON.stringify(acc.body));
    assert.equal(acc.body.trip.safety_pin, undefined, 'driver must not see the PIN');

    const dup = await api('post', '/trips', customer.accessToken).send({ service: 'moto_taxi', pickup, dropoff });
    assert.equal(dup.status, 409, 'second active ride rejected');

    assert.equal((await api('post', `/driver/trips/${trip.id}/arrived`, driver.accessToken).send({})).status, 200);
    const badPin = await api('post', `/driver/trips/${trip.id}/start`, driver.accessToken).send({ pin: trip.safety_pin === '0000' ? '1111' : '0000' });
    assert.equal(badPin.status, 400);
    const start = await api('post', `/driver/trips/${trip.id}/start`, driver.accessToken).send({ pin: trip.safety_pin });
    assert.equal(start.status, 200, JSON.stringify(start.body));
    const done = await api('post', `/driver/trips/${trip.id}/complete`, driver.accessToken).send({});
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.equal(done.body.trip.status, 'completed');
    assert.equal(done.body.trip.payment_status, 'succeeded');

    const rate = await api('post', `/trips/${trip.id}/rate`, customer.accessToken).send({ stars: 5, tags: ['polite'] });
    assert.equal(rate.status, 201);
    const me = await api('get', '/driver/me', driver.accessToken);
    assert.ok(me.body.wallet.balance < 0, 'cash trip: commission owed by driver');
    const earnings = await api('get', '/driver/earnings?period=today', driver.accessToken);
    assert.equal(earnings.body.trips >= 1, true);
  });

  await t.test('reservations: tomorrow..+7 days, listed, not dispatched, cancellable', async () => {
    const tomorrow = new Date(); tomorrow.setUTCDate(tomorrow.getUTCDate() + 1); tomorrow.setUTCHours(8, 30, 0, 0);
    const win = await api('get', '/trips/reservations/window', customer.accessToken);
    assert.equal(win.status, 200);
    const tooSoon = await api('post', '/trips', customer.accessToken).send({ service: 'ride_car', pickup, dropoff, scheduledFor: new Date(Date.now() + 3600e3).toISOString() });
    assert.equal(tooSoon.status, 400);
    assert.equal(tooSoon.body.error.code, 'RESERVATION_WINDOW');
    const tooFar = await api('post', '/trips', customer.accessToken).send({ service: 'ride_car', pickup, dropoff, scheduledFor: new Date(Date.now() + 8 * 864e5).toISOString() });
    assert.equal(tooFar.status, 400);
    const r = await api('post', '/trips', customer.accessToken).send({ service: 'ride_comfort', pickup, dropoff, scheduledFor: tomorrow.toISOString() });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.trip.status, 'requested', 'reservation is not dispatched yet');
    assert.equal(Number(r.body.trip.surge_multiplier), 1);
    const list = await api('get', '/trips/reservations', customer.accessToken);
    assert.ok(list.body.reservations.some((x) => x.id === r.body.trip.id));
    const later = new Date(tomorrow.getTime() + 3600e3);
    assert.equal((await api('patch', `/trips/${r.body.trip.id}/schedule`, customer.accessToken).send({ scheduledFor: later.toISOString() })).status, 200);
    const cancel = await api('post', `/trips/${r.body.trip.id}/cancel`, customer.accessToken).send({ reason: 'plans changed' });
    assert.equal(cancel.status, 200, JSON.stringify(cancel.body));
    assert.equal(cancel.body.trip.status, 'cancelled_by_customer');
  });

  await t.test('package delivery requires the recipient OTP', async () => {
    const motoDriver = await otpLogin('+224622200002', 'driver');
    await api('post', '/driver/status', motoDriver.accessToken).send({ online: true, lat: 9.5410, lng: -13.6650 });
    const create = await api('post', '/trips', customer.accessToken).send({
      service: 'package', pickup, dropoff, paymentMethod: 'cash',
      package: { senderName: 'Kadiatou', senderPhone: '622999001', recipientName: 'Alpha', recipientPhone: '628112233', size: 'small' },
    });
    assert.equal(create.status, 201, JSON.stringify(create.body));
    const id = create.body.trip.id;
    const offered = await api('get', '/driver/offers/current', motoDriver.accessToken);
    const who = offered.body.offer ? motoDriver : driver;
    await api('post', `/driver/offers/${id}/accept`, who.accessToken);
    await api('post', `/driver/trips/${id}/arrived`, who.accessToken).send({});
    assert.equal((await api('post', `/driver/trips/${id}/start`, who.accessToken).send({})).status, 200);
    assert.equal((await api('post', `/driver/trips/${id}/complete`, who.accessToken).send({ deliveryOtp: create.body.trip.delivery_otp === '0000' ? '1111' : '0000' })).status, 400);
    const ok = await api('post', `/driver/trips/${id}/complete`, who.accessToken).send({ deliveryOtp: create.body.trip.delivery_otp });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
  });

  await t.test('SMS booking: quote → OUI → trip created', async () => {
    process.env.SMS_WEBHOOK_SECRET = process.env.SMS_WEBHOOK_SECRET || 'test-secret';
    require('../src/config').sms.webhookSecret = process.env.SMS_WEBHOOK_SECRET;
    const s = `?secret=${process.env.SMS_WEBHOOK_SECRET}`;
    const q = await api('post', `/sms/inbound${s}`).send({ from: '+224622777001', text: 'MOTO Madina A Kipe' });
    assert.equal(q.status, 200, JSON.stringify(q.body));
    assert.match(q.body.reply, /OUI/);
    const c = await api('post', `/sms/inbound${s}`).send({ from: '+224622777001', text: 'oui' });
    assert.match(c.body.reply, /Ref CG-/);
    const st = await api('post', `/sms/inbound${s}`).send({ from: '+224622777001', text: 'STATUT' });
    assert.match(st.body.reply, /CG-/);
    const bad = await api('post', '/sms/inbound?secret=nope').send({ from: '+224622777001', text: 'AIDE' });
    assert.equal(bad.status, 401);
  });

  await t.test('food order: merchant accepts → delivery trip dispatched', async () => {
    const m = await api('get', '/merchants?category=restaurant');
    const merchant = m.body.merchants.find((x) => x.slug === 'chez-fatou');
    const menu = await api('get', `/merchants/${merchant.id}`);
    const product = menu.body.products[0];
    const order = await api('post', '/orders', customer.accessToken).send({
      merchantId: merchant.id, kind: 'food', items: [{ productId: product.id, quantity: 2 }],
      delivery: { lat: 9.5600, lng: -13.6550, address: 'Hamdallaye' }, paymentMethod: 'cash',
    });
    assert.equal(order.status, 201, JSON.stringify(order.body));
    const owner = await otpLogin('+224622300001', 'merchant_owner');
    const list = await api('get', '/merchant/orders?status=pending', owner.accessToken);
    assert.ok(list.body.orders.some((o) => o.id === order.body.order.id));
    const acc = await api('post', `/merchant/orders/${order.body.order.id}/status`, owner.accessToken).send({ status: 'accepted' });
    assert.equal(acc.status, 200, JSON.stringify(acc.body));
    const trip = await db.one('SELECT t.service, t.status FROM orders o JOIN trips t ON t.id=o.trip_id WHERE o.id=$1', [order.body.order.id]);
    assert.equal(trip.service, 'food');
    const analytics = await api('get', '/merchant/analytics', owner.accessToken);
    assert.equal(analytics.status, 200);
  });

  await t.test('merchant portal: product photo, discount price, dashboard; customers see them', async () => {
    const owner = await otpLogin('+224622300001', 'merchant_owner');
    const tok = owner.accessToken;
    // a discount must be higher than the price to be kept
    let r = await api('post', '/merchant/products', tok).send({ nameFr: 'Attiéké poisson', nameEn: 'Attieke with fish', price: 30000, compareAtPrice: 36000, descriptionFr: 'Semoule de manioc' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const pid = r.body.product.id;
    assert.equal(Number(r.body.product.compare_at_price), 36000);
    // smallest valid PNG (1×1)
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
    r = await api('put', `/merchant/products/${pid}/image`, tok).send({ dataUrl: png });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const url = new URL(r.body.product.image_url);
    assert.match(url.pathname, new RegExp(`^/media/products/${pid}$`));
    const img = await request(app).get(url.pathname + url.search);
    assert.equal(img.status, 200);
    assert.equal(img.headers['content-type'], 'image/png');
    assert.match(img.headers['cache-control'], /immutable/);
    // text pretending to be an image is refused
    r = await api('put', `/merchant/products/${pid}/image`, tok).send({ dataUrl: 'data:image/jpeg;base64,' + Buffer.from('hello world').toString('base64') });
    assert.equal(r.status, 400);
    // another merchant cannot touch this product
    const other = await otpLogin('+224622777301', 'merchant_owner');
    assert.equal((await api('put', `/merchant/products/${pid}/image`, other.accessToken).send({ dataUrl: png })).status, 404);

    const d = await api('get', '/merchant/dashboard', tok);
    assert.equal(d.status, 200, JSON.stringify(d.body));
    for (const k of ['preparing', 'out', 'delivered', 'preparing_delta']) assert.ok(k in d.body.kpis, k);
    assert.equal(d.body.trends.monthly.length, 12);
    assert.ok(d.body.popular.some((x) => x.id === pid));
    assert.ok(Array.isArray(d.body.recent));

    // customers: store list shows the photo and the deal; searching a dish finds the store
    const list = await api('get', '/merchants?category=restaurant&q=atti');
    const store = list.body.merchants.find((x) => x.slug === 'chez-fatou');
    assert.ok(store, 'dish search finds the store');
    assert.equal(store.has_promo, true);
    assert.ok(store.photos.length >= 1);
    const page = await api('get', `/merchants/${store.id}`);
    const prod = page.body.products.find((x) => x.id === pid);
    assert.ok(prod && prod.image_url && 'sold' in prod);

    r = await api('delete', `/merchant/products/${pid}/image`, tok);
    assert.equal(r.status, 200);
    assert.equal(r.body.product.image_url, null);
    assert.equal((await request(app).get(url.pathname)).status, 404);
  });

  await t.test('staff: RBAC, admin overview, super admin roles, call-center booking', async () => {
    const hash = await bcrypt.hash('correct horse battery staple', 4);
    await db.query(`INSERT INTO users (phone, email, full_name, role, password_hash) VALUES
      ('+224620000901','super@test.gn','Super','super_admin',$1), ('+224620000902','agent@test.gn','Agent','call_center_agent',$1)
      ON CONFLICT (phone) DO NOTHING`, [hash]);
    const sa = (await api('post', '/auth/login').send({ login: 'super@test.gn', password: 'correct horse battery staple' })).body;
    const ag = (await api('post', '/auth/login').send({ login: 'agent@test.gn', password: 'correct horse battery staple' })).body;
    assert.ok(sa.accessToken && ag.accessToken);

    assert.equal((await api('get', '/admin/overview', sa.accessToken)).status, 200);
    assert.equal((await api('get', '/super/roles', sa.accessToken)).status, 200);
    assert.equal((await api('get', '/super/roles', ag.accessToken)).status, 403, 'agent cannot manage roles');
    assert.equal((await api('get', '/admin/overview', customer.accessToken)).status, 403, 'customers are not staff');
    assert.equal((await api('get', '/admin/analytics', sa.accessToken)).status, 200);

    const booking = await api('post', '/callcenter/trips', ag.accessToken).send({
      callerPhone: '628445566', callerName: 'Mariama', service: 'moto_taxi', pickup: { text: 'Marché Madina' }, dropoff: { text: 'Kipé' },
    });
    assert.equal(booking.status, 201, JSON.stringify(booking.body));
    assert.equal(booking.body.trip.channel, 'call_center');

    const dispute = await api('post', '/disputes', customer.accessToken).send({ tripId: (await db.one(`SELECT id FROM trips WHERE customer_id=(SELECT id FROM users WHERE phone='+224622999001') AND status='completed' AND service='ride_car' LIMIT 1`)).id, category: 'overcharge', description: 'Le prix était plus élevé que prévu.' });
    assert.equal(dispute.status, 201, JSON.stringify(dispute.body));
    const resolve = await api('post', `/admin/disputes/${dispute.body.dispute.id}/resolve`, sa.accessToken).send({ outcome: 'resolved', resolution: 'Remboursement partiel', refundAmount: 2000 });
    assert.equal(resolve.status, 200, JSON.stringify(resolve.body));
    const wallet = await api('get', '/me/wallet', customer.accessToken);
    assert.equal(wallet.body.balance, 2000);

    // ---- Complaints are attached to the trip details, for the customer and the driver ----
    const trip = await db.one(`SELECT t.id, du.phone AS driver_phone FROM trips t JOIN users du ON du.id=t.driver_id
      WHERE t.customer_id=(SELECT id FROM users WHERE phone='+224622999001') AND t.status='completed' ORDER BY t.completed_at DESC LIMIT 1`);
    const drvLogin = await api('post', '/auth/login').send({ login: trip.driver_phone, password: 'demo' });
    if (drvLogin.status !== 200) return; // demo passwords not enabled in this run
    const drv = drvLogin.body.accessToken;
    const c1 = (await api('post', '/disputes', customer.accessToken).send({ tripId: trip.id, category: 'driver_behavior', description: 'Le chauffeur roulait trop vite sur la Corniche.' })).body.dispute;
    let td = (await api('get', `/trips/${trip.id}`, drv)).body;
    const seen = td.complaints.find((x) => x.id === c1.id);
    assert.ok(seen, 'driver sees the complaint in the trip details');
    assert.equal(seen.description, 'Le chauffeur roulait trop vite sur la Corniche.');
    assert.equal(seen.side, 'involved');
    assert.ok(seen.can_reply);
    assert.ok(await db.one(`SELECT 1 AS ok FROM notifications WHERE user_id=(SELECT id FROM users WHERE phone=$1) AND type='dispute.involved'`, [trip.driver_phone]));
    const list = (await api('get', '/driver/trips', drv)).body.trips.find((x) => x.id === trip.id);
    assert.ok(list.open_complaints >= 1);
    // The driver's side goes to support, not to the customer
    assert.equal((await api('post', `/disputes/${c1.id}/messages`, drv).send({ body: 'Je respectais la limitation, il y avait des bouchons.' })).status, 201);
    let cust = (await api('get', `/disputes/${c1.id}`, customer.accessToken)).body;
    assert.equal(cust.messages.length, 0, 'customer does not see the driver\'s message');
    const adminTrip = (await api('get', `/admin/trips/${trip.id}`, sa.accessToken)).body;
    assert.equal(adminTrip.complaints.find((x) => x.id === c1.id).messages.length, 1, 'staff see it');
    // Support answers each side separately
    await api('post', `/admin/disputes/${c1.id}/messages`, sa.accessToken).send({ body: 'Merci, nous vérifions le GPS.', audience: 'involved' });
    await api('post', `/admin/disputes/${c1.id}/messages`, sa.accessToken).send({ body: 'Nous avons contacté le chauffeur.', audience: 'opener' });
    td = (await api('get', `/trips/${trip.id}`, drv)).body;
    assert.deepEqual(td.complaints.find((x) => x.id === c1.id).messages.map((m) => m.body), ['Je respectais la limitation, il y avait des bouchons.', 'Merci, nous vérifions le GPS.']);
    cust = (await api('get', `/disputes/${c1.id}`, customer.accessToken)).body;
    assert.deepEqual(cust.messages.map((m) => m.body), ['Nous avons contacté le chauffeur.']);
    // Safety reports: the driver only knows a report is under review
    const c2 = (await api('post', '/disputes', customer.accessToken).send({ tripId: trip.id, category: 'safety', description: 'Le chauffeur m\'a menacée verbalement.' })).body.dispute;
    td = (await api('get', `/trips/${trip.id}`, drv)).body;
    const safe = td.complaints.find((x) => x.id === c2.id);
    assert.equal(safe.protected, true);
    assert.equal(safe.description, null);
    assert.equal((await api('post', `/disputes/${c2.id}/messages`, drv).send({ body: 'test' })).status, 403);
    // Someone unrelated cannot read it
    const other = await otpLogin('+224622777401', 'customer', 'Unrelated');
    assert.equal((await api('get', `/disputes/${c1.id}`, other.accessToken)).status, 404);
  });
});
