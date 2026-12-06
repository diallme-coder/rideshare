/* ConakryGo Merchant Portal: live orders, menu, analytics, payouts, store settings. */
(function () {
  'use strict';
  const { money, esc, icons, api, toast, modal, $, $$, compact } = CG;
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

  async function menu(el) {
    const { products } = await api('GET', '/merchant/products');
    const tb = table(products, [
      { label: en() ? 'Item' : 'Article', render: (p) => `<b>${esc(p.name_fr)}</b><div class="tiny muted">${esc(p.name_en)}</div>` },
      { label: en() ? 'Price' : 'Prix', render: (p) => `<input class="input num" style="width:130px;padding:8px" data-price="${p.id}" value="${p.price}">` },
      { label: 'Stock', render: (p) => p.stock === null || p.stock === undefined ? '<span class="muted">∞</span>' : `<b style="color:${p.stock < 5 ? 'var(--red)' : 'inherit'}">${p.stock}</b>` },
      { label: en() ? 'Available' : 'Disponible', render: (p) => `<label class="toggle"><input type="checkbox" data-avail="${p.id}" ${p.is_available ? 'checked' : ''}><span></span></label>` },
    ]);
    el.innerHTML = `<div class="row between" style="margin-bottom:14px"><p class="muted">${en() ? 'Names in French & English are shown to customers in their language.' : 'Les noms FR & EN sont affichés dans la langue du client.'}</p><button class="btn sm" id="add">${icons.plus.replace('<svg', '<svg style="width:16px;height:16px"')} ${en() ? 'Add item' : 'Ajouter'}</button></div>${tb.html}`;
    $$('[data-avail]', el).forEach((c) => c.addEventListener('change', async () => { await api('PATCH', `/merchant/products/${c.dataset.avail}`, { isAvailable: c.checked }); toast('✓'); }));
    $$('[data-price]', el).forEach((i) => i.addEventListener('change', async () => { await api('PATCH', `/merchant/products/${i.dataset.price}`, { price: Math.round(+i.value) }); toast('✓'); }));
    $('#add', el).addEventListener('click', () => modal(`<h2>${en() ? 'New item' : 'Nouvel article'}</h2>
      <div class="col" style="margin-top:12px"><input class="input" id="fr" placeholder="Nom (FR)"><input class="input" id="enn" placeholder="Name (EN)"><input class="input" id="price" inputmode="numeric" placeholder="${en() ? 'Price (GNF)' : 'Prix (GNF)'}">
      <button class="btn" id="save">${CG.t('save')}</button></div>`, { onMount: (m, close) => $('#save', m).addEventListener('click', async () => {
      await api('POST', '/merchant/products', { nameFr: $('#fr', m).value, nameEn: $('#enn', m).value || $('#fr', m).value, price: Math.round(+$('#price', m).value) }); close(); menu(el);
    }) }));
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
    brand: en() ? 'Merchant Portal' : 'Portail Marchand', login: 'otp', home: 'orders',
    nav: [
      { id: 'orders', label: en() ? 'Live orders' : 'Commandes en direct', icon: 'list', render: orders, count: async () => (await api('GET', '/merchant/orders?status=pending')).orders.filter((o) => o.status === 'pending').length },
      { id: 'menu', label: en() ? 'Menu & stock' : 'Menu & stock', icon: 'grid', perm: 'merchant.own.menu', render: menu },
      { id: 'analytics', label: en() ? 'Analytics' : 'Statistiques', icon: 'chart', perm: 'merchant.own.analytics', render: analytics },
      { id: 'wallet', label: en() ? 'Payouts' : 'Paiements', icon: 'wallet', perm: 'merchant.own.analytics', render: wallet },
      { id: 'store', label: en() ? 'Store settings' : 'Ma boutique', icon: 'store', perm: 'merchant.own.manage', render: store },
    ],
  });
  void compact;
})();
