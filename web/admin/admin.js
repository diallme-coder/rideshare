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
        ${d.status !== 'approved' && d.status !== 'suspended' ? `<button class="btn grow" id="approve">${L('Approuver le chauffeur', 'Approve driver')}</button>` : ''}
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
        $('#approve', m)?.addEventListener('click', async () => { try { await api('POST', `/admin/drivers/${id}/approve`); toast(L('Chauffeur approuvé', 'Driver approved')); close(); refresh(); } catch (err) { toast(err.message); } });
        $('#suspend', m)?.addEventListener('click', async () => { const reason = prompt(L('Motif de suspension :', 'Suspension reason:')); if (!reason) return; await api('POST', `/admin/drivers/${id}/suspend`, { reason }); close(); refresh(); });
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
      { label: '', render: (m) => m.status === 'pending' ? `<button class="btn xs" data-ok="${m.id}">${L('Valider', 'Approve')}</button>` : m.status === 'active' ? `<button class="btn xs outline" data-sus="${m.id}">${L('Suspendre', 'Suspend')}</button>` : '' },
    ]);
    el.innerHTML = tb.html;
    $$('[data-ok]', el).forEach((b) => b.addEventListener('click', async () => { await api('PATCH', `/admin/merchants/${b.dataset.ok}`, { status: 'active' }); toast('✓'); merchants(el); }));
    $$('[data-sus]', el).forEach((b) => b.addEventListener('click', async () => { await api('PATCH', `/admin/merchants/${b.dataset.sus}`, { status: 'suspended' }); toast('✓'); merchants(el); }));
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
      <div class="col" style="gap:8px;margin-top:8px">${x.messages.map((m) => `<div style="padding:10px 12px;border-radius:12px;background:${m.is_internal ? '#FEF7E6' : '#F1F4F2'}"><div class="tiny muted">${esc(m.author)} · ${m.is_internal ? L('note interne', 'internal note') : esc(m.author_role)} · ${CG.time(m.created_at)}</div>${esc(m.body)}</div>`).join('') || `<div class="muted small">—</div>`}</div>
      <textarea class="input" id="msg" rows="3" style="margin-top:10px" placeholder="${L('Répondre au client…', 'Reply…')}"></textarea>
      <div class="row" style="gap:8px;margin-top:8px"><label class="row small"><input type="checkbox" id="internal"> ${L('Note interne', 'Internal note')}</label><span class="grow"></span>
        ${d.assigned_name ? '' : `<button class="btn sm outline" id="assign">${L('Me l\'assigner', 'Assign to me')}</button>`}<button class="btn sm" id="send">${L('Envoyer', 'Send')}</button></div>
      ${['resolved', 'rejected'].includes(d.status) ? `<div class="card flat" style="margin-top:14px"><b>${L('Résolution', 'Resolution')}</b><p class="small">${esc(d.resolution || '')}</p></div>` : `
      <div class="card flat" style="margin-top:14px"><b>${L('Clôturer', 'Close')}</b>
        <div class="row" style="gap:8px;margin-top:8px"><input class="input" id="refund" inputmode="numeric" placeholder="${L('Remboursement (GNF) — vers le portefeuille', 'Refund (GNF) — to wallet')}"><label class="row small" style="white-space:nowrap"><input type="checkbox" id="susp"> ${L('Suspendre le chauffeur', 'Suspend driver')}</label></div>
        <input class="input" id="res" style="margin-top:8px" placeholder="${L('Décision communiquée au client', 'Decision sent to the user')}">
        <div class="row" style="gap:8px;margin-top:8px"><button class="btn sm grow" id="resolve">${L('Résoudre', 'Resolve')}</button><button class="btn sm outline" id="reject">${L('Rejeter', 'Reject')}</button></div></div>`}`;
    const det = $('#detail', el);
    $('#assign', det)?.addEventListener('click', async () => { await api('POST', `/admin/disputes/${id}/assign`, {}); disputes(el, id); });
    $('#send', det).addEventListener('click', async () => { await api('POST', `/admin/disputes/${id}/messages`, { body: $('#msg', det).value, internal: $('#internal', det).checked }); disputes(el, id); });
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
      { id: 'disputes', label: L('Litiges', 'Disputes'), icon: 'flag', perm: 'disputes.read', render: disputes, count: async () => (await api('GET', '/admin/disputes')).disputes.filter((d) => ['open', 'escalated'].includes(d.status)).length },
      { section: L('Finance & croissance', 'Finance & growth') },
      { id: 'payments', label: L('Paiements', 'Payments'), icon: 'cash', perm: 'payments.read', render: payments },
      { id: 'payouts', label: L('Retraits', 'Payouts'), icon: 'wallet', perm: 'payouts.approve', render: payouts },
      { id: 'promos', label: L('Promos & notifications', 'Promos & broadcast'), icon: 'tag', perm: 'promos.manage', render: promos },
      { id: 'analytics', label: L('Analyses', 'Analytics'), icon: 'chart', perm: 'analytics.read', render: analytics },
    ],
  });
})();
