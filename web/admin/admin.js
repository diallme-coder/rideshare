/* ConakryGo Admin Dashboard: ops overview, live map, verification, disputes, call center, finance, growth. */
(function () {
  'use strict';
  const { money, esc, icons, api, toast, modal, $, $$, compact, avatar, mountMap } = CG;
  const { table, kpi, badge, payChip, SERVICE, CHANNEL, PAY, en } = CGConsole;
  const L = (fr, e) => (en() ? e : fr);
  const COLORS = { moto_taxi: '#23A35E', ride_car: '#12362A', ride_comfort: '#2F80ED', tricycle: '#F2A93B', package: '#B8761A', food: '#CE1126', shopping: '#9B51E0', app: '#23A35E', web: '#2F80ED', sms: '#F2A93B', call_center: '#9B51E0', ussd: '#B8761A' };

  // ---------------------------------------------------------------- overview
  async function overview(el) {
    const o = await api('GET', '/admin/overview');
    const live = o.live, td = o.today;
    const svcTotal = o.byService.reduce((s, x) => s + x.trips, 0) || 1;
    el.innerHTML = `
      <div class="kpis">
        ${kpi(L('Volume d\'affaires (aujourd\'hui)', 'GMV (today)'), money(td.gmv), `<div class="delta" style="color:#B9F0CF">${L('Revenu', 'Revenue')} ${money(td.revenue)}</div>`, 'hero')}
        ${kpi(L('Courses aujourd\'hui', 'Trips today'), new Intl.NumberFormat(en() ? 'en-GB' : 'fr-FR').format(td.trips), `<div class="delta">${td.completed} ${L('terminées', 'completed')}</div>`)}
        ${kpi(L('En cours', 'Active now'), live.active_trips, `<div class="delta">${live.searching} ${L('en recherche', 'searching')}</div>`)}
        ${kpi(L('Chauffeurs en ligne', 'Drivers online'), live.online_drivers, `<div class="delta">${L('Acceptation moy.', 'Avg accept')} ${td.avg_accept_s}s</div>`)}
        ${kpi(L('Sans chauffeur', 'Unfulfilled'), (td.unfulfilled_pct ?? 0) + '%', `<div class="delta ${td.unfulfilled_pct > 5 ? 'down' : ''}">${L('cible < 5 %', 'target < 5%')}</div>`)}
      </div>
      <div class="grid-2" style="margin-top:16px">
        <div class="card" style="padding:0;overflow:hidden;position:relative;height:420px"><div class="map-wrap" style="position:absolute;inset:0"><div class="map-canvas" id="map"></div></div>
          <div style="position:absolute;left:14px;top:14px" class="card small row"><span class="dot"></span>${L('Libre', 'Free')} <span class="dot amber"></span>${L('En course', 'On trip')}</div>
          <a href="#/live" class="btn sm dark" style="position:absolute;right:14px;top:14px">${L('Carte en direct', 'Live map')} →</a></div>
        <div class="col">
          <div class="card"><b>${L('À traiter', 'Action needed')}</b><div class="list" style="margin-top:6px">
            ${[[live.open_sos, L('Alertes SOS', 'SOS alerts'), 'sos', 'red'], [live.sla_breached, L('Litiges hors délai (SLA)', 'Disputes past SLA'), 'disputes', 'red'], [live.open_disputes, L('Litiges ouverts', 'Open disputes'), 'disputes', 'amber'],
              [live.drivers_to_review, L('Chauffeurs à vérifier', 'Drivers to verify'), 'drivers', 'amber'], [live.merchants_to_review, L('Marchands à valider', 'Merchants to approve'), 'merchants', 'amber'], [live.payouts_to_review, L('Retraits à approuver', 'Payouts to approve'), 'payouts', 'gray']]
              .map(([n, l, h, c]) => `<a class="list-item" href="#/${h}" style="color:inherit"><span class="badge ${n ? c : 'gray'}" style="min-width:34px;justify-content:center">${n}</span><span class="grow">${l}</span><span class="muted">›</span></a>`).join('')}</div></div>
          <div class="card"><b>${L('Par service (24 h)', 'By service (24h)')}</b>
            ${o.byService.map((s) => `<div style="margin-top:10px"><div class="row between small"><span>${SERVICE[s.service]}</span><b>${s.trips}</b></div><div style="height:8px;background:#EEF2EF;border-radius:9px;margin-top:4px"><div style="height:100%;width:${(s.trips / svcTotal) * 100}%;background:${COLORS[s.service]};border-radius:9px"></div></div></div>`).join('')}</div>
        </div>
      </div>
      <div class="grid-3" style="margin-top:16px">
        <div class="card row">${CG.donut(o.byChannel.map((c) => ({ value: c.trips, color: COLORS[c.channel] })), { size: 120 })}
          <div class="col" style="gap:6px"><b>${L('Canaux de réservation', 'Booking channels')}</b>${o.byChannel.map((c) => `<div class="small"><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${COLORS[c.channel]};margin-right:6px"></i>${CHANNEL[c.channel]} <b>${c.trips}</b></div>`).join('')}</div></div>
        <div class="card"><b>${L('Inclusion', 'Inclusion')}</b><p class="small muted" style="margin-top:6px">${L('Réservations sans smartphone (SMS + centre d\'appels) sur 24 h', 'Bookings without a smartphone (SMS + call center), last 24h')}</p>
          <div style="font-size:30px;font-weight:800;margin-top:8px">${Math.round(((o.byChannel.find((c) => c.channel === 'sms')?.trips || 0) + (o.byChannel.find((c) => c.channel === 'call_center')?.trips || 0)) / Math.max(1, o.byChannel.reduce((s, c) => s + c.trips, 0)) * 100)}%</div></div>
        <div class="card"><b>${L('Paiements', 'Payments')}</b><p class="small muted" style="margin-top:6px">Orange Money · MTN MoMo · ${L('Espèces', 'Cash')} · ${L('Portefeuille', 'Wallet')}</p>
          <a class="btn sm ghost" href="#/analytics" style="margin-top:12px">${L('Voir l\'analyse', 'See analytics')} →</a></div>
      </div>`;
    const lv = await api('GET', '/admin/live');
    mountMap($('#map', el), { center: { lat: 9.57, lng: -13.65 }, drivers: lv.drivers.map((d) => ({ lat: d.lat, lng: d.lng, busy: d.busy, heading: d.heading })), mapFraction: .5, zoom: 12 });
  }

  async function live(el) {
    const lv = await api('GET', '/admin/live');
    el.innerHTML = `<div class="grid-2"><div class="card" style="padding:0;overflow:hidden;position:relative;height:calc(100vh - 140px);min-height:520px"><div class="map-wrap" style="position:absolute;inset:0"><div class="map-canvas" id="map"></div></div></div>
      <div class="card" style="max-height:calc(100vh - 140px);overflow:auto"><b>${lv.activeTrips.length} ${L('courses actives', 'active trips')}</b><div class="list" style="margin-top:6px">
      ${lv.activeTrips.map((t) => `<div class="list-item"><span class="badge" style="background:${COLORS[t.service]};color:#fff">${SERVICE[t.service]}</span><div class="grow small"><b>${esc(t.code)}</b> · ${esc(t.pickup_address)} → ${esc(t.dropoff_address)}<div class="muted">${esc(t.driver_name || '—')} · ${CHANNEL[t.channel]}</div></div>${badge(t.status)}</div>`).join('')}</div></div></div>`;
    mountMap($('#map', el), { center: { lat: 9.57, lng: -13.65 }, zoom: 12, mapFraction: .6, drivers: lv.drivers.map((d) => ({ lat: d.lat, lng: d.lng, busy: d.busy, heading: d.heading })) });
  }

  // ---------------------------------------------------------------- drivers & verification
  async function drivers(el, filter = 'under_review') {
    const r = await api('GET', '/admin/drivers' + (filter === 'all' ? '' : '?status=' + filter));
    const tb = table(r.drivers, [
      { label: L('Chauffeur', 'Driver'), render: (d) => `<div class="row">${avatar(d.full_name, 'sm')}<div><b>${esc(d.full_name)}</b><div class="tiny muted">${esc(d.phone)}</div></div></div>` },
      { label: L('Véhicule', 'Vehicle'), render: (d) => (d.vehicles || []).map((v) => `${esc(v.model)} <span class="plate">${esc(v.plate)}</span>`).join('<br>') },
      { label: 'Services', render: (d) => d.services.map((s) => SERVICE[s]).join(', ') },
      { label: L('Note', 'Rating'), render: (d) => `★ ${d.rating_avg}` }, { label: L('Courses', 'Trips'), key: 'total_trips' },
      { label: L('Docs en attente', 'Pending docs'), render: (d) => d.pending_docs ? `<span class="badge amber">${d.pending_docs}</span>` : '—' },
      { label: L('Statut', 'Status'), render: (d) => `${badge(d.status)} ${d.is_online ? '<span class="dot" title="online"></span>' : ''}` },
    ], { onRow: (d) => driverDrawer(d.user_id, () => drivers(el, filter)) });
    el.innerHTML = `<div class="row" style="gap:8px;margin-bottom:14px">${[['under_review', L('À vérifier', 'To review')], ['approved', L('Approuvés', 'Approved')], ['suspended', L('Suspendus', 'Suspended')], ['pending_documents', L('Docs manquants', 'Missing docs')], ['all', L('Tous', 'All')]]
      .map(([k, l]) => `<a class="chip ${k === filter ? 'active' : ''}" href="#/drivers/${k}">${l}</a>`).join('')}</div>${tb.html}`;
    tb.bind(el);
  }

  const DOCS = { driver_license: L('Permis de conduire', 'Driver licence'), national_id: L('Carte d\'identité', 'National ID'), profile_photo: L('Photo (selfie)', 'Selfie'), vehicle_registration: L('Carte grise', 'Registration'), insurance: L('Assurance', 'Insurance'), criminal_record: L('Casier judiciaire', 'Criminal record'), vehicle_photo: L('Photo véhicule', 'Vehicle photo') };
  async function driverDrawer(id, refresh) {
    const r = await api('GET', '/admin/drivers/' + id);
    const d = r.driver;
    modal(`<div class="row">${avatar(d.full_name, 'lg')}<div class="grow"><h2>${esc(d.full_name)}</h2><div class="small muted">${esc(d.phone)} · ★ ${d.rating_avg} · ${d.total_trips} ${L('courses', 'trips')}</div></div>${badge(d.status)}</div>
      <div class="row" style="gap:8px;margin:12px 0">${r.vehicles.map((v) => `<span class="badge gray">${esc(v.make)} ${esc(v.model)} · ${esc(v.color)}</span><span class="plate">${esc(v.plate_number)}</span>`).join('')}
        <span class="badge ${r.wallet.balance < 0 ? 'red' : ''}">${L('Solde', 'Balance')} ${money(r.wallet.balance)}</span></div>
      <h3 style="margin-top:8px">${L('Documents', 'Documents')}</h3>
      <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-top:10px">${r.documents.map((doc) => `<div class="card flat" style="padding:10px">
        <div class="doc-thumb">${icons.doc.replace('<svg', '<svg style="width:28px;height:28px"')}</div>
        <div class="row between" style="margin-top:8px"><b class="small">${DOCS[doc.doc_type] || doc.doc_type}</b>${badge(doc.status)}</div>
        <div class="tiny muted">${doc.expires_on ? L('Expire ', 'Expires ') + CG.date(doc.expires_on) : ''}</div>
        ${doc.status === 'pending' ? `<div class="row" style="gap:6px;margin-top:8px"><button class="btn xs grow" data-doc="${doc.id}" data-st="approved">${L('Valider', 'Approve')}</button><button class="btn xs outline grow" data-doc="${doc.id}" data-st="rejected">${L('Refuser', 'Reject')}</button></div>` : ''}</div>`).join('')}</div>
      <h3 style="margin-top:16px">${L('Avis récents', 'Recent reviews')}</h3>${r.ratings.map((x) => `<div class="small" style="margin-top:6px">${'★'.repeat(x.stars)} ${esc(x.comment || '')} <span class="muted">${(x.tags || []).join(', ')}</span></div>`).join('')}
      <div class="row" style="gap:8px;margin-top:18px">
        ${r.application && ['in_review', 'info_requested'].includes(r.application.status) ? `<button class="btn grow" id="file">${L('Ouvrir le dossier d\'approbation', 'Open approval file')} · ${esc(r.application.reference)}</button>`
          : d.status !== 'approved' && d.status !== 'suspended' ? `<button class="btn grow" id="approve">${L('Approuver le chauffeur', 'Approve driver')}</button>` : ''}
        ${d.status === 'approved' ? `<button class="btn danger grow" id="suspend">${L('Suspendre', 'Suspend')}</button>` : ''}
        ${d.status === 'suspended' ? `<button class="btn grow" id="reinstate">${L('Réactiver', 'Reinstate')}</button>` : ''}
        <button class="btn outline" data-close>${L('Fermer', 'Close')}</button></div>`, {
      onMount: (m, close) => {
        $$('[data-doc]', m).forEach((b) => b.addEventListener('click', async () => {
          const reason = b.dataset.st === 'rejected' ? prompt(L('Motif du refus (envoyé au chauffeur) :', 'Rejection reason (sent to driver):'), L('Photo illisible', 'Unreadable photo')) : undefined;
          if (b.dataset.st === 'rejected' && !reason) return;
          await api('POST', `/admin/drivers/${id}/documents/${b.dataset.doc}/review`, { status: b.dataset.st, reason });
          toast('✓'); close(); driverDrawer(id, refresh);
        }));
        $('#file', m)?.addEventListener('click', () => { close(); approvalDrawer(r.application.id, refresh); });
        $('#approve', m)?.addEventListener('click', async () => { try { await api('POST', `/admin/drivers/${id}/approve`); toast(L('Chauffeur approuvé', 'Driver approved')); close(); refresh(); } catch (err) { toast(err.message); } });
        $('#suspend', m)?.addEventListener('click', () => deactivateModal({
          title: L('Suspendre le chauffeur', 'Suspend driver'), noBan: true,
          send: (reason) => api('POST', `/admin/drivers/${id}/suspend`, { reason }), done: () => { close(); refresh(); },
        }));
        $('#reinstate', m)?.addEventListener('click', async () => { await api('POST', `/admin/drivers/${id}/reinstate`); close(); refresh(); });
      },
    });
  }

  async function merchants(el) {
    const r = await api('GET', '/admin/merchants');
    const tb = table(r.merchants, [
      { label: L('Commerce', 'Merchant'), render: (m) => `<b>${esc(m.name)}</b><div class="tiny muted">${esc(m.landmark || m.address || '')}</div>` },
      { label: L('Catégorie', 'Category'), key: 'category' }, { label: L('Propriétaire', 'Owner'), render: (m) => `${esc(m.owner_name)}<div class="tiny muted">${esc(m.owner_phone)}</div>` },
      { label: L('Commandes 30 j', 'Orders 30d'), key: 'orders_30d' }, { label: 'Commission', render: (m) => `${m.commission_pct}%` }, { label: '★', render: (m) => m.rating_avg },
      { label: L('Statut', 'Status'), render: (m) => badge(m.status) },
      { label: '', render: (m) => m.application_id ? `<button class="btn xs" data-file="${m.application_id}">${L('Dossier', 'File')}</button>`
        : m.status === 'active' ? `<button class="btn xs outline" data-sus="${m.id}">${L('Désactiver', 'Deactivate')}</button>`
        : ['suspended', 'banned'].includes(m.status) ? `<button class="btn xs" data-re="${m.id}">${L('Réactiver', 'Reactivate')}</button>` : '' },
    ]);
    el.innerHTML = tb.html;
    $$('[data-file]', el).forEach((b) => b.addEventListener('click', () => approvalDrawer(b.dataset.file, () => merchants(el))));
    $$('[data-sus]', el).forEach((b) => b.addEventListener('click', () => deactivateModal({
      title: L('Désactiver la boutique', 'Deactivate store'),
      send: (reason, status) => api('PATCH', `/admin/merchants/${b.dataset.sus}`, { status, reason }), done: () => merchants(el),
    })));
    $$('[data-re]', el).forEach((b) => b.addEventListener('click', async () => { try { await api('PATCH', `/admin/merchants/${b.dataset.re}`, { status: 'active' }); toast(L('Réactivée — message envoyé', 'Reactivated — message sent')); merchants(el); } catch (err) { toast(err.message); } }));
  }

  // ---------------------------------------------------------------- trips
  async function trips(el) {
    const r = await api('GET', '/admin/trips');
    const tb = table(r.trips, [
      { label: 'Ref', render: (t) => `<b>${esc(t.code)}</b>` }, { label: 'Service', render: (t) => `<span class="badge" style="background:${COLORS[t.service]};color:#fff">${SERVICE[t.service]}</span>` },
      { label: L('Trajet', 'Route'), render: (t) => `<div class="small">${esc(t.pickup_address)} → ${esc(t.dropoff_address)}</div>` },
      { label: L('Client / chauffeur', 'Rider / driver'), render: (t) => `<div class="small">${esc(t.customer_name)}<div class="muted">${esc(t.driver_name || '—')}</div></div>` },
      { label: L('Canal', 'Channel'), render: (t) => CHANNEL[t.channel] }, { label: L('Paiement', 'Payment'), render: (t) => payChip(t.payment_method) },
      { label: L('Montant', 'Fare'), align: 'right', render: (t) => `<b class="num">${money(t.final_fare || t.estimated_fare)}</b>` },
      { label: L('Statut', 'Status'), render: (t) => badge(t.status) }, { label: L('Heure', 'Time'), render: (t) => `<span class="small muted">${CG.date(t.requested_at)} ${CG.time(t.requested_at)}</span>` },
    ]);
    el.innerHTML = `<div class="row" style="gap:8px;margin-bottom:14px"><input class="input" placeholder="${L('Rechercher ref, téléphone…', 'Search ref, phone…')}" style="max-width:320px"></div>${tb.html}`;
  }

  // ---------------------------------------------------------------- disputes
  async function disputes(el, id) {
    const r = await api('GET', '/admin/disputes');
    el.innerHTML = `<div class="grid-2" style="grid-template-columns:1fr 1.2fr"><div class="tbl-wrap" style="max-height:calc(100vh - 140px);overflow:auto"><div class="list" style="padding:4px 14px">
      ${r.disputes.map((d) => `<a class="list-item" href="#/disputes/${d.id}" style="color:inherit;${d.id === id ? 'background:var(--green-50);margin:0 -14px;padding:12px 14px' : ''}">
        <div class="grow"><div class="row" style="gap:6px">${badge(d.priority)}<b class="small">${esc(d.code)}</b>${d.sla_breached ? '<span class="badge red">SLA</span>' : ''}</div>
        <div class="small" style="margin-top:4px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(d.description)}</div>
        <div class="tiny muted" style="margin-top:4px">${esc(d.opened_by_name)} · ${esc(d.category)} · ${CG.date(d.created_at)}</div></div>${badge(d.status)}</a>`).join('')}</div></div>
      <div id="detail" class="card">${id ? '…' : `<div class="empty">${L('Sélectionnez un litige', 'Select a dispute')}</div>`}</div></div>`;
    if (!id) return;
    const x = await api('GET', '/admin/disputes/' + id);
    const d = x.dispute;
    $('#detail', el).innerHTML = `<div class="row between"><h2>${esc(d.code)}</h2><div class="row" style="gap:6px">${badge(d.priority)}${badge(d.status)}</div></div>
      <p style="margin:10px 0">${esc(d.description)}</p>
      ${x.trip ? `<div class="card flat small"><b>${esc(x.trip.code)}</b> · ${SERVICE[x.trip.service]} · ${esc(x.trip.pickup_address)} → ${esc(x.trip.dropoff_address)} · <b>${money(x.trip.final_fare || x.trip.estimated_fare)}</b></div>` : ''}
      ${x.payments.map((p) => `<div class="row small" style="margin-top:8px">${payChip(p.method)} <b class="num">${money(p.amount)}</b> ${badge(p.status)}</div>`).join('')}
      <h3 style="margin-top:16px">${L('Échanges', 'Conversation')}</h3>
      <div class="col" style="gap:8px;margin-top:8px">${x.messages.map((m) => `<div style="padding:10px 12px;border-radius:12px;background:${m.is_internal ? '#FEF7E6' : '#F1F4F2'}"><div class="tiny muted">${esc(m.author)} · ${m.is_internal ? L('note interne', 'internal note') : esc(m.author_role) + (m.audience && m.audience !== 'all' ? ' · ' + (m.audience === 'opener' ? L('vu par le client', 'seen by customer') : L('vu par le chauffeur / marchand', 'seen by driver / merchant')) : '')} · ${CG.time(m.created_at)}</div>${esc(m.body)}</div>`).join('') || `<div class="muted small">—</div>`}</div>
      <textarea class="input" id="msg" rows="3" style="margin-top:10px" placeholder="${L('Votre réponse…', 'Your reply…')}"></textarea>
      <div class="row wrap" style="gap:8px;margin-top:8px"><span class="small muted">${L('Visible par', 'Visible to')} :</span>
        <div class="seg" id="aud"><button class="active" data-a="opener">${L('Client', 'Customer')}</button><button data-a="involved">${L('Chauffeur / marchand', 'Driver / merchant')}</button><button data-a="all">${L('Les deux', 'Both')}</button></div>
        <label class="row small"><input type="checkbox" id="internal"> ${L('Note interne', 'Internal note')}</label><span class="grow"></span>
        ${d.assigned_name ? '' : `<button class="btn sm outline" id="assign">${L('Me l\'assigner', 'Assign to me')}</button>`}<button class="btn sm" id="send">${L('Envoyer', 'Send')}</button></div>
      ${['resolved', 'rejected'].includes(d.status) ? `<div class="card flat" style="margin-top:14px"><b>${L('Résolution', 'Resolution')}</b><p class="small">${esc(d.resolution || '')}</p></div>` : `
      <div class="card flat" style="margin-top:14px"><b>${L('Clôturer', 'Close')}</b>
        <div class="row" style="gap:8px;margin-top:8px"><input class="input" id="refund" inputmode="numeric" placeholder="${L('Remboursement (GNF) — vers le portefeuille', 'Refund (GNF) — to wallet')}"><label class="row small" style="white-space:nowrap"><input type="checkbox" id="susp"> ${L('Suspendre le chauffeur', 'Suspend driver')}</label></div>
        <input class="input" id="res" style="margin-top:8px" placeholder="${L('Décision communiquée au client', 'Decision sent to the user')}">
        <div class="row" style="gap:8px;margin-top:8px"><button class="btn sm grow" id="resolve">${L('Résoudre', 'Resolve')}</button><button class="btn sm outline" id="reject">${L('Rejeter', 'Reject')}</button></div></div>`}`;
    const det = $('#detail', el);
    $('#assign', det)?.addEventListener('click', async () => { await api('POST', `/admin/disputes/${id}/assign`, {}); disputes(el, id); });
    let audience = 'opener';
    $$('#aud button', det).forEach((b) => b.addEventListener('click', () => { audience = b.dataset.a; $$('#aud button', det).forEach((x) => x.classList.toggle('active', x === b)); }));
    $('#send', det).addEventListener('click', async () => { await api('POST', `/admin/disputes/${id}/messages`, { body: $('#msg', det).value, internal: $('#internal', det).checked, audience }); disputes(el, id); });
    const close = async (outcome) => { try { await api('POST', `/admin/disputes/${id}/resolve`, { outcome, resolution: $('#res', det).value || (outcome === 'resolved' ? 'Résolu' : 'Rejeté'), refundAmount: +($('#refund', det).value || 0), suspendDriver: $('#susp', det).checked }); toast('✓'); disputes(el, id); } catch (err) { toast(err.message); } };
    $('#resolve', det)?.addEventListener('click', () => close('resolved'));
    $('#reject', det)?.addEventListener('click', () => close('rejected'));
  }

  async function sos(el) {
    const r = await api('GET', '/admin/sos');
    el.innerHTML = r.alerts.map((a) => `<div class="card row" style="border-left:5px solid ${a.status === 'open' ? 'var(--red)' : 'var(--line)'};margin-bottom:10px">
      <div style="width:46px;height:46px;border-radius:50%;background:#FDECEE;color:var(--red);display:grid;place-items:center">${icons.alert}</div>
      <div class="grow"><b>${esc(a.full_name)}</b> · ${esc(a.phone)}<div class="small muted">${esc(a.trip_code || '')} · ${a.lat ? a.lat.toFixed(4) + ', ' + a.lng.toFixed(4) : ''} · ${CG.time(a.created_at)}</div></div>
      ${badge(a.status === 'open' ? 'urgent' : 'resolved')}<a class="btn sm outline" href="tel:${esc(a.phone)}">${icons.phone.replace('<svg', '<svg style="width:16px;height:16px"')}</a>
      ${a.status === 'open' ? `<button class="btn sm" data-ack="${a.id}">${L('Prendre en charge', 'Acknowledge')}</button>` : ''}</div>`).join('') || `<div class="card empty">✓</div>`;
    $$('[data-ack]', el).forEach((b) => b.addEventListener('click', async () => { await api('POST', `/admin/sos/${b.dataset.ack}/ack`, {}); toast('✓'); }));
  }

  // ---------------------------------------------------------------- call center booking
  async function callcenter(el) {
    el.innerHTML = `<div class="grid-2"><div class="card col">
        <h3>${L('Nouvelle réservation téléphonique', 'New phone booking')}</h3>
        <div class="row" style="gap:10px"><div class="field grow"><label>${L('Téléphone de l\'appelant', 'Caller phone')}</label><input class="input" id="phone" placeholder="622 12 34 56"></div>
          <button class="btn sm outline" id="lookup" style="align-self:flex-end">${icons.search.replace('<svg', '<svg style="width:16px;height:16px"')} ${L('Rechercher', 'Look up')}</button></div>
        <div id="caller"></div>
        <div class="row" style="gap:10px"><div class="field grow"><label>${L('Nom', 'Name')}</label><input class="input" id="name"></div>
          <div class="field"><label>${L('Langue', 'Language')}</label><select class="input" id="lang"><option value="fr">Français</option><option value="en">English</option></select></div></div>
        <div class="field"><label>Service</label><div class="seg" id="svc">${['moto_taxi', 'ride_car', 'ride_comfort', 'package'].map((s, i) => `<button data-s="${s}" class="${i ? '' : 'active'}">${SERVICE[s]}</button>`).join('')}</div></div>
        <div class="field"><label>${L('Départ (quartier / repère)', 'Pickup (area / landmark)')}</label><input class="input" id="from" list="lm" placeholder="Marché Madina"></div>
        <div class="field"><label>${L('Destination', 'Destination')}</label><input class="input" id="to" list="lm" placeholder="Kipé"></div><datalist id="lm"></datalist>
        <div class="row" style="gap:10px"><div class="field grow"><label>${L('Quand', 'When')}</label><select class="input" id="when"><option value="">${L('Maintenant', 'Now')}</option></select></div>
          <div class="field grow"><label>${L('Paiement', 'Payment')}</label><select class="input" id="pay"><option value="cash">${PAY.cash}</option><option value="orange_money">Orange Money</option><option value="mtn_momo">MTN MoMo</option></select></div></div>
        <div class="field"><label>${L('Note pour le chauffeur', 'Note for driver')}</label><input class="input" id="notes" placeholder="${L('Devant la pharmacie, portail bleu', 'In front of the pharmacy, blue gate')}"></div>
        <div class="row" style="gap:10px"><button class="btn outline" id="quote">${L('Estimer', 'Quote')}</button><button class="btn grow" id="book">${L('Réserver et envoyer le SMS', 'Book & send SMS')}</button></div>
        <div id="out"></div></div>
      <div class="card"><h3>${L('Script d\'appel', 'Call script')}</h3><ol class="small" style="line-height:1.8;padding-left:18px">
        <li>${L('« ConakryGo bonjour, je m\'appelle … Où êtes-vous ? »', '"ConakryGo hello, my name is … Where are you?"')}</li>
        <li>${L('Confirmer un repère connu (mosquée, marché, pharmacie, rond-point).', 'Confirm a known landmark (mosque, market, pharmacy, roundabout).')}</li>
        <li>${L('Annoncer le prix estimé et le mode de paiement.', 'Announce the estimated fare and payment method.')}</li>
        <li>${L('Le client reçoit par SMS la référence et le code de sécurité à 4 chiffres.', 'The caller receives the reference and the 4-digit safety PIN by SMS.')}</li>
        <li>${L('Réservation possible de demain jusqu\'à 7 jours à l\'avance.', 'Reservations possible from tomorrow up to 7 days ahead.')}</li></ol>
        <div class="card flat small" style="margin-top:12px"><b>SMS 1414</b><div class="muted" style="margin-top:4px;line-height:1.7">TAXI Bambeto A Kaloum · MOTO Madina A Kipé DEMAIN 8H30 · COLIS Madina A Kipé 622123456 · STATUT · ANNULER</div></div></div></div>`;
    const lm = await api('GET', '/landmarks');
    $('#lm', el).innerHTML = lm.landmarks.map((l) => `<option value="${esc(l.name)}">`).join('');
    const w = await api('GET', '/trips/reservations/window').catch(() => null);
    if (w) {
      const opts = []; const min = new Date(w.min);
      for (let d = 0; d < 7; d++) for (const h of [6, 7, 8, 9, 12, 15, 17, 18, 20]) { const dt = new Date(min.getTime() + d * 864e5 + h * 3600e3); if (dt <= new Date(w.max)) opts.push(dt); }
      $('#when', el).innerHTML += opts.map((d) => `<option value="${d.toISOString()}">${d.toLocaleString(en() ? 'en-GB' : 'fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })}</option>`).join('');
    }
    let service = 'moto_taxi';
    $$('#svc button', el).forEach((b) => b.addEventListener('click', () => { service = b.dataset.s; $$('#svc button', el).forEach((x) => x.classList.toggle('active', x === b)); }));
    $('#lookup', el).addEventListener('click', async () => {
      const r = await api('GET', '/callcenter/customers?phone=' + encodeURIComponent($('#phone', el).value)).catch(() => ({ customer: null }));
      $('#caller', el).innerHTML = r.customer ? `<div class="card flat row">${avatar(r.customer.full_name, 'sm')}<div class="grow small"><b>${esc(r.customer.full_name)}</b> · ★ ${r.customer.rating_avg}<div class="muted">${(r.recentTrips || []).length} ${L('courses récentes', 'recent trips')}</div></div></div>` : `<div class="small muted">${L('Nouveau client — un compte sera créé.', 'New caller — an account will be created.')}</div>`;
      if (r.customer) $('#name', el).value = r.customer.full_name;
    });
    const body = () => ({ callerPhone: $('#phone', el).value, callerName: $('#name', el).value || undefined, language: $('#lang', el).value, service,
      pickup: { text: $('#from', el).value }, dropoff: { text: $('#to', el).value }, paymentMethod: $('#pay', el).value, notes: $('#notes', el).value || undefined, scheduledFor: $('#when', el).value || undefined });
    $('#quote', el).addEventListener('click', async () => {
      try { const q = await api('POST', '/callcenter/quote', { service, pickup: { text: $('#from', el).value }, dropoff: { text: $('#to', el).value } }); $('#out', el).innerHTML = `<div class="card flat"><b class="num" style="font-size:22px">${money(q.total)}</b> · ${(q.distanceM / 1000).toFixed(1)} km · ${Math.round(q.durationS / 60)} min</div>`; }
      catch (err) { toast(err.message); }
    });
    $('#book', el).addEventListener('click', async () => {
      try { const r = await api('POST', '/callcenter/trips', body()); $('#out', el).innerHTML = `<div class="card flat" style="background:var(--green-50)"><b>${esc(r.trip.code)}</b> ${r.trip.scheduled_for ? L('réservée', 'reserved') : L('— recherche d\'un chauffeur', '— finding a driver')} · PIN ${esc(r.trip.safety_pin)}</div>`; toast(L('SMS envoyé au client', 'SMS sent to caller')); }
      catch (err) { toast(err.message || 'Demo'); }
    });
  }

  // ---------------------------------------------------------------- finance
  async function payments(el) {
    const r = await api('GET', '/admin/payments');
    const tb = table(r.payments, [
      { label: 'Date', render: (p) => `${CG.date(p.created_at)} ${CG.time(p.created_at)}` }, { label: L('Payeur', 'Payer'), key: 'payer_name' },
      { label: L('Méthode', 'Method'), render: (p) => payChip(p.method) }, { label: L('Réf. opérateur', 'Provider ref'), render: (p) => `<span class="small muted">${esc(p.provider_reference || '—')}</span>` },
      { label: L('Montant', 'Amount'), align: 'right', render: (p) => `<b class="num">${money(p.amount)}</b>` }, { label: L('Statut', 'Status'), render: (p) => badge(p.status) },
      { label: '', render: (p) => p.status === 'succeeded' ? `<button class="btn xs outline" data-ref="${p.id}" data-amt="${p.amount}">${L('Rembourser', 'Refund')}</button>` : '' },
    ]);
    el.innerHTML = tb.html;
    $$('[data-ref]', el).forEach((b) => b.addEventListener('click', async () => {
      const amt = prompt(L('Montant à rembourser (vers le portefeuille du client) :', 'Amount to refund (to customer wallet):'), b.dataset.amt); if (!amt) return;
      await api('POST', `/admin/payments/${b.dataset.ref}/refund`, { amount: +amt, reason: 'admin refund' }); toast('✓'); payments(el);
    }));
  }
  async function payouts(el) {
    const r = await api('GET', '/admin/payouts');
    const tb = table(r.payouts, [
      { label: L('Bénéficiaire', 'Beneficiary'), render: (p) => `<b>${esc(p.beneficiary)}</b><div class="tiny muted">${p.kind === 'merchant' ? L('Marchand', 'Merchant') : L('Chauffeur', 'Driver')}</div>` },
      { label: L('Vers', 'To'), render: (p) => `${payChip(p.method)} <span class="small">${esc(p.msisdn)}</span>` }, { label: L('Montant', 'Amount'), align: 'right', render: (p) => `<b class="num">${money(p.amount)}</b>` },
      { label: L('Demandé', 'Requested'), render: (p) => CG.date(p.created_at) }, { label: L('Statut', 'Status'), render: (p) => badge(p.status, p.status === 'requested' ? 'requested_payout' : null) },
      { label: '', render: (p) => p.status === 'requested' ? `<button class="btn xs" data-ap="${p.id}">${L('Approuver', 'Approve')}</button> <button class="btn xs outline" data-rj="${p.id}">${L('Refuser', 'Reject')}</button>` : '' },
    ]);
    el.innerHTML = `<p class="small muted" style="margin-bottom:12px">${L('MTN MoMo : virement automatique (Disbursement API). Orange Money : payer depuis le back-office OM puis saisir la référence.', 'MTN MoMo: automatic transfer (Disbursement API). Orange Money: pay from the OM back-office, then record the reference.')}</p>${tb.html}`;
    $$('[data-ap]', el).forEach((b) => b.addEventListener('click', async () => { await api('POST', `/admin/payouts/${b.dataset.ap}/review`, { approve: true }); toast('✓'); payouts(el); }));
    $$('[data-rj]', el).forEach((b) => b.addEventListener('click', async () => { const reason = prompt(L('Motif :', 'Reason:')); if (!reason) return; await api('POST', `/admin/payouts/${b.dataset.rj}/review`, { approve: false, reason }); payouts(el); }));
  }

  // ---------------------------------------------------------------- growth
  async function promos(el) {
    const r = await api('GET', '/admin/promos');
    const tb = table(r.promos, [
      { label: 'Code', render: (p) => `<b class="plate">${esc(p.code)}</b>` }, { label: 'Description', key: 'description' },
      { label: L('Réduction', 'Discount'), render: (p) => p.discount_pct ? `${p.discount_pct}%${p.max_discount ? ' (max ' + money(p.max_discount) + ')' : ''}` : money(p.discount_flat) },
      { label: L('Utilisé', 'Used'), render: (p) => `${p.used}${p.usage_limit ? ' / ' + p.usage_limit : ''}` },
      { label: L('Actif', 'Active'), render: (p) => `<label class="toggle"><input type="checkbox" data-pr="${p.id}" ${p.is_active ? 'checked' : ''}><span></span></label>` },
    ]);
    el.innerHTML = `<div class="grid-2" style="grid-template-columns:1.5fr 1fr"><div>${tb.html}</div>
      <div class="col"><div class="card col"><h3>${L('Nouveau code promo', 'New promo code')}</h3><input class="input" id="code" placeholder="TABASKI"><input class="input" id="desc" placeholder="Description">
        <div class="row" style="gap:8px"><input class="input" id="pct" placeholder="%"><input class="input" id="flat" placeholder="GNF"><input class="input" id="lim" placeholder="${L('Limite', 'Limit')}"></div><button class="btn" id="create">${L('Créer', 'Create')}</button></div>
      <div class="card col"><h3>${L('Notification à tous', 'Broadcast')}</h3><select class="input" id="aud"><option value="">${L('Tout le monde', 'Everyone')}</option><option value="customer">${L('Clients', 'Customers')}</option><option value="driver">${L('Chauffeurs', 'Drivers')}</option><option value="merchant_owner">${L('Marchands', 'Merchants')}</option></select>
        <input class="input" id="bt" placeholder="${L('Titre', 'Title')}"><textarea class="input" id="bb" rows="3" placeholder="Message"></textarea><button class="btn dark" id="send">${L('Envoyer', 'Send')}</button></div></div></div>`;
    $$('[data-pr]', el).forEach((c) => c.addEventListener('change', () => api('PATCH', `/admin/promos/${c.dataset.pr}`, { isActive: c.checked })));
    $('#create', el).addEventListener('click', async () => { try { await api('POST', '/admin/promos', { code: $('#code', el).value, description: $('#desc', el).value, discountPct: +$('#pct', el).value || undefined, discountFlat: +$('#flat', el).value || undefined, usageLimit: +$('#lim', el).value || undefined }); promos(el); } catch (err) { toast(err.message); } });
    $('#send', el).addEventListener('click', async () => { const r2 = await api('POST', '/admin/notifications/broadcast', { title: $('#bt', el).value, body: $('#bb', el).value, role: $('#aud', el).value || undefined }); toast(`${r2.sent} ${L('destinataires', 'recipients')}`); });
  }

  async function analytics(el) {
    const a = await api('GET', '/admin/analytics');
    const tot = a.daily.reduce((s, d) => ({ req: s.req + d.requests, done: s.done + d.completed, gmv: s.gmv + (d.gmv || 0), com: s.com + (d.commission || 0) }), { req: 0, done: 0, gmv: 0, com: 0 });
    const f = a.funnel;
    el.innerHTML = `<div class="kpis">${kpi(L('GMV 30 jours', 'GMV 30 days'), money(tot.gmv), '', 'hero')}${kpi(L('Revenu (commissions)', 'Revenue (commission)'), money(tot.com))}${kpi(L('Demandes', 'Requests'), compact(tot.req))}${kpi(L('Taux de complétion', 'Completion rate'), ((tot.done / Math.max(1, tot.req)) * 100).toFixed(1) + '%')}</div>
      <div class="grid-2" style="margin-top:16px"><div class="card"><div class="row between"><b>${L('Demandes vs terminées', 'Requests vs completed')}</b><div class="legend"><span><i style="background:#12362A"></i>${L('Demandes', 'Requests')}</span><span><i style="background:#23A35E"></i>${L('Terminées', 'Completed')}</span></div></div>
        ${CG.lineChart([{ values: a.daily.map((d) => d.requests), color: '#12362A' }, { values: a.daily.map((d) => d.completed), color: '#23A35E' }], { labels: a.daily.map((d) => CG.date(d.day)) })}</div>
        <div class="card"><b>${L('Entonnoir', 'Funnel')}</b>${[[L('Demandées', 'Requested'), f.requested], [L('Chauffeur trouvé', 'Matched'), f.matched], [L('Démarrées', 'Started'), f.started], [L('Terminées', 'Completed'), f.completed]].map(([l, v]) => `<div style="margin-top:12px"><div class="row between small"><span>${l}</span><b>${compact(v)} · ${((v / Math.max(1, f.requested)) * 100).toFixed(1)}%</b></div><div style="height:10px;background:#EEF2EF;border-radius:9px;margin-top:4px"><div style="height:100%;width:${(v / Math.max(1, f.requested)) * 100}%;background:var(--green-500);border-radius:9px"></div></div></div>`).join('')}</div></div>
      <div class="grid-3" style="margin-top:16px">
        <div class="card"><b>${L('Paiements', 'Payment mix')}</b>${a.paymentMix.map((p) => `<div class="row between small" style="margin-top:10px">${payChip(p.method)}<span>${p.payments} · ${L('échecs', 'fail')} ${p.failure_pct ?? 0}%</span></div>`).join('')}</div>
        <div class="card"><b>${L('Heures de pointe', 'Peak hours')}</b>${CG.barChart(a.hours.map((h) => ({ label: h.hour % 4 ? '' : h.hour + 'h', value: h.trips })), { height: 150 })}</div>
        <div class="card"><b>${L('Zones', 'Zones')}</b>${a.zones.map((z) => `<div class="row between small" style="margin-top:10px"><span>${esc(z.name)}</span><b>${compact(z.trips)}</b></div>`).join('')}</div></div>
      <h3 style="margin:18px 0 10px">${L('Meilleurs chauffeurs', 'Top drivers')}</h3>${table(a.topDrivers, [{ label: L('Chauffeur', 'Driver'), render: (d) => `<div class="row">${avatar(d.full_name, 'sm')}<b>${esc(d.full_name)}</b></div>` }, { label: L('Courses', 'Trips'), key: 'trips' }, { label: '★', key: 'rating' }, { label: 'GMV', align: 'right', render: (d) => d.gmv ? money(d.gmv) : '—' }]).html}`;
  }

  // ---------------------------------------------------------------- approvals: step-by-step account review
  const ACCT = { customer: [L('Client', 'Customer'), '#2F80ED'], driver: [L('Chauffeur', 'Driver'), '#12362A'], merchant: [L('Marchand', 'Merchant'), '#B8761A'], staff: [L('Équipe', 'Staff'), '#9B51E0'] };
  const acctBadge = (k) => `<span class="badge" style="background:${ACCT[k][1]};color:#fff">${esc(ACCT[k][0])}</span>`;
  const PERM_WHO = {
    'drivers.verify': L('Vérification chauffeurs', 'Driver verification'), 'applications.legal_review': L('Équipe juridique', 'Legal team'),
    'applications.approve': L('Administration', 'Administration'), 'merchants.approve': L('Équipe marchands', 'Merchant team'), 'roles.manage': L('Direction (super admin)', 'Management (super admin)'),
  };
  const waited = (h) => (h < 1 ? '< 1 h' : h < 48 ? `${h} h` : `${Math.round(h / 24)} ${L('j', 'd')}`);
  const stepName = (s) => (en() ? s.name_en : s.name_fr) || s.step_key;

  async function approvals(el, view = 'mine', type = 'all') {
    const qs = new URLSearchParams({ status: view === 'mine' ? 'open' : view });
    if (view === 'mine') qs.set('mine', '1');
    if (type !== 'all') qs.set('accountType', type);
    const r = await api('GET', '/admin/approvals?' + qs);
    const c = r.counts;
    const tb = table(r.applications, [
      { label: L('Demandeur', 'Applicant'), render: (a) => `<div class="row">${avatar(a.merchant_name || a.full_name, 'sm')}<div><b>${esc(a.merchant_name || a.full_name)}</b><div class="tiny muted">${a.merchant_name ? esc(a.full_name) + ' · ' : ''}${esc(a.phone)}</div></div></div>` },
      { label: 'Type', render: (a) => acctBadge(a.account_type) },
      { label: L('Référence', 'Reference'), render: (a) => `<span class="plate">${esc(a.reference)}</span>` },
      { label: L('Étape', 'Step'), render: (a) => (a.status === 'in_review' ? `<b class="small">${esc(en() ? a.step_name_en : a.step_name_fr)}</b><div class="tiny muted">${esc(PERM_WHO[a.step_permission] || a.step_permission || '')}</div>` : badge(a.status)) },
      { label: L('Attente', 'Waiting'), render: (a) => (a.status === 'in_review' ? `<span class="badge ${a.overdue ? 'red' : 'gray'}">${waited(a.waiting_hours)}${a.overdue ? ' · ' + L('en retard', 'late') : ''}</span>`
        : a.status === 'info_requested' ? `<span class="badge amber">${L('Attend le demandeur', 'Waiting for applicant')}</span>` : '—') },
      { label: L('Soumis le', 'Submitted'), render: (a) => CG.date(a.submitted_at) },
    ], { empty: view === 'mine' ? L('Rien à traiter pour vous', 'Nothing waiting for you') : '—', onRow: (a) => approvalDrawer(a.id, () => approvals(el, view, type)) });
    el.innerHTML = `<div class="kpis" style="margin-bottom:14px">
        ${kpi(L('À traiter par moi', 'Waiting for me'), c.mine, `<div class="delta" style="color:#B9F0CF">${L('étapes que vous pouvez valider', 'steps you can decide')}</div>`, 'hero')}
        ${kpi(L('Dossiers ouverts', 'Open files'), c.open)}
        ${kpi(L('En retard', 'Overdue'), c.overdue, `<div class="delta ${c.overdue ? 'down' : ''}">${L('délai de l\'étape dépassé', 'step time exceeded')}</div>`)}</div>
      <div class="row wrap" style="gap:8px;margin-bottom:12px">
        ${[['mine', L('À traiter par moi', 'For me')], ['open', L('Tous les dossiers ouverts', 'All open')], ['approved', L('Approuvés', 'Approved')], ['rejected', L('Refusés', 'Rejected')]]
          .map(([k, l]) => `<a class="chip ${k === view ? 'active' : ''}" href="#/approvals/${k}/${type}">${l}</a>`).join('')}
        <span style="width:14px"></span>
        ${[['all', L('Tous types', 'All types')], ...Object.entries(ACCT).map(([k, v]) => [k, v[0]])].map(([k, l]) => `<a class="chip ${k === type ? 'active' : ''}" href="#/approvals/${view}/${k}">${l}</a>`).join('')}
      </div>${tb.html}`;
    tb.bind(el);
  }

  async function approvalDrawer(id, refresh) {
    const r = await api('GET', '/admin/approvals/' + id);
    const a = r.application;
    const steps = r.steps.filter((s) => s.is_active || r.decisions.some((d) => d.step_key === s.step_key));
    const last = (key) => [...r.decisions].reverse().find((d) => d.step_key === key && ['approved', 'rejected'].includes(d.decision));
    const curIdx = steps.findIndex((s) => s.step_key === a.current_step);
    const isFinal = curIdx === steps.length - 1;
    const stepState = (s, i) => {
      const d = last(s.step_key);
      if (d?.decision === 'rejected') return ['red', '✕'];
      if (a.status === 'approved' || (curIdx >= 0 && i < curIdx) || d?.decision === 'approved') return ['', '✓'];
      if (i === curIdx) return [a.status === 'info_requested' ? 'amber' : 'blue', '●'];
      return ['gray', String(i + 1)];
    };
    const DEC = { approved: L('Étape validée', 'Step approved'), rejected: L('Refusé', 'Rejected'), info_requested: L('Informations demandées', 'Information requested'), resubmitted: L('Informations reçues', 'Information received'), auto_approved: L('Approuvé automatiquement', 'Approved automatically') };
    const subject = a.account_type === 'merchant' ? `<div class="small">${esc(a.merchant_category || '')} · ${esc(a.merchant_address || '')}</div>`
      : a.account_type === 'staff' ? `<div class="small">${L('Rôle', 'Role')} : <b>${esc(a.role)}</b>${a.created_by_name ? ` · ${L('invité par', 'invited by')} ${esc(a.created_by_name)}` : ''}</div>` : '';
    const docs = r.documents ? `<h3 style="margin-top:14px">${L('Documents', 'Documents')}</h3><div class="row wrap" style="gap:6px;margin-top:8px">${r.documents.map((doc) => `<span class="badge ${doc.status === 'approved' ? '' : doc.status === 'rejected' ? 'red' : 'amber'}">${esc(DOCS[doc.doc_type] || doc.doc_type)} · ${esc(doc.status)}</span>`).join('') || '—'}</div>
      <button class="btn xs outline" id="driver" style="margin-top:8px">${L('Voir et vérifier les documents', 'View and check documents')}</button>` : '';
    modal(`<div class="row">${avatar(a.merchant_name || a.full_name, 'lg')}<div class="grow"><h2>${esc(a.merchant_name || a.full_name)}</h2>
        <div class="small muted">${a.merchant_name ? esc(a.full_name) + ' · ' : ''}${esc(a.phone)} · <span class="plate">${esc(a.reference)}</span></div>${subject}</div>${acctBadge(a.account_type)}</div>
      <div class="row" style="gap:8px;margin-top:10px">${badge(a.status)}<span class="small muted">${L('Soumis le', 'Submitted')} ${CG.date(a.submitted_at)} ${CG.time(a.submitted_at)}</span></div>
      ${a.status === 'info_requested' || a.status === 'rejected' ? `<div class="card flat" style="margin-top:10px;background:#FFF6E5"><b class="small">${a.status === 'rejected' ? L('Motif du refus', 'Rejection reason') : L('Informations demandées', 'Information requested')}</b><div class="small">${esc(a.reason || '')}</div></div>` : ''}
      <h3 style="margin-top:16px">${L('Étapes', 'Steps')}</h3>
      <div class="col" style="gap:0;margin-top:8px">${steps.map((s, i) => { const [c, sym] = stepState(s, i); const d = last(s.step_key); return `
        <div class="row" style="align-items:flex-start;gap:12px;padding:8px 0;border-bottom:1px solid var(--line)">
          <span class="badge ${c}" style="min-width:28px;justify-content:center">${sym}</span>
          <div class="grow"><b class="small">${esc(stepName(s))}</b><div class="tiny muted">${esc(PERM_WHO[s.permission] || s.permission)} · ${L('délai', 'time')} ${s.sla_hours} h</div>
            ${d ? `<div class="tiny" style="margin-top:2px">${esc(DEC[d.decision])} — ${esc(d.decided_by_name || '')} · ${CG.date(d.created_at)} ${CG.time(d.created_at)}${d.note ? ` · « ${esc(d.note)} »` : ''}</div>` : ''}</div></div>`; }).join('')
        || `<div class="small muted">${L('Aucune étape : compte approuvé automatiquement.', 'No step: account approved automatically.')}</div>`}</div>
      ${docs}
      <details style="margin-top:12px"><summary class="small">${L('Historique complet', 'Full history')} (${r.decisions.length})</summary>${r.decisions.map((d) => `<div class="tiny" style="margin-top:6px">${CG.date(d.created_at)} ${CG.time(d.created_at)} · <b>${esc(DEC[d.decision] || d.decision)}</b> · ${esc(d.step_key)}${d.decided_by_name ? ' · ' + esc(d.decided_by_name) : ''}${d.note ? ` · « ${esc(d.note)} »` : ''}</div>`).join('')}</details>
      ${r.canDecide ? `<div class="field" style="margin-top:14px"><label>${L('Note (obligatoire pour refuser ou demander des informations — envoyée au demandeur)', 'Note (required to reject or ask for information — sent to the applicant)')}</label><textarea class="input" id="note" rows="2" maxlength="500"></textarea></div>
        <div class="row wrap" style="gap:8px;margin-top:10px">
          <button class="btn grow" data-dec="approved">${isFinal ? L('Approuver le compte', 'Approve account') : L('Valider cette étape', 'Approve this step')}</button>
          <button class="btn outline" data-dec="info_requested">${L('Demander des informations', 'Ask for information')}</button>
          <button class="btn danger" data-dec="rejected">${L('Refuser', 'Reject')}</button></div>
        <p class="tiny muted" style="margin-top:6px">${isFinal ? L('Le demandeur recevra le message de félicitations.', 'The applicant will receive the congratulations message.') : L('Le dossier passera à l\'étape suivante.', 'The file will move to the next step.')}</p>`
      : a.status === 'in_review' && steps[curIdx] ? `<p class="small muted" style="margin-top:14px">${L('Cette étape est à valider par', 'This step is decided by')} : <b>${esc(PERM_WHO[steps[curIdx].permission] || steps[curIdx].permission)}</b>.</p>` : ''}
      ${a.status === 'info_requested' ? `<div class="row" style="gap:8px;margin-top:12px"><input class="input grow" id="rnote" placeholder="${L('Ce qui a été reçu (ex. documents apportés en agence)', 'What was received (e.g. papers brought in)')}"><button class="btn" id="resume">${L('Reprendre l\'examen', 'Resume review')}</button></div>` : ''}
      <div class="row" style="margin-top:14px"><span class="grow"></span><button class="btn ghost" data-close>${L('Fermer', 'Close')}</button></div>`, {
      onMount: (m, close) => {
        $$('[data-dec]', m).forEach((b) => b.addEventListener('click', async () => {
          const note = $('#note', m).value.trim();
          if (b.dataset.dec !== 'approved' && note.length < 3) { toast(L('Indiquez le motif : il est envoyé au demandeur', 'Enter the reason: it is sent to the applicant')); $('#note', m).focus(); return; }
          b.disabled = true;
          try {
            const res = await api('POST', `/admin/approvals/${id}/decide`, { decision: b.dataset.dec, note: note || undefined });
            toast(res.application.status === 'approved' ? L('Compte approuvé — félicitations envoyées', 'Account approved — congratulations sent')
              : res.application.status === 'rejected' ? L('Refusé — message envoyé', 'Rejected — message sent')
                : res.application.status === 'info_requested' ? L('Demande envoyée au demandeur', 'Request sent to the applicant') : L('Étape validée', 'Step approved'));
            close(); refresh?.();
          } catch (err) { b.disabled = false; toast(err.message); }
        }));
        $('#resume', m)?.addEventListener('click', async () => {
          try { await api('POST', `/admin/approvals/${id}/resume`, { note: $('#rnote', m).value.trim() }); close(); refresh?.(); } catch (err) { toast(err.message); }
        });
        $('#driver', m)?.addEventListener('click', () => { close(); driverDrawer(a.user_id, () => approvalDrawer(id, refresh)); });
      },
    });
  }

  // Deactivation always carries a reason: it is sent in the legal team's "deactivated" message
  function deactivateModal({ title, send, done, noBan = false }) {
    modal(`<h2>${esc(title)}</h2><p class="small muted" style="margin-top:4px">${L('Le motif est envoyé à la personne par SMS et notification, avec la possibilité de contester sous 15 jours.', 'The reason is sent to the person by SMS and notification, with 15 days to contest.')}</p>
      <div class="field" style="margin-top:12px"><label>${L('Motif', 'Reason')}</label><textarea class="input" id="why" rows="3" maxlength="300" placeholder="${L('ex. Plaintes répétées de clients', 'e.g. Repeated customer complaints')}"></textarea></div>
      ${noBan ? '' : `<div class="seg" id="kind" style="margin-top:10px"><button class="active" data-k="suspended">${L('Suspendre', 'Suspend')}</button><button data-k="banned">${L('Bannir', 'Ban')}</button></div>`}
      <div class="row" style="gap:8px;margin-top:14px"><button class="btn ghost grow" data-close>${L('Annuler', 'Cancel')}</button><button class="btn danger grow" id="go">${L('Désactiver et prévenir', 'Deactivate and notify')}</button></div>`, {
      onMount: (m, close) => {
        let kind = 'suspended';
        $$('#kind button', m).forEach((b) => b.addEventListener('click', () => { kind = b.dataset.k; $$('#kind button', m).forEach((x) => x.classList.toggle('active', x === b)); }));
        $('#go', m).addEventListener('click', async () => {
          const reason = $('#why', m).value.trim();
          if (reason.length < 3) { toast(L('Indiquez le motif', 'Enter the reason')); return; }
          try { await send(reason, kind); toast(L('Désactivé — message envoyé', 'Deactivated — message sent')); close(); done?.(); } catch (err) { toast(err.message); }
        });
      },
    });
  }

  // ---------------------------------------------------------------- accounts: find anyone, deactivate / reactivate with a message
  const ROLE_NAME = new Proxy({}, { get: (_t, r) => CG.roleName(r) });
  async function accounts(el, role = 'all', q = '') {
    const qs = new URLSearchParams({ limit: '50' });
    if (role !== 'all') qs.set('role', role);
    if (q) qs.set('q', decodeURIComponent(q));
    const r = await api('GET', '/admin/users?' + qs);
    const tb = table(r.users, [
      { label: L('Personne', 'Person'), render: (u) => `<div class="row">${avatar(u.full_name, 'sm')}<div><b>${esc(u.full_name)}</b><div class="tiny muted">${esc(u.phone)}${u.email ? ' · ' + esc(u.email) : ''}</div></div></div>` },
      { label: L('Rôle', 'Role'), render: (u) => esc(ROLE_NAME[u.role] || u.role) },
      { label: L('Inscrit le', 'Joined'), render: (u) => CG.date(u.created_at) },
      { label: L('Statut', 'Status'), render: (u) => badge(u.status) },
      { label: '', render: (u) => (u.status === 'active' ? `<button class="btn xs outline" data-off="${u.id}">${L('Désactiver', 'Deactivate')}</button>`
        : ['suspended', 'banned'].includes(u.status) ? `<button class="btn xs" data-on="${u.id}">${L('Réactiver', 'Reactivate')}</button>` : '') },
    ]);
    el.innerHTML = `<form class="row wrap" id="f" style="gap:8px;margin-bottom:12px"><input class="input" id="q" value="${esc(decodeURIComponent(q))}" placeholder="${L('Nom, téléphone ou email', 'Name, phone or email')}" style="max-width:280px">
        <button class="btn sm">${L('Rechercher', 'Search')}</button><span style="width:10px"></span>
        ${[['all', L('Tous', 'All')], ['customer', ROLE_NAME.customer], ['driver', ROLE_NAME.driver], ['merchant_owner', ROLE_NAME.merchant_owner]].map(([k, l]) => `<a class="chip ${k === role ? 'active' : ''}" href="#/accounts/${k}/${q}">${l}</a>`).join('')}</form>
      <p class="small muted" style="margin-bottom:10px">${L('La désactivation et la réactivation envoient automatiquement le message rédigé par l\'équipe juridique.', 'Deactivating and reactivating automatically send the message written by the legal team.')}</p>${tb.html}`;
    $('#f', el).addEventListener('submit', (e) => { e.preventDefault(); location.hash = `#/accounts/${role}/${encodeURIComponent($('#q', el).value.trim())}`; });
    $$('[data-off]', el).forEach((b) => b.addEventListener('click', () => deactivateModal({
      title: L('Désactiver le compte', 'Deactivate account'), send: (reason, status) => api('PATCH', `/admin/users/${b.dataset.off}/status`, { status, reason }), done: () => accounts(el, role, q),
    })));
    $$('[data-on]', el).forEach((b) => b.addEventListener('click', async () => {
      try { await api('PATCH', `/admin/users/${b.dataset.on}/status`, { status: 'active', reason: 'Réactivation' }); toast(L('Réactivé — message envoyé', 'Reactivated — message sent')); accounts(el, role, q); } catch (err) { toast(err.message); }
    }));
  }

  // ---------------------------------------------------------------- message templates (written by the legal team)
  const EVENT_INFO = {
    received: [L('Dossier reçu', 'Application received'), L('Envoyé dès la demande, avec le délai de traitement et la référence.', 'Sent on submission, with the processing time and reference.')],
    info_requested: [L('Informations demandées', 'Information requested'), L('Le dossier est en pause jusqu\'à ce que le demandeur complète.', 'The file is paused until the applicant completes it.')],
    approved: [L('Acceptation — félicitations', 'Accepted — congratulations'), L('Envoyé quand la dernière étape est validée.', 'Sent when the last step is approved.')],
    rejected: [L('Refus', 'Rejection'), L('Avec le motif et le délai de contestation.', 'With the reason and the time to contest.')],
    deactivated: [L('Désactivation', 'Deactivation'), L('Suspension ou bannissement, avec le motif.', 'Suspension or ban, with the reason.')],
    reactivated: [L('Réactivation', 'Reactivation'), L('Le compte est de nouveau actif.', 'The account is active again.')],
  };
  const PH_INFO = {
    first_name: L('prénom', 'first name'), name: L('nom complet', 'full name'), reference: L('n° de dossier', 'file number'), processing_time: L('délai de traitement', 'processing time'),
    reason: L('motif', 'reason'), support_phone: L('n° du support', 'support number'), app_name: 'ConakryGo', business_name: L('nom de la boutique', 'store name'), role: L('rôle', 'role'),
  };
  async function templatesPage(el, type = 'driver', lang = CG.state.lang, focusId = '') {
    const [r, me] = await Promise.all([api('GET', '/admin/templates'), api('GET', '/me')]);
    const canEdit = (me.permissions || []).includes('templates.manage') || CG.state.demo;
    const list = r.templates.filter((x) => x.account_type === type && x.language === lang);
    let cur = list.find((x) => String(x.id) === String(focusId)) || list[0];
    el.innerHTML = `<p class="muted" style="margin-bottom:12px">${L('Messages envoyés automatiquement par SMS, notification et dans l\'application à chaque étape. Rédigés et validés par l\'équipe juridique.', 'Messages sent automatically by SMS, push and in-app at each stage. Written and approved by the legal team.')}
        ${canEdit ? '' : `<span class="badge gray">${L('Lecture seule', 'Read only')}</span>`}</p>
      <div class="row wrap" style="gap:8px;margin-bottom:14px">${Object.entries(ACCT).map(([k, v]) => `<a class="chip ${k === type ? 'active' : ''}" href="#/templates/${k}/${lang}">${esc(v[0])}</a>`).join('')}
        <span class="grow"></span><div class="seg" id="tl">${['fr', 'en'].map((l) => `<button data-l="${l}" class="${l === lang ? 'active' : ''}">${l === 'fr' ? 'Français' : 'English'}</button>`).join('')}</div></div>
      <div style="display:grid;grid-template-columns:minmax(240px,320px) 1fr;gap:16px;align-items:start">
        <div class="card" style="padding:6px 0">${list.map((x) => `<a class="list-item" href="#/templates/${type}/${lang}/${x.id}" style="color:inherit;padding:10px 14px;${x.id === cur?.id ? 'background:var(--green-50)' : ''}">
          <div class="grow"><b class="small">${esc(EVENT_INFO[x.event][0])}</b><div class="tiny muted">${esc(EVENT_INFO[x.event][1])}</div>
          <div class="row" style="gap:6px;margin-top:4px">${x.is_active ? '' : `<span class="badge gray">${L('Désactivé', 'Off')}</span>`}${x.send_sms ? `<span class="badge ${x.sms.parts > 2 ? 'amber' : 'gray'}">SMS × ${x.sms.parts}</span>` : `<span class="badge gray">${L('Sans SMS', 'No SMS')}</span>`}<span class="tiny muted">v${x.version}</span></div></div></a>`).join('')}</div>
        <div class="card" id="ed"></div></div>`;
    $$('#tl button', el).forEach((b) => b.addEventListener('click', () => { location.hash = `#/templates/${type}/${b.dataset.l}`; }));
    if (!cur) return;
    const ed = $('#ed', el);
    ed.innerHTML = `<div class="row between"><div><h3>${esc(EVENT_INFO[cur.event][0])}</h3><div class="tiny muted">v${cur.version}${cur.updated_by_name ? ` · ${esc(cur.updated_by_name)}` : ''} · ${CG.date(cur.updated_at)}</div></div>
        <button class="btn xs outline" id="hist">${L('Versions', 'Versions')}</button></div>
      <div class="small muted" style="margin:10px 0 6px">${L('Champs (cliquez pour insérer)', 'Fields (click to insert)')}</div>
      <div class="row wrap" style="gap:6px">${cur.placeholders.map((ph) => `<button type="button" class="chip" data-ph="${ph}" style="font-size:12px" ${canEdit ? '' : 'disabled'}><code>{{${ph}}}</code> ${esc(PH_INFO[ph] || '')}</button>`).join('')}</div>
      <div class="field" style="margin-top:12px"><label>${L('Titre de la notification', 'Notification title')}</label><input class="input" id="pt" maxlength="80" ${canEdit ? '' : 'readonly'}></div>
      <div class="field" style="margin-top:10px"><label>${L('Texte de la notification / message dans l\'application', 'Notification / in-app text')}</label><textarea class="input" id="pb" rows="3" maxlength="400" ${canEdit ? '' : 'readonly'}></textarea></div>
      <div class="field" style="margin-top:10px"><label class="row between"><span>SMS</span><span class="tiny" id="cnt"></span></label><textarea class="input" id="sb" rows="4" maxlength="640" ${canEdit ? '' : 'readonly'}></textarea><div class="tiny" id="enc" style="margin-top:4px"></div></div>
      <div class="row wrap" style="gap:16px;margin-top:10px"><label class="row small" style="gap:8px"><input type="checkbox" id="ss" ${canEdit ? '' : 'disabled'}> ${L('Envoyer aussi par SMS', 'Also send by SMS')}</label>
        <label class="row small" style="gap:8px"><input type="checkbox" id="ia" ${canEdit ? '' : 'disabled'}> ${L('Message actif', 'Message active')}</label></div>
      <h3 style="margin-top:16px">${L('Aperçu (exemple)', 'Preview (sample)')}</h3>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:8px">
        <div class="card flat" style="background:#F1F4F2"><div class="tiny muted">SMS</div><div id="pv-sms" style="margin-top:6px;background:#fff;border-radius:14px 14px 14px 4px;padding:10px 12px;font-size:14px;line-height:1.45;white-space:pre-wrap"></div></div>
        <div class="card flat" style="background:#F1F4F2"><div class="tiny muted">${L('Notification', 'Notification')}</div><div style="margin-top:6px;background:#fff;border-radius:14px;padding:10px 12px"><div class="row" style="gap:8px">${CG.logo(18)}<b class="small" id="pv-t"></b></div><div class="small" id="pv-b" style="margin-top:4px;line-height:1.45"></div></div></div></div>
      <div class="tiny" id="warn" style="color:var(--danger,#C8102E);margin-top:8px"></div>
      ${canEdit ? `<div class="row" style="gap:8px;margin-top:14px"><span class="grow"></span><button class="btn ghost" id="reset">${L('Annuler les modifications', 'Discard changes')}</button><button class="btn" id="save">${L('Enregistrer la nouvelle version', 'Save new version')}</button></div>` : ''}`;
    const f = { pt: $('#pt', ed), pb: $('#pb', ed), sb: $('#sb', ed), ss: $('#ss', ed), ia: $('#ia', ed) };
    const load = (v) => { f.pt.value = v.push_title; f.pb.value = v.push_body; f.sb.value = v.sms_body; f.ss.checked = v.send_sms; f.ia.checked = v.is_active; preview(); };
    let lastField = f.sb, timer;
    [f.pt, f.pb, f.sb].forEach((x) => { x.addEventListener('focus', () => { lastField = x; }); x.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(preview, 250); }); });
    $$('[data-ph]', ed).forEach((b) => b.addEventListener('click', () => {
      const tag = `{{${b.dataset.ph}}}`, x = lastField, at = x.selectionStart ?? x.value.length;
      x.value = x.value.slice(0, at) + tag + x.value.slice(x.selectionEnd ?? at); x.focus(); x.selectionStart = x.selectionEnd = at + tag.length; preview();
    }));
    async function preview() {
      try {
        const p = await api('POST', '/admin/templates/preview', { accountType: cur.account_type, event: cur.event, language: cur.language, smsBody: f.sb.value, pushTitle: f.pt.value, pushBody: f.pb.value });
        $('#pv-sms', ed).textContent = p.sms; $('#pv-t', ed).textContent = p.pushTitle; $('#pv-b', ed).textContent = p.pushBody;
        const i = p.smsInfo;
        $('#cnt', ed).innerHTML = `<span class="badge ${i.parts > 2 ? 'amber' : 'gray'}">${i.length} ${L('car.', 'chars')} · ${i.parts} SMS</span>`;
        $('#enc', ed).innerHTML = i.encoding === 'UCS-2' ? `<span style="color:#B8761A">${L('Caractères spéciaux', 'Special characters')} ${i.nonGsmChars.map((c) => `« ${esc(c)} »`).join(' ')} : ${L('70 caractères par SMS au lieu de 160. Remplacez-les pour réduire le coût.', '70 characters per SMS instead of 160. Replace them to lower the cost.')}</span>` : `<span class="muted">${L('Alphabet SMS standard : 160 caractères par SMS.', 'Standard SMS alphabet: 160 characters per SMS.')}</span>`;
        $('#warn', ed).textContent = p.unknown.length ? `${L('Champs inconnus', 'Unknown fields')} : ${p.unknown.map((u) => `{{${u}}}`).join(', ')} — ${L('utilisez uniquement les champs ci-dessus.', 'use only the fields above.')}` : '';
      } catch { /* preview is best-effort */ }
    }
    load(cur);
    $('#reset', ed)?.addEventListener('click', () => load(cur));
    $('#save', ed)?.addEventListener('click', async () => {
      try {
        const res = await api('PUT', `/admin/templates/${cur.id}`, { smsBody: f.sb.value, pushTitle: f.pt.value, pushBody: f.pb.value, sendSms: f.ss.checked, isActive: f.ia.checked });
        toast(L('Version enregistrée', 'Version saved') + ` (v${res.template.version})`);
        templatesPage(el, type, lang, cur.id);
      } catch (err) { toast(err.message); }
    });
    $('#hist', ed).addEventListener('click', async () => {
      const v = (await api('GET', `/admin/templates/${cur.id}/versions`)).versions;
      modal(`<h2>${L('Versions précédentes', 'Previous versions')}</h2><p class="small muted">${esc(EVENT_INFO[cur.event][0])} · ${esc(ACCT[type][0])} · ${lang.toUpperCase()}</p>
        <div class="col" style="margin-top:12px;max-height:60vh;overflow:auto">${v.map((x, i) => `<div class="card flat"><div class="row between"><b class="small">v${x.version}</b><span class="tiny muted">${esc(x.changed_by_name || L('Texte initial', 'Initial text'))} · ${CG.date(x.changed_at)}</span></div>
          <div class="small" style="margin-top:6px;white-space:pre-wrap">${esc(x.sms_body)}</div>${canEdit ? `<button class="btn xs outline" data-v="${i}" style="margin-top:8px">${L('Reprendre ce texte', 'Use this text')}</button>` : ''}</div>`).join('') || `<div class="empty">${L('Aucune version précédente', 'No previous version')}</div>`}</div>`, {
        onMount: (m, close) => $$('[data-v]', m).forEach((b) => b.addEventListener('click', () => { load(v[+b.dataset.v]); close(); toast(L('Texte chargé — enregistrez pour le rétablir', 'Text loaded — save to restore it')); })),
      });
    });
  }

  // ---------------------------------------------------------------- commissions (Finance Manager)
  async function commissions(el) {
    const [r, me] = await Promise.all([api('GET', '/admin/commissions'), api('GET', '/me')]);
    const canEdit = (me.permissions || []).includes('commissions.manage') || CG.state.demo;
    el.innerHTML = `<p class="muted" style="margin-bottom:12px">${L('Part prélevée par ConakryGo sur chaque course et chaque commande. Chaque changement est journalisé.', 'ConakryGo\'s share of each trip and order. Every change is audited.')}</p>
      <div class="grid-2" style="align-items:start">
        <div class="card"><h3>${L('Par service', 'Per service')}</h3><div class="tbl-wrap" style="margin-top:10px"><table class="tbl"><thead><tr><th>Service</th><th>Zone</th><th>Commission</th><th></th></tr></thead><tbody>
          ${r.services.map((x, i) => `<tr><td><b>${esc(SERVICE[x.service] || x.service)}</b></td><td class="small muted">${esc(x.zone_name || L('Toutes', 'All'))}</td>
            <td><div class="row" style="gap:4px"><input class="input num" data-svc="${i}" value="${x.commission_pct}" ${canEdit ? '' : 'disabled'} style="width:72px;padding:7px"> %</div></td>
            <td>${canEdit ? `<button class="btn xs" data-save-svc="${i}">${CG.t('save')}</button>` : ''}</td></tr>`).join('')}</tbody></table></div></div>
        <div class="card"><h3>${L('Par marchand', 'Per merchant')}</h3><div class="tbl-wrap" style="margin-top:10px"><table class="tbl"><thead><tr><th>${L('Marchand', 'Merchant')}</th><th>${L('Ventes 30 j', 'Sales 30d')}</th><th>Commission</th><th></th></tr></thead><tbody>
          ${r.merchants.map((m, i) => `<tr><td><b class="small">${esc(m.name)}</b><div class="tiny muted">${esc(m.category)} · ${badge(m.status)}</div></td><td class="num small">${money(m.sales_30d)}</td>
            <td><div class="row" style="gap:4px"><input class="input num" data-m="${i}" value="${m.commission_pct}" ${canEdit ? '' : 'disabled'} style="width:72px;padding:7px"> %</div></td>
            <td>${canEdit ? `<button class="btn xs" data-save-m="${i}">${CG.t('save')}</button>` : ''}</td></tr>`).join('')}</tbody></table></div></div></div>`;
    $$('[data-save-svc]', el).forEach((b) => b.addEventListener('click', async () => {
      const x = r.services[+b.dataset.saveSvc];
      try { await api('PUT', `/admin/commissions/services/${x.service}`, { commissionPct: +$(`[data-svc="${b.dataset.saveSvc}"]`, el).value, zoneId: x.zone_id }); toast(L('Commission enregistrée', 'Commission saved')); } catch (err) { toast(err.message); }
    }));
    $$('[data-save-m]', el).forEach((b) => b.addEventListener('click', async () => {
      const m = r.merchants[+b.dataset.saveM];
      try { await api('PATCH', `/admin/merchants/${m.id}`, { commissionPct: +$(`[data-m="${b.dataset.saveM}"]`, el).value }); toast(L('Commission enregistrée', 'Commission saved')); } catch (err) { toast(err.message); }
    }));
  }

  // ---------------------------------------------------------------- referrals (Marketing Manager)
  async function referrals(el, days = '30') {
    const from = new Date(Date.now() - (+days) * 86400000).toISOString();
    const r = await api('GET', '/admin/referrals?from=' + encodeURIComponent(from));
    const rate = r.totals.referred ? Math.round((r.totals.converted / r.totals.referred) * 100) : 0;
    el.innerHTML = `<div class="row" style="gap:8px;margin-bottom:14px">${[['7', L('7 jours', '7 days')], ['30', L('30 jours', '30 days')], ['90', L('90 jours', '90 days')]].map(([k, l]) => `<a class="chip ${k === days ? 'active' : ''}" href="#/referrals/${k}">${l}</a>`).join('')}</div>
      <div class="kpis">${kpi(L('Inscrits parrainés', 'Referred sign-ups'), r.totals.referred, '', 'hero')}${kpi(L('Ont fait une course', 'Took a ride'), r.totals.converted, `<div class="delta">${rate}% ${L('de conversion', 'conversion')}</div>`)}${kpi(L('Parrains actifs', 'Active referrers'), r.totals.referrers)}</div>
      <div class="grid-2" style="margin-top:16px;align-items:start">
        <div class="card"><h3>${L('Meilleurs parrains', 'Top referrers')}</h3>${table(r.top, [
          { label: L('Parrain', 'Referrer'), render: (x) => `<div class="row">${avatar(x.full_name, 'sm')}<div><b class="small">${esc(x.full_name)}</b><div class="tiny muted">${esc(CG.roleName(x.role))} · <span class="plate">${esc(x.referral_code || '')}</span></div></div></div>` },
          { label: L('Invités', 'Invited'), key: 'referred' }, { label: L('Convertis', 'Converted'), key: 'converted' },
        ], { empty: L('Aucun parrainage sur la période', 'No referrals in this period') }).html}</div>
        <div class="card"><h3>${L('Derniers inscrits parrainés', 'Latest referred sign-ups')}</h3>${table(r.recent, [
          { label: L('Inscrit', 'Sign-up'), render: (x) => `<b class="small">${esc(x.full_name)}</b><div class="tiny muted">${CG.date(x.created_at)} · ${esc(CG.roleName(x.role))}</div>` },
          { label: L('Parrain', 'Referrer'), render: (x) => `<span class="small">${esc(x.referrer_name)}</span>` },
          { label: L('Course faite', 'Rode'), render: (x) => (x.converted ? '<span class="badge">✓</span>' : '<span class="badge gray">—</span>') },
        ], { empty: '—' }).html}</div></div>
      <p class="small muted" style="margin-top:12px">${L('Chaque client et chauffeur a un code de parrainage dans son profil ; il est saisi à l\'inscription.', 'Every customer and driver has a referral code in their profile; it is entered at sign-up.')} <a href="#/promos">${L('Gérer les promotions', 'Manage promotions')} →</a></p>`;
  }

  CGConsole.start({
    brand: L('Tableau de bord Admin', 'Admin Dashboard'), home: 'overview',
    nav: [
      { section: L('Opérations', 'Operations') },
      { id: 'overview', label: L('Vue d\'ensemble', 'Overview'), icon: 'grid', perm: ['analytics.read', 'trips.read'], render: overview },
      { id: 'live', label: L('Carte en direct', 'Live map'), icon: 'map', perm: 'trips.read', render: live },
      { id: 'trips', label: L('Courses', 'Trips'), icon: 'car', perm: 'trips.read', render: trips },
      { id: 'callcenter', label: L('Centre d\'appels', 'Call center'), icon: 'headset', perm: 'trips.book_on_behalf', render: callcenter },
      { id: 'sos', label: 'SOS', icon: 'alert', perm: 'sos.handle', render: sos, count: async () => (await api('GET', '/admin/sos')).alerts.filter((a) => a.status === 'open').length },
      { section: L('Confiance & qualité', 'Trust & quality') },
      { id: 'drivers', label: L('Chauffeurs', 'Drivers'), icon: 'shield', perm: 'drivers.read', render: drivers, count: async () => (await api('GET', '/admin/drivers?status=under_review')).drivers.length },
      { id: 'merchants', label: L('Marchands', 'Merchants'), icon: 'store', perm: 'merchants.read', render: merchants },
      { id: 'approvals', label: L('Approbations', 'Approvals'), icon: 'check', perm: 'applications.read', render: approvals, count: async () => (await api('GET', '/admin/approvals?mine=1&limit=1')).counts.mine },
      { id: 'accounts', label: L('Comptes', 'Accounts'), icon: 'users', perm: 'users.manage', render: accounts },
      { id: 'templates', label: L('Modèles de messages', 'Message templates'), icon: 'doc', perm: ['templates.manage', 'applications.read'], render: templatesPage },
      { id: 'disputes', label: L('Litiges', 'Disputes'), icon: 'flag', perm: 'disputes.read', render: disputes, count: async () => (await api('GET', '/admin/disputes')).disputes.filter((d) => ['open', 'escalated'].includes(d.status)).length },
      { section: L('Finance & croissance', 'Finance & growth') },
      { id: 'payments', label: L('Paiements', 'Payments'), icon: 'cash', perm: 'payments.read', render: payments },
      { id: 'payouts', label: L('Retraits', 'Payouts'), icon: 'wallet', perm: 'payouts.approve', render: payouts },
      { id: 'commissions', label: L('Commissions', 'Commissions'), icon: 'chart', perm: ['commissions.manage', 'analytics.finance'], render: commissions },
      { id: 'promos', label: L('Promos & notifications', 'Promos & broadcast'), icon: 'tag', perm: 'promos.manage', render: promos },
      { id: 'referrals', label: L('Parrainages', 'Referrals'), icon: 'gift', perm: 'referrals.read', render: referrals },
      { id: 'analytics', label: L('Analyses', 'Analytics'), icon: 'chart', perm: 'analytics.read', render: analytics },
    ],
  });
})();
