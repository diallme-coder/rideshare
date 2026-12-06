/* ConakryGo Merchant Portal: live orders, menu, analytics, payouts, store settings. */
(function () {
  'use strict';
  const { money, esc, icons, api, toast, modal, $, $$, compact, avatar } = CG;
  const { table, kpi, badge, payChip, en } = CGConsole;
  let poll = null;

  async function orders(el) {
    const [{ merchant }, { orders: list }] = await Promise.all([api('GET', '/merchant/me'), api('GET', '/merchant/orders')]);
    const cols = [
      ['pending', en() ? 'New' : 'Nouvelles'], ['accepted,preparing', en() ? 'Preparing' : 'En préparation'],
      ['ready', en() ? 'Ready for pickup' : 'Prêtes'], ['picked_up,delivered', en() ? 'Out / delivered' : 'En livraison / livrées'],
    ];
    const next = { pending: [['accepted', en() ? 'Accept' : 'Accepter', ''], ['rejected', en() ? 'Reject' : 'Refuser', 'outline']], accepted: [['preparing', en() ? 'Start preparing' : 'Préparer', '']], preparing: [['ready', en() ? 'Mark ready' : 'Prête', '']] };
    el.innerHTML = `
      <div class="card row between" style="margin-bottom:16px">
        <div class="row"><div style="width:52px;height:52px;border-radius:16px;background:linear-gradient(135deg,#F2A93B,#CE1126)"></div>
          <div><h3>${esc(merchant.name)}</h3><div class="small muted">${esc(merchant.landmark || merchant.address || '')} · ★ ${merchant.rating_avg}</div></div></div>
        <label class="row bold">${merchant.is_open ? (en() ? 'Open — accepting orders' : 'Ouvert — commandes acceptées') : (en() ? 'Closed' : 'Fermé')}<span class="toggle"><input type="checkbox" id="open" ${merchant.is_open ? 'checked' : ''}><span></span></span></label>
      </div>
      <div class="kanban">${cols.map(([st, title]) => { const items = list.filter((o) => st.split(',').includes(o.status)); return `<div class="col-k"><h4>${title}<span class="badge gray">${items.length}</span></h4>
        ${items.map((o) => `<div class="order-card">
          <div class="row between"><b>${esc(o.code)}</b><span class="tiny muted">${CG.time(o.created_at)}</span></div>
          <div class="small" style="margin:6px 0">${o.items.map((i) => `${i.quantity}× ${esc(i.name)}`).join('<br>')}</div>
          ${o.notes ? `<div class="tiny" style="background:#FEF3E2;padding:6px 8px;border-radius:8px;margin-bottom:6px">📝 ${esc(o.notes)}</div>` : ''}
          <div class="row between small"><span class="muted">${esc(o.customer_name)}</span><b class="num">${money(o.subtotal)}</b></div>
          <div class="row between" style="margin-top:6px">${payChip(o.payment_method)}${badge(o.status)}</div>
          ${o.rider_name ? `<div class="tiny muted" style="margin-top:6px">🛵 ${esc(o.rider_name)}</div>` : ''}
          ${o.complaints ? `<button class="btn xs ${o.open_complaints ? '' : 'outline'} block" data-complaints="${o.id}" style="margin-top:8px;${o.open_complaints ? 'background:#B8761A' : ''}">⚑ ${o.open_complaints ? (en() ? `Complaint to answer (${o.open_complaints})` : `Réclamation à traiter (${o.open_complaints})`) : (en() ? 'Complaints' : 'Réclamations')}</button>` : ''}
          ${(next[o.status] || []).length ? `<div class="row" style="gap:6px;margin-top:10px">${next[o.status].map(([s, l, c]) => `<button class="btn xs ${c} grow" data-id="${o.id}" data-s="${s}">${l}</button>`).join('')}</div>` : ''}
        </div>`).join('') || `<div class="tiny muted center" style="padding:20px">—</div>`}</div>`; }).join('')}</div>`;
    $('#open', el).addEventListener('change', async (e) => { await api('PATCH', '/merchant/me', { isOpen: e.target.checked }); orders(el); });
    $$('[data-complaints]', el).forEach((b) => b.addEventListener('click', () => orderComplaints(b.dataset.complaints, () => orders(el))));
    $$('[data-s]', el).forEach((b) => b.addEventListener('click', async () => {
      try { await api('POST', `/merchant/orders/${b.dataset.id}/status`, { status: b.dataset.s }); toast('✓'); orders(el); } catch (err) { toast(err.message); }
    }));
    clearInterval(poll);
    poll = setInterval(() => { if (location.hash.startsWith('#/orders') || location.hash === '') orders(el); else clearInterval(poll); }, 20000);
  }

  // Order details with the customer complaints attached; the merchant gives their side to support
  async function orderComplaints(id, refresh) {
    const r = await api('GET', '/merchant/orders/' + id);
    modal(`<div class="row between"><h2>${en() ? 'Order' : 'Commande'} ${esc(r.order.code)}</h2>${badge(r.order.status)}</div>
      <div class="small muted" style="margin-top:4px">${esc(r.order.customer_name)} · ${CG.date(r.order.created_at)} ${CG.time(r.order.created_at)}${r.order.rider_name ? ' · 🛵 ' + esc(r.order.rider_name) : ''}</div>
      <div class="small" style="margin-top:10px">${r.items.map((i) => `${i.quantity}× ${esc(i.name)}`).join('<br>')}</div>
      <div id="cmp">${CG.complaintsBlock(r.complaints)}</div>
      <div class="row" style="margin-top:14px"><span class="grow"></span><button class="btn ghost" data-close>${en() ? 'Close' : 'Fermer'}</button></div>`, {
      onMount: (m, close) => CG.bindComplaints($('#cmp', m), () => { close(); orderComplaints(id, refresh); refresh?.(); }),
    });
  }

  // ---------------------------------------------------------------- shared pieces (food delivery dashboard look)
  const L = (fr, enText) => (en() ? enText : fr);
  const pName = (p) => (en() ? p.name_en || p.name_fr : p.name_fr);
  const pDesc = (p) => (en() ? p.description_en || p.description_fr : p.description_fr) || '';
  const plateArt = '<svg viewBox="0 0 120 120" aria-hidden="true"><defs><radialGradient id="pl" cx="50%" cy="40%" r="60%"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#E9E4DD"/></radialGradient></defs><circle cx="60" cy="60" r="56" fill="url(#pl)"/><circle cx="60" cy="60" r="40" fill="#FFF7F0" stroke="#F1E6DA" stroke-width="2"/><path d="M38 66c6-14 38-14 44 0-8 8-36 8-44 0z" fill="#FF9A5A"/><circle cx="50" cy="58" r="5" fill="#FF4F6D"/><circle cx="64" cy="54" r="5" fill="#3BB273"/><circle cx="72" cy="61" r="4" fill="#FFC542"/></svg>';
  const thumb = (url, cls = 'mp-thumb') => (url ? `<img class="${cls}" src="${esc(url)}" alt="" loading="lazy">` : plateArt.replace('<svg', `<svg class="${cls}"`));
  const price = (p) => `${money(p.price)}${p.compare_at_price > p.price ? `<s>${money(p.compare_at_price)}</s>` : ''}`;
  const delta = (v) => `<span class="${v >= 0 ? 'mp-up' : 'mp-down'}">${v >= 0 ? '▲' : '▼'} ${v >= 0 ? '+' : ''}${v}%</span> <span class="muted tiny">${L('vs hier', 'vs yesterday')}</span>`;
  const NEXT = () => ({ pending: ['accepted', L('Accepter', 'Accept')], accepted: ['preparing', L('Préparer', 'Prepare')], preparing: ['ready', L('Prête', 'Ready')] });

  // KPI illustrations (pot, scooter, bag)
  const ART = {
    preparing: '<svg class="art" viewBox="0 0 120 120"><defs><linearGradient id="a1" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#FFB27A"/><stop offset="1" stop-color="#FF6B3D"/></linearGradient></defs><ellipse cx="60" cy="102" rx="40" ry="7" fill="#000" opacity=".08"/><path d="M24 54h72v26a20 20 0 0 1-20 20H44a20 20 0 0 1-20-20z" fill="url(#a1)"/><rect x="18" y="48" width="84" height="10" rx="5" fill="#E0532C"/><rect x="12" y="60" width="14" height="6" rx="3" fill="#E0532C"/><rect x="94" y="60" width="14" height="6" rx="3" fill="#E0532C"/><path d="M44 40c-4-6 4-10 0-16M60 40c-4-6 4-10 0-16M76 40c-4-6 4-10 0-16" stroke="#FFC9B2" stroke-width="4" fill="none" stroke-linecap="round"/><rect x="34" y="66" width="22" height="5" rx="2.5" fill="#fff" opacity=".45"/></svg>',
    out: '<svg class="art" viewBox="0 0 120 120"><defs><linearGradient id="a2" x1="0" x2="1"><stop offset="0" stop-color="#FF9A5A"/><stop offset="1" stop-color="#FF4F6D"/></linearGradient></defs><ellipse cx="60" cy="104" rx="44" ry="6" fill="#000" opacity=".08"/><circle cx="30" cy="88" r="14" fill="#2B2E3A"/><circle cx="30" cy="88" r="6" fill="#C9CDD6"/><circle cx="92" cy="88" r="14" fill="#2B2E3A"/><circle cx="92" cy="88" r="6" fill="#C9CDD6"/><path d="M28 84h34l10-26h14l8 30H60" fill="none" stroke="url(#a2)" stroke-width="10" stroke-linejoin="round"/><rect x="18" y="44" width="34" height="30" rx="6" fill="url(#a2)"/><rect x="24" y="52" width="22" height="4" rx="2" fill="#fff" opacity=".6"/><rect x="80" y="40" width="6" height="22" rx="3" fill="#2B2E3A"/><rect x="76" y="36" width="16" height="6" rx="3" fill="#2B2E3A"/></svg>',
    delivered: '<svg class="art" viewBox="0 0 120 120"><defs><linearGradient id="a3" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#FFB27A"/><stop offset="1" stop-color="#FF5A5F"/></linearGradient></defs><ellipse cx="60" cy="104" rx="38" ry="6" fill="#000" opacity=".08"/><path d="M28 42h64l-6 58H34z" fill="url(#a3)"/><path d="M44 46v-8a16 16 0 0 1 32 0v8" fill="none" stroke="#E0532C" stroke-width="6" stroke-linecap="round"/><circle cx="60" cy="72" r="16" fill="#fff"/><path d="M52 72l6 6 11-12" fill="none" stroke="#1FA463" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };

  // ---------------------------------------------------------------- Dashboard (home)
  async function dashboard(page) {
    const el = document.createElement('div'); page.replaceChildren(el); // fresh root: delegated listeners do not pile up
    const [d, { merchant }] = await Promise.all([api('GET', '/merchant/dashboard'), api('GET', '/merchant/me')]);
    let trend = 'monthly';
    const k = d.kpis;
    el.innerHTML = `<div class="mp-dash"><div class="mp-col">
        <div class="row" style="gap:14px;flex-wrap:wrap"><label class="mp-search grow" style="min-width:240px">${icons.search}<input id="q" placeholder="${L('Rechercher un plat, une commande…', 'Search dishes, orders…')}"></label>
          <label class="mp-pill" style="height:50px;padding:0 18px;background:#fff;box-shadow:var(--mp-shadow);color:var(--mp-ink)">${merchant.is_open ? L('Ouvert', 'Open') : L('Fermé', 'Closed')}<span class="toggle"><input type="checkbox" id="open" ${merchant.is_open ? 'checked' : ''}><span></span></span></label></div>
        <div class="mp-kpis">
          <div class="mp-kpi"><div class="n num">${String(k.preparing).padStart(2, '0')}</div><div class="l">${L('En préparation', 'Preparing')}</div><div class="d">${delta(k.preparing_delta)}</div>${ART.preparing}</div>
          <div class="mp-kpi"><div class="n num">${String(k.out + k.ready).padStart(2, '0')}</div><div class="l">${L('En livraison', 'Out for delivery')}</div><div class="d">${delta(k.out_delta)}</div>${ART.out}</div>
          <div class="mp-kpi"><div class="n num">${String(k.delivered).padStart(2, '0')}</div><div class="l">${L('Livrées aujourd’hui', 'Delivered today')}</div><div class="d">${delta(k.delivered_delta)}</div>${ART.delivered}</div></div>
        ${k.pending ? `<a class="card row between" href="#/orders" style="background:var(--mp-grad);color:#fff;padding:14px 18px"><b>${k.pending} ${L('nouvelle(s) commande(s) à accepter', 'new order(s) to accept')}</b><span>${L('Voir', 'Open')} →</span></a>` : ''}
        <div class="mp-row2">
          <div class="card"><div class="mp-title"><h3><span class="mp-dot"></span>${L('Suivi des livraisons', 'Delivery tracking')}</h3>
              ${d.deliveries.length ? `<select class="select input" id="dsel" style="width:auto;padding:6px 30px 6px 12px;border-radius:999px">${d.deliveries.map((x) => `<option value="${x.id}">${esc(x.code)}</option>`).join('')}</select>` : ''}</div>
            <div class="mp-map" id="dmap"></div>
            <div class="row between" style="margin-top:12px" id="dinfo"></div></div>
          <div class="card mp-trend"><div class="mp-title"><div><div class="muted small">${L('Tendance des commandes', 'Order trends')}</div><div id="tsum"></div></div>
              <div class="seg"><button data-t="monthly" class="active">${L('Mois', 'Monthly')}</button><button data-t="weekly">${L('Semaines', 'Weekly')}</button></div></div>
            <div id="tchart" style="margin-top:8px"></div></div></div>
        <div class="card"><div class="mp-title"><h3>${L('Articles populaires', 'Popular items')}</h3>
            <div class="row" style="gap:10px"><label class="mp-search sm">${icons.search}<input id="pq" placeholder="${L('Rechercher', 'Search')}"></label>
              <button class="btn sm" id="addMenu">${icons.plus.replace('<svg', '<svg style="width:16px;height:16px"')} ${L('Ajouter au menu', 'Add to menu')}</button></div></div>
          <div class="mp-foods" id="foods"></div></div>
      </div>
      <div class="mp-col">
        <div class="mp-side-map" id="smap"></div>
        <div class="card mp-recent"><div class="mp-title"><h3>${L('Commandes récentes', 'Recent orders')}</h3><a href="#/orders" class="small" style="color:var(--mp-accent);font-weight:700">${L('Tout voir', 'See all')}</a></div>
          <div id="recent" style="margin-top:6px"></div></div>
      </div></div>`;

    $('#open', el).addEventListener('change', async (e) => { await api('PATCH', '/merchant/me', { isOpen: e.target.checked }); dashboard(page); });

    // Delivery tracking: store → rider → customer, with an ETA
    const store = d.store.lat ? { lat: +d.store.lat, lng: +d.store.lng } : null;
    const dmap = await CG.mountMap($('#dmap', el), { center: store || undefined, zoom: 14, pickup: store || undefined });
    const showDelivery = (id) => {
      const x = d.deliveries.find((y) => y.id === id);
      if (!x) { $('#dinfo', el).innerHTML = `<span class="small muted">${L('Aucune livraison en cours pour le moment.', 'No delivery on the road right now.')}</span>`; return; }
      dmap?.update?.({ pickup: store, dropoff: { lat: +x.delivery_lat, lng: +x.delivery_lng }, driver: x.rider_lat ? { lat: +x.rider_lat, lng: +x.rider_lng } : null });
      $('#dinfo', el).innerHTML = `<div class="row">${avatar(x.rider_name || '?', 'sm')}<div><b class="small">${esc(x.rider_name || L('Livreur en attente', 'Waiting for a rider'))}</b><div class="tiny muted">${esc(x.delivery_address || '')}</div></div></div>
        <span class="mp-pill">${L('Arrivée estimée', 'Estimated time')} <b>${x.eta_min} min</b></span>`;
    };
    showDelivery(d.deliveries[0]?.id);
    $('#dsel', el)?.addEventListener('change', (e) => showDelivery(e.target.value));

    // Order trends (bars, current period highlighted)
    const drawTrend = () => {
      const rows = d.trends[trend];
      const max = Math.max(1, ...rows.map((r) => r.orders));
      const last = rows[rows.length - 1]; const prev = rows[rows.length - 2] || { orders: 0 };
      const ch = Math.round(((last.orders - prev.orders) / Math.max(1, prev.orders)) * 1000) / 10;
      const label = (r) => (trend === 'monthly' ? new Date(r.period + '-01').toLocaleDateString(en() ? 'en-GB' : 'fr-FR', { month: 'short' }) : CG.date(r.start));
      $('#tsum', el).innerHTML = `<b style="font-size:22px">${last.orders}</b> <span class="small muted">${L('commandes', 'orders')}</span> <span class="${ch >= 0 ? 'mp-up' : 'mp-down'}">${ch >= 0 ? '+' : ''}${ch}%</span> <span class="tiny muted">${trend === 'monthly' ? L('ce mois', 'this month') : L('cette semaine', 'this week')}</span>`;
      const W = 420; const H = 190; const bw = W / rows.length;
      $('#tchart', el).innerHTML = `<svg viewBox="0 0 ${W} ${H + 22}" width="100%" role="img" aria-label="${L('Commandes par période', 'Orders per period')}"><defs><linearGradient id="tg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#FF9A5A"/><stop offset="1" stop-color="#FF4F6D"/></linearGradient></defs>
        ${rows.map((r, i) => { const h = Math.max(4, (r.orders / max) * (H - 30)); const hot = i === rows.length - 1; return `<g><title>${label(r)} · ${r.orders}</title>
          <rect x="${i * bw + bw * 0.18}" y="${H - h}" width="${bw * 0.64}" height="${h}" rx="${bw * 0.25}" fill="${hot ? 'url(#tg)' : '#FFE3D6'}"/>
          ${hot ? `<g transform="translate(${Math.min(W - 70, Math.max(0, i * bw + bw / 2 - 35))},${Math.max(0, H - h - 30)})"><rect width="70" height="22" rx="11" fill="#1C1E26"/><text x="35" y="15" text-anchor="middle" style="fill:#fff;font-size:10.5px;font-weight:700">${r.orders} ${L('cmd', 'orders')}</text></g>` : ''}
          <text x="${i * bw + bw / 2}" y="${H + 16}" text-anchor="middle">${label(r)}</text></g>`; }).join('')}</svg>`;
    };
    drawTrend();
    $$('[data-t]', el).forEach((b) => b.addEventListener('click', () => { trend = b.dataset.t; $$('[data-t]', el).forEach((x) => x.classList.toggle('active', x === b)); drawTrend(); }));

    // Popular items
    const drawFoods = (q = '') => {
      const list = d.popular.filter((p) => !q || (pName(p) + ' ' + pDesc(p)).toLowerCase().includes(q));
      $('#foods', el).innerHTML = list.map((p) => `<div class="mp-food ${p.is_available ? '' : 'off'}" data-edit="${p.id}" tabindex="0" role="button" aria-label="${esc(pName(p))}">
          <div class="top"><span>🔥 ${p.sold} ${L('vendus', 'sold')}</span>${p.is_available ? '' : `<span class="badge gray">${L('Épuisé', 'Off')}</span>`}</div>
          <div class="img">${thumb(p.image_url, '')}</div><div class="name">${esc(pName(p))}</div><div class="desc">${esc(pDesc(p))}</div>
          <div class="foot"><span class="price num">${price(p)}</span><button class="add" data-edit="${p.id}">${icons.edit.replace('<svg', '<svg style="width:13px;height:13px"')} ${L('Modifier', 'Edit')}</button></div></div>`).join('')
        || `<div class="empty">${L('Aucun article. Ajoutez votre premier plat.', 'No items yet. Add your first dish.')}</div>`;
    };
    drawFoods();
    $('#pq', el).addEventListener('input', (e) => drawFoods(e.target.value.trim().toLowerCase()));
    $('#q', el).addEventListener('keydown', (e) => { if (e.key === 'Enter') { $('#pq', el).value = e.target.value; drawFoods(e.target.value.trim().toLowerCase()); $('#foods', el).scrollIntoView({ behavior: 'smooth', block: 'center' }); } });
    CG.on(el, 'click', '[data-edit]', (e, b) => { e.stopPropagation(); productEditor(d.popular.find((p) => p.id === b.dataset.edit), () => dashboard(page)); });
    $('#addMenu', el).addEventListener('click', () => productEditor(null, () => dashboard(page)));

    // Right column: map of customers waiting + recent orders
    const smap = await CG.mountMap($('#smap', el), { center: store || undefined, zoom: 13,
      drivers: d.deliveries.filter((x) => x.delivery_lat).map((x) => ({ lat: +x.delivery_lat, lng: +x.delivery_lng, busy: x.status === 'ready' })) });
    void smap;
    const next = NEXT();
    $('#recent', el).innerHTML = d.recent.map((o) => `<div class="ord"><div class="row between"><div class="row">${avatar(o.customer_name, 'sm')}<div><b class="small">${esc(o.customer_name)}</b>
        <div class="row" style="gap:6px;margin-top:2px"><span class="mp-code">${esc(o.code)}</span><span class="tiny muted">${CG.time(o.created_at)}</span></div></div></div>
        ${next[o.status] ? `<button class="btn xs" data-id="${o.id}" data-s="${next[o.status][0]}">${next[o.status][1]}</button>` : badge(o.status)}</div>
      <div class="items">${o.items.map((i) => `<div class="it">${thumb(i.image_url)}<span class="grow small"><b>${esc(i.name)}</b><div class="tiny muted">${L('Qté', 'Qty')}: ${i.quantity}</div></span><b class="small num">${money(i.line_total)}</b></div>`).join('')}</div></div>`).join('')
      || `<div class="empty small">${L('Pas encore de commandes.', 'No orders yet.')}</div>`;
    $$('#recent [data-s]', el).forEach((b) => b.addEventListener('click', async () => {
      try { await api('POST', `/merchant/orders/${b.dataset.id}/status`, { status: b.dataset.s }); toast('✓'); dashboard(page); } catch (err) { toast(err.message); }
    }));
    clearInterval(poll);
    poll = setInterval(() => { if (location.hash === '' || location.hash.startsWith('#/dashboard')) { if (!document.querySelector('.backdrop')) dashboard(page); } else clearInterval(poll); }, 30000);
  }

  // ---------------------------------------------------------------- Menu: product cards, categories, search
  async function menu(page) {
    const el = document.createElement('div'); page.replaceChildren(el); // fresh root: delegated listeners do not pile up
    const [{ products }, { categories }] = await Promise.all([api('GET', '/merchant/products'), api('GET', '/merchant/categories').catch(() => ({ categories: [] }))]);
    let cat = 'all'; let q = '';
    el.innerHTML = `<div class="row" style="gap:12px;flex-wrap:wrap"><label class="mp-search grow" style="min-width:240px">${icons.search}<input id="q" placeholder="${L('Rechercher un article', 'Search items')}"></label>
        <button class="btn" id="add">${icons.plus.replace('<svg', '<svg style="width:16px;height:16px"')} ${L('Ajouter au menu', 'Add to menu')}</button></div>
      <div class="chips" style="margin:16px 0 4px" id="cats"></div>
      <div class="mp-foods" id="grid"></div>`;
    const chips = [['all', L('Tout', 'All')], ...categories.map((c) => [c.id, en() ? c.name_en : c.name_fr]), ['off', L('Indisponibles', 'Unavailable')]];
    const draw = () => {
      $('#cats', el).innerHTML = chips.map(([id, n]) => `<button class="chip ${cat === id ? 'active' : ''}" data-cat="${id}">${esc(n)}</button>`).join('');
      const list = products.filter((p) => (cat === 'all' || (cat === 'off' ? !p.is_available : p.category_id === cat)) && (!q || (pName(p) + ' ' + pDesc(p)).toLowerCase().includes(q)));
      $('#grid', el).innerHTML = list.map((p) => `<div class="mp-food ${p.is_available ? '' : 'off'}" data-edit="${p.id}" tabindex="0" role="button" aria-label="${esc(pName(p))}">
          <div class="top"><span>${p.stock === null || p.stock === undefined ? '∞' : `${L('Stock', 'Stock')}: <b style="color:${p.stock < 5 ? 'var(--red)' : 'inherit'}">${p.stock}</b>`}</span>
            <label class="toggle" title="${L('Disponible', 'Available')}" data-stop><input type="checkbox" data-avail="${p.id}" ${p.is_available ? 'checked' : ''}><span></span></label></div>
          <div class="img">${thumb(p.image_url, '')}</div><div class="name">${esc(pName(p))}</div><div class="desc">${esc(pDesc(p))}</div>
          <div class="foot"><span class="price num">${price(p)}</span><button class="add" data-edit="${p.id}">${icons.edit.replace('<svg', '<svg style="width:13px;height:13px"')} ${L('Modifier', 'Edit')}</button></div></div>`).join('')
        || `<div class="empty">${L('Aucun article ici.', 'No items here.')}</div>`;
    };
    draw();
    $('#q', el).addEventListener('input', (e) => { q = e.target.value.trim().toLowerCase(); draw(); });
    CG.on(el, 'click', '[data-cat]', (_e, b) => { cat = b.dataset.cat; draw(); });
    CG.on(el, 'click', '[data-stop]', (e) => e.stopPropagation());
    CG.on(el, 'change', '[data-avail]', async (_e, c) => {
      await api('PATCH', `/merchant/products/${c.dataset.avail}`, { isAvailable: c.checked });
      const p = products.find((x) => x.id === c.dataset.avail); if (p) p.is_available = c.checked; draw(); toast('✓');
    });
    CG.on(el, 'click', '[data-edit]', (e, b) => { if (e.target.closest('[data-stop]')) return; e.stopPropagation(); productEditor(products.find((p) => p.id === b.dataset.edit), () => menu(page), categories); });
    CG.on(el, 'keydown', '.mp-food', (e, b) => { if (e.key === 'Enter') productEditor(products.find((p) => p.id === b.dataset.edit), () => menu(page), categories); });
    $('#add', el).addEventListener('click', () => productEditor(null, () => menu(page), categories));
  }

  // Resize a photo in the browser so uploads stay small on mobile data (≤ 800 px, JPEG, ≤ 290 KB)
  async function resizeImage(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error(L('Choisissez une photo JPG, PNG ou WebP.', 'Choose a JPG, PNG or WebP photo.'));
    if (file.size > 15 * 1024 * 1024) throw new Error(L('Photo trop lourde (15 Mo maximum).', 'Photo too large (15 MB max).'));
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error(L('Photo illisible.', 'Could not read this photo.'))); i.src = url; });
      const scale = Math.min(1, 800 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
      for (const qual of [0.85, 0.75, 0.65, 0.5, 0.4]) { const d = c.toDataURL('image/jpeg', qual); if (d.length * 0.75 < 290000) return d; }
      throw new Error(L('Photo trop détaillée, essayez une autre.', 'Photo too detailed, try another one.'));
    } finally { URL.revokeObjectURL(url); }
  }

  // Product editor with a live preview of the menu card and of what customers see in the app, before saving
  async function productEditor(product, done, categories) {
    if (!categories) categories = (await api('GET', '/merchant/categories').catch(() => ({ categories: [] }))).categories;
    const { merchant } = await api('GET', '/merchant/me');
    const p = product || {};
    const f = { nameFr: p.name_fr || '', nameEn: p.name_en || '', descFr: p.description_fr || '', descEn: p.description_en || '', price: p.price ?? '', was: p.compare_at_price ?? '',
      stock: p.stock ?? '', categoryId: p.category_id || '', available: p.is_available !== false, image: p.image_url || null, newImage: null, removeImage: false };
    let lang = CG.state.lang === 'en' ? 'en' : 'fr';
    const close = modal(`<div class="form">
        <div class="row between"><h2>${product ? L('Modifier l’article', 'Edit item') : L('Nouvel article', 'New item')}</h2><button class="btn ghost sm" data-close aria-label="${L('Fermer', 'Close')}">✕</button></div>
        <p class="small muted" style="margin:4px 0 14px">${L('Vérifiez l’aperçu à droite : c’est ce que vos clients verront.', 'Check the preview on the right: it is what your customers will see.')}</p>
        <div class="mp-drop" id="drop" tabindex="0" role="button" aria-label="${L('Ajouter une photo', 'Add a photo')}"></div>
        <input type="file" id="file" accept="image/jpeg,image/png,image/webp" hidden>
        <div class="row" style="gap:8px;margin-top:8px"><span class="tiny muted grow">${L('Photo carrée, plat bien éclairé. Réduite automatiquement.', 'Square photo, well-lit dish. Resized automatically.')}</span><button class="btn xs outline" id="rmimg" hidden>${L('Retirer la photo', 'Remove photo')}</button></div>
        <div class="mp-grid2" style="margin-top:14px"><div class="field"><label>Nom (FR) *</label><input class="input" id="nameFr" maxlength="100"></div><div class="field"><label>Name (EN)</label><input class="input" id="nameEn" maxlength="100"></div></div>
        <div class="mp-grid2"><div class="field"><label>Description (FR)</label><textarea class="input" id="descFr" rows="2" maxlength="500"></textarea></div><div class="field"><label>Description (EN)</label><textarea class="input" id="descEn" rows="2" maxlength="500"></textarea></div></div>
        <div class="mp-grid2"><div class="field"><label>${L('Prix (GNF)', 'Price (GNF)')} *</label><input class="input num" id="price" inputmode="numeric"></div>
          <div class="field"><label>${L('Ancien prix (promo, optionnel)', 'Was price (promo, optional)')}</label><input class="input num" id="was" inputmode="numeric"></div></div>
        <div class="mp-grid2"><div class="field"><label>${L('Catégorie', 'Category')}</label><select class="select input" id="categoryId"><option value="">—</option>${categories.map((c) => `<option value="${c.id}">${esc(en() ? c.name_en : c.name_fr)}</option>`).join('')}</select></div>
          <div class="field"><label>${L('Stock (vide = illimité)', 'Stock (empty = unlimited)')}</label><input class="input num" id="stock" inputmode="numeric"></div></div>
        <label class="row" style="margin:4px 0 12px"><span class="toggle"><input type="checkbox" id="available"><span></span></span>${L('Disponible à la commande', 'Available to order')}</label>
        <div class="err" id="err" role="alert"></div>
        <div class="row" style="gap:10px;margin-top:10px">${product ? `<button class="btn outline sm" id="del" style="color:var(--red)">${icons.trash.replace('<svg', '<svg style="width:15px;height:15px"')} ${L('Supprimer', 'Delete')}</button>` : ''}<span class="grow"></span>
          <button class="btn ghost" data-close>${L('Annuler', 'Cancel')}</button><button class="btn" id="save">${product ? L('Enregistrer', 'Save changes') : L('Ajouter au menu', 'Add to menu')}</button></div></div>
      <div class="preview"><div class="row between"><b>${L('Aperçu', 'Preview')}</b><div class="seg"><button data-pl="fr">FR</button><button data-pl="en">EN</button></div></div>
        <div class="tiny muted">${L('Carte du menu (portail)', 'Menu card (portal)')}</div><div id="pvCard" style="max-width:220px"></div>
        <div class="tiny muted">${L('Application client', 'Customer app')}</div><div class="mp-phone"><div class="screen-in" id="pvPhone"></div></div></div>`, {
      onMount: (m) => {
        m.classList.add('mp-editor');
        // Escape or leaving the page closes the editor
        const onKey = (e) => { if (e.key === 'Escape' && !e.target.closest('textarea')) close(); };
        const onNav = () => close();
        document.addEventListener('keydown', onKey); window.addEventListener('hashchange', onNav, { once: true });
        new MutationObserver((_, obs) => { if (!m.isConnected) { document.removeEventListener('keydown', onKey); window.removeEventListener('hashchange', onNav); obs.disconnect(); } }).observe(document.body, { childList: true });
        ['nameFr', 'nameEn', 'descFr', 'descEn', 'price', 'was', 'stock', 'categoryId'].forEach((k) => { $('#' + k, m).value = f[k]; });
        $('#available', m).checked = f.available;
        const img = () => (f.removeImage ? null : f.newImage || f.image);
        const num = (v) => (v === '' || v === null ? null : Math.round(+String(v).replace(/[^\d]/g, '')));
        const render = () => {
          const pv = { name_fr: f.nameFr || L('Nom du plat', 'Dish name'), name_en: f.nameEn || f.nameFr || 'Dish name', description_fr: f.descFr, description_en: f.descEn || f.descFr,
            price: num(f.price) || 0, compare_at_price: num(f.was), image_url: img(), is_available: f.available };
          const nm = lang === 'en' ? pv.name_en : pv.name_fr; const ds = lang === 'en' ? pv.description_en : pv.description_fr;
          $('#drop', m).innerHTML = img() ? `<img src="${esc(img())}" alt="">` : `<div>${icons.plus}<div class="bold" style="margin-top:6px">${L('Glissez une photo ici ou cliquez', 'Drop a photo here or click')}</div><div class="tiny">JPG · PNG · WebP</div></div>`;
          $('#rmimg', m).hidden = !img();
          $('#pvCard', m).innerHTML = `<div class="mp-food ${pv.is_available ? '' : 'off'}" style="cursor:default"><div class="top"><span>${L('Nouveau', 'New')}</span>${pv.is_available ? '' : `<span class="badge gray">${L('Épuisé', 'Off')}</span>`}</div>
            <div class="img">${thumb(pv.image_url, '')}</div><div class="name">${esc(nm)}</div><div class="desc">${esc(ds || '')}</div>
            <div class="foot"><span class="price num">${price(pv)}</span><span class="add">${icons.plus.replace('<svg', '<svg style="width:12px;height:12px"')} ${lang === 'en' ? 'Add' : 'Ajouter'}</span></div></div>`;
          $('#pvPhone', m).innerHTML = `<div class="hdr">${esc(merchant.name)}<small>${esc(merchant.landmark || merchant.address || '')} · ${merchant.prep_time_min || 20} min</small></div>
            <div class="ghost-row"></div>
            <div class="row-it" style="${pv.is_available ? '' : 'opacity:.5'}">${pv.image_url ? `<img src="${esc(pv.image_url)}" alt="">` : plateArt}
              <div class="grow" style="min-width:0"><b style="font-size:13px">${esc(nm)}</b>${ds ? `<div class="tiny muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(ds)}</div>` : ''}
                <div class="small num"><b>${money(pv.price)}</b>${pv.compare_at_price > pv.price ? ` <s class="muted tiny">${money(pv.compare_at_price)}</s>` : ''}</div></div>
              <button class="addbtn" tabindex="-1">${pv.is_available ? (lang === 'en' ? 'Add' : 'Ajouter') : (lang === 'en' ? 'Sold out' : 'Épuisé')}</button></div>
            <div class="ghost-row"></div>`;
          $$('[data-pl]', m).forEach((b) => b.classList.toggle('active', b.dataset.pl === lang));
        };
        render();
        ['nameFr', 'nameEn', 'descFr', 'descEn', 'price', 'was', 'stock', 'categoryId'].forEach((k) => $('#' + k, m).addEventListener('input', (e) => {
          f[k] = e.target.value; if (k === 'nameEn' || k === 'descEn') lang = 'en'; else if (k === 'nameFr' || k === 'descFr') lang = 'fr'; render();
        }));
        $('#available', m).addEventListener('change', (e) => { f.available = e.target.checked; render(); });
        $$('[data-pl]', m).forEach((b) => b.addEventListener('click', () => { lang = b.dataset.pl; render(); }));
        const pick = async (file) => {
          if (!file) return;
          $('#err', m).textContent = '';
          try { f.newImage = await resizeImage(file); f.removeImage = false; render(); } catch (err) { $('#err', m).textContent = err.message; }
        };
        const drop = $('#drop', m);
        drop.addEventListener('click', () => $('#file', m).click());
        drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#file', m).click(); } });
        $('#file', m).addEventListener('change', (e) => pick(e.target.files[0]));
        drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
        drop.addEventListener('dragleave', () => drop.classList.remove('over'));
        drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); pick(e.dataTransfer.files[0]); });
        $('#rmimg', m).addEventListener('click', () => { f.newImage = null; f.removeImage = true; render(); });
        $('#del', m)?.addEventListener('click', async () => {
          if (!confirm(L(`Supprimer « ${p.name_fr} » du menu ?`, `Delete "${p.name_en || p.name_fr}" from the menu?`))) return;
          try { await api('DELETE', `/merchant/products/${p.id}`); toast(L('Article supprimé', 'Item deleted')); close(); done?.(); } catch (err) { $('#err', m).textContent = err.message; }
        });
        $('#save', m).addEventListener('click', async (e) => {
          const pr = num(f.price); const was = num(f.was); const st = num(f.stock);
          const errs = [];
          if (!f.nameFr.trim()) errs.push(L('Le nom en français est obligatoire.', 'The French name is required.'));
          if (pr === null || !(pr > 0)) errs.push(L('Indiquez un prix.', 'Enter a price.'));
          if (was !== null && was <= pr) errs.push(L('L’ancien prix doit être plus élevé que le prix.', 'The was price must be higher than the price.'));
          if (errs.length) { $('#err', m).innerHTML = errs.map(esc).join('<br>'); return; }
          const body = { nameFr: f.nameFr.trim(), nameEn: f.nameEn.trim() || f.nameFr.trim(), descriptionFr: f.descFr.trim(), descriptionEn: f.descEn.trim() || f.descFr.trim(),
            price: pr, compareAtPrice: was, stock: st, categoryId: f.categoryId || null, isAvailable: f.available };
          e.target.disabled = true;
          try {
            const r = product ? await api('PATCH', `/merchant/products/${p.id}`, body) : await api('POST', '/merchant/products', body);
            if (f.newImage) await api('PUT', `/merchant/products/${r.product.id}/image`, { dataUrl: f.newImage });
            else if (f.removeImage && f.image) await api('DELETE', `/merchant/products/${r.product.id}/image`);
            toast(product ? L('Article mis à jour', 'Item updated') : L('Ajouté au menu', 'Added to the menu'));
            close(); done?.();
          } catch (err) { $('#err', m).textContent = err.message; e.target.disabled = false; }
        });
      },
    });
  }

  async function analytics(el) {
    const a = await api('GET', '/merchant/analytics?days=30');
    const s = a.summary;
    el.innerHTML = `<div class="kpis">${kpi(en() ? 'Sales (30 days)' : 'Ventes (30 jours)', money(s.sales), '', 'hero')}${kpi(en() ? 'Orders' : 'Commandes', s.orders, `<div class="delta">${s.delivered} ${en() ? 'delivered' : 'livrées'}</div>`)}
        ${kpi(en() ? 'Avg. prep time' : 'Préparation moy.', s.avg_prep_min.toFixed(1) + ' min')}${kpi(en() ? 'Rating' : 'Note', '★ ' + s.rating, `<div class="delta">${s.ratingCount} ${en() ? 'reviews' : 'avis'}</div>`)}
        ${kpi(en() ? 'Rejected / cancelled' : 'Refusées / annulées', s.lost, `<div class="delta down">${((s.lost / Math.max(1, s.orders)) * 100).toFixed(1)}%</div>`)}</div>
      <div class="grid-2" style="margin-top:16px">
        <div class="card"><b>${en() ? 'Daily sales' : 'Ventes par jour'}</b>${CG.lineChart([{ values: a.daily.map((d) => d.sales), color: '#23A35E' }], { labels: a.daily.map((d) => CG.date(d.day)) })}</div>
        <div class="card"><b>${en() ? 'Orders by hour' : 'Commandes par heure'}</b>${CG.barChart(a.ordersByHour.filter((h) => h.hour >= 7).map((h) => ({ label: h.hour % 3 ? '' : h.hour + 'h', value: h.orders })), { height: 200 })}</div></div>
      <div class="card" style="margin-top:16px"><b>${en() ? 'Best sellers' : 'Meilleures ventes'}</b><div class="list" style="margin-top:6px">${a.topProducts.map((p, i) => `<div class="list-item"><b style="width:22px">${i + 1}</b><span class="grow">${esc(p.name)}</span><span class="muted small">${p.qty}×</span><b class="num">${money(p.revenue)}</b></div>`).join('')}</div></div>`;
  }

  async function wallet(el) {
    const w = await api('GET', '/merchant/wallet');
    const tb = table(w.entries, [
      { label: 'Date', render: (e) => CG.date(e.created_at) }, { label: en() ? 'Description' : 'Libellé', key: 'memo' },
      { label: en() ? 'Amount' : 'Montant', align: 'right', render: (e) => `<b class="num" style="color:${e.direction === 'credit' ? 'var(--green-600)' : 'var(--red)'}">${e.direction === 'credit' ? '+' : '−'}${money(e.amount)}</b>` },
    ]);
    el.innerHTML = `<div class="grid-2"><div class="wallet-card"><div class="small" style="color:#C8E8D5">${en() ? 'Available for payout' : 'Disponible au retrait'}</div><div class="bal num">${money(w.balance)}</div>
        <div class="row" style="margin-top:14px"><button class="btn sm" style="background:#fff;color:var(--forest)" id="payout">${en() ? 'Withdraw to Orange Money' : 'Retirer vers Orange Money'}</button></div></div>
      <div class="card"><b>${en() ? 'Recent payouts' : 'Retraits récents'}</b><div class="list">${w.payouts.map((p) => `<div class="list-item"><span class="grow">${CG.date(p.created_at)}</span><b class="num">${money(p.amount)}</b>${badge(p.status, p.status === 'requested' ? 'requested_payout' : null)}</div>`).join('')}</div></div></div>
      <h3 style="margin:18px 0 10px">${en() ? 'Statement' : 'Relevé'}</h3>${tb.html}`;
    $('#payout', el).addEventListener('click', async () => { await api('POST', '/merchant/payouts', { amount: w.balance }); toast(en() ? 'Payout requested' : 'Retrait demandé'); });
  }

  async function store(el) {
    const { merchant: m } = await api('GET', '/merchant/me');
    const days = [['mon', 'Lundi', 'Monday'], ['tue', 'Mardi', 'Tuesday'], ['wed', 'Mercredi', 'Wednesday'], ['thu', 'Jeudi', 'Thursday'], ['fri', 'Vendredi', 'Friday'], ['sat', 'Samedi', 'Saturday'], ['sun', 'Dimanche', 'Sunday']];
    const hours = m.opening_hours || {};
    el.innerHTML = `<div class="grid-2"><div class="card col">
        <div class="field"><label>${en() ? 'Description' : 'Description'}</label><textarea class="input" id="desc" rows="3">${esc(m.description || '')}</textarea></div>
        <div class="row" style="gap:12px"><div class="field grow"><label>${en() ? 'Prep time (min)' : 'Préparation (min)'}</label><input class="input" id="prep" value="${m.prep_time_min}"></div>
          <div class="field grow"><label>${en() ? 'Minimum order (GNF)' : 'Commande minimum (GNF)'}</label><input class="input" id="min" value="${m.min_order || 0}"></div></div>
        <div class="row" style="gap:12px"><div class="field grow"><label>${en() ? 'Payout method' : 'Mode de retrait'}</label><select class="select input" id="pm"><option value="orange_money">Orange Money</option><option value="mtn_momo" ${m.payout_method === 'mtn_momo' ? 'selected' : ''}>MTN MoMo</option></select></div>
          <div class="field grow"><label>${en() ? 'Payout number' : 'Numéro de retrait'}</label><input class="input" id="pp" value="${esc(m.payout_phone || '')}"></div></div>
        <button class="btn" id="save">${CG.t('save')}</button></div>
      <div class="card"><b>${en() ? 'Opening hours' : 'Horaires d\'ouverture'}</b><div class="list" style="margin-top:6px">${days.map(([k, fr, enl]) => `<div class="list-item"><span class="grow">${en() ? enl : fr}</span>
        <input class="input" style="width:90px;padding:8px" data-o="${k}" value="${hours[k]?.[0]?.[0] || '08:00'}"> – <input class="input" style="width:90px;padding:8px" data-c="${k}" value="${hours[k]?.[0]?.[1] || '22:00'}"></div>`).join('')}</div>
        <p class="tiny muted">${en() ? 'Friday opening can be set after Jumu\'ah prayer.' : 'Le vendredi, ouverture possible après la prière du Jumu\'ah.'}</p></div></div>`;
    $('#save', el).addEventListener('click', async () => {
      const openingHours = Object.fromEntries(days.map(([k]) => [k, [[$(`[data-o="${k}"]`, el).value, $(`[data-c="${k}"]`, el).value]]]));
      await api('PATCH', '/merchant/me', { description: $('#desc', el).value, prepTimeMin: +$('#prep', el).value, minOrder: +$('#min', el).value, payoutMethod: $('#pm', el).value, payoutPhone: $('#pp', el).value, openingHours });
      toast('✓');
    });
  }

  CGConsole.start({
    brand: en() ? 'Merchant Portal' : 'Portail Marchand', login: 'otp', home: 'dashboard', layout: 'topnav',
    nav: [
      { id: 'dashboard', label: en() ? 'Dashboard' : 'Tableau de bord', icon: 'home', title: false, render: dashboard },
      { id: 'orders', label: en() ? 'Live orders' : 'Commandes', icon: 'list', render: orders, count: async () => (await api('GET', '/merchant/orders?status=pending')).orders.filter((o) => o.status === 'pending').length },
      { id: 'menu', label: en() ? 'Menu' : 'Menu', icon: 'grid', perm: 'merchant.own.menu', render: menu },
      { id: 'analytics', label: en() ? 'Analytics' : 'Statistiques', icon: 'chart', perm: 'merchant.own.analytics', render: analytics },
      { id: 'wallet', label: en() ? 'Payouts' : 'Paiements', icon: 'wallet', perm: 'merchant.own.analytics', render: wallet },
      { id: 'store', label: en() ? 'Store' : 'Ma boutique', icon: 'store', perm: 'merchant.own.manage', render: store },
    ],
  });
})();
