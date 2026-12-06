/* ConakryGo Super Admin Panel: roles & permissions, staff, pricing, zones, settings, audit, system health. */
(function () {
  'use strict';
  const { money, esc, api, toast, modal, $, $$, avatar, icons } = CG;
  const { table, kpi, badge, SERVICE, en } = CGConsole;
  const L = (fr, e) => (en() ? e : fr);
  const ROLE_LABEL = new Proxy({}, { get: (_t, r) => CG.roleName(r) });

  async function roles(el) {
    const r = await api('GET', '/super/roles');
    const staffRoles = r.staffRoles || CG.STAFF_ROLES;
    const groups = {};
    Object.keys(r.permissions).forEach((p) => { if (p.startsWith('merchant.own')) return; const g = p.split('.')[0]; (groups[g] = groups[g] || []).push(p); });
    const appRoles = Object.keys(CG.ROLES).filter((x) => !staffRoles.includes(x));
    el.innerHTML = `<h3 style="margin-bottom:10px">${L('Rôles et niveaux d\'accès', 'Roles and access levels')}</h3>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px;margin-bottom:18px">
        ${staffRoles.map((x) => `<div class="card flat" style="padding:12px"><b class="small">${esc(CG.roleName(x))}</b><div class="tiny muted">${esc(CG.roleAccess(x))}</div>
          <div class="tiny" style="margin-top:6px"><span class="badge gray">${(r.matrix[x] || []).length} ${L('permissions', 'permissions')}</span> <span class="badge" style="background:var(--forest);color:#fff">${L('Console', 'Console')}</span></div></div>`).join('')}
        ${appRoles.map((x) => `<div class="card flat" style="padding:12px"><b class="small">${esc(CG.roleName(x))}</b><div class="tiny muted">${esc(CG.roleAccess(x))}</div>
          <div class="tiny" style="margin-top:6px"><span class="badge gray">${L('Application', 'App')}</span></div></div>`).join('')}
      </div>
      <p class="muted" style="margin-bottom:12px">${L('Cochez les permissions de chaque rôle. Les changements s\'appliquent en moins d\'une minute et sont journalisés.', 'Tick the permissions for each role. Changes apply within a minute and are audited.')}</p>
      <div class="tbl-wrap"><table class="tbl perm-grid"><thead><tr><th>${L('Permission', 'Permission')}</th>${staffRoles.map((x) => `<th title="${esc(CG.roleAccess(x))}">${esc(ROLE_LABEL[x])}<div class="tiny muted" style="font-weight:500;text-transform:none;letter-spacing:0">${esc(CG.roleAccess(x))}</div></th>`).join('')}</tr></thead><tbody>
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
      { label: L('Poste', 'Job title'), render: (s) => `<b class="small">${esc(s.job_title ? CG.jobTitleName(s.job_title) : CG.roleName(s.role))}</b>
        <div><button class="btn xs ghost" data-title="${s.id}" style="padding:2px 6px">${L('Modifier', 'Edit')}</button></div>` },
      { label: L('Rôle', 'Role'), render: (s) => `<select class="input" data-role="${s.id}" style="padding:6px 10px;width:auto">${CG.STAFF_ROLES.map((x) => `<option value="${x}" ${x === s.role ? 'selected' : ''}>${esc(ROLE_LABEL[x])}</option>`).join('')}</select>` },
      { label: L('Niveau d\'accès', 'Access level'), render: (s) => `<span class="small muted">${esc(CG.roleAccess(s.role))}</span>` },
      { label: L('Dernière connexion', 'Last login'), render: (s) => s.last_login_at ? `${CG.date(s.last_login_at)} ${CG.time(s.last_login_at)}` : '—' },
      { label: L('Statut', 'Status'), render: (s) => badge(s.status) },
      { label: '', render: (s) => (s.status === 'pending' ? `<a class="btn xs" href="/admin/#/approvals/open/staff">${L('En approbation', 'In approval')} →</a>`
        : `<button class="btn xs outline" data-toggle="${s.id}" data-st="${s.status}">${s.status === 'active' ? L('Suspendre', 'Suspend') : L('Réactiver', 'Reactivate')}</button>`) },
    ]);
    el.innerHTML = `<div class="row between" style="margin-bottom:12px"><p class="muted">${L('Comptes du personnel (connexion par mot de passe, 12 caractères minimum).', 'Staff accounts (password sign-in, 12+ characters).')}</p><button class="btn sm" id="add">${icons.plus.replace('<svg', '<svg style="width:16px;height:16px"')} ${L('Ajouter', 'Add')}</button></div>${tb.html}`;
    $$('[data-title]', el).forEach((b) => b.addEventListener('click', () => {
      const member = r.staff.find((x) => x.id === b.dataset.title);
      modal(`<h2>${L('Poste', 'Job title')}</h2><p class="small muted">${esc(member.full_name)} · ${L('rôle', 'role')} ${esc(CG.roleName(member.role))}</p>
        <div class="col" style="margin-top:12px"><select class="input" id="jt"><option value="">${L('— Même que le rôle —', '— Same as the role —')}</option>
          ${Object.entries(CG.JOB_TITLES).map(([k, j]) => `<option value="${k}" ${member.job_title === j.en ? 'selected' : ''}>${esc(en() ? j.en : j.fr)}</option>`).join('')}
          <option value="__other">${L('Autre…', 'Other…')}</option></select>
          <input class="input hidden" id="jto" maxlength="80" placeholder="${L('Intitulé du poste', 'Job title')}">
          <p class="tiny muted">${L('Le poste est un intitulé : l\'accès vient du rôle. Changer de poste ne change ni le rôle ni les permissions.', 'The job title is a label: access comes from the role. Changing it does not change the role or permissions.')}</p>
          <button class="btn" id="ok">${CG.t('save')}</button></div>`, {
        onMount: (m, close) => {
          $('#jt', m).addEventListener('change', () => $('#jto', m).classList.toggle('hidden', $('#jt', m).value !== '__other'));
          $('#ok', m).addEventListener('click', async () => {
            const v = $('#jt', m).value;
            const jobTitle = v === '__other' ? $('#jto', m).value.trim() : v || null;
            try { await api('PATCH', `/super/staff/${member.id}`, { jobTitle }); close(); staff(el); } catch (err) { toast(err.message); }
          });
        },
      });
    }));
    $$('[data-role]', el).forEach((s) => s.addEventListener('change', async () => { try { await api('PATCH', `/super/staff/${s.dataset.role}`, { role: s.value }); toast('✓'); } catch (err) { toast(err.message); } }));
    $$('[data-toggle]', el).forEach((b) => b.addEventListener('click', async () => {
      let reason;
      if (b.dataset.st === 'active') {
        reason = prompt(L('Motif de la suspension (envoyé à la personne) :', 'Suspension reason (sent to the person):'));
        if (!reason || reason.trim().length < 3) return;
      }
      try { await api('PATCH', `/super/staff/${b.dataset.toggle}`, { status: b.dataset.st === 'active' ? 'suspended' : 'active', reason }); toast(L('Message envoyé', 'Message sent')); staff(el); } catch (err) { toast(err.message); }
    }));
    $('#add', el).addEventListener('click', () => modal(`<h2>${L('Nouveau membre', 'New staff member')}</h2><div class="col" style="margin-top:12px">
      <input class="input" id="n" placeholder="${L('Nom complet', 'Full name')}"><input class="input" id="e" type="email" placeholder="email@conakrygo.gn"><input class="input" id="p" placeholder="${L('Téléphone', 'Phone')}">
      <label class="small bold" style="margin-top:4px">${L('Poste', 'Job title')}</label>
      <select class="input" id="jt"><option value="">${L('— Même que le rôle —', '— Same as the role —')}</option>
        <optgroup label="${L('Croissance', 'Growth')}">${['driver_success_manager', 'merchant_partnership_manager', 'customer_success_manager'].map((k) => `<option value="${k}">${esc(en() ? CG.JOB_TITLES[k].en : CG.JOB_TITLES[k].fr)}</option>`).join('')}</optgroup>
        <optgroup label="${L('Grande opération (300+ chauffeurs)', 'Large operation (300+ drivers)')}">${['fleet_manager', 'fraud_safety_officer', 'hr_manager', 'business_development_manager'].map((k) => `<option value="${k}">${esc(en() ? CG.JOB_TITLES[k].en : CG.JOB_TITLES[k].fr)}</option>`).join('')}</optgroup>
        <option value="__other">${L('Autre…', 'Other…')}</option></select>
      <input class="input hidden" id="jto" maxlength="80" placeholder="${L('Intitulé du poste', 'Job title')}">
      <div class="tiny muted" id="duties"></div>
      <label class="small bold" style="margin-top:4px">${L('Rôle dans le système (accès)', 'System role (access)')}</label>
      <select class="input" id="r">${CG.STAFF_ROLES.filter((x) => x !== 'super_admin').map((x) => `<option value="${x}">${esc(ROLE_LABEL[x])} — ${esc(CG.roleAccess(x))}</option>`).join('')}</select>
      <div class="tiny muted" id="extra"></div>
      <p class="tiny muted">${L('Le nouveau membre passe par les étapes d\'approbation de l\'équipe (contrat, validation par la direction) avant de pouvoir se connecter.', 'The new member goes through the staff approval steps (contract, management approval) before they can sign in.')}</p>
      <input class="input" id="pw" type="password" placeholder="${L('Mot de passe temporaire (12+)', 'Temporary password (12+)')}"><button class="btn" id="save">${L('Créer', 'Create')}</button></div>`, {
      onMount: (m, close) => {
        $('#jt', m).addEventListener('change', () => {
          const k = $('#jt', m).value, j = CG.JOB_TITLES[k];
          $('#jto', m).classList.toggle('hidden', k !== '__other');
          $('#duties', m).textContent = j ? (en() ? j.duties_en : j.duties_fr) : '';
          if (j) $('#r', m).value = j.role;
          $('#extra', m).textContent = j && j.extra.length ? `${L('Permissions ajoutées pour ce poste', 'Extra permissions for this job')} : ${j.extra.join(', ')}` : '';
        });
        $('#save', m).addEventListener('click', async () => {
        const k = $('#jt', m).value;
        const jobTitle = k === '__other' ? $('#jto', m).value.trim() || undefined : k || undefined;
        try {
          const res = await api('POST', '/super/staff', { fullName: $('#n', m).value, email: $('#e', m).value, phone: $('#p', m).value, role: $('#r', m).value, password: $('#pw', m).value, jobTitle });
          toast(res.application?.status === 'approved' ? L('Compte actif', 'Account active') : `${L('Dossier créé', 'File created')} ${res.application?.reference || ''}`);
          close(); staff(el);
        } catch (err) { toast(err.message); }
        });
      },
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

  // ---------------------------------------------------------------- approval steps per account type
  const ACCT = { customer: L('Clients', 'Customers'), driver: L('Chauffeurs', 'Drivers'), merchant: L('Marchands', 'Merchants'), staff: L('Équipe', 'Staff') };
  const STEP_PERMS = [
    ['drivers.verify', L('Vérification chauffeurs', 'Driver verification')], ['applications.legal_review', L('Équipe juridique', 'Legal team')],
    ['merchants.approve', L('Équipe marchands', 'Merchant team')], ['applications.approve', L('Administration (validation finale)', 'Administration (final approval)')],
    ['users.manage', L('Gestion des comptes', 'Account management')], ['roles.manage', L('Direction (super admin)', 'Management (super admin)')],
  ];
  async function steps(el, type = 'driver') {
    const r = await api('GET', '/admin/approval-steps');
    let rows = r.steps.filter((x) => x.account_type === type && x.is_active).map((x) => ({ stepKey: x.step_key, nameFr: x.name_fr, nameEn: x.name_en, permission: x.permission, slaHours: x.sla_hours, isActive: true }));
    const draw = () => {
      const total = rows.filter((x) => x.isActive).reduce((h, x) => h + (+x.slaHours || 0), 0);
      el.innerHTML = `<p class="muted" style="margin-bottom:12px">${L('Chaque nouveau compte passe ces étapes dans l\'ordre. Chaque étape est validée par l\'équipe indiquée. Le délai total est annoncé au demandeur dans le message « Dossier reçu ».', 'Each new account goes through these steps in order, each decided by the team shown. The total time is given to the applicant in the "Application received" message.')}</p>
        <div class="row wrap" style="gap:8px;margin-bottom:14px">${Object.entries(ACCT).map(([k, l]) => `<a class="chip ${k === type ? 'active' : ''}" href="#/steps/${k}">${l}</a>`).join('')}</div>
        <div class="card">
          ${rows.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>#</th><th>${L('Étape (FR)', 'Step (FR)')}</th><th>${L('Étape (EN)', 'Step (EN)')}</th><th>${L('Validée par', 'Decided by')}</th><th>${L('Délai (h)', 'Time (h)')}</th><th></th></tr></thead><tbody>
          ${rows.map((x, i) => `<tr><td class="num">${i + 1}</td>
            <td><input class="input" data-i="${i}" data-k="nameFr" value="${esc(x.nameFr)}" style="padding:7px"></td>
            <td><input class="input" data-i="${i}" data-k="nameEn" value="${esc(x.nameEn)}" style="padding:7px"></td>
            <td><select class="input" data-i="${i}" data-k="permission" style="padding:7px">${STEP_PERMS.map(([p, l]) => `<option value="${p}" ${p === x.permission ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
            <td><input class="input num" type="number" min="1" max="720" data-i="${i}" data-k="slaHours" value="${x.slaHours}" style="padding:7px;width:80px"></td>
            <td class="row" style="gap:4px"><button class="btn xs ghost" data-up="${i}" ${i ? '' : 'disabled'}>↑</button><button class="btn xs ghost" data-down="${i}" ${i < rows.length - 1 ? '' : 'disabled'}>↓</button><button class="btn xs ghost" data-del="${i}">✕</button></td></tr>`).join('')}
          </tbody></table></div>` : `<div class="empty">${type === 'customer' ? L('Aucune étape : le compte client est approuvé dès que le numéro est vérifié par SMS, et le message de bienvenue part aussitôt.', 'No step: a customer account is approved as soon as the phone number is verified, and the welcome message goes out at once.') : L('Aucune étape : les comptes sont approuvés automatiquement.', 'No step: accounts are approved automatically.')}</div>`}
          <div class="row" style="gap:8px;margin-top:12px"><button class="btn sm outline" id="add">${L('Ajouter une étape', 'Add a step')}</button><span class="grow"></span>
            <span class="small muted">${L('Délai total', 'Total time')} : <b>${total} h</b> (${Math.ceil(total / 24)} ${L('jours ouvrables', 'business days')})</span>
            <button class="btn sm" id="save">${CG.t('save')}</button></div></div>`;
      $$('[data-k]', el).forEach((inp) => inp.addEventListener('change', () => { rows[+inp.dataset.i][inp.dataset.k] = inp.dataset.k === 'slaHours' ? +inp.value : inp.value; draw(); }));
      $$('[data-up]', el).forEach((b) => b.addEventListener('click', () => { const i = +b.dataset.up; [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; draw(); }));
      $$('[data-down]', el).forEach((b) => b.addEventListener('click', () => { const i = +b.dataset.down; [rows[i + 1], rows[i]] = [rows[i], rows[i + 1]]; draw(); }));
      $$('[data-del]', el).forEach((b) => b.addEventListener('click', () => { rows.splice(+b.dataset.del, 1); draw(); }));
      $('#add', el).addEventListener('click', () => {
        const name = prompt(L('Nom de l\'étape (ex. Entretien téléphonique) :', 'Step name (e.g. Phone interview):'));
        if (!name) return;
        const key = name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30) || 'step';
        rows.push({ stepKey: /^[a-z]/.test(key) ? key : 's_' + key, nameFr: name, nameEn: name, permission: 'applications.approve', slaHours: 24, isActive: true });
        draw();
      });
      $('#save', el).addEventListener('click', async () => {
        try { await api('PUT', `/super/approval-steps/${type}`, { steps: rows }); toast(L('Étapes enregistrées', 'Steps saved')); steps(el, type); } catch (err) { toast(err.message); }
      });
    };
    draw();
  }

  CGConsole.start({
    brand: L('Panneau Super Admin', 'Super Admin Panel'), home: 'roles',
    nav: [
      { section: L('Accès', 'Access') },
      { id: 'roles', label: L('Rôles & permissions', 'Roles & permissions'), icon: 'lock', perm: 'roles.manage', render: roles },
      { id: 'staff', label: L('Équipe', 'Staff'), icon: 'users', perm: 'roles.manage', render: staff },
      { id: 'steps', label: L('Étapes d\'approbation', 'Approval steps'), icon: 'check', perm: 'roles.manage', render: steps },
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
