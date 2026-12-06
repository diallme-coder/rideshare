/* ConakryGo — driver web app (mirrors the Flutter driver app). */
(function () {
  'use strict';

document.addEventListener('click', (e) => { const el = e.target.closest('[data-go]'); if (el) location.hash = el.dataset.go; });
  const { t, money, esc, icons, serviceArt, logo, avatar, api, toast, modal, $, $$, mountMap, state } = CG;
  const root = document.getElementById('app');
  const S = { online: false, me: null, offer: null, trip: null, map: null, rt: null, pos: { lat: 9.5432, lng: -13.6705 }, watch: null, timer: null };
  const en = () => state.lang === 'en';
  const DOC_LABEL = { driver_license: ['Permis de conduire', 'Driver licence'], national_id: ['Carte d\'identité', 'National ID'], profile_photo: ['Photo de profil', 'Profile photo'],
    vehicle_registration: ['Carte grise', 'Vehicle registration'], insurance: ['Assurance', 'Insurance'], criminal_record: ['Casier judiciaire', 'Criminal record'], vehicle_photo: ['Photo du véhicule', 'Vehicle photo'] };
  const docLabel = (d) => (DOC_LABEL[d] || [d, d])[en() ? 1 : 0];
  const label = (s) => t({ moto_taxi: 'moto', ride_car: 'taxi', ride_comfort: 'comfort', tricycle: 'tricycle', package: 'package', food: 'food', shopping: 'shopping' }[s] || s);

  const routes = {};
  const go = (p) => { if (location.hash !== '#' + p) location.hash = p; else render(); };
  function render() {
    const [name, ...args] = location.hash.replace(/^#\/?/, '').split('/');
    if (!CG.session() && name !== 'login') return go('/login');
    (routes[name || 'home'] || routes.home)(...args);
  }
  window.addEventListener('hashchange', render);
  const tabbar = (a) => `<nav class="tabbar">${[['home', 'home', t('home')], ['earnings', 'chart', t('earnings')], ['documents', 'doc', t('documents')], ['profile', 'user', t('profile')]].map(([r, i, l]) => `<a href="#/${r}" class="${a === r ? 'active' : ''}">${icons[i]}<span>${l}</span></a>`).join('')}</nav>`;
  const screen = (html, tab) => { root.innerHTML = `<div class="screen ${tab ? '' : 'no-tab'}">${html}</div>${tab ? tabbar(tab) : ''}`; return root.firstElementChild; };

  routes.login = () => {
    const el = screen(`<div style="background:var(--forest);color:#fff;padding:60px 22px 30px;flex:1;display:flex;flex-direction:column">
      ${logo(40, true)}<span class="badge" style="align-self:flex-start;margin-top:14px;background:#FCD116;color:#12362A">${en() ? 'DRIVER' : 'CHAUFFEUR'}</span>
      <h1 style="margin-top:36px;font-size:30px;line-height:1.15;color:#fff">${en() ? 'Drive, deliver and earn every day in Conakry.' : 'Conduisez, livrez et gagnez chaque jour à Conakry.'}</h1>
      <p style="color:#B9D9C8;margin-top:10px">${en() ? 'Paid daily by Orange Money or MTN MoMo.' : 'Payé chaque jour par Orange Money ou MTN MoMo.'}</p>
      <form id="f" class="col" style="margin-top:auto;gap:12px">
        <input class="input lg" id="phone" inputmode="tel" placeholder="622 20 00 01" style="color:var(--ink)">
        <input class="input lg hidden" id="code" inputmode="numeric" maxlength="6" placeholder="••••••" style="color:var(--ink)">
        <input class="input lg hidden" id="pw" type="password" autocomplete="current-password" placeholder="${en() ? 'Password' : 'Mot de passe'}" style="color:var(--ink)">
        <button class="btn block" id="b">${t('send_code')}</button>
        <button type="button" class="btn ghost block" id="use-pw" style="color:#fff;border-color:rgba(255,255,255,.35)">${en() ? 'Sign in with a password' : 'Se connecter avec un mot de passe'}</button>
      </form></div>`);
    let step = 0;
    let pwMode = false;
    $('#use-pw', el).addEventListener('click', (e) => {
      pwMode = true; e.target.remove();
      $('#phone', el).placeholder = en() ? 'Email or phone (driver@demo.gn)' : 'Email ou téléphone (driver@demo.gn)';
      $('#phone', el).removeAttribute('inputmode');
      $('#code', el).classList.add('hidden'); $('#pw', el).classList.remove('hidden');
      $('#b', el).textContent = en() ? 'Sign in' : 'Se connecter';
    });
    $('#f', el).addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        if (pwMode) { CG.setSession(await api('POST', '/auth/login', { login: $('#phone', el).value.trim(), password: $('#pw', el).value })); go('/home'); return; }
        if (step === 0) { const r = await api('POST', '/auth/otp/request', { phone: $('#phone', el).value }); $('#code', el).classList.remove('hidden'); if (r.devCode) $('#code', el).value = r.devCode; $('#b', el).textContent = t('verify'); step = 1; return; }
        const r = await api('POST', '/auth/otp/verify', { phone: $('#phone', el).value, code: $('#code', el).value, role: 'driver' });
        CG.setSession(r); go('/home');
      } catch (err) { toast(err.message); }
    });
  };

  routes.home = async () => {
    const el = screen(`
      <div class="map-wrap full"><div class="map-canvas" id="map"></div>
        <div class="map-overlay-top" style="align-items:center">
          <button class="icon-btn" data-go="/profile">${avatar(CG.session()?.user?.fullName || 'Chauffeur', 'sm')}</button>
          <button id="toggle" class="btn ${S.online ? '' : 'dark'}" style="box-shadow:var(--shadow-2);min-width:170px">${S.online ? `<span class="dot" style="background:#fff"></span> ${t('online')}` : t('go_online')}</button>
          <button class="icon-btn" id="sos" style="color:var(--red)">${icons.shield}</button>
        </div>
      </div>
      <div class="sheet with-tab" id="sheet"></div>`, 'home');
    S.map = await mountMap($('#map', el), { center: S.pos, drivers: [], mapFraction: .45 });
    $('#toggle', el).addEventListener('click', toggleOnline);
    $('#sos', el).addEventListener('click', () => toast(en() ? 'Safety team alerted' : 'Équipe sécurité alertée'));
    if (S.trip) return drawTrip();
    const e = await api('GET', '/driver/earnings?period=today').catch(() => null);
    $('#sheet', el).innerHTML = `
      <div class="row between"><div><div class="small muted">${t('today')}</div><div style="font-size:30px;font-weight:800" class="num">${money(e?.net || 0)}</div></div>
        <span class="badge ${S.online ? '' : 'gray'}"><span class="dot ${S.online ? '' : 'gray'}"></span> ${S.online ? t('online') : t('offline')}</span></div>
      <div class="grid-3" style="grid-template-columns:repeat(3,1fr);gap:10px;margin:14px 0 4px">
        ${[[e?.trips ?? 0, t('trips')], ['★ ' + (e?.rating ?? '—'), t('rating')], [(e?.acceptanceRate ?? '—') + '%', t('acceptance')]].map(([v, l]) => `<div class="card flat center" style="padding:12px 6px"><b style="font-size:18px">${v}</b><div class="tiny muted">${l}</div></div>`).join('')}</div>
      ${S.online ? `<div class="card flat row" style="margin-top:10px;background:var(--green-50);border-color:var(--green-100)">${icons.zap.replace('<svg', '<svg style="width:22px;height:22px;color:var(--green-700)"')}<div class="small"><b>${en() ? 'High demand around Madina & Bambeto' : 'Forte demande à Madina et Bambeto'}</b><div class="muted">${en() ? 'Head there to get trips faster' : 'Rapprochez-vous pour recevoir plus de courses'}</div></div></div>`
        : `<p class="small muted center" style="margin-top:10px">${en() ? 'Go online to start receiving trips.' : 'Passez en ligne pour recevoir des courses.'}</p>`}`;
  };

  async function toggleOnline() {
    try {
      await api('POST', '/driver/status', { online: !S.online, lat: S.pos.lat, lng: S.pos.lng });
      S.online = !S.online;
      if (S.online) startTracking(); else stopTracking();
      toast(S.online ? (en() ? 'You are online' : 'Vous êtes en ligne') : (en() ? 'You are offline' : 'Vous êtes hors ligne'));
      render();
    } catch (err) { toast(err.message); }
  }
  function startTracking() {
    S.rt = S.rt || CG.realtime({ 'trip:offer': showOffer, 'trip:offer_closed': () => { document.querySelector('.backdrop')?.remove(); }, 'trip:cancelled': () => { toast(en() ? 'Trip cancelled by rider' : 'Course annulée par le client'); S.trip = null; render(); } });
    if (navigator.geolocation && !state.demo) {
      S.watch = navigator.geolocation.watchPosition((p) => {
        S.pos = { lat: p.coords.latitude, lng: p.coords.longitude, heading: Math.round(p.coords.heading || 0) };
        S.rt.emit('driver:location', S.pos);
      }, () => {}, { enableHighAccuracy: !state.lowData, maximumAge: state.lowData ? 15000 : 3000 });
    }
  }
  function stopTracking() { if (S.watch) navigator.geolocation.clearWatch(S.watch); S.watch = null; }

  function showOffer(o) {
    S.offer = o;
    const total = Math.max(1, Math.round((new Date(o.expiresAt) - Date.now()) / 1000));
    let left = total;
    const close = modal(`
      <div class="row between"><span class="badge">${t('new_request')}</span><div class="ring" id="ring" style="--p:100"><div id="sec">${left}</div></div></div>
      <div class="row" style="margin:10px 0"><div style="width:56px">${serviceArt[o.service]}</div><div class="grow"><h2>${label(o.service)}</h2><div class="small muted">${(o.distanceToPickupM / 1000).toFixed(1)} km ${en() ? 'away' : 'de vous'} · ${((o.tripDistanceM || 0) / 1000).toFixed(1)} km</div></div>
        <div style="text-align:right"><div style="font-size:24px;font-weight:800" class="num">${money(o.driverEarning)}</div><div class="tiny muted">${en() ? 'your earnings' : 'vos gains'} · ${payName(o.paymentMethod)}</div></div></div>
      <div class="card flat"><div class="row"><div class="route-dots"><span class="a"></span><span class="l"></span><span class="b"></span></div><div class="grow col" style="gap:14px">
        <div><b>${esc(o.pickup.address)}</b>${o.pickup.landmark ? `<div class="small muted">${esc(o.pickup.landmark)}</div>` : ''}</div><div><b>${esc(o.dropoff.address)}</b></div></div></div></div>
      ${o.customerName ? `<div class="row small muted" style="margin-top:10px">${avatar(o.customerName, 'sm')} ${esc(o.customerName)} · ★ ${o.customerRating}</div>` : ''}
      <div class="row" style="gap:10px;margin-top:16px"><button class="btn outline" id="decline">${t('decline')}</button><button class="btn grow" id="accept">${t('accept')}</button></div>`,
    { dismissable: false });
    const m = document.querySelector('.backdrop .modal');
    clearInterval(S.timer);
    S.timer = setInterval(() => {
      left--; const ring = $('#ring', m); if (!ring) return clearInterval(S.timer);
      ring.style.setProperty('--p', (left / total) * 100); $('#sec', m).textContent = Math.max(0, left);
      if (left <= 0) { clearInterval(S.timer); close(); api('POST', `/driver/offers/${o.tripId}/decline`).catch(() => {}); }
    }, 1000);
    $('#decline', m).addEventListener('click', async () => { clearInterval(S.timer); close(); await api('POST', `/driver/offers/${o.tripId}/decline`).catch(() => {}); });
    $('#accept', m).addEventListener('click', async () => {
      clearInterval(S.timer);
      try { const r = await api('POST', `/driver/offers/${o.tripId}/accept`); S.trip = r.trip; close(); go('/home'); render(); }
      catch (err) { close(); toast(err.message); }
    });
  }
  const payName = (m) => ({ cash: t('cash'), orange_money: 'Orange Money', mtn_momo: 'MTN MoMo', wallet: 'Wallet' }[m] || m);

  function drawTrip() {
    const tr = S.trip;
    S.map.update({ pickup: { lat: tr.pickup_lat, lng: tr.pickup_lng }, dropoff: { lat: tr.dropoff_lat, lng: tr.dropoff_lng }, driver: { ...S.pos, heading: 30 } });
    const sheet = $('#sheet');
    const step = tr.status;
    const isRide = ['ride_car', 'ride_comfort', 'moto_taxi', 'tricycle'].includes(tr.service);
    const cta = { accepted: ['arrived', t('im_here')], driver_arriving: ['arrived', t('im_here')], arrived: ['start', t('start_trip')], in_progress: ['complete', t('complete_trip')] }[step];
    sheet.innerHTML = `
      <div class="row between"><span class="badge ${step === 'in_progress' ? 'blue' : ''}">${{ accepted: en() ? 'Going to pickup' : 'Vers le client', driver_arriving: en() ? 'Going to pickup' : 'Vers le client', arrived: en() ? 'Waiting for rider' : 'Client en attente', in_progress: t('trip_in_progress') }[step]}</span><b class="num">${money(tr.estimated_fare)}</b></div>
      <div class="row" style="margin:12px 0">${avatar(tr.customer_name || 'Client')}<div class="grow"><b>${esc(tr.customer_name || '')}</b><div class="small muted">★ ${tr.customer_rating || '—'} · ${payName(tr.payment_method)}</div></div>
        <a class="icon-btn" href="tel:${esc(tr.customer_phone || '')}">${icons.phone}</a><button class="icon-btn">${icons.chat}</button></div>
      <div class="card flat"><div class="row"><span class="${step === 'in_progress' ? 'b' : 'a'}" style="width:10px;height:10px;${step === 'in_progress' ? 'background:var(--ink);border-radius:2px' : 'border-radius:50%;border:3px solid var(--green-500)'}"></span>
        <b class="grow">${esc(step === 'in_progress' ? tr.dropoff_address : tr.pickup_address)}</b><a class="btn sm ghost" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${step === 'in_progress' ? tr.dropoff_lat + ',' + tr.dropoff_lng : tr.pickup_lat + ',' + tr.pickup_lng}">${icons.nav.replace('<svg', '<svg style="width:16px;height:16px"')} ${t('navigate')}</a></div></div>
      ${step === 'arrived' && isRide ? `<div class="field" style="margin-top:12px"><label>${t('enter_pin')}</label><input class="input lg center" id="pin" inputmode="numeric" maxlength="4" placeholder="••••" style="letter-spacing:.4em"></div>` : ''}
      ${step === 'in_progress' && tr.service === 'package' ? `<div class="field" style="margin-top:12px"><label>${en() ? 'Recipient delivery code' : 'Code de livraison du destinataire'}</label><input class="input lg center" id="otp" inputmode="numeric" maxlength="4" placeholder="••••"></div>` : ''}
      <button class="btn block" id="next" style="margin-top:14px">${cta ? cta[1] : 'OK'}</button>
      ${step !== 'in_progress' ? `<button class="btn outline block" id="cancel" style="margin-top:8px">${step === 'arrived' ? (en() ? 'Rider no-show' : 'Client absent') : t('cancel')}</button>` : ''}`;
    $('#next', sheet).addEventListener('click', async () => {
      try {
        const body = {}; if ($('#pin', sheet)) body.pin = $('#pin', sheet).value; if ($('#otp', sheet)) body.deliveryOtp = $('#otp', sheet).value;
        const r = await api('POST', `/driver/trips/${tr.id}/${cta[0]}`, body);
        tr.status = r.trip.status;
        if (tr.status === 'completed') return completed(r);
        drawTrip();
      } catch (err) { toast(err.message); }
    });
    $('#cancel', sheet)?.addEventListener('click', async () => {
      await api('POST', `/driver/trips/${tr.id}/cancel`, { reason: step === 'arrived' ? 'customer_no_show' : 'driver_cancel' });
      S.trip = null; render();
    });
  }
  function completed(r) {
    const tr = S.trip; S.trip = null;
    const cash = tr.payment_method === 'cash';
    modal(`<div class="center col" style="align-items:center"><div style="width:72px;height:72px;border-radius:50%;background:var(--green-50);display:grid;place-items:center;color:var(--green-600)">${icons.check.replace('<svg', '<svg style="width:34px;height:34px"')}</div>
      <h2>${t('completed')}</h2><div style="font-size:34px;font-weight:800" class="num">${money(r.trip.final_fare || tr.estimated_fare)}</div>
      <p class="muted">${cash ? (en() ? 'Collect this amount in cash.' : 'Encaissez ce montant en espèces.') : (en() ? 'The rider is paying by ' : 'Le client paie par ') + payName(tr.payment_method) + '.'}</p>
      <button class="btn block" data-close>OK</button></div>`);
    render();
  }

  routes.earnings = async (period = 'week') => {
    const el = screen(`<div class="topbar"><h2 class="grow">${t('earnings')}</h2></div><div class="screen-pad">
      <div class="seg" style="margin-bottom:14px">${['today', 'week', 'month'].map((p) => `<button class="${p === period ? 'active' : ''}" data-go="/earnings/${p}">${t(p)}</button>`).join('')}</div>
      <div id="c"><div class="empty">…</div></div></div>`, 'earnings');
    const e = await api('GET', '/driver/earnings?period=' + period);
    const me = await api('GET', '/driver/me');
    $('#c', el).innerHTML = `
      <div class="wallet-card"><div class="small" style="color:#C8E8D5">${en() ? 'Net earnings' : 'Gains nets'}</div><div class="bal num">${money(e.net)}</div>
        <div class="row small" style="margin-top:8px;color:#C8E8D5;gap:14px"><span>${e.trips} ${t('trips')}</span><span>${e.online_hours.toFixed(1)} h</span><span>★ ${e.rating}</span></div></div>
      <div class="card" style="margin-top:14px"><b>${en() ? 'Last 7 days' : '7 derniers jours'}</b>${CG.barChart(e.daily.map((d) => ({ label: new Date(d.day).toLocaleDateString(en() ? 'en-GB' : 'fr-FR', { weekday: 'narrow' }), value: d.net })), { height: 160 })}</div>
      <div class="card" style="margin-top:14px">${[[en() ? 'Gross fares' : 'Courses brutes', e.gross], [en() ? 'Tips' : 'Pourboires', e.tips], ['Commission ConakryGo', -e.commission], [en() ? 'Cash collected' : 'Espèces encaissées', e.cash_collected]].map(([l, v]) => `<div class="row between" style="padding:6px 0"><span class="muted">${l}</span><b class="num">${v < 0 ? '−' + money(-v) : money(v)}</b></div>`).join('')}</div>
      <div class="card" style="margin-top:14px"><div class="row between"><div><div class="small muted">${en() ? 'Wallet balance' : 'Solde portefeuille'}</div><b class="num" style="font-size:20px;color:${me.wallet.balance < 0 ? 'var(--red)' : 'inherit'}">${money(me.wallet.balance)}</b></div>
        ${me.wallet.balance < 0 ? `<button class="btn sm" id="settle">${en() ? 'Pay commission' : 'Régler la commission'}</button>` : `<button class="btn sm ghost" id="withdraw">${t('withdraw')}</button>`}</div>
        ${me.wallet.balance < 0 ? `<p class="tiny muted" style="margin-top:8px">${en() ? 'Commission owed on cash trips. Settle by Orange Money / MTN MoMo to stay online.' : 'Commission due sur les courses en espèces. Réglez par Orange Money / MTN MoMo pour rester en ligne.'}</p>` : ''}</div>
      <h3 style="margin:18px 2px 8px">${en() ? 'Recent trips' : 'Courses récentes'}</h3><div class="card" style="padding:4px 14px"><div class="list" id="trips"><div class="empty">…</div></div></div><div style="height:16px"></div>`;
    api('GET', '/driver/trips?limit=20').then((r) => {
      $('#trips', el).innerHTML = r.trips.map((x) => `<div class="list-item" data-go="/trip/${x.id}" style="cursor:pointer"><div style="width:40px">${serviceArt[x.service] || ''}</div>
        <div class="grow" style="min-width:0"><b class="small">${esc(x.dropoff_address || '')}</b><div class="tiny muted">${CG.date(x.requested_at)} · ${esc(x.code)}</div></div>
        <div style="text-align:right">${x.final_fare || x.estimated_fare ? `<b class="small num">${money(x.final_fare || x.estimated_fare)}</b>` : ''}
          ${x.open_complaints ? `<div><span class="badge amber">${icons.flag.replace('<svg', '<svg style="width:12px;height:12px"')} ${x.open_complaints}</span></div>` : x.complaints ? `<div><span class="badge gray">${x.complaints}</span></div>` : ''}</div></div>`).join('')
        || `<div class="empty">${en() ? 'No trips yet' : 'Aucune course'}</div>`;
    }).catch(() => {});
    $('#settle', el)?.addEventListener('click', async () => { await api('POST', '/driver/wallet/top-up', { amount: Math.abs(me.wallet.balance), method: 'orange_money', msisdn: CG.session()?.user?.phone || '622200001' }); toast(t('approve_phone')); });
    $('#withdraw', el)?.addEventListener('click', async () => { await api('POST', '/driver/payouts', { amount: me.wallet.balance, method: 'orange_money', msisdn: CG.session()?.user?.phone }); toast('✓'); });
  };

  // One past trip with the customer complaints about it (the driver can give their side)
  routes.trip = async (id) => {
    const el = screen(`<div class="topbar"><button class="icon-btn" data-go="/earnings">${icons.back}</button><h2 class="grow">${en() ? 'Trip details' : 'Détail de la course'}</h2></div><div class="screen-pad" id="c"><div class="empty">…</div></div>`);
    const load = async () => {
      const r = await api('GET', '/trips/' + id);
      const x = r.trip;
      $('#c', el).innerHTML = `<div class="card"><div class="row between"><b>${esc(label(x.service))}</b><span class="tiny muted">${esc(x.code)}</span></div>
          <div class="row" style="margin-top:10px;align-items:stretch"><div class="route-dots"><span class="a"></span><span class="l"></span><span class="b"></span></div>
            <div class="grow col" style="gap:10px"><div class="small">${esc(x.pickup_address)}</div><div class="small">${esc(x.dropoff_address)}</div></div></div>
          <div class="row between" style="margin-top:12px"><span class="small muted">${CG.date(x.requested_at)} ${CG.time(x.requested_at)} · ${esc(x.customer_name || '')}</span><b class="num">${money(x.final_fare || x.estimated_fare)}</b></div></div>
        ${CG.complaintsBlock(r.complaints) || `<div class="card" style="margin-top:14px"><span class="small muted">${en() ? 'No complaint about this trip.' : 'Aucune réclamation sur cette course.'}</span></div>`}<div style="height:16px"></div>`;
      CG.bindComplaints($('#c', el), load);
    };
    load().catch((err) => toast(err.message));
  };

  routes.documents = async () => {
    const el = screen(`<div class="topbar"><h2 class="grow">${t('verification')}</h2></div><div class="screen-pad" id="c"><div class="empty">…</div></div>`, 'documents');
    const me = await api('GET', '/driver/me');
    const approved = me.documents.filter((d) => d.status === 'approved').length;
    $('#c', el).innerHTML = `
      <div class="card row"><div class="ring" style="--p:${(approved / me.documents.length) * 100}"><div style="font-size:15px">${approved}/${me.documents.length}</div></div>
        <div class="grow"><b>${me.driver.status === 'approved' ? (en() ? 'Account verified' : 'Compte vérifié') : (en() ? 'Verification in progress' : 'Vérification en cours')}</b><div class="small muted">${en() ? 'Documents are reviewed within 24h' : 'Documents vérifiés sous 24 h'}</div></div></div>
      <div class="card" style="margin-top:14px;padding:4px 16px"><div class="list">${me.documents.map((d) => `<div class="list-item">${icons.doc.replace('<svg', '<svg style="width:22px;height:22px;color:var(--green-600)"')}
        <div class="grow"><b>${docLabel(d.doc_type)}</b><div class="small muted">${d.expires_on ? (en() ? 'Expires ' : 'Expire le ') + CG.date(d.expires_on) : ''}${d.rejection_reason ? ' · ' + esc(d.rejection_reason) : ''}</div></div>
        <span class="badge ${{ approved: '', pending: 'amber', rejected: 'red', expired: 'red' }[d.status]}">${{ approved: '✓', pending: en() ? 'Pending' : 'En attente', rejected: en() ? 'Rejected' : 'Refusé', expired: en() ? 'Expired' : 'Expiré' }[d.status]}</span></div>`).join('')}</div></div>
      <h3 style="margin:18px 0 8px">${en() ? 'Vehicle' : 'Véhicule'}</h3>
      ${me.vehicles.map((v) => `<div class="card row"><div style="width:54px">${serviceArt[v.kind === 'moto' ? 'moto_taxi' : 'ride_car']}</div><div class="grow"><b>${esc(v.make)} ${esc(v.model)}</b><div class="small muted">${esc(v.color)}</div></div><span class="plate">${esc(v.plate_number)}</span></div>`).join('')}
      <button class="btn ghost block" style="margin:14px 0">${icons.plus.replace('<svg', '<svg style="width:16px;height:16px"')} ${en() ? 'Upload a document' : 'Ajouter un document'}</button>`;
  };

  routes.profile = () => {
    const u = CG.session()?.user || {};
    const el = screen(`<div class="topbar"><h2 class="grow">${t('profile')}</h2></div><div class="screen-pad col">
      <div class="card row">${avatar(u.fullName, 'lg')}<div class="grow"><h3>${esc(u.fullName)}</h3><div class="small muted">${esc(u.phone || '')}</div></div></div>
      <div class="card" style="padding:4px 16px"><div class="list">
        <div class="list-item"><b class="grow">${t('language')}</b><div class="seg" id="lang"><button data-l="fr" class="${state.lang === 'fr' ? 'active' : ''}">FR</button><button data-l="en" class="${state.lang === 'en' ? 'active' : ''}">EN</button></div></div>
        <div class="list-item"><div class="grow"><b>${t('low_data')}</b><div class="small muted">${en() ? 'Location every 15 s, simplified map' : 'Position toutes les 15 s, carte simplifiée'}</div></div><label class="toggle"><input type="checkbox" id="low" ${state.lowData ? 'checked' : ''}><span></span></label></div>
      </div></div>
      <a class="card row" href="tel:+224620000000" style="color:inherit">${icons.headset.replace('<svg', '<svg style="width:24px;height:24px;color:var(--green-700)"')}<b class="grow">${en() ? 'Driver support' : 'Support chauffeurs'}</b><span class="muted">620 00 00 00</span></a>
      <button class="btn outline block" id="logout">${t('logout')}</button></div>`, 'profile');
    $$('#lang button', el).forEach((b) => b.addEventListener('click', () => { CG.setLang(b.dataset.l); render(); }));
    $('#low', el).addEventListener('change', (e) => { CG.setLowData(e.target.checked); render(); });
    $('#logout', el).addEventListener('click', () => { CG.setSession(null); go('/login'); });
  };

  document.addEventListener('DOMContentLoaded', () => {
    if (state.demo && !CG.session()) CG.setSession({ user: { id: 'demo-driver', fullName: 'Mamadou Diallo', phone: '+224622200001' }, accessToken: 'demo' });
    render();
  });
})();
