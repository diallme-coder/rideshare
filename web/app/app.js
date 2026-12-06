/* ConakryGo — customer web app (mirrors the Flutter customer app). */
(function () {
  'use strict';
  const { t, money, esc, icons, serviceArt, logo, avatar, api, toast, modal, $, $$, mountMap, mountPickerMap, canPickOnMap, state } = CG;
  const root = document.getElementById('app');

  const DEFAULT_PICKUP = { lat: 9.5420, lng: -13.6730, address: 'Université Gamal Abdel Nasser', landmark: 'Dixinn' };
  const S = {
    booking: { pickup: null, dropoff: null, service: 'moto_taxi', payment: CG.store.get('payment', 'cash'), msisdn: '', promo: '', scheduledFor: null, when: 'now' },
    quotes: [], trip: null, driver: null, etaMin: 4, cart: { merchant: null, items: {} }, rt: null, map: null, me: null,
  };
  const SERVICE_LABEL = { moto_taxi: 'moto', ride_car: 'taxi', ride_comfort: 'comfort', tricycle: 'tricycle', package: 'package', food: 'food', shopping: 'shopping' };
  const label = (s) => t(SERVICE_LABEL[s] || s);

  // ------------------------------------------------------------------ router
  const routes = {};
  function route(name, fn) { routes[name] = fn; }
  function go(path) { if (location.hash !== '#' + path) location.hash = path; else render(); }
  function render() {
    const [name, ...args] = location.hash.replace(/^#\/?/, '').split('/');
    if (!CG.session() && name !== 'login') return go('/login');
    const fn = routes[name || 'home'] || routes.home;
    root.innerHTML = '';
    fn(...args);
    if (state.lowData) root.insertAdjacentHTML('afterbegin', `<div class="lowdata-banner" style="position:absolute;top:0;left:0;right:0;z-index:50">${icons.signal.replace('<svg', '<svg style="width:12px;height:12px;vertical-align:-1px"')} ${t('low_data')}</div>`);
  }
  window.addEventListener('hashchange', render);

  function tabbar(active) {
    const tab = (r, ic, k) => `<a href="#/${r}" class="${active === r ? 'active' : ''}">${icons[ic]}<span>${t(k)}</span></a>`;
    return `<nav class="tabbar">${tab('home', 'home', 'home')}${tab('activity', 'clock', 'activity')}${tab('wallet', 'wallet', 'wallet')}${tab('profile', 'user', 'profile')}</nav>`;
  }
  const screen = (html, { tab = null, cls = '' } = {}) => { root.innerHTML = `<div class="screen ${tab ? '' : 'no-tab'} ${cls}">${html}</div>${tab ? tabbar(tab) : ''}`; return root.firstElementChild; };
  const topbar = (title, back = 'home', right = '') => `<div class="topbar"><button class="icon-btn" data-back="${back}" aria-label="${t('back')}">${icons.back}</button><h2 class="grow">${esc(title)}</h2>${right}</div>`;
  function bindBack(el) { $$('[data-back]', el).forEach((b) => b.addEventListener('click', () => go('/' + b.dataset.back))); }

  // ------------------------------------------------------------------ saved places: home and work are always offered
  const L = (fr, en) => (state.lang === 'en' ? en : fr);
  const PLACE_ICON = { home: 'home', work: 'briefcase', other: 'pin' };
  const slotName = (kind) => (kind === 'home' ? L('Maison', 'Home') : L('Bureau', 'Work'));
  const smallIcon = (name, px = 15) => icons[name].replace('<svg', `<svg style="width:${px}px;height:${px}px"`);
  function withSlots(places) {
    const list = places.map((p) => ({ ...p, kind: p.kind || 'other' }));
    const slot = (k) => list.find((p) => p.kind === k) || { kind: k, label: slotName(k), empty: true };
    return [slot('home'), slot('work'), ...list.filter((p) => p.kind === 'other')];
  }
  function renamePlace(place, done) {
    modal(`<h2>${L('Renommer', 'Rename')}</h2><p class="small muted" style="margin-top:4px">${esc(place.address || '')}</p>
      <form id="rn" class="col" style="gap:12px;margin-top:14px">
        <input class="input lg" id="nm" maxlength="40" value="${esc(place.label)}" required>
        <div class="row" style="gap:8px"><button type="button" class="btn ghost grow" data-close>${L('Annuler', 'Cancel')}</button><button class="btn grow">${L('Enregistrer', 'Save')}</button></div>
      </form>`, {
      onMount: (m, close) => {
        const inp = $('#nm', m); inp.focus(); inp.select();
        $('#rn', m).addEventListener('submit', async (e) => {
          e.preventDefault();
          try { await api('PATCH', `/me/places/${place.id}`, { label: inp.value.trim() }); close(); toast(L('Nom enregistré', 'Name saved')); done(); } catch (err) { toast(err.message); }
        });
      },
    });
  }
  // "Choose on the map" row shown above search results when Google Maps is available
  const onMapRow = () => (canPickOnMap() ? `<button class="card row" id="onmap" style="width:100%;text-align:left;margin-bottom:12px;cursor:pointer">
      <div style="width:36px;height:36px;border-radius:12px;background:var(--green-50);color:var(--green-700);display:grid;place-items:center;flex:0 0 auto">${smallIcon('map', 19)}</div>
      <div class="grow"><b>${L('Choisir sur la carte', 'Choose on the map')}</b><div class="small muted">${L('Placez le pointeur sur le bon endroit', 'Put the pointer on the exact spot')}</div></div><span class="muted">›</span></button>` : '');
  // Opens the map with a centre pointer. onConfirm({ lat, lng, address, landmark }) runs when the customer confirms.
  function pickOnMap({ title, start, back, onConfirm }) {
    S.mapPick = { title, start: start || S.booking.pickup || DEFAULT_PICKUP, back, onConfirm };
    go('/mappick');
  }

  function confirmDelete(place, done) {
    const slot = place.kind !== 'other';
    modal(`<h2>${slot ? L('Effacer cette adresse ?', 'Clear this address?') : L('Supprimer ce lieu ?', 'Delete this place?')}</h2>
      <p class="small muted" style="margin-top:6px"><b>${esc(place.label)}</b> · ${esc(place.address)}</p>
      <div class="row" style="gap:8px;margin-top:16px"><button class="btn ghost grow" data-close>${L('Annuler', 'Cancel')}</button><button class="btn grow" id="yes" style="background:var(--danger,#C8102E)">${slot ? L('Effacer', 'Clear') : L('Supprimer', 'Delete')}</button></div>`, {
      onMount: (m, close) => $('#yes', m).addEventListener('click', async () => {
        try { await api('DELETE', `/me/places/${place.id}`); close(); done(); } catch (err) { toast(err.message); }
      }),
    });
  }

  // ------------------------------------------------------------------ login (phone + OTP)
  route('login', () => {
    const el = screen(`
      <div style="background:linear-gradient(180deg,#E3F4EA 0%,var(--bg) 60%);padding:56px 22px 22px;flex:1;display:flex;flex-direction:column">
        ${logo(40)}
        <div style="margin:40px 0 26px">
          <div class="flag-bar" style="margin-bottom:14px"><i></i><i></i><i></i></div>
          <h1 style="font-size:32px;line-height:1.1">${t('welcome')}</h1>
          <p class="muted" style="margin-top:8px;font-size:16px">${t('welcome_sub')}</p>
        </div>
        <div class="services" style="margin-bottom:26px">${['moto_taxi', 'ride_car', 'package'].map((s) => `<div class="service-tile" style="pointer-events:none"><div class="ill">${serviceArt[s]}</div>${label(s)}</div>`).join('')}</div>
        <form id="f-phone" class="col">
          <div class="field"><label>${t('phone_number')}</label>
            <div class="row" style="gap:8px"><span class="input" style="width:auto;font-weight:700">🇬🇳 +224</span><input class="input lg" id="phone" inputmode="tel" placeholder="622 12 34 56" autocomplete="tel" required></div>
          </div>
          <button class="btn block">${t('send_code')}</button>
          <button type="button" class="btn ghost block" id="use-pw">${state.lang === 'en' ? 'Sign in with a password' : 'Se connecter avec un mot de passe'}</button>
        </form>
        <form id="f-pw" class="col hidden">
          <div class="field"><label>${state.lang === 'en' ? 'Email or phone' : 'Email ou téléphone'}</label><input class="input lg" id="pw-login" autocomplete="username" placeholder="customer@demo.gn" required></div>
          <div class="field"><label>${state.lang === 'en' ? 'Password' : 'Mot de passe'}</label><input class="input lg" id="pw" type="password" autocomplete="current-password" required></div>
          <button class="btn block">${state.lang === 'en' ? 'Sign in' : 'Se connecter'}</button>
        </form>
        <form id="f-otp" class="col hidden">
          <p class="bold">${t('enter_code')}</p>
          <div class="otp">${'<input inputmode="numeric" maxlength="1">'.repeat(6)}</div>
          <p class="small muted" id="dev-code"></p>
          <button class="btn block">${t('verify')}</button>
        </form>
        <div class="row" style="justify-content:center;margin-top:auto;padding-top:24px;gap:14px">
          <div class="seg" id="lang"><button data-l="fr" class="${state.lang === 'fr' ? 'active' : ''}">Français</button><button data-l="en" class="${state.lang === 'en' ? 'active' : ''}">English</button></div>
        </div>
        <p class="tiny muted center" style="margin-top:14px">${t('sms_booking')} : <b>TAXI Kipé A Kaloum</b> → 1414 · ${t('call_center')} : <b>620 00 00 00</b></p>
      </div>`);
    $$('#lang button', el).forEach((b) => b.addEventListener('click', () => { CG.setLang(b.dataset.l); render(); }));
    let phone;
    $('#f-phone', el).addEventListener('submit', async (e) => {
      e.preventDefault();
      phone = $('#phone', el).value;
      try {
        const r = await api('POST', '/auth/otp/request', { phone, language: state.lang });
        $('#f-phone', el).classList.add('hidden'); $('#f-otp', el).classList.remove('hidden');
        const inputs = $$('.otp input', el);
        if (r.devCode) { $('#dev-code', el).textContent = (state.demo ? 'Démo' : 'Dev') + ' : ' + r.devCode; r.devCode.split('').forEach((d, i) => { inputs[i].value = d; }); }
        inputs.forEach((inp, i) => inp.addEventListener('input', () => { if (inp.value && inputs[i + 1]) inputs[i + 1].focus(); }));
        inputs[0].focus();
      } catch (err) { toast(err.message); }
    });
    $('#use-pw', el).addEventListener('click', () => { $('#f-phone', el).classList.add('hidden'); $('#f-pw', el).classList.remove('hidden'); $('#pw-login', el).focus(); });
    $('#f-pw', el).addEventListener('submit', async (e) => {
      e.preventDefault();
      try { CG.setSession(await api('POST', '/auth/login', { login: $('#pw-login', el).value.trim(), password: $('#pw', el).value })); go('/home'); } catch (err) { toast(err.message); }
    });
    $('#f-otp', el).addEventListener('submit', async (e) => {
      e.preventDefault();
      const code = $$('.otp input', el).map((i) => i.value).join('');
      try {
        const r = await api('POST', '/auth/otp/verify', { phone, code, role: 'customer', language: state.lang });
        CG.setSession(r); go('/home');
      } catch (err) { toast(err.message); }
    });
  });

  // ------------------------------------------------------------------ home
  route('home', async () => {
    const name = (CG.session()?.user?.fullName || '').split(' ')[0];
    const el = screen(`
      <div class="map-wrap" style="height:330px;flex:0 0 auto"><div class="map-canvas" id="map"></div>
        <div class="map-overlay-top">
          <div class="card" style="padding:8px 12px;border-radius:14px">${logo(26)}</div>
          <button class="icon-btn" id="notif" aria-label="Notifications">${icons.bell}</button>
        </div>
      </div>
      <div class="screen-pad" style="margin-top:-46px;position:relative;z-index:2">
        <div class="search-pill" id="where"><span class="sq"></span><span class="grow">${t('where_to')}</span>
          <span class="chip" id="later" style="padding:6px 10px">${icons.clock.replace('<svg', '<svg style="width:15px;height:15px"')} ${state.lang === 'en' ? 'Later' : 'Plus tard'}</span></div>
        <div class="row" style="gap:8px;margin-top:12px;overflow-x:auto" id="places"></div>
        <h3 style="margin:20px 0 10px">${t('hello')}${name ? ', ' + esc(name) : ''} 👋</h3>
        <div class="services">
          ${['moto_taxi', 'ride_car', 'ride_comfort', 'package', 'food', 'shopping'].map((s) => `<button class="service-tile" data-s="${s}"><div class="ill">${serviceArt[s]}</div>${label(s)}</button>`).join('')}
        </div>
        <div class="card" style="margin-top:16px;display:flex;align-items:center;gap:14px;background:var(--forest);color:#fff">
          <div style="width:46px;height:46px;border-radius:14px;background:rgba(255,255,255,.12);display:grid;place-items:center;color:#FCD116">${icons.gift}</div>
          <div class="grow"><b>${t('promo_title')}</b><div class="small" style="color:#B9D9C8">${t('promo_sub')}</div></div>
          <button class="btn sm" id="promo" style="background:#FCD116;color:#12362A">${t('apply')}</button>
        </div>
        <div class="wallet-card" style="margin:16px 0 18px" id="wallet">
          <svg class="pattern" width="180" height="180" viewBox="0 0 100 100"><g fill="none" stroke="#fff" stroke-width="3"><circle cx="50" cy="50" r="20"/><circle cx="50" cy="50" r="34"/><circle cx="50" cy="50" r="48"/></g></svg>
          <div class="row between"><span class="small" style="color:#C8E8D5">${t('balance')}</span><div class="flag-bar"><i></i><i></i><i></i></div></div>
          <div class="bal num" id="bal">—</div>
          <div class="row" style="margin-top:12px;gap:8px">
            <span class="badge" style="background:#000;color:#FF7900">Orange Money</span><span class="badge" style="background:#FFCB05;color:#000">MTN MoMo</span>
            <span class="grow"></span><button class="btn sm" style="background:#fff;color:var(--forest)" id="topup">${icons.plus.replace('<svg', '<svg style="width:16px;height:16px"')}${t('top_up')}</button>
          </div>
        </div>
      </div>`, { tab: 'home' });
    S.map = await mountMap($('#map', el), { center: S.booking.pickup || DEFAULT_PICKUP, drivers: demoDriversAround(DEFAULT_PICKUP), mapFraction: .36 });
    $('#where', el).addEventListener('click', (e) => { if (!e.target.closest('#later')) { S.booking.when = 'now'; S.booking.scheduledFor = null; go('/search'); } });
    $('#later', el).addEventListener('click', () => { S.booking.when = 'later'; go('/search'); });
    $$('[data-s]', el).forEach((b) => b.addEventListener('click', () => {
      const s = b.dataset.s;
      if (s === 'food' || s === 'shopping') return go('/food/' + (s === 'food' ? 'restaurant' : 'supermarket'));
      if (s === 'package') return go('/package');
      S.booking.service = s; go('/search');
    }));
    $('#promo', el).addEventListener('click', () => { S.booking.promo = 'BIENVENUE'; toast('BIENVENUE ✓'); });
    $('#topup', el).addEventListener('click', topUpModal);
    $('#wallet', el).addEventListener('click', (e) => { if (!e.target.closest('#topup')) go('/wallet'); });
    api('GET', '/me/wallet').then((w) => { $('#bal', el).textContent = money(w.balance); }).catch(() => {});
    api('GET', '/me/places').then((r) => {
      const items = withSlots(r.places);
      $('#places', el).innerHTML = items.map((p, i) => (p.empty
        ? `<button class="chip" data-i="${i}" style="border:1.5px dashed var(--line);background:transparent;color:var(--muted)">${smallIcon('plus')} ${esc(p.label)}</button>`
        : `<button class="chip" data-i="${i}">${smallIcon(PLACE_ICON[p.kind])} ${esc(p.label)}</button>`)).join('')
        + `<button class="chip" id="manage-places" title="${L('Mes adresses', 'My places')}" aria-label="${L('Mes adresses', 'My places')}">${smallIcon('edit')}</button>`;
      $$('#places [data-i]', el).forEach((c) => c.addEventListener('click', () => {
        const p = items[+c.dataset.i];
        if (p.empty) { S.afterPick = 'home'; return go('/pick/' + p.kind); }
        S.booking.dropoff = { lat: +p.lat, lng: +p.lng, address: p.address, landmark: p.landmark || undefined };
        S.booking.pickup = S.booking.pickup || DEFAULT_PICKUP; go('/ride');
      }));
      $('#manage-places', el).addEventListener('click', () => go('/places'));
    }).catch(() => {});
    $('#notif', el).addEventListener('click', () => toast(state.lang === 'en' ? 'No new notifications' : 'Aucune nouvelle notification'));
  });

  function demoDriversAround(p) {
    return [[.004, .003, 40], [-.003, .005, 120], [.006, -.004, 300], [-.005, -.006, 210], [.001, -.008, 80]].map(([a, b, h]) => ({ lat: p.lat + a, lng: p.lng + b, heading: h }));
  }

  // ------------------------------------------------------------------ search (pickup / destination with landmarks)
  route('search', () => {
    S.booking.pickup = S.booking.pickup || DEFAULT_PICKUP;
    const el = screen(`
      ${topbar(S.booking.when === 'later' ? (state.lang === 'en' ? 'Reserve a ride' : 'Réserver une course') : t('where_to'))}
      <div class="screen-pad" style="padding-top:4px">
        <div class="card row" style="align-items:stretch">
          <div class="route-dots"><span class="a"></span><span class="l"></span><span class="b"></span></div>
          <div class="grow col" style="gap:8px">
            <input class="input" id="from" value="${esc(S.booking.pickup.address)}" placeholder="${t('pickup')}">
            <input class="input" id="to" placeholder="${t('dropoff')}" value="${esc(S.booking.dropoff?.address || '')}" autofocus>
          </div>
        </div>
        <div style="height:12px"></div>${onMapRow()}
        <p class="tiny muted" style="margin:2px 2px 6px;text-transform:uppercase;letter-spacing:.06em;font-weight:700">${t('search_place')}</p>
        <div class="card" style="padding:4px 14px"><div class="list" id="results"></div></div>
      </div>`);
    bindBack(el);
    let target = 'to';
    $('#onmap', el)?.addEventListener('click', () => {
      const forPickup = target === 'from';
      pickOnMap({
        title: forPickup ? t('pickup') : t('dropoff'),
        start: forPickup ? S.booking.pickup : (S.booking.dropoff || S.booking.pickup),
        back: 'search',
        onConfirm: (spot) => {
          if (forPickup) { S.booking.pickup = spot; go('/search'); } else { S.booking.dropoff = spot; go('/ride'); }
        },
      });
    });
    const search = async (q) => {
      const r = await api('GET', '/landmarks' + (q ? '?q=' + encodeURIComponent(q) : ''));
      $('#results', el).innerHTML = r.landmarks.map((l) => `<div class="list-item" data-lat="${l.lat}" data-lng="${l.lng}" data-name="${esc(l.name)}" style="cursor:pointer">
        <div style="width:36px;height:36px;border-radius:12px;background:#F1F4F2;display:grid;place-items:center">${icons.pin.replace('<svg', '<svg style="width:18px;height:18px"')}</div>
        <div class="grow"><b>${esc(l.name)}</b><div class="small muted">Conakry</div></div></div>`).join('') || `<div class="empty">—</div>`;
    };
    ['from', 'to'].forEach((k) => {
      const inp = $('#' + k, el);
      inp.addEventListener('focus', () => { target = k; search(inp.value === DEFAULT_PICKUP.address ? '' : inp.value); });
      inp.addEventListener('input', () => search(inp.value));
    });
    CG.on($('#results', el), 'click', '.list-item', (_e, it) => {
      const p = { lat: +it.dataset.lat, lng: +it.dataset.lng, address: it.dataset.name };
      if (target === 'from') { S.booking.pickup = p; $('#from', el).value = p.address; $('#to', el).focus(); return; }
      S.booking.dropoff = p; go('/ride');
    });
    search('');
  });

  // ------------------------------------------------------------------ choose ride + payment (+ reservation)
  route('ride', async () => {
    const b = S.booking;
    if (!b.dropoff) return go('/search');
    const el = screen(`
      <div class="map-wrap full"><div class="map-canvas" id="map"></div>
        <div class="map-overlay-top"><button class="icon-btn" data-back="search">${icons.back}</button>
          <div class="card small" style="padding:8px 12px;border-radius:14px;max-width:72%"><b>${esc(b.pickup.address)}</b> → ${esc(b.dropoff.address)}</div></div>
      </div>
      <div class="sheet" id="sheet">
        <div class="row between"><h3>${t('choose_ride')}</h3>
          <div class="seg" id="when"><button data-w="now" class="${b.when === 'now' ? 'active' : ''}">${state.lang === 'en' ? 'Now' : 'Maintenant'}</button><button data-w="later" class="${b.when === 'later' ? 'active' : ''}">${icons.clock.replace('<svg', '<svg style="width:14px;height:14px;vertical-align:-2px"')} ${state.lang === 'en' ? 'Reserve' : 'Réserver'}</button></div></div>
        <div id="schedule" class="${b.when === 'later' ? '' : 'hidden'}" style="margin-top:12px"></div>
        <div id="opts" class="col" style="gap:4px;margin-top:10px"><div class="empty">…</div></div>
        <div class="divider"></div>
        <div class="row between" id="pay-row" style="cursor:pointer">
          <div class="row">${payLogo(b.payment)}<div><b>${payName(b.payment)}</b><div class="small muted">${b.promo ? 'Promo ' + esc(b.promo) : t('promo_code') + ' ?'}</div></div></div>
          <span class="muted">›</span>
        </div>
        <button class="btn block" id="book" style="margin-top:14px">${t('book')}</button>
      </div>`);
    bindBack(el);
    S.map = await mountMap($('#map', el), { pickup: b.pickup, dropoff: b.dropoff, mapFraction: .42, bottomPad: 420 });
    const renderSchedule = async () => {
      const box = $('#schedule', el);
      const w = await api('GET', '/trips/reservations/window');
      const min = new Date(w.min), max = new Date(w.max);
      const days = [];
      for (let d = new Date(min); d <= max; d = new Date(d.getTime() + 864e5)) days.push(new Date(d));
      if (!b.scheduledFor) b.scheduledFor = new Date(min.getTime() + 8 * 3600e3).toISOString();
      const sel = new Date(b.scheduledFor);
      const fmtDay = (d) => d.toLocaleDateString(state.lang === 'en' ? 'en-GB' : 'fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
      const slots = []; for (let h = 5; h <= 23; h++) for (const m of [0, 30]) slots.push(`${String(h).padStart(2, '0')}:${m ? '30' : '00'}`);
      box.innerHTML = `<div class="card flat" style="padding:12px">
          <div class="row" style="gap:8px;overflow-x:auto;padding-bottom:6px">${days.map((d) => `<button class="chip ${d.toISOString().slice(0, 10) === sel.toISOString().slice(0, 10) ? 'active' : ''}" data-day="${d.toISOString().slice(0, 10)}">${fmtDay(d)}</button>`).join('')}</div>
          <div class="row" style="margin-top:8px"><span class="small muted grow">${state.lang === 'en' ? 'Pickup time (Conakry)' : 'Heure de départ (Conakry)'}</span>
            <select class="select" id="slot" style="width:auto;padding:8px 12px">${slots.map((s) => `<option ${s === sel.toISOString().slice(11, 16) ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
          <p class="tiny muted" style="margin-top:8px">${state.lang === 'en' ? `From tomorrow up to 7 days ahead · driver assigned ${w.dispatchLeadMin} min before · no surge pricing` : `De demain jusqu'à 7 jours · chauffeur assigné ${w.dispatchLeadMin} min avant · sans majoration`}</p></div>`;
      const update = (day, slot) => {
        const candidate = new Date(`${day}T${slot}:00Z`);
        if (candidate < min || candidate > max) { toast(state.lang === 'en' ? 'Outside the reservation window' : 'Hors de la période de réservation'); return; }
        b.scheduledFor = candidate.toISOString(); renderSchedule(); updateCta();
      };
      $$('[data-day]', box).forEach((c) => c.addEventListener('click', () => update(c.dataset.day, $('#slot', box).value)));
      $('#slot', box).addEventListener('change', (e) => update(new Date(b.scheduledFor).toISOString().slice(0, 10), e.target.value));
    };
    const updateCta = () => {
      const q = S.quotes.find((x) => x.service === b.service);
      const when = b.when === 'later' && b.scheduledFor ? ' · ' + new Date(b.scheduledFor).toLocaleString(state.lang === 'en' ? 'en-GB' : 'fr-FR', { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) : '';
      $('#book', el).textContent = `${b.when === 'later' ? (state.lang === 'en' ? 'Reserve' : 'Réserver') : t('book')} ${label(b.service)}${q ? ' · ' + money(q.total) : ''}${when}`;
    };
    $$('#when button', el).forEach((btn) => btn.addEventListener('click', () => {
      b.when = btn.dataset.w; $$('#when button', el).forEach((x) => x.classList.toggle('active', x === btn));
      $('#schedule', el).classList.toggle('hidden', b.when !== 'later');
      if (b.when === 'later') renderSchedule(); else b.scheduledFor = null;
      updateCta();
    }));
    if (b.when === 'later') renderSchedule();
    try {
      const r = await api('POST', '/quotes', { pickup: b.pickup, dropoff: b.dropoff, promoCode: b.promo || undefined });
      S.quotes = r.quotes;
      if (!S.quotes.some((q) => q.service === b.service)) b.service = S.quotes[0]?.service;
      const draw = () => {
        $('#opts', el).innerHTML = S.quotes.map((q) => `<div class="ride-opt ${q.service === b.service ? 'active' : ''}" data-s="${q.service}">
          <div class="veh">${serviceArt[q.service]}</div>
          <div class="grow"><b>${label(q.service)}</b> <span class="small muted">· ${Math.max(1, Math.round(q.durationS / 60))} ${t('min')}</span>
            <div class="small muted">${(q.distanceM / 1000).toFixed(1)} km${q.surge > 1 ? ` · <span class="badge amber">x${q.surge}</span>` : ''}</div></div>
          <div class="center"><div class="price num">${money(q.total)}</div>${q.discount ? `<div class="tiny muted" style="text-decoration:line-through">${money(q.subtotal)}</div>` : ''}</div></div>`).join('');
        $$('.ride-opt', el).forEach((o) => o.addEventListener('click', () => { b.service = o.dataset.s; draw(); }));
        updateCta();
      };
      draw();
    } catch (err) { $('#opts', el).innerHTML = `<div class="empty">${esc(err.message)}</div>`; }
    $('#pay-row', el).addEventListener('click', () => paymentModal(() => render()));
    $('#book', el).addEventListener('click', async (e) => {
      if (['orange_money', 'mtn_momo'].includes(b.payment) && !b.msisdn) return paymentModal(() => render());
      e.target.disabled = true;
      try {
        const r = await api('POST', '/trips', { service: b.service, pickup: b.pickup, dropoff: b.dropoff, paymentMethod: b.payment, msisdn: b.msisdn || undefined,
          promoCode: b.promo || undefined, scheduledFor: b.when === 'later' ? b.scheduledFor : undefined });
        if (b.when === 'later') { reservedModal(r.trip); b.when = 'now'; b.scheduledFor = null; return; }
        S.trip = r.trip; go('/trip');
      } catch (err) { toast(err.message); e.target.disabled = false; }
    });
  });

  function reservedModal(trip) {
    const when = new Date(trip.scheduled_for);
    modal(`<div class="center col" style="align-items:center">
      <div style="width:72px;height:72px;border-radius:50%;background:var(--green-50);display:grid;place-items:center;color:var(--green-600)">${icons.check.replace('<svg', '<svg style="width:36px;height:36px"')}</div>
      <h2>${state.lang === 'en' ? 'Ride reserved' : 'Course réservée'}</h2>
      <p class="muted">${when.toLocaleString(state.lang === 'en' ? 'en-GB' : 'fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })}</p>
      <div class="card flat" style="width:100%"><div class="row between"><span class="muted small">Ref</span><b>${esc(trip.code)}</b></div>
        <div class="row between" style="margin-top:6px"><span class="muted small">${t('safety_pin')}</span><b style="letter-spacing:.2em">${esc(trip.safety_pin)}</b></div>
        <div class="row between" style="margin-top:6px"><span class="muted small">${t('total')}</span><b>${money(trip.estimated_fare)}</b></div></div>
      <p class="small muted">${state.lang === 'en' ? 'We\'ll remind you 1 hour before. A driver is assigned 15 minutes before pickup.' : 'Rappel 1 h avant. Un chauffeur est assigné 15 minutes avant le départ.'}</p>
      <button class="btn block" data-close id="ok">${state.lang === 'en' ? 'See my reservations' : 'Voir mes réservations'}</button></div>`,
    { onMount: (m, close) => $('#ok', m).addEventListener('click', () => { close(); go('/activity'); }) });
  }

  const payName = (m) => ({ cash: t('cash'), orange_money: 'Orange Money', mtn_momo: 'MTN MoMo', wallet: t('wallet_pay') }[m]);
  const payLogo = (m) => `<span class="pay-logo ${{ cash: 'cash', orange_money: 'om', mtn_momo: 'mtn', wallet: 'wallet' }[m]}">${{ cash: icons.cash.replace('<svg', '<svg style="width:20px;height:20px"'), orange_money: 'OM', mtn_momo: 'MoMo', wallet: 'CG' }[m]}</span>`;
  function paymentModal(done) {
    const b = S.booking;
    modal(`<h2 style="margin-bottom:14px">${t('payment')}</h2>
      <div class="col" style="gap:10px">${['orange_money', 'mtn_momo', 'cash', 'wallet'].map((m) => `<div class="pay-opt ${b.payment === m ? 'active' : ''}" data-m="${m}">${payLogo(m)}<div class="grow"><b>${payName(m)}</b>
        <div class="small muted">${{ cash: state.lang === 'en' ? 'Pay the driver at the end' : 'Payez le chauffeur à l\'arrivée', orange_money: state.lang === 'en' ? 'Confirm with your OM PIN' : 'Validez avec votre code OM', mtn_momo: state.lang === 'en' ? 'Approve the USSD prompt' : 'Validez la notification USSD', wallet: state.lang === 'en' ? 'Instant, no fees' : 'Instantané, sans frais' }[m]}</div></div></div>`).join('')}</div>
      <div class="field ${['orange_money', 'mtn_momo'].includes(b.payment) ? '' : 'hidden'}" id="msisdn-f" style="margin-top:14px"><label>${state.lang === 'en' ? 'Mobile Money number' : 'Numéro Mobile Money'}</label><input class="input" id="msisdn" inputmode="tel" value="${esc(b.msisdn || CG.session()?.user?.phone?.replace('+224', '') || '')}"></div>
      <div class="field" style="margin-top:14px"><label>${t('promo_code')}</label><input class="input" id="promo" value="${esc(b.promo)}" placeholder="BIENVENUE"></div>
      <button class="btn block" id="save" style="margin-top:16px">${t('confirm')}</button>`, {
      onMount: (m, close) => {
        $$('.pay-opt', m).forEach((o) => o.addEventListener('click', () => { b.payment = o.dataset.m; $$('.pay-opt', m).forEach((x) => x.classList.toggle('active', x === o)); $('#msisdn-f', m).classList.toggle('hidden', !['orange_money', 'mtn_momo'].includes(b.payment)); }));
        $('#save', m).addEventListener('click', () => { b.msisdn = $('#msisdn', m).value; b.promo = $('#promo', m).value.trim().toUpperCase(); CG.store.set('payment', b.payment); close(); done?.(); });
      },
    });
  }

  // ------------------------------------------------------------------ live trip (searching → matched → arriving → in progress)
  route('trip', async () => {
    const trip = S.trip;
    if (!trip) return go('/home');
    const searching = ['requested', 'searching'].includes(trip.status);
    const el = screen(`
      <div class="map-wrap full"><div class="map-canvas" id="map"></div>
        <div class="map-overlay-top"><button class="icon-btn" id="home">${icons.back}</button><button class="icon-btn" id="nav">${icons.nav}</button></div>
        <div style="position:absolute;left:14px;right:14px;bottom:var(--sheet-h, 330px);z-index:4" id="toast-slot"></div>
      </div>
      <div class="sheet" id="sheet"></div>`);
    $('#home', el).addEventListener('click', () => go('/home'));
    S.map = await mountMap($('#map', el), { pickup: { lat: trip.pickup_lat, lng: trip.pickup_lng }, dropoff: { lat: trip.dropoff_lat, lng: trip.dropoff_lng }, mapFraction: .36, bottomPad: 380 });
    const sheet = $('#sheet', el);
    const setSheetH = () => el.style.setProperty('--sheet-h', (sheet.offsetHeight + 12) + 'px');

    function drawSearching() {
      sheet.innerHTML = `<div class="center col" style="align-items:center;padding:8px 0 4px">
        <div class="radar"><div style="position:relative;z-index:2;width:64px;height:64px;border-radius:50%;background:#fff;display:grid;place-items:center;box-shadow:var(--shadow-1)">${serviceArt[trip.service]}</div></div>
        <h3>${t('finding_driver')}</h3><p class="muted small">${t('finding_sub')}</p>
        <div class="card flat" style="width:100%;text-align:left"><div class="row"><div class="route-dots"><span class="a"></span><span class="l"></span><span class="b"></span></div>
          <div class="grow col" style="gap:14px"><div><b>${esc(trip.pickup_address)}</b></div><div><b>${esc(trip.dropoff_address)}</b></div></div><b class="num">${money(trip.estimated_fare)}</b></div></div>
        <button class="btn outline block" id="cancel">${t('cancel')}</button></div>`;
      $('#cancel', sheet).addEventListener('click', cancelTrip);
      setSheetH();
    }
    function drawDriver(status) {
      const d = S.driver || {};
      const vehicle = d.vehicle || [trip.make, trip.model, trip.color].filter(Boolean).join(' ');
      const title = status === 'arrived' ? t('arrived') : status === 'in_progress' ? t('trip_in_progress') : `${t('arriving_in')} ${S.etaMin} ${t('min')}`;
      sheet.innerHTML = `
        <h2 style="font-size:22px">${title}</h2>
        <div class="row" style="margin-top:6px;gap:8px"><span class="small muted">${esc(vehicle)}</span><span class="plate">${esc(d.plate || trip.plate_number || '')}</span></div>
        <div class="action-row" style="margin:18px 0 6px">
          <button id="profile">${avatar(d.name || trip.driver_name, 'ringed', false, 54)}<span>${t('your_driver')}</span></button>
          <button id="chat"><span class="circle">${icons.chat}<span class="count">2</span></span><span>${t('chat')}</span></button>
          <button id="safety"><span class="circle">${icons.shield}</span><span>${t('safety')}</span></button>
        </div>
        ${status !== 'in_progress' ? `<div class="card flat row" style="background:var(--green-50);border-color:var(--green-100)"><div class="grow"><div class="small bold" style="color:var(--green-700)">${t('safety_pin')}</div><div class="tiny muted">${t('pin_hint')}</div></div>
          <b style="font-size:24px;letter-spacing:.25em;color:var(--forest)">${esc(trip.safety_pin || '')}</b></div>` : ''}
        <div class="list" style="margin-top:6px">
          <div class="list-item"><span style="width:10px;height:10px;border-radius:50%;border:3px solid var(--green-500)"></span><div class="grow"><b>${esc(trip.pickup_address)}</b></div></div>
          <div class="list-item"><span style="width:10px;height:10px;background:var(--ink);border-radius:2px"></span><div class="grow"><b>${esc(trip.dropoff_address)}</b></div><b class="num">${money(trip.estimated_fare)}</b></div>
        </div>
        <div class="row" style="gap:10px;margin-top:6px"><button class="btn ghost grow" id="share">${icons.share.replace('<svg', '<svg style="width:18px;height:18px"')}${t('share_trip')}</button>
          ${status !== 'in_progress' ? `<button class="btn outline" id="cancel">${t('cancel')}</button>` : `<button class="btn danger" id="sos">SOS</button>`}</div>`;
      $('#profile', sheet).addEventListener('click', () => driverProfileModal());
      $('#chat', sheet).addEventListener('click', () => chatModal());
      $('#safety', sheet).addEventListener('click', () => safetyModal());
      $('#share', sheet).addEventListener('click', shareTrip);
      $('#cancel', sheet)?.addEventListener('click', cancelTrip);
      $('#sos', sheet)?.addEventListener('click', sos);
      setSheetH();
    }
    function matchToast(name) {
      const slot = $('#toast-slot', el);
      slot.innerHTML = `<div class="toast-match">${avatar(name, 'sm')}<div><b>${t('match_title')}</b> <span>${esc(name)} ${t('match_body')}</span></div></div>`;
      setTimeout(() => { slot.innerHTML = ''; }, 6000);
    }
    const drawFor = (status) => { if (['requested', 'searching'].includes(status)) drawSearching(); else drawDriver(status); };
    drawFor(trip.status);

    S.rt = CG.realtime({
      'trip:updated': (u) => {
        if (u.id !== trip.id) return;
        trip.status = u.status;
        if (u.driver) { S.driver = u.driver; trip.driver_name = u.driver.name; S.etaMin = u.etaMin || S.etaMin; matchToast(u.driver.name); S.map.update({ driver: { lat: u.driver.lat, lng: u.driver.lng, heading: 30 }, etaMin: S.etaMin }); }
        if (u.status === 'completed') return go('/complete');
        if (u.status === 'no_driver_found') { toast(state.lang === 'en' ? 'No driver available — try again' : 'Aucun chauffeur disponible — réessayez'); return go('/ride'); }
        if (u.status.startsWith('cancelled')) { toast(t('cancel')); return go('/home'); }
        drawFor(u.status);
        if (state.demo && u.status === 'arrived') setTimeout(() => { trip.status = 'in_progress'; drawFor('in_progress'); setTimeout(() => go('/complete'), 6000); }, 5000);
      },
      'driver:location': (p) => { S.etaMin = p.etaMin || S.etaMin; S.map.update({ driver: { lat: p.lat, lng: p.lng, heading: p.heading }, etaMin: S.etaMin }); if (trip.status === 'accepted') { const h = $('h2', sheet); if (h) h.textContent = `${t('arriving_in')} ${S.etaMin} ${t('min')}`; } },
      'payment:action': (a) => paymentActionModal(a),
    });
    S.rt.emit('trip:join', { tripId: trip.id });
    if (searching) S.map.update({ etaMin: null });
  });

  async function cancelTrip() {
    if (!confirm(state.lang === 'en' ? 'Cancel this trip?' : 'Annuler cette course ?')) return;
    const r = await api('POST', `/trips/${S.trip.id}/cancel`, { reason: 'customer' });
    if (r.cancellationFee) toast(`${state.lang === 'en' ? 'Cancellation fee' : 'Frais d\'annulation'}: ${money(r.cancellationFee)}`);
    S.trip = null; go('/home');
  }
  async function shareTrip() {
    const r = await api('POST', `/trips/${S.trip.id}/share`);
    if (navigator.share) navigator.share({ title: 'ConakryGo', text: state.lang === 'en' ? 'Follow my trip live' : 'Suivez mon trajet en direct', url: r.url }).catch(() => {});
    else { navigator.clipboard?.writeText(r.url); toast(state.lang === 'en' ? 'Link copied' : 'Lien copié'); }
  }
  async function sos() {
    const r = await api('POST', `/trips/${S.trip.id}/sos`, {});
    modal(`<div class="center col" style="align-items:center"><div style="width:64px;height:64px;border-radius:50%;background:#FDECEE;color:var(--red);display:grid;place-items:center">${icons.alert}</div>
      <h2>${state.lang === 'en' ? 'Alert sent' : 'Alerte envoyée'}</h2><p class="muted">${state.lang === 'en' ? 'Our safety team and your emergency contacts have your live location.' : 'Notre équipe sécurité et vos contacts d\'urgence ont votre position en direct.'}</p>
      <a class="btn danger block" href="tel:${r.emergencyNumber}">${icons.phone.replace('<svg', '<svg style="width:18px;height:18px"')} ${state.lang === 'en' ? 'Call police' : 'Appeler la police'} (${r.emergencyNumber})</a><button class="btn outline block" data-close>OK</button></div>`);
  }
  function safetyModal() {
    modal(`<h2>${t('safety')}</h2><div class="list" style="margin-top:8px">
      <div class="list-item"><span class="pay-logo cash">${icons.shield.replace('<svg', '<svg style="width:20px;height:20px"')}</span><div class="grow"><b>${state.lang === 'en' ? 'Verified driver' : 'Chauffeur vérifié'}</b><div class="small muted">${state.lang === 'en' ? 'License, ID & vehicle checked by ConakryGo' : 'Permis, pièce d\'identité et véhicule contrôlés'}</div></div></div>
      <div class="list-item"><span class="pay-logo cash">${icons.lock.replace('<svg', '<svg style="width:20px;height:20px"')}</span><div class="grow"><b>${t('safety_pin')} : ${esc(S.trip.safety_pin || '')}</b><div class="small muted">${t('pin_hint')}</div></div></div>
      <div class="list-item"><span class="pay-logo cash">${icons.share.replace('<svg', '<svg style="width:20px;height:20px"')}</span><div class="grow"><b>${t('share_trip')}</b><div class="small muted">${state.lang === 'en' ? 'Send a live link to family' : 'Envoyez un lien en direct à vos proches'}</div></div></div></div>
      <button class="btn danger block" id="sos" style="margin-top:12px">${t('sos')}</button>`, { onMount: (m, close) => $('#sos', m).addEventListener('click', () => { close(); sos(); }) });
  }
  function chatModal() {
    const d = S.driver?.name || S.trip.driver_name || '';
    modal(`<div class="row">${avatar(d)}<div class="grow"><b>${esc(d)}</b><div class="small muted">${state.lang === 'en' ? 'Messages are translated FR ⇄ EN' : 'Messages traduits FR ⇄ EN'}</div></div><a class="icon-btn" href="tel:${esc(S.driver?.phone || '')}">${icons.phone}</a></div>
      <div class="col" style="gap:8px;margin:16px 0">
        <div style="align-self:flex-start;background:#F1F4F2;padding:10px 12px;border-radius:14px 14px 14px 4px;max-width:80%">${state.lang === 'en' ? 'Hello, I\'m at the main gate.' : 'Bonjour, je suis devant l\'entrée principale.'}</div>
        <div style="align-self:flex-start;background:#F1F4F2;padding:10px 12px;border-radius:14px 14px 14px 4px;max-width:80%">${state.lang === 'en' ? 'Green Corolla, hazard lights on.' : 'Corolla verte, warnings allumés.'}</div></div>
      <div class="row" style="gap:8px;flex-wrap:wrap">${(state.lang === 'en' ? ['I\'m coming', '2 minutes please', 'Where are you?'] : ['J\'arrive', '2 minutes svp', 'Vous êtes où ?']).map((q) => `<button class="chip">${q}</button>`).join('')}</div>
      <div class="row" style="margin-top:12px"><input class="input" placeholder="Message…"><button class="btn sm">${icons.nav.replace('<svg', '<svg style="width:16px;height:16px"')}</button></div>`);
  }
  function driverProfileModal() {
    const d = S.driver || { name: S.trip.driver_name, rating: S.trip.driver_rating };
    modal(`<div style="margin:-20px -20px 0;height:200px;border-radius:26px 26px 0 0;background:linear-gradient(135deg,#1D8D50,#12362A);display:grid;place-items:center;position:relative">
        ${avatar(d.name, 'xl')}<button class="icon-btn" data-close style="position:absolute;right:14px;top:14px">${icons.close}</button></div>
      <h2 style="margin-top:16px">${esc(d.name)}, ${state.lang === 'en' ? 'driver from Conakry' : 'chauffeur à Conakry'} 🇬🇳</h2>
      <div class="row" style="margin-top:6px">${icons.starFill.replace('<svg', '<svg style="width:18px;height:18px"').repeat(5)}<span class="small muted">1 284 ${t('rides_with')}</span></div>
      <div class="grid-3" style="grid-template-columns:repeat(3,1fr);margin:16px 0;gap:10px">${[['4,91', t('rating')], ['2019', t('driver_since')], ['FR · Pular', t('language')]].map(([v, l]) => `<div class="card flat center" style="padding:10px"><b>${v}</b><div class="tiny muted">${l}</div></div>`).join('')}</div>
      <div class="row" style="gap:8px;flex-wrap:wrap">${['Ponctuel', 'Conduite prudente', 'Voiture propre', 'Climatisation'].map((x) => `<span class="badge">${x}</span>`).join('')}</div>
      <button class="btn block" id="fellow" style="margin-top:16px">${icons.users.replace('<svg', '<svg style="width:18px;height:18px"')} ${t('select_rider')}</button>`, {
      onMount: (m, close) => $('#fellow', m).addEventListener('click', () => { close(); go('/riders'); }),
    });
  }

  // "Select a fellow rider" (shared ride) — Dribbble screen 3
  route('riders', async () => {
    const el = screen(`${topbar(t('select_rider'), 'trip')}<div class="screen-pad"><p class="muted">${t('select_rider_sub')}</p>
      <div id="grid" style="display:grid;grid-template-columns:repeat(3,1fr);gap:18px 10px;margin:22px 0"></div>
      <div class="divider"></div><div class="row between"><a href="#/trip" class="bold">${t('upgrade_individual')}</a><span class="muted">+ ${money(15000)}</span></div>
      <button class="btn block" id="invite" style="margin-top:18px">${t('invite')}</button></div>`);
    bindBack(el);
    const r = await api('GET', `/trips/${S.trip?.id || 'x'}/fellow-riders`);
    const chosen = new Set([r.riders[0]?.id]);
    const draw = () => { $('#grid', el).innerHTML = r.riders.map((x) => `<button data-id="${x.id}" style="border:0;background:none;display:flex;flex-direction:column;align-items:center;gap:6px;cursor:pointer;font-weight:600;font-size:13px">
      ${chosen.has(x.id) ? avatar(x.full_name, 'lg ringed', true) : avatar(x.full_name, 'lg')}<span>${esc(x.full_name.split(' ')[0])}</span></button>`).join('');
      $$('[data-id]', el).forEach((b) => b.addEventListener('click', () => { chosen.has(b.dataset.id) ? chosen.delete(b.dataset.id) : chosen.add(b.dataset.id); draw(); })); };
    draw();
    $('#invite', el).addEventListener('click', () => { toast(state.lang === 'en' ? 'Invitation sent' : 'Invitation envoyée'); go('/trip'); });
  });

  // ------------------------------------------------------------------ completion: rate, tip, pay
  route('complete', () => {
    const trip = S.trip || {};
    let stars = 5, tip = 0;
    const el = screen(`<div class="screen-pad" style="padding-top:40px">
      <div class="center col" style="align-items:center">
        <div style="width:76px;height:76px;border-radius:50%;background:var(--green-50);display:grid;place-items:center;color:var(--green-600)">${icons.check.replace('<svg', '<svg style="width:38px;height:38px"')}</div>
        <h1>${t('completed')}</h1><p class="muted">${esc(trip.pickup_address)} → ${esc(trip.dropoff_address)}</p>
        <div style="font-size:36px;font-weight:800" class="num">${money(trip.final_fare || trip.estimated_fare)}</div>
        <span class="badge gray">${payName(trip.payment_method || 'cash')}</span>
      </div>
      <div class="card" style="margin-top:20px"><div class="row">${avatar(S.driver?.name || trip.driver_name)}<div class="grow"><b>${t('rate_driver')}</b><div class="small muted">${esc(S.driver?.name || trip.driver_name || '')}</div></div></div>
        <div class="stars" id="stars" style="margin:14px 0"></div>
        <div class="row wrap" style="gap:8px" id="tags">${(state.lang === 'en' ? ['Safe driving', 'Polite', 'Clean car', 'On time', 'Good music'] : ['Conduite prudente', 'Poli', 'Voiture propre', 'Ponctuel', 'Bonne musique']).map((x, i) => `<button class="chip" data-tag="${['safe_driving', 'polite', 'clean_car', 'on_time', 'good_music'][i]}">${x}</button>`).join('')}</div>
        <div class="field" style="margin-top:14px"><label>${t('tip')}</label><div class="row" style="gap:8px" id="tips">${[0, 2000, 5000, 10000].map((v) => `<button class="chip ${v === 0 ? 'active' : ''}" data-tip="${v}">${v ? money(v) : '—'}</button>`).join('')}</div></div>
      </div>
      <button class="btn block" id="done" style="margin:18px 0 8px">${trip.payment_method && trip.payment_method !== 'cash' ? t('pay_now') + ' · ' + payName(trip.payment_method) : t('confirm')}</button>
      <button class="btn outline block" id="issue">${t('report_issue')}</button></div>`);
    const drawStars = () => { $('#stars', el).innerHTML = [1, 2, 3, 4, 5].map((i) => `<button data-s="${i}">${i <= stars ? icons.starFill : icons.star.replace('<svg', '<svg style="color:#D5DCD8"')}</button>`).join(''); $$('#stars button', el).forEach((b) => b.addEventListener('click', () => { stars = +b.dataset.s; drawStars(); })); };
    drawStars();
    $$('#tags .chip', el).forEach((c) => c.addEventListener('click', () => c.classList.toggle('active')));
    $$('#tips .chip', el).forEach((c) => c.addEventListener('click', () => { tip = +c.dataset.tip; $$('#tips .chip', el).forEach((x) => x.classList.toggle('active', x === c)); }));
    $('#done', el).addEventListener('click', async () => {
      const id = trip.id || 'x';
      await api('POST', `/trips/${id}/rate`, { stars, tags: $$('#tags .chip.active', el).map((c) => c.dataset.tag) }).catch(() => {});
      if (tip) await api('POST', `/trips/${id}/tip`, { amount: tip }).catch(() => {});
      if (trip.payment_method && trip.payment_method !== 'cash') {
        const r = await api('POST', `/trips/${id}/pay`, { msisdn: S.booking.msisdn || undefined });
        return paymentActionModal({ ...r.action, paymentId: r.payment?.id }, () => { S.trip = null; go('/home'); });
      }
      toast(state.lang === 'en' ? 'Thanks! See you soon' : 'Merci ! À bientôt'); S.trip = null; go('/home');
    });
    $('#issue', el).addEventListener('click', () => disputeModal(trip));
  });

  function paymentActionModal(action, after) {
    if (!action || action.type === 'none') return after?.();
    if (action.type === 'redirect') { location.href = action.url; return; }
    modal(`<div class="center col" style="align-items:center">
      <div class="radar" style="width:110px;height:110px"><div style="position:relative;z-index:2">${payLogo(S.booking.payment === 'mtn_momo' ? 'mtn_momo' : 'orange_money')}</div></div>
      <h2>${t('approve_phone')}</h2><p class="muted">${t('approve_phone_sub')}</p>
      <p class="tiny muted">USSD : ${S.booking.payment === 'mtn_momo' ? '*440#' : '#144#'}</p>
      <button class="btn block" id="check">${state.lang === 'en' ? 'I\'ve approved' : 'J\'ai validé'}</button></div>`, {
      dismissable: false,
      onMount: (m, close) => $('#check', m).addEventListener('click', async () => {
        const r = await api('POST', `/payments/${action.paymentId || 'pay-demo'}/refresh`).catch(() => ({ payment: { status: 'processing' } }));
        if (r.payment.status === 'succeeded') { close(); toast('✓ ' + t('paid')); after?.(); } else toast(state.lang === 'en' ? 'Still waiting for approval…' : 'En attente de validation…');
      }),
    });
  }

  function disputeModal(trip, onSent) {
    modal(`<h2>${t('report_issue')}</h2>
      <div class="col" style="gap:8px;margin-top:12px" id="cats">${[['overcharge', 'Prix incorrect', 'Wrong fare'], ['lost_item', 'Objet perdu', 'Lost item'], ['driver_behavior', 'Comportement du chauffeur', 'Driver behaviour'], ['safety', 'Sécurité', 'Safety'], ['payment_issue', 'Problème de paiement', 'Payment problem']]
      .map(([k, fr, en], i) => `<label class="pay-opt ${i === 0 ? 'active' : ''}"><input type="radio" name="cat" value="${k}" ${i === 0 ? 'checked' : ''} style="accent-color:var(--green-500)"> <b>${state.lang === 'en' ? en : fr}</b></label>`).join('')}</div>
      <textarea class="input" id="desc" rows="4" style="margin-top:12px" placeholder="${state.lang === 'en' ? 'Describe what happened…' : 'Décrivez ce qui s\'est passé…'}"></textarea>
      <button class="btn block" id="send" style="margin-top:12px">${state.lang === 'en' ? 'Send' : 'Envoyer'}</button>`, {
      onMount: (m, close) => {
        $$('#cats label', m).forEach((l) => l.addEventListener('click', () => $$('#cats label', m).forEach((x) => x.classList.toggle('active', x === l))));
        $('#send', m).addEventListener('click', async () => {
          try {
            const r = await api('POST', '/disputes', { tripId: trip.id, category: $('input[name=cat]:checked', m).value, description: $('#desc', m).value || '—————————' });
            close(); toast(`${state.lang === 'en' ? 'Ticket' : 'Ticket'} ${r.dispute.code} ✓`); onSent?.();
          } catch (err) { toast(err.message); }
        });
      },
    });
  }

  // ------------------------------------------------------------------ package delivery
  route('package', () => {
    const b = S.booking;
    b.pickup = b.pickup || DEFAULT_PICKUP;
    const el = screen(`${topbar(t('send_package'))}<div class="screen-pad col">
      <div class="card row" style="align-items:center"><div style="width:56px">${serviceArt.package}</div><div><b>${state.lang === 'en' ? 'Delivered by moto in under an hour' : 'Livré à moto en moins d\'une heure'}</b><div class="small muted">${state.lang === 'en' ? 'The recipient gets a 4-digit code by SMS' : 'Le destinataire reçoit un code à 4 chiffres par SMS'}</div></div></div>
      <div class="field"><label>${t('pickup')}</label><input class="input" id="from" value="${esc(b.pickup.address)}"></div>
      <div class="field"><label>${t('dropoff')}</label><input class="input" id="to" list="lm" placeholder="Kipé, Bambeto, Madina…"><datalist id="lm"></datalist></div>
      <div class="row" style="gap:10px"><div class="field grow"><label>${t('recipient')}</label><input class="input" id="rname"></div><div class="field grow"><label>${t('recipient_phone')}</label><input class="input" id="rphone" inputmode="tel" placeholder="62x xx xx xx"></div></div>
      <div class="field"><label>${t('package_size')}</label><div class="seg" id="size"><button data-v="small" class="active">${t('small')}</button><button data-v="medium">${t('medium')}</button><button data-v="large">${t('large')}</button></div></div>
      <div class="field"><label>${t('description')}</label><input class="input" id="desc" placeholder="${state.lang === 'en' ? 'Documents, phone, clothes…' : 'Documents, téléphone, vêtements…'}"></div>
      <label class="row"><span class="toggle"><input type="checkbox" id="fragile"><span></span></span> ${t('fragile')}</label>
      <button class="btn block" id="go" style="margin-bottom:20px">${t('continue')}</button></div>`);
    bindBack(el);
    api('GET', '/landmarks').then((r) => { $('#lm', el).innerHTML = r.landmarks.map((l) => `<option value="${esc(l.name)}">`).join(''); S._lm = r.landmarks; });
    let size = 'small';
    $$('#size button', el).forEach((x) => x.addEventListener('click', () => { size = x.dataset.v; $$('#size button', el).forEach((y) => y.classList.toggle('active', y === x)); }));
    $('#go', el).addEventListener('click', async () => {
      const lm = (S._lm || []).find((l) => l.name === $('#to', el).value) || (S._lm || [])[3];
      if (!lm || !$('#rphone', el).value) return toast(state.lang === 'en' ? 'Destination and recipient phone required' : 'Destination et téléphone du destinataire requis');
      try {
        const r = await api('POST', '/trips', { service: 'package', pickup: b.pickup, dropoff: { lat: lm.lat, lng: lm.lng, address: lm.name }, paymentMethod: b.payment,
          package: { senderName: CG.session()?.user?.fullName || 'Client', senderPhone: CG.session()?.user?.phone || '620000000', recipientName: $('#rname', el).value || 'Destinataire', recipientPhone: $('#rphone', el).value, size, description: $('#desc', el).value, isFragile: $('#fragile', el).checked } });
        S.trip = r.trip; go('/trip');
      } catch (err) { toast(err.message); }
    });
  });

  // ------------------------------------------------------------------ food & shopping
  const FD_CATS = [['restaurant', '🍲', 'Restaurants', 'Restaurants'], ['supermarket', '🛒', 'Supermarchés', 'Supermarkets'], ['pharmacy', '💊', 'Pharmacies', 'Pharmacies'],
    ['grocery', '🥬', 'Épiceries', 'Groceries'], ['electronics', '📱', 'Électronique', 'Electronics'], ['fashion', '👗', 'Mode', 'Fashion']];
  const dishArt = '<svg viewBox="0 0 120 120" aria-hidden="true"><rect width="120" height="120" fill="#FFF1EA"/><circle cx="60" cy="62" r="40" fill="#fff"/><path d="M36 68c6-16 42-16 48 0-9 9-39 9-48 0z" fill="#FF9A5A"/><circle cx="50" cy="59" r="5" fill="#FF4F6D"/><circle cx="64" cy="55" r="5" fill="#3BB273"/><circle cx="73" cy="62" r="4" fill="#FFC542"/></svg>';
  const pic = (url) => (url && !state.lowData ? `<img src="${esc(url)}" alt="" loading="lazy">` : dishArt);
  const offPct = (p) => (p.compare_at_price > p.price ? Math.round((1 - p.price / p.compare_at_price) * 100) : 0);
  const fdPrice = (p) => `<span class="fd-price num">${money(p.price)}${offPct(p) ? `<s>${money(p.compare_at_price)}</s>` : ''}</span>`;
  const etaRange = (m) => `${m.prep_time_min + 10}–${m.prep_time_min + 25} min`;
  const cover = (m, cls = '') => {
    const ph = state.lowData ? [] : (m.photos || []).filter(Boolean);
    if (!ph.length) return `<div class="fd-cover none ${cls}" style="background:linear-gradient(120deg,${m.color || '#23A35E'},#12362A)"></div>`;
    return `<div class="fd-cover ${ph.length < 3 ? 'one' : ''} ${cls}">${ph.slice(0, ph.length < 3 ? 1 : 3).map((u) => `<img src="${esc(u)}" alt="" loading="lazy">`).join('')}</div>`;
  };
  const logoBox = (m) => `<div class="fd-logo" style="background:${m.color || 'var(--forest)'}">${m.logo_url && !state.lowData ? `<img src="${esc(m.logo_url)}" alt="">` : esc((m.name || '?').trim()[0])}</div>`;
  const cartCount = () => Object.values(S.cart.items).reduce((n, i) => n + i.quantity, 0);
  const cartSum = () => Object.values(S.cart.items).reduce((n, i) => n + i.quantity * i.price, 0);
  const cartBtn = () => (cartCount() ? `<button class="icon-btn" data-go-cart aria-label="${t('cart')}" style="position:relative">${icons.store}<span class="badge" style="position:absolute;top:-4px;right:-4px;background:var(--fd-accent);color:#fff;padding:1px 6px">${cartCount()}</span></button>` : '');

  route('food', async (category = 'restaurant') => {
    let q = ''; let filter = 'all'; let timer = null;
    const el = screen(`${topbar(FD_CATS.find((c) => c[0] === category)?.[state.lang === 'en' ? 3 : 2] || t('restaurants'), 'home', cartBtn())}<div class="screen-pad" style="padding-top:4px">
      <label class="fd-search">${icons.search}<input id="q" type="search" placeholder="${L('Plat, restaurant, produit…', 'Dish, restaurant, product…')}" autocomplete="off"></label>
      <div class="fd-scroll" style="margin-top:16px">${FD_CATS.map(([k, ic, fr, en]) => `<a class="fd-cat ${k === category ? 'active' : ''}" href="#/food/${k}"><span class="ic">${ic}</span>${state.lang === 'en' ? en : fr}</a>`).join('')}</div>
      <div class="fd-filters">${[['all', L('Tout', 'All')], ['open', L('Ouverts', 'Open now')], ['promo', L('🔥 Promos', '🔥 Deals')], ['fast', L('⚡ Rapides', '⚡ Fast')], ['top', L('★ 4,5+', '★ 4.5+')]].map(([k, l]) => `<button class="chip ${k === filter ? 'active' : ''}" data-f="${k}">${l}</button>`).join('')}</div>
      <div id="banner"></div><div id="list" style="margin-bottom:24px"><div class="empty">…</div></div></div>`, { tab: 'home' });
    bindBack(el);
    $('[data-go-cart]', el)?.addEventListener('click', () => go('/cart'));
    let merchants = [];
    const draw = () => {
      const list = merchants.filter((m) => filter === 'all' || (filter === 'open' && m.is_open) || (filter === 'promo' && m.has_promo) || (filter === 'fast' && m.prep_time_min <= 20) || (filter === 'top' && +m.rating_avg >= 4.5));
      const promo = merchants.find((m) => m.has_promo && m.is_open);
      $('#banner', el).innerHTML = promo && filter === 'all' && !q ? `<a class="fd-banner" href="#/merchant/${promo.id}"><b>${L('Promos chez', 'Deals at')} ${esc(promo.name.split('—')[0].trim())}</b><span>${L('Prix réduits sur une sélection de plats, aujourd’hui.', 'Lower prices on selected dishes today.')}</span>${promo.photos?.[0] && !state.lowData ? `<img src="${esc(promo.photos[0])}" alt="">` : `<span class="art">${dishArt}</span>`}</a>` : '';
      $('#list', el).innerHTML = (list.length ? `<div class="fd-section-title"><h3>${q ? L('Résultats', 'Results') : L('Près de vous', 'Near you')}</h3><span class="small muted">${list.length}</span></div>` : '')
        + list.map((m) => `<a class="fd-store" href="#/merchant/${m.id}">
          <div style="position:relative">${cover(m)}<div class="pills" style="position:absolute;left:10px;right:10px;top:10px;display:flex;justify-content:space-between">
            <span class="fd-pill">${icons.clock.replace('<svg', '<svg style="width:13px;height:13px"')} ${etaRange(m)}</span>${m.has_promo ? `<span class="fd-pill promo">${L('Promo', 'Deal')}</span>` : ''}</div>
            ${m.is_open ? '' : `<div class="fd-closed">${L('Fermé pour le moment', 'Closed for now')}</div>`}</div>
          <div class="body">${logoBox(m)}<div class="grow" style="min-width:0"><div class="row between" style="align-items:flex-start;gap:8px"><h4>${esc(m.name)}</h4><span class="small bold" style="white-space:nowrap"><span class="fd-star">★</span> ${Number(m.rating_avg).toFixed(1)} <span class="muted tiny">(${m.rating_count})</span></span></div>
            <div class="fd-meta"><span>${esc(m.description || '')}</span></div>
            <div class="fd-meta">${m.distance_m ? `<span>${(m.distance_m / 1000).toFixed(1)} km</span>` : m.landmark ? `<span>${esc(m.landmark)}</span>` : ''}${m.from_price ? `<span>${L('dès', 'from')} <b>${money(m.from_price)}</b></span>` : ''}</div></div></div></a>`).join('')
        || `<div class="empty">${q ? L('Rien trouvé. Essayez un autre mot.', 'Nothing found. Try another word.') : L('Aucune boutique ici pour le moment.', 'No stores here yet.')}</div>`;
    };
    const load = async () => {
      const r = await api('GET', `/merchants?category=${category}${q ? '&q=' + encodeURIComponent(q) : ''}`);
      merchants = r.merchants; draw();
    };
    $('#q', el).addEventListener('input', (e) => { clearTimeout(timer); timer = setTimeout(() => { q = e.target.value.trim(); load(); }, 300); });
    CG.on(el, 'click', '[data-f]', (_e, b) => { filter = b.dataset.f; $$('[data-f]', el).forEach((x) => x.classList.toggle('active', x === b)); draw(); });
    await load();
  });

  route('merchant', async (id) => {
    const r = await api('GET', '/merchants/' + id);
    const m = r.merchant;
    if (S.cart.merchant?.id !== m.id) S.cart = { merchant: m, items: {} };
    const pn = (p) => (state.lang === 'en' ? p.name_en || p.name_fr : p.name_fr);
    const pd = (p) => (state.lang === 'en' ? p.description_en || p.description_fr : p.description_fr) || '';
    const popular = [...r.products].sort((a, b) => (b.sold || 0) - (a.sold || 0) || offPct(b) - offPct(a)).slice(0, 6);
    const cats = (r.categories || []).filter((c) => r.products.some((p) => p.category_id === c.id));
    const groups = [...cats.map((c) => ({ id: c.id, name: state.lang === 'en' ? c.name_en : c.name_fr, items: r.products.filter((p) => p.category_id === c.id) }))];
    const rest = r.products.filter((p) => !cats.some((c) => c.id === p.category_id));
    if (rest.length) groups.push({ id: 'other', name: cats.length ? L('Autres', 'More') : L('Menu', 'Menu'), items: rest });
    const photos = [...new Set(r.products.map((p) => p.image_url).filter(Boolean))];
    const el = screen(`<div class="fd-hero">${cover({ ...m, photos: photos.slice(0, 3) })}<div class="bar"><button class="icon-btn" data-back="food/${m.category}" aria-label="${t('back')}">${icons.back}</button>${cartBtn()}</div></div>
      <div class="fd-head"><div class="row between" style="align-items:flex-start;gap:10px"><h1>${esc(m.name)}</h1>${m.is_open ? `<span class="badge green">${L('Ouvert', 'Open')}</span>` : `<span class="badge gray">${L('Fermé', 'Closed')}</span>`}</div>
        <div class="small muted" style="margin-top:4px">${esc(m.description || '')}</div>
        <div class="small muted" style="margin-top:4px">${icons.pin.replace('<svg', '<svg style="width:13px;height:13px;vertical-align:-2px"')} ${esc(m.landmark || m.address || '')}</div>
        <div class="fd-facts"><div><b><span class="fd-star">★</span> ${Number(m.rating_avg).toFixed(1)}</b><span>${m.rating_count} ${L('avis', 'reviews')}</span></div><div><b>${etaRange(m)}</b><span>${L('Livraison', 'Delivery')}</span></div><div><b class="num">${m.min_order ? CG.compact(m.min_order) + ' GNF' : '—'}</b><span>${L('Minimum', 'Minimum')}</span></div></div></div>
      <div class="screen-pad" style="padding-top:14px"><label class="fd-search">${icons.search}<input id="mq" type="search" placeholder="${L('Rechercher dans le menu', 'Search the menu')}" autocomplete="off"></label></div>
      <div class="fd-tabs" id="tabs"></div>
      <div class="screen-pad" style="padding-top:6px" id="menu"></div>
      <div class="fd-cartbar" id="cartbar"></div>`);
    bindBack(el);
    $$('[data-go-cart]', el).forEach((b) => b.addEventListener('click', () => go('/cart')));
    let mq = '';
    const qty = (pid) => S.cart.items[pid]?.quantity || 0;
    const addBtn = (p) => `<button class="fd-add ${qty(p.id) ? 'in' : ''}" data-inc="${p.id}" aria-label="${t('add_to_cart')} ${esc(pn(p))}">${qty(p.id) || icons.plus}</button>`;
    const draw = () => {
      const match = (p) => !mq || (pn(p) + ' ' + pd(p)).toLowerCase().includes(mq);
      const shown = groups.map((g) => ({ ...g, items: g.items.filter(match) })).filter((g) => g.items.length);
      $('#tabs', el).innerHTML = (mq ? [] : [{ id: 'pop', name: L('Populaires', 'Popular') }]).concat(shown).map((g, i) => `<button data-tab="${g.id}" class="${i === 0 ? 'active' : ''}">${esc(g.name)}</button>`).join('');
      $('#menu', el).innerHTML = (!mq && popular.length > 2 ? `<div class="fd-group" id="g-pop"><h3>${L('Les plus commandés', 'Most ordered')}</h3><div class="fd-popular">${popular.map((p) => `<div class="fd-pop" data-open="${p.id}">
          <div class="ph">${pic(p.image_url)}${offPct(p) ? `<span class="fd-off">−${offPct(p)}%</span>` : ''}</div>${addBtn(p)}
          <div class="tx"><b>${esc(pn(p))}</b>${fdPrice(p)}</div></div>`).join('')}</div></div>` : '')
        + shown.map((g) => `<div class="fd-group" id="g-${g.id}"><h3>${esc(g.name)}</h3>${g.items.map((p) => `<div class="fd-item" data-open="${p.id}">
          <div class="tx"><b>${esc(pn(p))}</b>${offPct(p) ? `<span class="fd-tag">−${offPct(p)}%</span>` : ''}${pd(p) ? `<p>${esc(pd(p))}</p>` : '<div style="height:6px"></div>'}${fdPrice(p)}${p.sold >= 20 ? `<div class="tiny muted" style="margin-top:4px">🔥 ${L('Populaire', 'Popular')}</div>` : ''}</div>
          <div class="ph ${p.image_url && !state.lowData ? '' : 'noimg'}">${p.image_url && !state.lowData ? pic(p.image_url) : ''}${addBtn(p)}</div></div>`).join('')}</div>`).join('')
        || `<div class="empty">${L('Aucun plat ne correspond.', 'No dish matches.')}</div>`;
      $('#cartbar', el).innerHTML = cartCount() ? `<button class="btn block dark" id="cart"><span class="badge" style="background:#fff;color:var(--forest)">${cartCount()}</span><span>${L('Voir le panier', 'View cart')}</span><span class="num">${money(cartSum())}</span></button>`
        + (m.min_order && cartSum() < m.min_order ? `<div class="tiny center muted" style="margin-top:6px">${L('Encore', 'Add')} ${money(m.min_order - cartSum())} ${L('pour le minimum de commande', 'to reach the minimum order')}</div>` : '') : '';
      $('#cart', el)?.addEventListener('click', () => go('/cart'));
    };
    const setQty = (p, n) => {
      if (n <= 0) delete S.cart.items[p.id];
      else S.cart.items[p.id] = { productId: p.id, quantity: n, price: p.price, name: pn(p), image_url: p.image_url };
      draw();
    };
    // Dish sheet: big photo, description, quantity, then add
    const openDish = (p) => {
      let n = Math.max(1, qty(p.id));
      CG.modal(`<div class="big">${pic(p.image_url)}<button class="icon-btn" data-close aria-label="${L('Fermer', 'Close')}">${icons.close}</button>${offPct(p) ? `<span class="fd-off" style="top:14px;left:14px">−${offPct(p)}%</span>` : ''}</div>
        <div class="in"><h2>${esc(pn(p))}</h2>${pd(p) ? `<div class="desc">${esc(pd(p))}</div>` : ''}<div style="margin-top:10px">${fdPrice(p)}</div>
          <div class="row between" style="margin-top:18px"><div class="fd-qty"><button id="mn" aria-label="−">${icons.minus}</button><b id="n">${n}</b><button id="pl" aria-label="+">${icons.plus}</button></div>
            <button class="btn grow" id="ok" style="margin-left:12px" ${m.is_open ? '' : 'disabled'}></button></div>
          ${m.is_open ? '' : `<div class="tiny muted" style="margin-top:8px">${L('Le restaurant est fermé pour le moment.', 'The restaurant is closed for now.')}</div>`}</div>`, {
        onMount: (sh, close) => {
          sh.classList.add('fd-sheet');
          const upd = () => { $('#n', sh).textContent = n; $('#ok', sh).innerHTML = `${qty(p.id) ? L('Mettre à jour', 'Update') : t('add_to_cart')} · <span class="num">${money(n * p.price)}</span>`; };
          $('#mn', sh).addEventListener('click', () => { n = Math.max(qty(p.id) ? 0 : 1, n - 1); upd(); });
          $('#pl', sh).addEventListener('click', () => { n = Math.min(50, n + 1); upd(); });
          $('#ok', sh).addEventListener('click', () => { setQty(p, n); close(); });
          upd();
        },
      });
    };
    CG.on(el, 'click', '[data-inc]', (e, b) => { e.stopPropagation(); const p = r.products.find((x) => x.id === b.dataset.inc); if (!m.is_open) return openDish(p); setQty(p, qty(p.id) + 1); });
    CG.on(el, 'click', '[data-open]', (_e, b) => openDish(r.products.find((x) => x.id === b.dataset.open)));
    let tabLock = 0;
    CG.on(el, 'click', '[data-tab]', (_e, b) => { tabLock = Date.now() + 1000; $$('[data-tab]', el).forEach((x) => x.classList.toggle('active', x === b)); $('#g-' + b.dataset.tab, el)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    $('#mq', el).addEventListener('input', (e) => { mq = e.target.value.trim().toLowerCase(); draw(); });
    // Highlight the tab of the section being read
    el.addEventListener('scroll', () => {
      if (Date.now() < tabLock) return;
      const groupsEls = $$('.fd-group', el); let cur = groupsEls[0];
      groupsEls.forEach((g) => { if (g.getBoundingClientRect().top < 140) cur = g; });
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 4) cur = groupsEls[groupsEls.length - 1];
      if (cur) $$('[data-tab]', el).forEach((x) => x.classList.toggle('active', 'g-' + x.dataset.tab === cur.id));
    }, { passive: true });
    draw();
  });

  route('cart', async () => {
    const items = Object.values(S.cart.items);
    if (!items.length) return go('/home');
    const delivery = S.booking.pickup || DEFAULT_PICKUP;
    const el = screen(`${topbar(t('cart'), 'merchant/' + S.cart.merchant.id)}<div class="screen-pad col">
      <div class="card"><b>${esc(S.cart.merchant.name)}</b><div class="list" style="margin-top:6px">${items.map((i) => `<div class="list-item">${i.image_url && !state.lowData ? `<img class="fd-cart-thumb" src="${esc(i.image_url)}" alt="">` : ''}<b>${i.quantity}×</b><span class="grow">${esc(i.name)}</span><span class="num">${money(i.quantity * i.price)}</span></div>`).join('')}</div></div>
      <div class="card"><div class="row"><span class="pay-logo cash">${icons.pin.replace('<svg', '<svg style="width:20px;height:20px"')}</span><div class="grow"><div class="small muted">${state.lang === 'en' ? 'Deliver to' : 'Livrer à'}</div><b>${esc(delivery.address)}</b></div></div>
        <input class="input" id="notes" style="margin-top:10px" placeholder="${state.lang === 'en' ? 'Note for the restaurant / rider' : 'Note pour le restaurant / livreur'}"></div>
      <div class="card" id="totals"><div class="empty">…</div></div>
      <div class="row between card" id="pay" style="cursor:pointer"><div class="row">${payLogo(S.booking.payment)}<b>${payName(S.booking.payment)}</b></div><span class="muted">›</span></div>
      <button class="btn block" id="order" style="margin-bottom:20px">${t('checkout')}</button></div>`);
    bindBack(el);
    const body = { merchantId: S.cart.merchant.id, kind: S.cart.merchant.category === 'restaurant' ? 'food' : 'shopping', items: items.map((i) => ({ productId: i.productId, quantity: i.quantity })), delivery, paymentMethod: S.booking.payment };
    const q = await api('POST', '/orders/quote', body).catch((e) => { toast(e.message); return null; });
    if (q) $('#totals', el).innerHTML = [[t('subtotal'), q.subtotal], [t('delivery_fee'), q.deliveryFee], q.serviceFee ? [state.lang === 'en' ? 'Small basket fee' : 'Frais petit panier', q.serviceFee] : null].filter(Boolean)
      .map(([l, v]) => `<div class="row between small" style="margin-bottom:6px"><span class="muted">${l}</span><span class="num">${money(v)}</span></div>`).join('') + `<div class="divider"></div><div class="row between"><b>${t('total')}</b><b class="num" style="font-size:18px">${money(q.total)}</b></div><div class="tiny muted" style="margin-top:6px">≈ ${q.etaMin} min</div>`;
    $('#pay', el).addEventListener('click', () => paymentModal(() => render()));
    $('#order', el).addEventListener('click', async () => {
      try {
        const r = await api('POST', '/orders', { ...body, paymentMethod: S.booking.payment, msisdn: S.booking.msisdn || undefined, notes: $('#notes', el).value || undefined });
        S.cart = { merchant: null, items: {} };
        if (r.action?.type && r.action.type !== 'none') return paymentActionModal({ ...r.action, paymentId: r.payment?.id }, () => go('/activity'));
        modal(`<div class="center col" style="align-items:center"><div style="width:72px">${serviceArt.food}</div><h2>${state.lang === 'en' ? 'Order sent!' : 'Commande envoyée !'}</h2><p class="muted">${esc(r.order.code)} · ${state.lang === 'en' ? 'The restaurant is confirming' : 'Le restaurant confirme'}</p><button class="btn block" data-close>OK</button></div>`);
        go('/home');
      } catch (err) { toast(err.message); }
    });
  });

  // ------------------------------------------------------------------ activity (reservations + history)
  route('activity', async () => {
    const el = screen(`<div class="topbar"><h2 class="grow">${t('activity')}</h2></div><div class="screen-pad">
      <div class="row between" style="margin-bottom:8px"><h3>${state.lang === 'en' ? 'Upcoming reservations' : 'Réservations à venir'}</h3><button class="btn xs ghost" id="new-res">${icons.plus.replace('<svg', '<svg style="width:14px;height:14px"')} ${state.lang === 'en' ? 'Reserve' : 'Réserver'}</button></div>
      <div id="res" class="col" style="gap:10px"></div>
      <h3 style="margin:22px 0 8px">${t('history')}</h3><div class="card" style="padding:2px 14px"><div class="list" id="list"><div class="empty">…</div></div></div></div>`, { tab: 'activity' });
    $('#new-res', el).addEventListener('click', () => { S.booking.when = 'later'; go('/search'); });
    const [res, hist] = await Promise.all([api('GET', '/trips/reservations').catch(() => ({ reservations: [] })), api('GET', '/me/trips')]);
    const fmtWhen = (d) => new Date(d).toLocaleString(state.lang === 'en' ? 'en-GB' : 'fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
    $('#res', el).innerHTML = res.reservations.length ? res.reservations.map((r) => `<div class="card" style="border-left:4px solid var(--green-500)">
        <div class="row"><div style="width:44px">${serviceArt[r.service]}</div><div class="grow"><b>${fmtWhen(r.scheduled_for)}</b><div class="small muted">${esc(r.pickup_address)} → ${esc(r.dropoff_address)}</div></div><b class="num">${money(r.estimated_fare)}</b></div>
        <div class="row between" style="margin-top:10px"><span class="small muted">${esc(r.code)} · PIN <b>${esc(r.safety_pin || '')}</b></span><button class="btn xs outline" data-cancel="${r.id}">${t('cancel')}</button></div></div>`).join('')
      : `<div class="card flat center small muted">${state.lang === 'en' ? 'No reservations. Book a ride from tomorrow up to 7 days ahead.' : 'Aucune réservation. Réservez de demain jusqu\'à 7 jours à l\'avance.'}</div>`;
    $$('[data-cancel]', el).forEach((b) => b.addEventListener('click', async () => { if (!confirm(state.lang === 'en' ? 'Cancel this reservation?' : 'Annuler cette réservation ?')) return; await api('POST', `/trips/${b.dataset.cancel}/cancel`, { reason: 'reservation_cancelled' }); toast('✓'); render(); }));
    $('#list', el).innerHTML = hist.trips.length ? hist.trips.map((x) => `<div class="list-item" style="cursor:pointer" data-trip="${x.id}"><div style="width:40px">${serviceArt[x.service] || ''}</div>
      <div class="grow"><b>${esc(x.dropoff_address)}</b><div class="small muted">${CG.date(x.requested_at)} · ${CG.time(x.requested_at)} · ${esc(x.code)}</div></div>
      <div style="text-align:right"><b class="num">${money(x.final_fare || x.estimated_fare)}</b><div>${x.status === 'completed' ? '<span class="badge">✓</span>' : '<span class="badge gray">' + (state.lang === 'en' ? 'Cancelled' : 'Annulée') + '</span>'}</div></div></div>`).join('') : `<div class="empty">${t('no_trips')}</div>`;
    $$('[data-trip]', el).forEach((it) => it.addEventListener('click', () => go('/tripinfo/' + it.dataset.trip)));
  });

  // ------------------------------------------------------------------ past trip: details and complaints (status, support replies)
  route('tripinfo', async (id) => {
    const el = screen(`${topbar(state.lang === 'en' ? 'Trip details' : 'Détail de la course', 'activity')}<div class="screen-pad" id="c"><div class="empty">…</div></div>`);
    bindBack(el);
    const load = async () => {
      const r = await api('GET', '/trips/' + id);
      const x = r.trip;
      $('#c', el).innerHTML = `<div class="card"><div class="row between"><b>${esc(label(x.service))}</b><span class="tiny muted">${esc(x.code)}</span></div>
          <div class="row" style="margin-top:10px;align-items:stretch"><div class="route-dots"><span class="a"></span><span class="l"></span><span class="b"></span></div>
            <div class="grow col" style="gap:10px"><div class="small">${esc(x.pickup_address)}</div><div class="small">${esc(x.dropoff_address)}</div></div></div>
          <div class="row between" style="margin-top:12px"><span class="small muted">${CG.date(x.requested_at)} ${CG.time(x.requested_at)}${x.driver_name ? ' · ' + esc(x.driver_name) : ''}</span><b class="num">${money(x.final_fare || x.estimated_fare)}</b></div></div>
        ${CG.complaintsBlock(r.complaints)}
        ${x.status === 'completed' ? `<button class="btn outline block" id="issue" style="margin-top:14px">${t('report_issue')}</button>` : ''}<div style="height:16px"></div>`;
      CG.bindComplaints($('#c', el), load);
      $('#issue', el)?.addEventListener('click', () => disputeModal(x, load));
    };
    load().catch((err) => toast(err.message));
  });

  // ------------------------------------------------------------------ wallet
  function topUpModal() {
    let method = 'orange_money';
    modal(`<h2>${t('top_up')}</h2><div class="row" style="gap:8px;margin:14px 0">${[25000, 50000, 100000, 200000].map((v, i) => `<button class="chip ${i === 1 ? 'active' : ''}" data-v="${v}">${CG.compact(v)}</button>`).join('')}</div>
      <input class="input lg num" id="amt" value="50000" inputmode="numeric">
      <div class="col" style="gap:8px;margin-top:12px">${['orange_money', 'mtn_momo'].map((m, i) => `<div class="pay-opt ${i ? '' : 'active'}" data-m="${m}">${payLogo(m)}<b>${payName(m)}</b></div>`).join('')}</div>
      <input class="input" id="num" style="margin-top:12px" inputmode="tel" value="${esc(CG.session()?.user?.phone?.replace('+224', '') || '')}">
      <button class="btn block" id="go" style="margin-top:14px">${t('top_up')}</button>`, {
      onMount: (m, close) => {
        $$('[data-v]', m).forEach((c) => c.addEventListener('click', () => { $('#amt', m).value = c.dataset.v; $$('[data-v]', m).forEach((x) => x.classList.toggle('active', x === c)); }));
        $$('.pay-opt', m).forEach((o) => o.addEventListener('click', () => { method = o.dataset.m; $$('.pay-opt', m).forEach((x) => x.classList.toggle('active', x === o)); }));
        $('#go', m).addEventListener('click', async () => {
          const r = await api('POST', '/payments/top-up', { amount: +$('#amt', m).value, method, msisdn: $('#num', m).value });
          close(); S.booking.payment = method; paymentActionModal({ ...r.action, paymentId: r.payment?.id }, () => render());
        });
      },
    });
  }
  route('wallet', async () => {
    const el = screen(`<div class="topbar"><h2 class="grow">${t('wallet')}</h2></div><div class="screen-pad">
      <div class="wallet-card"><div class="row between"><span class="small" style="color:#C8E8D5">${t('balance')}</span><div class="flag-bar"><i></i><i></i><i></i></div></div><div class="bal num" id="bal">—</div>
        <div class="row" style="margin-top:14px;gap:8px"><button class="btn sm" style="background:#fff;color:var(--forest)" id="topup">${t('top_up')}</button><span class="small" style="color:#C8E8D5">Orange Money · MTN MoMo</span></div></div>
      <h3 style="margin:20px 0 8px">${t('payment')}</h3>
      <div class="col" style="gap:8px">${['orange_money', 'mtn_momo', 'cash'].map((m) => `<div class="pay-opt ${S.booking.payment === m ? 'active' : ''}" data-m="${m}">${payLogo(m)}<b class="grow">${payName(m)}</b>${S.booking.payment === m ? '<span class="badge">Par défaut</span>' : ''}</div>`).join('')}</div>
      <h3 style="margin:20px 0 8px">${t('history')}</h3><div class="card" style="padding:2px 14px"><div class="list" id="list"></div></div></div>`, { tab: 'wallet' });
    $('#topup', el).addEventListener('click', topUpModal);
    $$('.pay-opt', el).forEach((o) => o.addEventListener('click', () => { S.booking.payment = o.dataset.m; CG.store.set('payment', o.dataset.m); render(); }));
    const w = await api('GET', '/me/wallet');
    $('#bal', el).textContent = money(w.balance);
    const reason = { top_up: 'Recharge', purchase: 'Paiement', refund: 'Remboursement', promo: 'Promo' };
    $('#list', el).innerHTML = w.entries.map((e) => `<div class="list-item"><span class="pay-logo ${e.direction === 'credit' ? 'cash' : 'wallet'}" style="width:34px;height:34px">${e.direction === 'credit' ? icons.plus.replace('<svg', '<svg style="width:16px"') : icons.minus.replace('<svg', '<svg style="width:16px"')}</span>
      <div class="grow"><b>${esc(e.memo || reason[e.reason] || e.reason)}</b><div class="small muted">${CG.date(e.created_at)}</div></div><b class="num" style="color:${e.direction === 'credit' ? 'var(--green-600)' : 'var(--ink)'}">${e.direction === 'credit' ? '+' : '−'}${money(e.amount)}</b></div>`).join('') || `<div class="empty">—</div>`;
  });

  // ------------------------------------------------------------------ profile & settings
  // ------------------------------------------------------------------ my places (home, work, others): set, rename, move, delete
  route('places', async () => {
    const el = screen(`${topbar(L('Mes adresses', 'My places'), 'profile')}<div class="screen-pad col">
      <p class="small muted">${L('Enregistrez votre maison, votre bureau et vos lieux habituels pour commander en un geste. Renommez-les quand vous voulez.', 'Save your home, work and usual places to book in one tap. Rename them any time.')}</p>
      <div class="card" style="padding:4px 16px"><div class="list" id="pl"><div class="empty">…</div></div></div>
      <button class="btn outline block" id="add">${smallIcon('plus', 18)} ${L('Ajouter une adresse', 'Add a place')}</button>
    </div>`);
    bindBack(el);
    let items = [];
    const load = async () => {
      items = withSlots((await api('GET', '/me/places')).places);
      $('#pl', el).innerHTML = items.map((p, i) => `<div class="list-item" data-i="${i}" style="cursor:pointer">
        <div style="width:40px;height:40px;border-radius:12px;background:var(--green-50);display:grid;place-items:center;color:var(--green-700);flex:0 0 auto">${smallIcon(PLACE_ICON[p.kind], 20)}</div>
        <div class="grow" style="min-width:0"><b>${esc(p.label)}</b>
          <div class="small muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${p.empty ? L('Aucune adresse — touchez pour ajouter', 'No address yet — tap to add') : esc(p.address)}</div></div>
        ${p.empty ? '<span class="muted">›</span>'
          : `<button class="icon-btn" data-act="rename" title="${L('Renommer', 'Rename')}" aria-label="${L('Renommer', 'Rename')}" style="width:36px;height:36px;box-shadow:none;flex:0 0 auto">${smallIcon('edit', 17)}</button>
             <button class="icon-btn" data-act="delete" title="${L('Supprimer', 'Delete')}" aria-label="${L('Supprimer', 'Delete')}" style="width:36px;height:36px;box-shadow:none;flex:0 0 auto">${smallIcon('trash', 17)}</button>`}
      </div>`).join('');
    };
    CG.on($('#pl', el), 'click', '.list-item', (e, it) => {
      const p = items[+it.dataset.i];
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'rename') return renamePlace(p, load);
      if (act === 'delete') return confirmDelete(p, load);
      S.afterPick = 'places';
      go('/pick/' + (p.empty ? p.kind : p.id)); // set the address, or move an existing place
    });
    $('#add', el).addEventListener('click', () => { S.afterPick = 'places'; go('/pick/new'); });
    load().catch((err) => toast(err.message));
  });

  // Address picker for saved places. target: 'home' | 'work' | 'new' | <place id>
  route('pick', (target = 'new') => {
    const isSlot = target === 'home' || target === 'work';
    const title = isSlot ? `${L('Adresse', 'Address')} · ${slotName(target)}` : target === 'new' ? L('Nouvelle adresse', 'New place') : L('Modifier l\'adresse', 'Change address');
    const back = S.afterPick || 'places';
    const el = screen(`${topbar(title, back)}<div class="screen-pad" style="padding-top:4px">
      <div class="card row">${smallIcon('search', 20)}<input class="input" id="q" placeholder="${L('Quartier, repère, rue…', 'Neighbourhood, landmark, street…')}" autofocus style="border:0;box-shadow:none"></div>
      <div style="height:12px"></div>${onMapRow()}
      <p class="tiny muted" style="margin:2px 2px 6px;text-transform:uppercase;letter-spacing:.06em;font-weight:700">${t('search_place')}</p>
      <div class="card" style="padding:4px 14px"><div class="list" id="results"></div></div>
    </div>`);
    bindBack(el);
    const save = async (spot) => {
      try {
        if (isSlot) await api('POST', '/me/places', { kind: target, ...spot });
        else if (target === 'new') {
          const { place } = await api('POST', '/me/places', { kind: 'other', label: spot.address.slice(0, 40), ...spot });
          go('/' + back);
          return renamePlace(place, () => render()); // let them name it right away ("Chez Tata", "École des enfants"…)
        } else await api('PATCH', `/me/places/${target}`, spot);
        toast(L('Adresse enregistrée', 'Address saved'));
        go('/' + back);
      } catch (err) { toast(err.message); }
    };
    $('#onmap', el)?.addEventListener('click', async () => {
      let start;
      if (!isSlot && target !== 'new') start = (await api('GET', '/me/places').catch(() => ({ places: [] }))).places.find((p) => p.id === target);
      else if (isSlot) start = (await api('GET', '/me/places').catch(() => ({ places: [] }))).places.find((p) => p.kind === target);
      pickOnMap({ title, start: start && { lat: +start.lat, lng: +start.lng }, back: 'pick/' + target, onConfirm: save });
    });
    const search = async (q) => {
      const r = await api('GET', '/landmarks' + (q ? '?q=' + encodeURIComponent(q) : ''));
      $('#results', el).innerHTML = r.landmarks.map((l) => `<div class="list-item" data-lat="${l.lat}" data-lng="${l.lng}" data-name="${esc(l.name)}" style="cursor:pointer">
        <div style="width:36px;height:36px;border-radius:12px;background:#F1F4F2;display:grid;place-items:center">${smallIcon('pin', 18)}</div>
        <div class="grow"><b>${esc(l.name)}</b><div class="small muted">Conakry</div></div></div>`).join('') || '<div class="empty">—</div>';
    };
    $('#q', el).addEventListener('input', (e) => search(e.target.value));
    CG.on($('#results', el), 'click', '.list-item', (_e, it) => save({ address: it.dataset.name, lat: +it.dataset.lat, lng: +it.dataset.lng }));
    search('');
  });

  // ------------------------------------------------------------------ choose a spot on the map with the centre pointer
  route('mappick', async () => {
    const mp = S.mapPick;
    if (!mp) return go('/home');
    const pin = `<svg width="46" height="58" viewBox="0 0 46 58" aria-hidden="true"><path d="M23 56S42 38.6 42 23A19 19 0 0 0 4 23c0 15.6 19 33 19 33z" fill="#12362A"/><circle cx="23" cy="23" r="8.5" fill="#23A35E" stroke="#fff" stroke-width="3.5"/></svg>`;
    const el = screen(`
      <div class="map-wrap full"><div class="map-canvas" id="map"></div>
        <div style="position:absolute;left:50%;top:42%;width:12px;height:5px;margin:-2px 0 0 -6px;border-radius:50%;background:rgba(14,26,20,.28);pointer-events:none"></div>
        <div id="pin" style="position:absolute;left:50%;top:42%;transform:translate(-50%,-100%);pointer-events:none;transition:transform .18s ease">${pin}</div>
        <div class="map-overlay-top" style="align-items:center"><button class="icon-btn" data-back="${esc(mp.back)}" aria-label="${t('back')}">${icons.back}</button>
          <div class="card small" style="padding:8px 12px;border-radius:14px"><b>${esc(mp.title)}</b></div><span class="grow"></span>
          <button class="icon-btn" id="me" title="${L('Ma position', 'My location')}" aria-label="${L('Ma position', 'My location')}">${icons.nav}</button></div>
      </div>
      <div class="sheet" style="padding-bottom:22px">
        <p class="tiny muted" style="text-transform:uppercase;letter-spacing:.06em;font-weight:700">${L('Déplacez la carte sous le pointeur', 'Move the map under the pointer')}</p>
        <div class="row" style="margin:10px 0 14px;align-items:flex-start">${smallIcon('pin', 22)}<div class="grow"><b id="addr" style="font-size:17px">…</b><div class="small muted" id="near"></div></div></div>
        <button class="btn block" id="ok" disabled>${L('Confirmer cette adresse', 'Confirm this address')}</button>
      </div>`);
    bindBack(el);
    let spot = null, seq = 0;
    const moving = () => {
      seq++; spot = null;
      $('#pin', el).style.transform = 'translate(-50%,-118%)';
      $('#addr', el).textContent = '…'; $('#near', el).textContent = ''; $('#ok', el).disabled = true;
    };
    const settle = async (c) => {
      const mine = ++seq;
      $('#pin', el).style.transform = 'translate(-50%,-100%)';
      try {
        const r = await api('GET', `/locate?lat=${c.lat.toFixed(6)}&lng=${c.lng.toFixed(6)}&lang=${state.lang}`);
        if (mine !== seq) return; // the map moved again meanwhile
        spot = { lat: +c.lat.toFixed(6), lng: +c.lng.toFixed(6), address: r.address, landmark: r.landmark };
        $('#addr', el).textContent = r.address;
        $('#near', el).textContent = r.address === r.landmark ? 'Conakry' : `${L('Repère', 'Landmark')} : ${r.landmark} · ${r.landmarkDistanceM < 1000 ? r.landmarkDistanceM + ' m' : (r.landmarkDistanceM / 1000).toFixed(1) + ' km'}`;
        $('#ok', el).disabled = false;
      } catch (err) { if (mine === seq) { $('#addr', el).textContent = err.message; } }
    };
    const map = await mountPickerMap($('#map', el), { center: { lat: +mp.start.lat, lng: +mp.start.lng }, onMove: moving, onIdle: settle });
    if (!map) { toast(L('Carte indisponible (mode économie de données ?)', 'Map unavailable (data saver on?)')); return go('/' + mp.back); }
    $('#me', el).addEventListener('click', () => {
      if (!navigator.geolocation) return toast(L('Position indisponible', 'Location unavailable'));
      navigator.geolocation.getCurrentPosition((pos) => map.setCenter({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => toast(L('Autorisez la localisation pour utiliser votre position', 'Allow location access to use your position')), { enableHighAccuracy: true, timeout: 10000 });
    });
    $('#ok', el).addEventListener('click', () => { if (spot) { S.mapPick = null; mp.onConfirm(spot); } });
  });

  route('profile', () => {
    const u = CG.session()?.user || {};
    const el = screen(`<div class="topbar"><h2 class="grow">${t('profile')}</h2></div><div class="screen-pad col">
      <div class="card row">${avatar(u.fullName, 'lg')}<div class="grow"><h3>${esc(u.fullName)}</h3><div class="small muted">${esc(u.phone || '')}</div></div><span class="badge">★ ${u.rating || '5.0'}</span></div>
      <div class="card" style="padding:4px 16px"><div class="list">
        <div class="list-item">${icons.globe.replace('<svg', '<svg style="width:22px;height:22px;color:var(--green-600)"')}<b class="grow">${t('language')}</b><div class="seg" id="lang"><button data-l="fr" class="${state.lang === 'fr' ? 'active' : ''}">FR</button><button data-l="en" class="${state.lang === 'en' ? 'active' : ''}">EN</button></div></div>
        <div class="list-item">${icons.signal.replace('<svg', '<svg style="width:22px;height:22px;color:var(--green-600)"')}<div class="grow"><b>${t('low_data')}</b><div class="small muted">${t('low_data_sub')}</div></div><label class="toggle"><input type="checkbox" id="low" ${state.lowData ? 'checked' : ''}><span></span></label></div>
        <a class="list-item" href="#/places" style="color:inherit">${icons.home.replace('<svg', '<svg style="width:22px;height:22px;color:var(--green-600)"')}<div class="grow"><b>${state.lang === 'en' ? 'My places' : 'Mes adresses'}</b><div class="small muted">${state.lang === 'en' ? 'Home, work and saved places' : 'Maison, bureau et lieux enregistrés'}</div></div><span class="muted">›</span></a>
        <a class="list-item" href="#/activity" style="color:inherit">${icons.clock.replace('<svg', '<svg style="width:22px;height:22px;color:var(--green-600)"')}<b class="grow">${state.lang === 'en' ? 'My reservations' : 'Mes réservations'}</b><span class="muted">›</span></a>
        <div class="list-item">${icons.users.replace('<svg', '<svg style="width:22px;height:22px;color:var(--green-600)"')}<b class="grow">${t('emergency_contacts')}</b><span class="muted">›</span></div>
      </div></div>
      <div class="card" style="background:var(--green-50);box-shadow:none"><div class="row" style="align-items:flex-start">${icons.sms.replace('<svg', '<svg style="width:24px;height:24px;color:var(--green-700);flex:0 0 auto"')}<div>
        <b>${t('sms_booking')} — 1414</b><div class="small" style="margin-top:4px;line-height:1.6">TAXI Kipé A Kaloum<br>MOTO Madina A Bambeto DEMAIN 7H30<br>COLIS Madina A Kipé 622123456<br>STATUT · ANNULER · AIDE</div></div></div></div>
      <a class="card row" href="tel:+224620000000" style="color:inherit">${icons.headset.replace('<svg', '<svg style="width:24px;height:24px;color:var(--green-700)"')}<div class="grow"><b>${t('call_center')}</b><div class="small muted">620 00 00 00 · 6h–23h · Français, Pular, Malinké, Soussou</div></div></a>
      <button class="btn outline block" id="logout">${t('logout')}</button>
      ${state.demo ? `<p class="tiny muted center">${t('demo_mode')}</p>` : ''}<div style="height:10px"></div></div>`, { tab: 'profile' });
    $$('#lang button', el).forEach((b) => b.addEventListener('click', () => { CG.setLang(b.dataset.l); api('PATCH', '/me', { language: b.dataset.l }).catch(() => {}); render(); }));
    $('#low', el).addEventListener('change', (e) => { CG.setLowData(e.target.checked); api('PATCH', '/me', { lowDataMode: e.target.checked }).catch(() => {}); render(); });
    $('#logout', el).addEventListener('click', () => { CG.setSession(null); go('/login'); });
  });

  // ------------------------------------------------------------------ boot
  document.addEventListener('DOMContentLoaded', () => {
    if (state.demo && !CG.session()) CG.setSession({ user: { id: 'demo-customer', fullName: 'Aïssatou Bah', phone: '+224622100001', rating: 4.92 }, accessToken: 'demo' });
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(() => {});
    render();
  });
})();
