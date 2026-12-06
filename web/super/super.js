/* ConakryGo Super Admin Panel: roles & permissions, staff, pricing, zones, settings, audit, system health. */
(function () {
  'use strict';
  const { money, esc, api, toast, modal, $, $$, avatar, icons } = CG;
  const { table, kpi, badge, SERVICE, en } = CGConsole;
  const L = (fr, e) => (en() ? e : fr);
  const ROLE_LABEL = { support_agent: L('Support', 'Support'), call_center_agent: L('Centre d\'appels', 'Call center'), finance: 'Finance', admin: 'Admin', super_admin: 'Super admin',
    merchant_owner: L('Marchand', 'Merchant'), merchant_staff: L('Employé marchand', 'Merchant staff'), driver: L('Chauffeur', 'Driver'), customer: L('Client', 'Customer') };

  async function roles(el) {
    const r = await api('GET', '/super/roles');
    const staffRoles = ['support_agent', 'call_center_agent', 'finance', 'admin', 'super_admin'];
    const groups = {};
    Object.keys(r.permissions).forEach((p) => { if (p.startsWith('merchant.own')) return; const g = p.split('.')[0]; (groups[g] = groups[g] || []).push(p); });
    el.innerHTML = `<p class="muted" style="margin-bottom:12px">${L('Cochez les permissions de chaque rôle. Les changements s\'appliquent en moins d\'une minute et sont journalisés.', 'Tick the permissions for each role. Changes apply within a minute and are audited.')}</p>
      <div class="tbl-wrap"><table class="tbl perm-grid"><thead><tr><th>${L('Permission', 'Permission')}</th>${staffRoles.map((x) => `<th>${ROLE_LABEL[x]}</th>`).join('')}</tr></thead><tbody>
      ${Object.entries(groups).map(([g, ps]) => `<tr><td colspan="${staffRoles.length + 1}" style="background:#FAFBFA;font-weight:800;text-transform:uppercase;font-size:11px;letter-spacing:.08em;color:var(--muted)">${esc(g)}</td></tr>
        ${ps.map((p) => `<tr><td><b class="small">${esc(p)}</b><div class="tiny muted">${esc(r.permissions[p])}</div></td>${staffRoles.map((role) => `<td><input type="checkbox" data-role="${role}" data-p="${p}" ${(r.matrix[role] || []).includes(p) ? 'checked' : ''} ${role === 'super_admin' && p === 'roles.manage' ? 'disabled' : ''} style="width:18px;height:18px;accent-color:var(--green-500)"></td>`).join('')}</tr>`).join('')}`).join('')}
      </tbody></table></div>
      <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" id="save">${CG.t('save')}</button></div>`;
    $('#save', el).addEventListener('click', async () => {
      for (const role of staffRoles) {
        const permissions = $$(`input[data-role="${role}"]:checked`, el).map((c) => c.dataset.p);
        await api('PUT', `/super/roles/${role}/permissions`, { permissions });
      }
      toast(L('Permissions enregistrées', 'Permissions saved'));
    });
  }

  async function staff(el) {
    const r = await api('GET', '/super/staff');
    const tb = table(r.staff, [
      { label: L('Membre', 'Member'), render: (s) => `<div class="row">${avatar(s.full_name, 'sm')}<div><b>${esc(s.full_name)}</b><div class="tiny muted">${esc(s.email || '')}</div></div></div>` },
      { label: L('Rôle', 'Role'), render: (s) => `<select class="input" data-role="${s.id}" style="padding:6px 10px;width:auto">${['support_agent', 'call_center_agent', 'finance', 'admin', 'super_admin'].map((x) => `<option value="${x}" ${x === s.role ? 'selected' : ''}>${ROLE_LABEL[x]}</option>`).join('')}</select>` },
      { label: L('Dernière connexion', 'Last login'), render: (s) => s.last_login_at ? `${CG.date(s.last_login_at)} ${CG.time(s.last_login_at)}` : '—' },
      { label: L('Statut', 'Status'), render: (s) => badge(s.status) },
      { label: '', render: (s) => `<button class="btn xs outline" data-toggle="${s.id}" data-st="${s.status}">${s.status === 'active' ? L('Suspendre', 'Suspend') : L('Réactiver', 'Reactivate')}</button>` },
    ]);
    el.innerHTML = `<div class="row between" style="margin-bottom:12px"><p class="muted">${L('Comptes du personnel (connexion par mot de passe, 12 caractères minimum).', 'Staff accounts (password sign-in, 12+ characters).')}</p><button class="btn sm" id="add">${icons.plus.replace('<svg', '<svg style="width:16px;height:16px"')} ${L('Ajouter', 'Add')}</button></div>${tb.html}`;
    $$('[data-role]', el).forEach((s) => s.addEventListener('change', async () => { try { await api('PATCH', `/super/staff/${s.dataset.role}`, { role: s.value }); toast('✓'); } catch (err) { toast(err.message); } }));
    $$('[data-toggle]', el).forEach((b) => b.addEventListener('click', async () => { try { await api('PATCH', `/super/staff/${b.dataset.toggle}`, { status: b.dataset.st === 'active' ? 'suspended' : 'active' }); staff(el); } catch (err) { toast(err.message); } }));
    $('#add', el).addEventListener('click', () => modal(`<h2>${L('Nouveau membre', 'New staff member')}</h2><div class="col" style="margin-top:12px">
      <input class="input" id="n" placeholder="${L('Nom complet', 'Full name')}"><input class="input" id="e" type="email" placeholder="email@conakrygo.gn"><input class="input" id="p" placeholder="${L('Téléphone', 'Phone')}">
      <select class="input" id="r">${['support_agent', 'call_center_agent', 'finance', 'admin'].map((x) => `<option value="${x}">${ROLE_LABEL[x]}</option>`).join('')}</select>
      <input class="input" id="pw" type="password" placeholder="${L('Mot de passe temporaire (12+)', 'Temporary password (12+)')}"><button class="btn" id="save">${L('Créer', 'Create')}</button></div>`, {
      onMount: (m, close) => $('#save', m).addEventListener('click', async () => {
        try { await api('POST', '/super/staff', { fullName: $('#n', m).value, email: $('#e', m).value, phone: $('#p', m).value, role: $('#r', m).value, password: $('#pw', m).value }); close(); staff(el); } catch (err) { toast(err.message); }
      }),
    }));
  }

  async function pricing(el) {
    const r = await api('GET', '/super/pricing');
    el.innerHTML = `<p class="muted" style="margin-bottom:12px">${L('Tarifs en GNF, arrondis à 500 GNF. Les réservations ne subissent jamais de majoration.', 'Fares in GNF, rounded to 500 GNF. Reservations never get surge pricing.')}</p>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Service</th><th>Zone</th><th>${L('Prise en charge', 'Base')}</th><th>/km</th><th>/min</th><th>Minimum</th><th>${L('Frais réservation', 'Booking fee')}</th><th>Commission %</th><th>${L('Majoration max', 'Max surge')}</th><th></th></tr></thead><tbody>
      ${r.rules.map((x) => `<tr data-s="${x.service}"><td><b>${SERVICE[x.service]}</b></td><td class="small muted">${esc(x.zone_name || L('Toutes', 'All'))}</td>
        ${['base_fare', 'per_km', 'per_minute', 'minimum_fare', 'booking_fee', 'commission_pct', 'max_surge'].map((k) => `<td><input class="input num" data-k="${k}" value="${x[k]}" style="width:${k.includes('pct') || k.includes('surge') ? 70 : 96}px;padding:7px"></td>`).join('')}
        <td><button class="btn xs" data-save="${x.service}">${CG.t('save')}</button></td></tr>`).join('')}</tbody></table></div>
      <div class="card" style="margin-top:16px"><b>${L('Simulateur', 'Simulator')}</b> <span class="small muted">${L('Kaloum → Bambeto (≈ 11 km, 35 min)', 'Kaloum → Bambeto (≈ 11 km, 35 min)')}</span><div class="row wrap" id="sim" style="gap:10px;margin-top:10px"></div></div>`;
    const sim = () => { $('#sim', el).innerHTML = $$('tr[data-s]', el).map((tr) => { const v = (k) => +$(`[data-k="${k}"]`, tr).value; const f = Math.round(Math.max(v('base_fare') + 11 * v('per_km') + 35 * v('per_minute'), v('minimum_fare')) + v('booking_fee')); return `<span class="badge gray">${SERVICE[tr.dataset.s]} <b>${money(Math.round(f / 500) * 500)}</b></span>`; }).join(''); };
    sim(); $$('input', el).forEach((i) => i.addEventListener('input', sim));
    $$('[data-save]', el).forEach((b) => b.addEventListener('click', async () => {
      const tr = b.closest('tr'); const v = (k) => +$(`[data-k="${k}"]`, tr).value;
      await api('PUT', '/super/pricing', { service: tr.dataset.s, zoneId: null, baseFare: v('base_fare'), perKm: v('per_km'), perMinute: v('per_minute'), minimumFare: v('minimum_fare'), bookingFee: v('booking_fee'), commissionPct: v('commission_pct'), maxSurge: v('max_surge') });
      toast('✓');
    }));
  }

  async function zones(el) {
    const r = await api('GET', '/super/zones');
    const tb = table(r.zones, [{ label: 'Code', render: (z) => `<b>${esc(z.code)}</b>` }, { label: L('Nom', 'Name'), key: 'name' }, { label: L('Ville', 'City'), key: 'city' },
      { label: L('Centre', 'Center'), render: (z) => `<span class="small muted">${z.center_lat.toFixed(4)}, ${z.center_lng.toFixed(4)}</span>` }, { label: L('Rayon', 'Radius'), render: (z) => (z.radius_m / 1000).toFixed(1) + ' km' },
      { label: L('Active', 'Active'), render: (z) => `<label class="toggle"><input type="checkbox" data-z="${z.id}" ${z.is_active ? 'checked' : ''}><span></span></label>` }]);
    el.innerHTML = `<div class="grid-2"><div>${tb.html}</div><div class="card" style="padding:0;overflow:hidden;position:relative;min-height:420px"><div class="map-wrap" style="position:absolute;inset:0"><div class="map-canvas" id="map"></div></div></div></div>`;
    $$('[data-z]', el).forEach((c) => c.addEventListener('change', () => api('PATCH', `/super/zones/${c.dataset.z}`, { isActive: c.checked })));
    CG.mountMap($('#map', el), { center: { lat: 9.6, lng: -13.6 }, zoom: 11, mapFraction: .6, drivers: r.zones.map((z) => ({ lat: z.center_lat, lng: z.center_lng, busy: !z.is_active })) });
  }

  async function settings(el) {
    const r = await api('GET', '/super/settings');
    el.innerHTML = `<div class="grid-2">${r.settings.map((s) => `<div class="card"><div class="row between"><b>${esc(s.key)}</b><span class="tiny muted">${esc(s.description || '')}</span></div>
      <textarea class="input" data-key="${s.key}" rows="6" style="margin-top:10px;font-family:ui-monospace,monospace;font-size:12.5px">${esc(JSON.stringify(s.value, null, 2))}</textarea>
      <button class="btn sm" data-save="${s.key}" style="margin-top:8px">${CG.t('save')}</button></div>`).join('')}</div>`;
    $$('[data-save]', el).forEach((b) => b.addEventListener('click', async () => {
      try { const value = JSON.parse($(`[data-key="${b.dataset.save}"]`, el).value); await api('PUT', `/super/settings/${b.dataset.save}`, { value }); toast('✓'); }
      catch (err) { toast(L('JSON invalide : ', 'Invalid JSON: ') + err.message); }
    }));
  }

  async function audit(el) {
    const r = await api('GET', '/super/audit');
    el.innerHTML = table(r.entries, [{ label: L('Quand', 'When'), render: (a) => `${CG.date(a.created_at)} ${CG.time(a.created_at)}` }, { label: L('Qui', 'Who'), key: 'actor_name' },
      { label: 'Action', render: (a) => `<span class="badge gray">${esc(a.action)}</span>` }, { label: L('Objet', 'Entity'), render: (a) => `${esc(a.entity_type)} <span class="tiny muted">${esc(a.entity_id || '')}</span>` }, { label: 'IP', render: (a) => `<span class="small muted">${esc(a.ip || '')}</span>` }]).html;
  }

  async function system(el) {
    const s = await api('GET', '/super/system');
    const ok = (v) => (v === true || (typeof v === 'string' && v !== 'console') ? '<span class="badge">✓ OK</span>' : v === 'in-memory' ? '<span class="badge amber">in-memory</span>' : '<span class="badge red">✗</span>');
    el.innerHTML = `<div class="kpis">${kpi('PostgreSQL', s.database.ok ? '✓' : '✗', `<div class="delta">${esc(s.database.version || '')}</div>`)}${kpi('Redis', s.redis === true ? '✓' : esc(String(s.redis)))}${kpi(L('Environnement', 'Environment'), esc(s.environment))}${kpi('Uptime', Math.round(s.uptimeS / 3600) + ' h')}</div>
      <div class="card" style="margin-top:16px"><b>${L('Intégrations', 'Integrations')}</b><div class="list" style="margin-top:6px">
        ${[['Google Maps (serveur)', s.integrations.googleMaps], ['Google Maps (navigateur)', s.integrations.browserMapsKey], ['Firebase (FCM + Storage)', s.integrations.firebase], ['Orange Money Web Payment', s.integrations.orangeMoney],
          [`MTN MoMo Collections (${esc(s.momoTarget)})`, s.integrations.mtnMomo], ['MTN MoMo Disbursements', s.integrations.mtnDisbursement], [`SMS (${esc(s.integrations.sms)})`, s.integrations.sms]]
          .map(([l, v]) => `<div class="list-item"><span class="grow">${l}</span>${ok(v)}</div>`).join('')}</div></div>`;
  }

  CGConsole.start({
    brand: L('Panneau Super Admin', 'Super Admin Panel'), home: 'roles',
    nav: [
      { section: L('Accès', 'Access') },
      { id: 'roles', label: L('Rôles & permissions', 'Roles & permissions'), icon: 'lock', perm: 'roles.manage', render: roles },
      { id: 'staff', label: L('Équipe', 'Staff'), icon: 'users', perm: 'roles.manage', render: staff },
      { section: L('Plateforme', 'Platform') },
      { id: 'pricing', label: L('Tarification', 'Pricing'), icon: 'tag', perm: 'pricing.manage', render: pricing },
      { id: 'zones', label: L('Zones de service', 'Service zones'), icon: 'map', perm: 'zones.manage', render: zones },
      { id: 'settings', label: L('Paramètres', 'Settings'), icon: 'settings', perm: 'settings.manage', render: settings },
      { section: L('Conformité', 'Compliance') },
      { id: 'audit', label: L('Journal d\'audit', 'Audit log'), icon: 'doc', perm: 'audit.read', render: audit },
      { id: 'system', label: L('Santé du système', 'System health'), icon: 'zap', perm: 'settings.manage', render: system },
      { id: 'admin', label: L('Ouvrir le tableau Admin →', 'Open Admin dashboard →'), icon: 'grid', render: () => { location.href = '/admin/'; } },
    ],
  });
})();
