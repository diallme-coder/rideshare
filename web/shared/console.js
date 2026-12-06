/* Shared desktop console shell for the Merchant Portal, Admin Dashboard and Super Admin Panel. */
(function () {
  'use strict';
  const { t, esc, icons, logo, api, toast, $, $$, state, avatar } = CG;
  const en = () => state.lang === 'en';

  const STATUS = {
    completed: ['', '✓ Terminée', '✓ Completed'], in_progress: ['blue', 'En cours', 'In progress'], accepted: ['blue', 'Acceptée', 'Accepted'],
    driver_arriving: ['blue', 'En approche', 'Arriving'], arrived: ['blue', 'Arrivé', 'Arrived'], searching: ['amber', 'Recherche', 'Searching'], requested: ['amber', 'Réservée', 'Reserved'],
    cancelled_by_customer: ['gray', 'Annulée client', 'Cancelled (rider)'], cancelled_by_driver: ['gray', 'Annulée chauffeur', 'Cancelled (driver)'], cancelled_by_admin: ['gray', 'Annulée admin', 'Cancelled (admin)'],
    no_driver_found: ['red', 'Sans chauffeur', 'No driver'], approved: ['', 'Approuvé', 'Approved'], under_review: ['amber', 'À vérifier', 'To review'], pending_documents: ['gray', 'Documents manquants', 'Docs missing'],
    suspended: ['red', 'Suspendu', 'Suspended'], rejected: ['red', 'Refusé', 'Rejected'], pending: ['amber', 'En attente', 'Pending'], active: ['', 'Actif', 'Active'],
    open: ['amber', 'Ouvert', 'Open'], investigating: ['blue', 'En cours', 'Investigating'], awaiting_reply: ['gray', 'Attente réponse', 'Awaiting reply'], resolved: ['', 'Résolu', 'Resolved'], escalated: ['red', 'Escaladé', 'Escalated'],
    succeeded: ['', 'Réussi', 'Succeeded'], failed: ['red', 'Échoué', 'Failed'], processing: ['blue', 'En cours', 'Processing'], refunded: ['gray', 'Remboursé', 'Refunded'], partially_refunded: ['gray', 'Remb. partiel', 'Part. refunded'],
    paid: ['', 'Payé', 'Paid'], requested_payout: ['amber', 'Demandé', 'Requested'], preparing: ['blue', 'En préparation', 'Preparing'], ready: ['', 'Prête', 'Ready'], picked_up: ['blue', 'En livraison', 'Out for delivery'], delivered: ['', 'Livrée', 'Delivered'],
    in_review: ['blue', 'En examen', 'In review'], info_requested: ['amber', 'Infos demandées', 'Info requested'], withdrawn: ['gray', 'Retiré', 'Withdrawn'], banned: ['red', 'Banni', 'Banned'],
    urgent: ['red', 'Urgent', 'Urgent'], high: ['amber', 'Haute', 'High'], normal: ['gray', 'Normale', 'Normal'], low: ['gray', 'Basse', 'Low'],
  };
  const badge = (s, override) => { const [c, fr, enl] = STATUS[override || s] || ['gray', s, s]; return `<span class="badge ${c}">${esc(en() ? enl : fr)}</span>`; };
  const SERVICE = { moto_taxi: 'Moto', ride_car: 'Taxi', ride_comfort: 'Confort', tricycle: 'Tricycle', package: 'Colis', food: 'Repas', shopping: 'Courses' };
  const CHANNEL = { app: 'App', web: 'Web', sms: 'SMS', ussd: 'USSD', call_center: en() ? 'Call center' : 'Centre d\'appels' };
  const PAY = { cash: en() ? 'Cash' : 'Espèces', orange_money: 'Orange Money', mtn_momo: 'MTN MoMo', wallet: en() ? 'Wallet' : 'Portefeuille' };
  const payChip = (m) => `<span class="badge" style="${m === 'orange_money' ? 'background:#000;color:#FF7900' : m === 'mtn_momo' ? 'background:#FFCB05;color:#000' : m === 'wallet' ? 'background:var(--forest);color:#fff' : ''}">${esc(PAY[m] || m)}</span>`;

  function table(rows, cols, { empty = '—', onRow } = {}) {
    const html = `<div class="tbl-wrap"><table class="tbl"><thead><tr>${cols.map((c) => `<th style="${c.align ? 'text-align:' + c.align : ''}">${esc(c.label)}</th>`).join('')}</tr></thead>
      <tbody>${rows.length ? rows.map((r, i) => `<tr data-i="${i}" style="${onRow ? 'cursor:pointer' : ''}">${cols.map((c) => `<td style="${c.align ? 'text-align:' + c.align : ''}">${c.render ? c.render(r) : esc(r[c.key])}</td>`).join('')}</tr>`).join('')
        : `<tr><td colspan="${cols.length}" class="empty">${esc(empty)}</td></tr>`}</tbody></table></div>`;
    return { html, bind: (el) => onRow && $$('tbody tr[data-i]', el).forEach((tr) => tr.addEventListener('click', () => onRow(rows[+tr.dataset.i]))) };
  }
  const kpi = (labelTxt, value, extra = '', cls = '') => `<div class="kpi ${cls}"><div class="label">${esc(labelTxt)}</div><div class="value num">${value}</div>${extra}</div>`;

  function start({ brand, nav, login = 'password', home, layout = 'sidebar' }) {
    const app = document.getElementById('app');
    const session = () => CG.session();

    function renderLogin(usePassword = false) {
      const mode = usePassword ? 'password' : login;
      app.innerHTML = `<div style="min-height:100vh;display:grid;place-items:center;background:radial-gradient(900px 500px at 20% 0%,#DDF1E5,var(--bg))">
        <form class="card" id="f" style="width:min(420px,92vw);padding:28px">${logo(38)}<h2 style="margin:22px 0 4px">${esc(brand)}</h2>
        <p class="muted small" style="margin-bottom:18px">${mode === 'otp' ? (en() ? 'Sign in with your phone number' : 'Connectez-vous avec votre numéro') : (login === 'otp' ? (en() ? 'Sign in with a password' : 'Connexion avec mot de passe') : (en() ? 'Staff sign-in' : 'Connexion équipe'))}</p>
        ${mode === 'otp' ? `<div class="field"><label>${t('phone_number')}</label><input class="input" id="login" placeholder="622 30 00 01"></div><div class="field hidden" id="code-f" style="margin-top:10px"><label>Code</label><input class="input" id="code" inputmode="numeric"></div>`
          : `<div class="field"><label>${en() ? 'Email or phone' : 'Email ou téléphone'}</label><input class="input" id="login" placeholder="admin@demo.gn" autocomplete="username"></div>
             <div class="field" style="margin-top:10px"><label>${en() ? 'Password' : 'Mot de passe'}</label><input class="input" id="password" type="password" autocomplete="current-password"></div>`}
        <button class="btn block" style="margin-top:18px">${en() ? 'Sign in' : 'Se connecter'}</button>
        ${mode === 'otp' ? `<button type="button" class="btn ghost block" id="use-pw" style="margin-top:8px">${en() ? 'Sign in with a password' : 'Se connecter avec un mot de passe'}</button>` : ''}
        <button type="button" class="btn ghost block" id="demo" style="margin-top:8px">${en() ? 'Explore the demo' : 'Explorer la démo'}</button></form></div>`;
      let otpStep = 0;
      $('#f').addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          if (mode === 'otp') {
            if (!otpStep) { const r = await api('POST', '/auth/otp/request', { phone: $('#login').value }); $('#code-f').classList.remove('hidden'); if (r.devCode) $('#code').value = r.devCode; otpStep = 1; return; }
            CG.setSession(await api('POST', '/auth/otp/verify', { phone: $('#login').value, code: $('#code').value, role: 'merchant_owner' }));
          } else {
            CG.setSession(await api('POST', '/auth/login', { login: $('#login').value, password: $('#password').value }));
          }
          boot();
        } catch (err) { toast(err.message); }
      });
      $('#use-pw')?.addEventListener('click', () => renderLogin(true));
      $('#demo').addEventListener('click', () => { CG.enableDemo(); demoSession(); boot(); });
    }
    function demoSession() {
      const role = window.CG_APP === 'super' ? 'super_admin' : window.CG_APP === 'admin' ? 'admin' : 'merchant_owner';
      CG.setSession({ user: { id: 'demo', fullName: role === 'merchant_owner' ? 'Fatoumata Sylla' : role === 'admin' ? 'Boubacar Fofana' : 'Kadija Sacko', role }, accessToken: 'demo' });
    }

    let perms = new Set();
    async function boot() {
      if (state.demo && !session()) demoSession();
      if (!session()) return renderLogin();
      try { const me = await api('GET', '/me'); perms = new Set(me.permissions || []); } catch { CG.setSession(null); return renderLogin(); }
      window.addEventListener('hashchange', route);
      route();
    }
    function allowed(item) { return !item.perm || state.demo || [].concat(item.perm).some((p) => perms.has(p)); }

    async function route() {
      const [id, ...args] = location.hash.replace(/^#\/?/, '').split('/');
      const items = nav.filter((n) => !n.section && allowed(n));
      const current = items.find((n) => n.id === id) || items.find((n) => n.id === home) || items[0];
      const u = session()?.user;
      if (!u) return renderLogin();
      if (layout === 'topnav') return renderTopnav(items, current, args, u);
      app.innerHTML = `<div class="console">
        <aside class="sidebar"><div class="brand">${logo(30, true)}</div>
          ${nav.map((n) => n.section ? `<div class="section">${esc(n.section)}</div>` : allowed(n) ? `<a href="#/${n.id}" class="${n === current ? 'active' : ''}">${icons[n.icon] || ''}<span>${esc(n.label)}</span>${n.count ? `<span class="count" data-count="${n.id}"></span>` : ''}</a>` : '').join('')}
          <div style="margin-top:auto;padding-top:16px" class="row">${avatar(u.fullName, 'sm')}<div class="grow small" style="color:#fff"><b>${esc(u.fullName)}</b><div class="tiny" style="color:#86A797">${esc(u.jobTitle ? CG.jobTitleName(u.jobTitle) : CG.roleName(u.role || ''))}</div></div>
            <button class="icon-btn" id="logout" style="width:34px;height:34px;background:rgba(255,255,255,.08);color:#fff;box-shadow:none" title="${t('logout')}">${icons.logout}</button></div>
        </aside>
        <main class="main"><div class="main-head"><h1>${esc(current.label)}</h1><div class="row" id="head-actions">
          <div class="seg"><button data-l="fr" class="${state.lang === 'fr' ? 'active' : ''}">FR</button><button data-l="en" class="${state.lang === 'en' ? 'active' : ''}">EN</button></div>
          ${state.demo ? `<span class="badge amber">${t('demo_mode')}</span>` : ''}</div></div><div id="page"></div></main></div>`;
      $('#logout').addEventListener('click', () => { CG.setSession(null); CG.store.del('demo'); location.hash = ''; location.reload(); });
      $$('.main-head .seg button').forEach((b) => b.addEventListener('click', () => { CG.setLang(b.dataset.l); route(); }));
      const page = $('#page');
      page.innerHTML = '<div class="empty">…</div>';
      try { await current.render(page, ...args); } catch (err) { console.error(err); page.innerHTML = `<div class="card empty">${esc(err.message)}</div>`; }
      nav.filter((n) => n.count).forEach(async (n) => { try { const c = await n.count(); const el = $(`[data-count="${n.id}"]`); if (el) { el.textContent = c; el.style.display = c ? '' : 'none'; } } catch { /* ignore */ } });
    }
    // Top menu + icon rail (merchant portal). Pages can hide the title with `title: false`.
    async function renderTopnav(items, current, args, u) {
      const pill = (n) => `<a href="#/${n.id}" class="mp-tab ${n === current ? 'active' : ''}">${icons[n.icon] || ''}<span>${esc(n.label)}</span>${n.count ? `<span class="count" data-count="${n.id}"></span>` : ''}</a>`;
      app.innerHTML = `<div class="mp">
        <aside class="mp-rail"><a class="mp-brandmark" href="#/" title="ConakryGo"><img src="/shared/icon.svg" alt="ConakryGo"></a>
          ${items.map((n) => `<a href="#/${n.id}" class="mp-ic ${n === current ? 'active' : ''}" title="${esc(n.label)}" aria-label="${esc(n.label)}">${icons[n.icon] || ''}</a>`).join('')}
          <span class="grow"></span><button class="mp-ic" id="logout" title="${t('logout')}" aria-label="${t('logout')}">${icons.logout}</button></aside>
        <div class="mp-main">
          <header class="mp-top"><div class="mp-brand">${logo(26)}<span class="mp-brand-name">${esc(brand)}</span></div>
            <nav class="mp-tabs">${items.map(pill).join('')}</nav>
            <div class="mp-actions"><div class="seg"><button data-l="fr" class="${state.lang === 'fr' ? 'active' : ''}">FR</button><button data-l="en" class="${state.lang === 'en' ? 'active' : ''}">EN</button></div>
              ${state.demo ? `<span class="badge amber">${t('demo_mode')}</span>` : ''}
              <div class="mp-user">${avatar(u.fullName, 'sm')}<div class="mp-user-txt"><b>${esc(u.fullName)}</b><span>${esc(u.jobTitle ? CG.jobTitleName(u.jobTitle) : CG.roleName(u.role || ''))}</span></div></div>
              <button class="mp-ic mp-logout-m" id="logout2" title="${t('logout')}" aria-label="${t('logout')}">${icons.logout}</button></div></header>
          ${current.title === false ? '' : `<div class="mp-head"><h1>${esc(current.label)}</h1></div>`}
          <div id="page" class="mp-page"></div></div></div>`;
      ['#logout', '#logout2'].forEach((sel) => $(sel).addEventListener('click', () => { CG.setSession(null); CG.store.del('demo'); location.hash = ''; location.reload(); }));
      $$('.mp-actions .seg button').forEach((b) => b.addEventListener('click', () => { CG.setLang(b.dataset.l); route(); }));
      const page = $('#page');
      page.innerHTML = '<div class="empty">…</div>';
      try { await current.render(page, ...args); } catch (err) { console.error(err); page.innerHTML = `<div class="card empty">${esc(err.message)}</div>`; }
      nav.filter((n) => n.count).forEach(async (n) => { try { const c = await n.count(); $$(`[data-count="${n.id}"]`).forEach((el) => { el.textContent = c; el.style.display = c ? '' : 'none'; }); } catch { /* ignore */ } });
    }

    document.addEventListener('DOMContentLoaded', boot);
    return { route, perms: () => perms };
  }

  window.CGConsole = { start, table, kpi, badge, payChip, SERVICE, CHANNEL, PAY, en };
})();
