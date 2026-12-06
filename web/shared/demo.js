/* ConakryGo demo backend — an in-browser mock of the API so every app can be explored
   without a server (GitHub Pages, design reviews, offline demos). Enabled with ?demo=1,
   or automatically when the API cannot be reached. Data is fictional. */
(function () {
  'use strict';
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const id = () => 'demo-' + Math.floor(rnd() * 1e9).toString(36) + Date.now().toString(36).slice(-4);
  const code = (p) => p + '-' + Math.floor(rnd() * 36 ** 6).toString(36).toUpperCase().padStart(6, 'X');
  const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  const FIRST = ['Mamadou', 'Ibrahima', 'Fatoumata', 'Aïssatou', 'Mariama', 'Ousmane', 'Kadiatou', 'Abdoulaye', 'Hawa', 'Thierno', 'Fodé', 'Nènè', 'Moussa', 'Saliou', 'Djénabou', 'Lansana', 'Aminata', 'Boubacar', 'Kadija', 'Sekouba'];
  const LAST = ['Diallo', 'Camara', 'Sylla', 'Bah', 'Soumah', 'Barry', 'Keïta', 'Sow', 'Kouyaté', 'Baldé', 'Cissé', 'Bangoura', 'Kourouma', 'Kaba', 'Touré', 'Conté', 'Fofana', 'Sacko'];
  const name = () => `${pick(FIRST)} ${pick(LAST)}`;
  const PLACES = [
    { name: 'Kaloum (Centre-ville)', lat: 9.5092, lng: -13.7122 }, { name: 'Marché Madina', lat: 9.5450, lng: -13.6660 },
    { name: 'Rond-point Bambeto', lat: 9.5880, lng: -13.6450 }, { name: 'Kipé', lat: 9.5960, lng: -13.6550 },
    { name: 'Aéroport de Gbessia', lat: 9.5769, lng: -13.6120 }, { name: 'Université Gamal', lat: 9.5420, lng: -13.6730 },
    { name: 'Hamdallaye', lat: 9.5600, lng: -13.6550 }, { name: 'Taouyah', lat: 9.5700, lng: -13.6650 }, { name: 'Cosa', lat: 9.6040, lng: -13.6230 },
    { name: 'Lambanyi', lat: 9.6250, lng: -13.6200 }, { name: 'Kaporo', lat: 9.6220, lng: -13.6450 }, { name: 'Hôpital Donka', lat: 9.5390, lng: -13.6830 },
    { name: 'Matoto', lat: 9.5750, lng: -13.6000 }, { name: 'Enco 5', lat: 9.5880, lng: -13.5900 }, { name: 'Camayenne', lat: 9.5350, lng: -13.6880 },
    { name: 'Sonfonia', lat: 9.6600, lng: -13.5900 }, { name: 'Nongo', lat: 9.6400, lng: -13.6300 }, { name: 'Dixinn', lat: 9.5470, lng: -13.6750 },
  ];
  const SERVICES = ['moto_taxi', 'ride_car', 'ride_comfort', 'tricycle', 'package', 'food', 'shopping'];
  const RULES = {
    moto_taxi: [3000, 1500, 100, 5000, 500], ride_car: [5000, 2500, 200, 10000, 1000], ride_comfort: [8000, 3500, 300, 15000, 1500],
    tricycle: [4000, 2000, 150, 7000, 500], package: [5000, 1800, 100, 10000, 500], food: [5000, 1500, 0, 8000, 0], shopping: [7000, 1500, 0, 10000, 0],
  };
  const hav = (a, b) => { const R = 6371000, r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r; const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
  const r500 = (n) => Math.round(n / 500) * 500;
  function fare(service, a, b) {
    const [base, km, minute, minimum, fee] = RULES[service];
    const d = hav(a, b) * 1.35, dur = (d / 1000 / (['moto_taxi', 'package', 'food'].includes(service) ? 24 : 18)) * 3600;
    return { distanceM: Math.round(d), durationS: Math.round(dur), total: r500(Math.max(base + d / 1000 * km + dur / 60 * minute, minimum) + fee) };
  }

  // ---------------- dataset ----------------
  const me = { id: 'demo-customer', phone: '+224622100001', fullName: 'Aïssatou Bah', role: 'customer', language: 'fr', lowDataMode: false, rating: 4.92 };
  const driver = { id: 'demo-driver', name: 'Mamadou Diallo', phone: '+224622200001', rating: 4.91, trips: 1284, since: 2019, vehicle: 'Toyota Corolla verte', plate: 'RC 4521 B', lat: 9.5432, lng: -13.6705 };
  const wallet = { balance: 125000, entries: [
    { id: 1, direction: 'credit', reason: 'top_up', amount: 100000, memo: 'Recharge Orange Money', created_at: ago(60 * 26) },
    { id: 2, direction: 'debit', reason: 'purchase', amount: 25000, memo: 'Course CG-7K2PQX', created_at: ago(60 * 20) },
    { id: 3, direction: 'credit', reason: 'refund', amount: 50000, memo: 'Litige LIT-9QW2EE', created_at: ago(60 * 5) },
  ] };
  const myTrips = Array.from({ length: 8 }, (_, i) => {
    const a = pick(PLACES), b = pick(PLACES.filter((p) => p !== a)), s = pick(['moto_taxi', 'ride_car', 'package', 'ride_car']);
    const f = fare(s, a, b);
    return { id: id(), code: code('CG'), service: s, status: i === 3 ? 'cancelled_by_customer' : 'completed', pickup_address: a.name, dropoff_address: b.name,
      final_fare: f.total, estimated_fare: f.total, payment_method: pick(['cash', 'orange_money', 'mtn_momo']), requested_at: ago(60 * 24 * i + 200), other_party: name() };
  });
  const merchants = [
    { id: 'm1', name: 'Chez Fatou — Saveurs de Guinée', category: 'restaurant', description: 'Riz gras, sauce feuille, poulet yassa', rating_avg: 4.8, rating_count: 412, prep_time_min: 20, is_open: true, lat: 9.548, lng: -13.6745, landmark: 'Face Mosquée de Dixinn', color: '#F2A93B' },
    { id: 'm2', name: 'Le Damier Grill', category: 'restaurant', description: 'Brochettes, poisson braisé, alloco', rating_avg: 4.6, rating_count: 233, prep_time_min: 25, is_open: true, lat: 9.535, lng: -13.688, landmark: 'Corniche Camayenne', color: '#CE1126' },
    { id: 'm3', name: 'Pharmacie Kipé Centre', category: 'pharmacy', description: 'Pharmacie de garde 24/7', rating_avg: 4.9, rating_count: 98, prep_time_min: 10, is_open: true, lat: 9.596, lng: -13.655, landmark: 'Carrefour Kipé', color: '#23A35E' },
    { id: 'm4', name: 'Supermarché Prima Center', category: 'supermarket', description: 'Épicerie, produits frais, boissons', rating_avg: 4.5, rating_count: 156, prep_time_min: 15, is_open: true, lat: 9.57, lng: -13.665, landmark: 'Taouyah', color: '#2F80ED' },
    { id: 'm5', name: 'Café Bissap & Co', category: 'restaurant', description: 'Jus locaux, beignets, fataya', rating_avg: 4.7, rating_count: 310, prep_time_min: 12, is_open: false, lat: 9.51, lng: -13.71, landmark: 'Kaloum, près du Port', color: '#9B51E0' },
  ];
  const products = {
    m1: [['Riz gras au poulet', 'Jollof rice with chicken', 35000], ['Sauce feuille (manioc)', 'Cassava leaf stew', 30000], ['Poulet yassa', 'Chicken yassa', 40000], ['Fonio au lait', 'Fonio with milk', 15000], ['Jus de bissap', 'Hibiscus juice', 8000], ['Jus de gingembre', 'Ginger juice', 8000]],
    m2: [['Poisson braisé + alloco', 'Grilled fish + plantain', 55000], ['Brochettes de bœuf (x4)', 'Beef skewers (x4)', 30000], ['Frites maison', 'Home fries', 12000]],
    m3: [['Paracétamol 500mg', 'Paracetamol 500mg', 10000], ['Solution SRO', 'Oral rehydration salts', 6000], ['Moustiquaire imprégnée', 'Treated mosquito net', 45000]],
    m4: [['Riz local 5kg', 'Local rice 5kg', 60000], ['Huile de palme 1L', 'Palm oil 1L', 25000], ['Eau minérale x6', 'Mineral water x6', 18000], ['Lait en poudre 400g', 'Powdered milk 400g', 35000]],
    m5: [['Fataya (x3)', 'Fataya (x3)', 15000], ['Beignets', 'Doughnuts', 8000]],
  };
  // Demo dish pictures: small drawn plates (data URIs) so the demo shows photos without loading anything
  const dish = (base, a, b, c, drink) => 'data:image/svg+xml;utf8,' + encodeURIComponent(drink
    ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#FFF4EC"/><path d="M62 40h76l-10 136H72z" fill="#fff" stroke="#E8DCD0" stroke-width="4"/><path d="M68 70h64l-8 100H76z" fill="${base}"/><circle cx="120" cy="52" r="16" fill="${a}"/><rect x="104" y="18" width="6" height="70" rx="3" fill="${b}" transform="rotate(14 107 53)"/></svg>`
    : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#FFF4EC"/><circle cx="100" cy="104" r="86" fill="#E9E1D8"/><circle cx="100" cy="100" r="84" fill="#fff"/><circle cx="100" cy="100" r="64" fill="#F8F2EC"/><ellipse cx="100" cy="104" rx="54" ry="44" fill="${base}"/><circle cx="82" cy="92" r="16" fill="${a}"/><circle cx="116" cy="88" r="13" fill="${b}"/><circle cx="108" cy="118" r="11" fill="${c}"/><circle cx="76" cy="120" r="7" fill="${b}"/><circle cx="128" cy="110" r="6" fill="${a}"/></svg>`);
  const DETAILS = {
    'm1-p0': ['Riz rouge mijoté, poulet doré, légumes', 'Slow-cooked red rice, golden chicken, vegetables', 42000, dish('#E8743B', '#B5542A', '#3BB273', '#FFC542')],
    'm1-p1': ['Feuilles de manioc, huile rouge, viande', 'Cassava leaves, red palm oil, meat', null, dish('#2E6B3A', '#7A4B2A', '#E8743B', '#3E8E4E')],
    'm1-p2': ['Poulet mariné citron-oignon, riz blanc', 'Lemon-onion marinated chicken, white rice', 48000, dish('#F6E7C1', '#C98A3A', '#F2C14E', '#7CB342')],
    'm1-p3': ['Fonio fin, lait caillé sucré', 'Fine fonio with sweet curdled milk', null, dish('#F4EAD5', '#E6D3A8', '#FFFFFF', '#D9C08A')],
    'm1-p4': ['Fleurs d’hibiscus, menthe, bien frais', 'Hibiscus flowers, mint, served cold', null, dish('#9B1B30', '#3BB273', '#FF4F6D', '', true)],
    'm1-p5': ['Gingembre frais pressé, citron', 'Fresh pressed ginger, lemon', 10000, dish('#F2C14E', '#FFE08A', '#3BB273', '', true)],
    'm2-p0': ['Poisson grillé au charbon, banane plantain frite', 'Charcoal-grilled fish, fried plantain', 62000, dish('#E3A64A', '#8C5A2B', '#F2C14E', '#3BB273')],
    'm2-p1': ['Bœuf mariné aux épices, oignons', 'Spice-marinated beef, onions', null, dish('#8C4A2F', '#5C2E1A', '#E8743B', '#7CB342')],
    'm2-p2': ['Pommes de terre fraîches, sel, piment', 'Fresh potatoes, salt, chili', null, dish('#F2C14E', '#E0A82E', '#FFD966', '#D94F2B')],
  };
  Object.keys(products).forEach((m) => { products[m] = products[m].map(([fr, en, price], i) => {
    const d = DETAILS[`${m}-p${i}`];
    return { id: `${m}-p${i}`, merchant_id: m, name_fr: fr, name_en: en, price, is_available: true, description_fr: d?.[0] || null, description_en: d?.[1] || null,
      compare_at_price: d?.[2] || null, image_url: d?.[3] || null, category_id: m === 'm1' ? (i >= 4 ? 'cat-drinks' : i === 3 ? 'cat-sweet' : 'cat-main') : null };
  }); });
  const merchantCategories = [{ id: 'cat-main', name_fr: 'Plats', name_en: 'Mains' }, { id: 'cat-sweet', name_fr: 'Desserts', name_en: 'Desserts' }, { id: 'cat-drinks', name_fr: 'Boissons', name_en: 'Drinks' }];

  // Admin dataset
  const drivers = Array.from({ length: 28 }, (_, i) => {
    const kind = i % 3 === 0 ? 'moto' : 'car';
    const status = i < 5 ? 'under_review' : i === 6 ? 'suspended' : i === 7 ? 'pending_documents' : 'approved';
    const p = pick(PLACES);
    return { user_id: 'drv-' + i, full_name: i === 0 ? 'Saliou Kaba' : name(), phone: `+22462${String(2000000 + i * 7919).slice(0, 7)}`, status, is_online: status === 'approved' && rnd() > .35,
      rating_avg: (4.3 + rnd() * .7).toFixed(2), total_trips: Math.floor(rnd() * 2400), acceptance_rate: (78 + rnd() * 22).toFixed(1), services: kind === 'moto' ? ['moto_taxi', 'package', 'food'] : ['ride_car', 'package'],
      pending_docs: status === 'under_review' ? 2 + (i % 3) : 0, vehicles: [{ kind, plate: `${kind === 'moto' ? 'MC' : 'RC'} ${1000 + i * 37} ${'ABC'[i % 3]}`, model: kind === 'moto' ? 'Haojue HJ125' : pick(['Toyota Corolla', 'Hyundai Elantra', 'Toyota Yaris', 'Kia Rio']) }],
      current_lat: p.lat + (rnd() - .5) * .02, current_lng: p.lng + (rnd() - .5) * .02, joined_at: ago(60 * 24 * (5 + i * 9)), busy: rnd() > .6 };
  });
  const allTrips = Array.from({ length: 60 }, (_, i) => {
    const a = pick(PLACES), b = pick(PLACES.filter((p) => p !== a)), s = pick(['moto_taxi', 'moto_taxi', 'ride_car', 'ride_car', 'package', 'food', 'ride_comfort', 'tricycle']);
    const f = fare(s, a, b);
    const status = i < 9 ? pick(['searching', 'accepted', 'driver_arriving', 'in_progress', 'in_progress']) : pick(['completed', 'completed', 'completed', 'completed', 'cancelled_by_customer', 'no_driver_found']);
    return { id: 'trip-' + i, code: code('CG'), service: s, status, channel: pick(['app', 'app', 'app', 'app', 'web', 'sms', 'call_center']), pickup_address: a.name, dropoff_address: b.name,
      pickup_lat: a.lat, pickup_lng: a.lng, dropoff_lat: b.lat, dropoff_lng: b.lng, estimated_fare: f.total, final_fare: status === 'completed' ? f.total : null,
      payment_method: pick(['cash', 'cash', 'orange_money', 'mtn_momo', 'wallet']), payment_status: status === 'completed' ? 'succeeded' : 'pending', requested_at: ago(i * 23 + 3),
      customer_name: name(), driver_name: status === 'searching' || status === 'no_driver_found' ? null : name(), driver_lat: a.lat + .004, driver_lng: a.lng - .003 };
  });
  const disputes = [
    ['urgent', 'safety', 'open', 'Le chauffeur roulait très vite sur la route Le Prince et téléphonait en conduisant.'],
    ['high', 'payment_issue', 'investigating', 'J\'ai payé par Orange Money mais l\'application indique toujours "en attente".'],
    ['high', 'lost_item', 'awaiting_reply', 'J\'ai oublié mon sac (noir, avec un ordinateur) dans la voiture RC 4521 B.'],
    ['normal', 'overcharge', 'open', 'Le prix final était de 45 000 GNF au lieu des 32 000 GNF annoncés.'],
    ['high', 'damaged_package', 'open', 'Le colis est arrivé ouvert et un article manquait.'],
    ['normal', 'missing_items', 'investigating', 'Il manquait le jus de bissap dans ma commande Chez Fatou.'],
    ['low', 'customer_behavior', 'resolved', 'Le client a refusé de payer la totalité de la course en espèces.'],
  ].map(([priority, category, status, description], i) => ({ id: 'dsp-' + i, code: code('LIT'), priority, category, status, description, opened_by_name: name(), opened_by_role: category === 'customer_behavior' ? 'driver' : 'customer',
    assigned_name: status === 'open' ? null : 'Nènè Bangoura', trip_code: allTrips[i + 10].code, trip_id: allTrips[i + 10].id, created_at: ago(i * 140 + 30), sla_due_at: new Date(Date.now() + (i - 1) * 3600e3 * 6).toISOString(), sla_breached: i === 0 }));
  const disputeMessages = { 'dsp-1': [{ id: 1, author: 'Kadiatou Keïta', author_role: 'customer', body: 'Voici la capture du SMS Orange Money : transaction réussie à 14h32.', created_at: ago(300), is_internal: false },
    { id: 2, author: 'Nènè Bangoura', author_role: 'support_agent', body: 'Vérifié côté Orange : txn SUCCESS, webhook non reçu. Relance de la réconciliation.', created_at: ago(280), is_internal: true }] };
  const payouts = Array.from({ length: 6 }, (_, i) => ({ id: 'po-' + i, beneficiary: i === 2 ? 'Chez Fatou — Saveurs de Guinée' : name(), kind: i === 2 ? 'merchant' : 'driver', amount: r500(150000 + rnd() * 900000), method: i % 2 ? 'mtn_momo' : 'orange_money', msisdn: '+22462' + Math.floor(1e7 + rnd() * 8e7).toString().slice(0, 7), status: i < 3 ? 'requested' : pick(['paid', 'paid', 'processing']), created_at: ago(i * 200 + 20), balance: r500(200000 + rnd() * 2e6) }));
  const promos = [{ id: 'pr1', code: 'BIENVENUE', description: '-50% sur la première course', discount_pct: 50, max_discount: 20000, used: 4821, usage_limit: 100000, is_active: true, services: [] },
    { id: 'pr2', code: 'TABASKI', description: 'Livraison offerte', discount_flat: 8000, used: 1290, usage_limit: 5000, is_active: true, services: ['food', 'shopping'] },
    { id: 'pr3', code: 'MOTO2000', description: '2 000 GNF sur la moto', discount_flat: 2000, used: 640, usage_limit: 1000, is_active: false, services: ['moto_taxi'] }];
  const PERMS = { 'users.read': 'View accounts', 'users.manage': 'Suspend / ban accounts', 'drivers.read': 'View drivers', 'drivers.verify': 'Approve driver documents', 'drivers.suspend': 'Suspend drivers',
    'merchants.read': 'View merchants', 'merchants.approve': 'Approve merchants', 'trips.read': 'View trips & live map', 'trips.manage': 'Cancel / reassign trips', 'trips.book_on_behalf': 'Call-center booking',
    'calls.log': 'Log calls', 'payments.read': 'View payments', 'payments.refund': 'Refund', 'payouts.approve': 'Approve payouts', 'disputes.read': 'View disputes', 'disputes.handle': 'Handle disputes',
    'disputes.resolve': 'Resolve disputes', 'sos.handle': 'SOS response', 'analytics.read': 'Ops analytics', 'analytics.finance': 'Finance analytics', 'promos.manage': 'Promotions',
    'notifications.broadcast': 'Broadcast', 'pricing.manage': 'Pricing', 'zones.manage': 'Zones', 'settings.manage': 'Settings', 'roles.manage': 'Roles & staff', 'audit.read': 'Audit log',
    'applications.read': 'View applications', 'applications.legal_review': 'Legal review', 'applications.approve': 'Final approval', 'templates.manage': 'Message templates',
    'commissions.manage': 'Commission rates', 'referrals.read': 'Referral programme' };
  const ALL = Object.keys(PERMS);
  const matrix = {
    support_agent: ['users.read', 'drivers.read', 'merchants.read', 'trips.read', 'payments.read', 'disputes.read', 'disputes.handle', 'sos.handle', 'calls.log'],
    call_center_agent: ['users.read', 'trips.read', 'trips.book_on_behalf', 'trips.manage', 'calls.log', 'disputes.read', 'sos.handle', 'merchants.read'],
    finance: ['payments.read', 'payments.refund', 'payouts.approve', 'analytics.read', 'analytics.finance', 'commissions.manage', 'trips.read', 'merchants.read', 'drivers.read'],
    legal: ['applications.read', 'applications.legal_review', 'templates.manage', 'users.read', 'drivers.read', 'merchants.read', 'audit.read'],
    operations_manager: ['users.read', 'drivers.read', 'drivers.suspend', 'trips.read', 'trips.manage', 'trips.book_on_behalf', 'calls.log', 'sos.handle', 'disputes.read', 'disputes.handle', 'analytics.read', 'applications.read', 'merchants.read'],
    marketing_manager: ['promos.manage', 'notifications.broadcast', 'referrals.read', 'analytics.read', 'users.read'],
    driver_manager: ['drivers.read', 'drivers.verify', 'drivers.suspend', 'applications.read', 'users.read', 'trips.read', 'disputes.read'],
    merchant_manager: ['merchants.read', 'merchants.approve', 'applications.read', 'users.read', 'disputes.read', 'disputes.handle'],
    admin: ALL.filter((p) => !['pricing.manage', 'zones.manage', 'settings.manage', 'roles.manage', 'audit.read', 'applications.legal_review', 'templates.manage'].includes(p)),
    super_admin: ALL,
  };
  const staff = [['Kadija Sacko', 'super_admin'], ['Boubacar Fofana', 'admin'], ['Nènè Bangoura', 'support_agent'], ['Lansana Conté', 'call_center_agent'], ['Aminata Touré', 'call_center_agent'], ['Sekouba Kaba', 'finance'], ['Mohamed Soumah', 'operations_manager'], ['Nènè Bah', 'marketing_manager'], ['Abdoulaye Kanté', 'driver_manager'], ['Fatoumata Bangoura', 'merchant_manager'], ['Aïcha Diallo', 'legal']]
    .map(([n, r], i) => ({ id: 'st-' + i, full_name: n, role: r, email: n.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').replace(' ', '.') + '@conakrygo.gn', status: 'active', last_login_at: ago(i * 90 + 5), phone: '+22462000000' + i }));
  const pricing = Object.entries(RULES).map(([service, [base, km, minute, minimum, fee]], i) => ({ id: i + 1, service, zone_name: null, base_fare: base, per_km: km, per_minute: minute, minimum_fare: minimum, booking_fee: fee, cancellation_fee: 3000, commission_pct: service.startsWith('ride') ? 15 : 12, max_surge: 2, is_active: true }));
  const zones = [['KALOUM', 'Kaloum', 9.5092, -13.7122, 3500], ['DIXINN', 'Dixinn', 9.547, -13.675, 3500], ['MATAM', 'Matam', 9.533, -13.655, 3500], ['RATOMA', 'Ratoma', 9.59, -13.64, 6000], ['MATOTO', 'Matoto', 9.565, -13.615, 6000], ['DUBREKA', 'Dubréka', 9.791, -13.523, 8000], ['COYAH', 'Coyah', 9.7066, -13.387, 8000]]
    .map(([c, n, lat, lng, r], i) => ({ id: i + 1, code: c, name: n, city: i > 4 ? n : 'Conakry', center_lat: lat, center_lng: lng, radius_m: r, is_active: true }));
  const audit = Array.from({ length: 18 }, (_, i) => ({ id: i, actor_name: pick(staff).full_name, action: pick(['driver.approve', 'dispute.resolve', 'payout.review', 'pricing.update', 'user.status', 'promo.create', 'trip.cancel', 'roles.update']), entity_type: pick(['driver', 'dispute', 'payout', 'pricing_rule', 'user', 'promo', 'trip', 'role']), entity_id: Math.floor(rnd() * 1e6).toString(16), created_at: ago(i * 47 + 4), ip: '102.176.' + Math.floor(rnd() * 255) + '.' + Math.floor(rnd() * 255) }));
  const merchantOrders = Array.from({ length: 9 }, (_, i) => {
    const items = [products.m1[i % 5], products.m1[(i + 2) % 6]].map((p, k) => ({ name: p.name_fr, quantity: 1 + ((i + k) % 2), unit_price: p.price, line_total: (1 + ((i + k) % 2)) * p.price, image_url: p.image_url }));
    const subtotal = items.reduce((s, x) => s + x.quantity * x.unit_price, 0);
    return { id: 'ord-' + i, code: code('CMD'), status: ['pending', 'pending', 'accepted', 'preparing', 'preparing', 'ready', 'picked_up', 'delivered', 'delivered'][i], customer_name: name(), customer_phone: '+22462' + (2000000 + i * 1371), items,
      subtotal, delivery_fee: 8000, total: subtotal + 8000, delivery_lat: 9.548 + Math.sin(i * 1.7) * 0.022, delivery_lng: -13.6745 + Math.cos(i * 1.3) * 0.025, payment_method: pick(['cash', 'orange_money', 'mtn_momo']), payment_status: 'succeeded', delivery_address: pick(PLACES).name, created_at: ago(i * 11 + 2), rider_name: i >= 5 ? name() : null, notes: i === 1 ? 'Sans piment svp' : null };
  });
  const days = (n) => Array.from({ length: n }, (_, i) => new Date(Date.now() - (n - 1 - i) * 864e5).toISOString().slice(0, 10));

  // ---------------- realtime simulation ----------------
  let subs = [];
  const emit = (ev, payload) => subs.forEach((h) => h[ev]?.(payload));
  let activeTrip = null, driverOnline = false, offerTimer = null;

  function simulateTrip(trip) {
    const start = { lat: driver.lat, lng: driver.lng }, pickup = { lat: trip.pickup_lat, lng: trip.pickup_lng };
    setTimeout(() => {
      if (activeTrip?.id !== trip.id || trip.status !== 'searching') return;
      Object.assign(trip, { status: 'accepted', driver_name: driver.name, driver_phone: driver.phone, driver_rating: driver.rating, make: 'Toyota', model: 'Corolla', color: 'verte', plate_number: driver.plate, driver_lat: start.lat, driver_lng: start.lng });
      emit('trip:updated', { id: trip.id, status: 'accepted', etaMin: 4, driver: { name: driver.name, phone: driver.phone, rating: driver.rating, vehicle: driver.vehicle, plate: driver.plate, lat: start.lat, lng: start.lng } });
      let step = 0;
      const mover = setInterval(() => {
        if (activeTrip?.id !== trip.id || !['accepted', 'driver_arriving'].includes(trip.status)) return clearInterval(mover);
        step++;
        const k = Math.min(1, step / 14);
        trip.driver_lat = start.lat + (pickup.lat - start.lat) * k; trip.driver_lng = start.lng + (pickup.lng - start.lng) * k;
        emit('driver:location', { lat: trip.driver_lat, lng: trip.driver_lng, heading: 30, etaMin: Math.max(1, Math.round(4 * (1 - k))) });
        if (k >= 1) { clearInterval(mover); trip.status = 'arrived'; emit('trip:updated', { id: trip.id, status: 'arrived' }); }
      }, 1500);
    }, 3500);
  }

  // ---------------- router ----------------
  const routes = [];
  const R = (method, pattern, fn) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/?]+)') + '(?:\\?.*)?$'), fn });

  R('POST', '/auth/otp/request', () => ({ sent: true, devCode: '123456', expiresIn: 300 }));
  R('POST', '/auth/otp/verify', (b) => { const role = b.role || 'customer'; return { user: role === 'driver' ? { ...me, id: 'demo-driver', fullName: driver.name, role } : { ...me, fullName: b.fullName || me.fullName, role }, accessToken: 'demo', refreshToken: 'demo-refresh-token-xxxxxxxx', isNew: false }; });
  R('POST', '/auth/login', (b) => ({ user: { id: 'st-0', fullName: b.login.includes('admin') && !b.login.includes('super') ? 'Boubacar Fofana' : 'Kadija Sacko', role: b.login.includes('agent') ? 'call_center_agent' : b.login.includes('admin') && !b.login.includes('super') ? 'admin' : 'super_admin', email: b.login }, accessToken: 'demo', refreshToken: 'demo-refresh-token-xxxxxxxx' }));
  R('GET', '/me', () => ({ user: me, wallet: { balance: wallet.balance }, permissions: ALL, referralCode: 'CGA1B2C3' }));
  R('PATCH', '/me', (b) => { Object.assign(me, b); return { user: me }; });
  R('GET', '/config', () => ({ currency: 'GNF', callCenter: { phone: '+224620000000', hours: '06:00-23:00' }, sms: { shortcode: '1414' }, paymentMethods: { orange_money: true, mtn_momo: true, cash: true, wallet: true } }));
  R('GET', '/locate', (_b, q) => {
    const pt = { lat: +q.get('lat'), lng: +q.get('lng') };
    const near = PLACES.map((p) => ({ p, d: hav(pt, p) })).sort((a, b) => a.d - b.d)[0];
    const en = q.get('lang') === 'en';
    return { ...pt, address: near.d <= 350 ? near.p.name : `${en ? 'Near' : 'Près de'} ${near.p.name}`, landmark: near.p.name, landmarkDistanceM: Math.round(near.d), source: 'landmark' };
  });
  R('GET', '/landmarks', (_b, q) => { const s = (q.get('q') || '').toLowerCase(); return { landmarks: PLACES.filter((p) => !s || p.name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(s.normalize('NFD').replace(/[̀-ͯ]/g, ''))).slice(0, 10).map((p) => ({ key: p.name, name: p.name, lat: p.lat, lng: p.lng })) }; });
  R('POST', '/quotes', (b) => ({ quotes: ['moto_taxi', 'ride_car', 'ride_comfort', 'tricycle'].map((s) => { const f = fare(s, b.pickup, b.dropoff); const disc = b.promoCode?.toUpperCase() === 'BIENVENUE' ? Math.min(20000, r500(f.total / 2)) : 0; return { service: s, total: f.total - disc, subtotal: f.total, discount: disc, distanceM: f.distanceM, durationS: f.durationS, etaPickupMin: s === 'moto_taxi' ? 2 : s === 'tricycle' ? 6 : 4 }; }) }));
  const reservations = [];
  R('GET', '/trips/reservations/window', () => { const n = new Date(); const min = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate() + 1)); return { min, max: new Date(Date.now() + 7 * 864e5), dispatchLeadMin: 15, maxUpcoming: 3 }; });
  R('GET', '/trips/reservations', () => ({ reservations }));
  R('PATCH', '/trips/:id/schedule', (b, _q, p) => { const r = reservations.find((x) => x.id === p.id); if (r) r.scheduled_for = b.scheduledFor; return { trip: r }; });
  R('POST', '/trips', (b) => {
    const f = fare(b.service, b.pickup, b.dropoff);
    if (b.scheduledFor) {
      const r = { id: id(), code: code('CG'), service: b.service, status: 'requested', scheduled_for: b.scheduledFor, pickup_address: b.pickup.address, dropoff_address: b.dropoff.address,
        estimated_fare: f.total, payment_method: b.paymentMethod, safety_pin: String(1000 + Math.floor(rnd() * 8999)) };
      reservations.push(r); reservations.sort((a, c) => new Date(a.scheduled_for) - new Date(c.scheduled_for));
      return { trip: r };
    }
    activeTrip = { id: id(), code: code('CG'), service: b.service, status: 'searching', pickup_address: b.pickup.address, dropoff_address: b.dropoff.address, pickup_lat: b.pickup.lat, pickup_lng: b.pickup.lng,
      dropoff_lat: b.dropoff.lat, dropoff_lng: b.dropoff.lng, estimated_fare: f.total, distance_m: f.distanceM, duration_s: f.durationS, payment_method: b.paymentMethod, safety_pin: String(1000 + Math.floor(rnd() * 8999)), delivery_otp: '4821', requested_at: new Date().toISOString() };
    simulateTrip(activeTrip);
    return { trip: activeTrip };
  });
  // Complaints attached to past trips (demo): seen by the customer and by the driver
  const demoComplaints = {};
  const complaintFor = (tripId, side) => (demoComplaints[tripId] || []).map((c) => ({ ...c, side, can_reply: !['resolved', 'rejected'].includes(c.status),
    messages: c.messages.filter((m) => m.audience === 'all' || m.audience === (side === 'opener' ? 'opener' : 'involved')).map((m) => ({ ...m, mine: m.by === side })) }));
  if (myTrips[1]) {
    demoComplaints[myTrips[1].id] = [{ id: 'cmp-1', code: 'LIT-8K3Q2', category: 'overcharge', category_label: 'Prix facturé', status: 'investigating', created_at: ago(300),
      description: 'Le prix final était 5 000 GNF de plus que l\'estimation, sans détour.', resolution: null,
      messages: [{ id: 1, body: 'Merci, nous comparons le trajet GPS avec l\'estimation.', by: 'staff', audience: 'opener', is_staff: true, author: 'Support', created_at: ago(250) },
        { id: 2, body: 'Un client nous signale un écart de prix. Pouvez-vous nous expliquer le trajet ?', by: 'staff', audience: 'involved', is_staff: true, author: 'Support', created_at: ago(240) }] }];
  }
  R('GET', '/trips/:id', (_b, _q, p) => {
    const trip = activeTrip && activeTrip.id === p.id ? activeTrip : myTrips.find((x) => x.id === p.id) || myTrips[0];
    const side = CG.session()?.user?.role === 'driver' || location.pathname.startsWith('/driver') ? 'involved' : 'opener';
    return { trip, complaints: complaintFor(trip.id, side) };
  });
  R('GET', '/driver/trips', () => ({ trips: myTrips.map((x) => ({ ...x, complaints: (demoComplaints[x.id] || []).length, open_complaints: (demoComplaints[x.id] || []).filter((c) => !['resolved', 'rejected'].includes(c.status)).length })) }));
  R('POST', '/disputes/:id/messages', (b, _q, p) => {
    const side = location.pathname.startsWith('/driver') || location.pathname.startsWith('/merchant') ? 'involved' : 'opener';
    if (p.id === 'cmp-o1') orderComplaint.messages.push({ id: Date.now(), body: b.body, by: 'involved', audience: 'involved', is_staff: false, author: 'Vous', created_at: new Date().toISOString() });
    for (const list of Object.values(demoComplaints)) { const c = list.find((x) => x.id === p.id); if (c) c.messages.push({ id: Date.now(), body: b.body, by: side, audience: side, is_staff: false, author: 'Vous', created_at: new Date().toISOString() }); }
    return { message: { body: b.body } };
  });
  R('POST', '/trips/:id/cancel', (_b, _q, p) => { const ri = reservations.findIndex((x) => x.id === p.id); if (ri >= 0) { const [r] = reservations.splice(ri, 1); r.status = 'cancelled_by_customer'; return { trip: r }; } if (activeTrip) activeTrip.status = 'cancelled_by_customer'; const t = activeTrip; activeTrip = null; return { trip: t, cancellationFee: 0 }; });
  R('POST', '/trips/:id/rate', () => ({ rating: { stars: 5 } }));
  R('POST', '/trips/:id/tip', (b) => ({ trip: { tip: b.amount } }));
  R('POST', '/trips/:id/pay', () => ({ payment: { id: 'pay-demo', status: 'processing' }, action: { type: 'approve_on_phone' } }));
  R('POST', '/payments/:id/refresh', () => ({ payment: { id: 'pay-demo', status: 'succeeded' } }));
  R('POST', '/trips/:id/sos', () => ({ alert: { id: 'sos' }, emergencyNumber: '117' }));
  R('POST', '/trips/:id/share', () => ({ url: location.origin + '/t/demo-share-link', expiresInHours: 6 }));
  R('GET', '/trips/:id/fellow-riders', () => ({ riders: ['Alpha Barry', 'Lansana Kaba', 'Ousmane Sow', 'Djénabou Sylla', 'Moussa Camara', 'Thierno Diallo', 'Mariama Soumah', 'Kadiatou Keïta'].map((n, i) => ({ id: 'r' + i, full_name: n, rating_avg: 4.8 })) }));
  R('GET', '/me/trips', () => ({ trips: myTrips }));
  R('GET', '/me/wallet', () => ({ balance: wallet.balance, entries: wallet.entries }));
  const savedPlaces = [{ id: 'pl1', kind: 'home', label: 'Maison', address: 'Kipé, Ratoma', lat: 9.596, lng: -13.655 }, { id: 'pl2', kind: 'work', label: 'Bureau', address: 'Kaloum, Almamya', lat: 9.5092, lng: -13.7122 }];
  const placeRank = { home: 0, work: 1, other: 2 };
  R('GET', '/me/places', () => ({ places: [...savedPlaces].sort((a, b) => placeRank[a.kind] - placeRank[b.kind]) }));
  R('POST', '/me/places', (b) => {
    const kind = b.kind || 'other';
    const slot = kind !== 'other' && savedPlaces.find((x) => x.kind === kind);
    if (slot) { Object.assign(slot, { address: b.address, lat: b.lat, lng: b.lng, landmark: b.landmark || null }, b.label ? { label: b.label } : {}); return { place: slot }; }
    const place = { id: 'pl' + Date.now(), kind, label: b.label || (kind === 'home' ? 'Maison' : kind === 'work' ? 'Bureau' : b.address.slice(0, 40)), address: b.address, landmark: b.landmark || null, lat: b.lat, lng: b.lng };
    savedPlaces.push(place); return { place };
  });
  R('PATCH', '/me/places/:id', (b, _q, p) => { const pl = savedPlaces.find((x) => x.id === p.id); if (pl) Object.assign(pl, b); return { place: pl }; });
  R('DELETE', '/me/places/:id', (_b, _q, p) => { const i = savedPlaces.findIndex((x) => x.id === p.id); if (i >= 0) savedPlaces.splice(i, 1); return { ok: true }; });
  R('POST', '/payments/top-up', () => ({ payment: { id: 'pay-demo', status: 'processing' }, action: { type: 'approve_on_phone' } }));
  const storeView = (m) => {
    const ps = (products[m.id] || []).filter((x) => x.is_available);
    return { ...m, min_order: m.min_order ?? 15000, photos: ps.filter((x) => x.image_url).sort((a, b) => (b.compare_at_price > b.price) - (a.compare_at_price > a.price)).slice(0, 3).map((x) => x.image_url),
      from_price: ps.length ? Math.min(...ps.map((x) => x.price)) : null, has_promo: ps.some((x) => x.compare_at_price > x.price) };
  };
  R('GET', '/merchants', (_b, q) => {
    const term = (q.get('q') || '').toLowerCase();
    return { merchants: merchants.filter((m) => (!q.get('category') || m.category === q.get('category'))
      && (!term || (m.name + ' ' + m.description).toLowerCase().includes(term) || (products[m.id] || []).some((x) => (x.name_fr + ' ' + x.name_en).toLowerCase().includes(term)))).map(storeView) };
  });
  R('GET', '/merchants/:id', (_b, _q, p) => {
    const sold = [168, 121, 96, 54, 142, 77];
    return { merchant: storeView(merchants.find((m) => m.id === p.id)), products: (products[p.id] || []).filter((x) => x.is_available).map((x, i) => ({ ...x, sold: p.id === 'm1' ? sold[i] ?? 0 : 10 })),
      categories: p.id === 'm1' ? merchantCategories : [] };
  });
  R('POST', '/orders/quote', (b) => { const sub = b.items.reduce((s, it) => s + (Object.values(products).flat().find((p) => p.id === it.productId)?.price || 0) * it.quantity, 0); return { subtotal: sub, deliveryFee: 8000, serviceFee: sub < 30000 ? 2000 : 0, total: sub + 8000 + (sub < 30000 ? 2000 : 0), etaMin: 35 }; });
  R('POST', '/orders', () => ({ order: { id: 'ord-demo', code: code('CMD'), status: 'pending' }, action: { type: 'none' } }));
  R('POST', '/disputes', (b) => {
    const c = { id: 'cmp-' + Date.now(), code: code('LIT'), category: b.category, category_label: { overcharge: 'Prix facturé', lost_item: 'Objet perdu', driver_behavior: 'Comportement du chauffeur', safety: 'Sécurité' }[b.category] || 'Autre',
      status: 'open', created_at: new Date().toISOString(), description: b.description, resolution: null, messages: [] };
    if (b.tripId) (demoComplaints[b.tripId] = demoComplaints[b.tripId] || []).push(c);
    return { dispute: c };
  });

  // Driver
  const earningsDaily = days(7).map((d, i) => ({ day: d, trips: 8 + ((i * 5) % 9), net: r500(180000 + rnd() * 220000) }));
  R('GET', '/driver/me', () => ({ driver: { status: 'approved', is_online: driverOnline, services: ['ride_car', 'package'], acceptance_rate: 94.5, cancellation_rate: 2.1 },
    vehicles: [{ kind: 'car', make: 'Toyota', model: 'Corolla', color: 'Verte', plate_number: driver.plate, verified: true }],
    documents: ['driver_license', 'national_id', 'profile_photo', 'vehicle_registration', 'insurance'].map((d, i) => ({ id: 'doc' + i, doc_type: d, status: i === 4 ? 'pending' : 'approved', expires_on: '2027-06-30' })),
    wallet: { balance: -18500 }, onboarding: { missingDocuments: [] } }));
  R('POST', '/driver/status', (b) => {
    driverOnline = b.online;
    clearTimeout(offerTimer);
    if (b.online) {
      offerTimer = setTimeout(() => {
        const a = PLACES[5], c = PLACES[2], f = fare('ride_car', a, c);
        emit('trip:offer', { tripId: 'offer-demo', code: code('CG'), service: 'ride_car', expiresAt: new Date(Date.now() + 20000).toISOString(), pickup: { address: 'Université Gamal Abdel Nasser', landmark: 'Entrée principale', lat: a.lat, lng: a.lng },
          dropoff: { address: 'Rond-point Bambeto', lat: c.lat, lng: c.lng }, distanceToPickupM: 850, tripDistanceM: f.distanceM, fare: f.total, driverEarning: r500(f.total * .85), paymentMethod: 'orange_money', customerName: 'Aïssatou B.', customerRating: 4.92 });
      }, 4000);
    }
    return { driver: { is_online: b.online } };
  });
  R('POST', '/driver/offers/:id/accept', () => ({ trip: { id: 'offer-demo', status: 'accepted', code: 'CG-DEMO42', service: 'ride_car', pickup_address: 'Université Gamal Abdel Nasser', dropoff_address: 'Rond-point Bambeto', pickup_lat: 9.542, pickup_lng: -13.673, dropoff_lat: 9.588, dropoff_lng: -13.645, customer_name: 'Aïssatou Bah', customer_phone: '+224622100001', customer_rating: 4.92, estimated_fare: 27500, payment_method: 'orange_money' } }));
  R('POST', '/driver/offers/:id/decline', () => ({ ok: true }));
  R('POST', '/driver/trips/:id/:step', (b, _q, p) => {
    if (p.step === 'start' && b.pin && b.pin !== '4821' && b.pin.length === 4 && b.pin !== '1234') { const e = new Error('Code de sécurité incorrect (démo : 4821)'); e.status = 400; throw e; }
    const st = { arriving: 'driver_arriving', arrived: 'arrived', start: 'in_progress', complete: 'completed', cancel: 'cancelled_by_driver' }[p.step];
    return { trip: { id: p.id, status: st, final_fare: 27500, payment_method: 'orange_money' }, payment: st === 'completed' ? { action: { type: 'approve_on_phone' } } : null };
  });
  R('GET', '/driver/earnings', (_b, q) => { const per = q.get('period') || 'today'; const mult = { today: 1, week: 6.4, month: 27 }[per]; return { period: per, trips: Math.round(14 * mult), gross: r500(412000 * mult), commission: r500(61800 * mult), tips: r500(15000 * mult), net: r500(365200 * mult), cash_collected: r500(240000 * mult), online_hours: 7.5 * mult, daily: earningsDaily, rating: 4.91, acceptanceRate: 94.5, cancellationRate: 2.1 }; });
  R('POST', '/driver/wallet/top-up', () => ({ action: { type: 'approve_on_phone' } }));
  R('POST', '/driver/payouts', (b) => ({ payout: { id: 'po', status: 'requested', amount: b.amount } }));
  R('POST', '/driver/location', () => ({ ok: true }));

  // Merchant
  R('GET', '/merchant/me', () => ({ merchant: { ...merchants[0], min_order: 15000, payout_method: 'orange_money', payout_phone: '+224622300001', status: 'active' } }));
  R('PATCH', '/merchant/me', (b) => { if (b.isOpen !== undefined) merchants[0].is_open = b.isOpen; return { merchant: merchants[0] }; });
  const orderComplaint = { id: 'cmp-o1', code: 'LIT-5R2W9', category: 'missing_items', category_label: 'Articles manquants', status: 'awaiting_reply', created_at: ago(90),
    description: 'Il manquait le jus de bissap dans ma commande.', resolution: null,
    messages: [{ id: 1, body: 'Pouvez-vous confirmer si le bissap a bien été mis dans le sac ?', by: 'staff', audience: 'involved', is_staff: true, author: 'Support', created_at: ago(60) }] };
  R('GET', '/merchant/orders', () => ({ orders: merchantOrders.map((o, i) => (i === 5 ? { ...o, complaints: 1, open_complaints: 1 } : o)) }));
  R('GET', '/merchant/orders/:id', (_b, _q, p) => {
    const o = merchantOrders.find((x) => x.id === p.id) || merchantOrders[0];
    return { order: o, items: o.items, complaints: merchantOrders.indexOf(o) === 5 ? [{ ...orderComplaint, side: 'involved', can_reply: true, messages: orderComplaint.messages.map((m) => ({ ...m, mine: m.by === 'involved' })) }] : [] };
  });
  R('POST', '/merchant/orders/:id/status', (b, _q, p) => { const o = merchantOrders.find((x) => x.id === p.id); if (o) o.status = b.status; return { order: o }; });
  products.m1[2].stock = 4;
  const applyProduct = (x, b) => {
    const map = { nameFr: 'name_fr', nameEn: 'name_en', descriptionFr: 'description_fr', descriptionEn: 'description_en', price: 'price', compareAtPrice: 'compare_at_price', stock: 'stock', categoryId: 'category_id', isAvailable: 'is_available' };
    Object.entries(map).forEach(([k, col]) => { if (b[k] !== undefined) x[col] = b[k]; });
    return x;
  };
  R('GET', '/merchant/categories', () => ({ categories: merchantCategories }));
  R('GET', '/merchant/products', () => ({ products: products.m1 }));
  R('POST', '/merchant/products', (b) => { const p = applyProduct({ id: id(), merchant_id: 'm1', is_available: true, stock: null, image_url: null, compare_at_price: null }, b); products.m1.push(p); return { product: p }; });
  R('PATCH', '/merchant/products/:id', (b, _q, p) => ({ product: applyProduct(products.m1.find((y) => y.id === p.id) || {}, b) }));
  R('DELETE', '/merchant/products/:id', (_b, _q, p) => { products.m1 = products.m1.filter((y) => y.id !== p.id); return { ok: true }; });
  R('PUT', '/merchant/products/:id/image', (b, _q, p) => { const x = products.m1.find((y) => y.id === p.id); if (x) x.image_url = b.dataUrl; return { product: x }; });
  R('DELETE', '/merchant/products/:id/image', (_b, _q, p) => { const x = products.m1.find((y) => y.id === p.id); if (x) x.image_url = null; return { product: x }; });
  R('GET', '/merchant/dashboard', () => {
    const n = (st) => merchantOrders.filter((o) => st.includes(o.status)).length;
    const month = (k) => { const d = new Date(); d.setMonth(d.getMonth() - k); return d.toISOString().slice(0, 7); };
    const week = (k) => new Date(Date.now() - k * 7 * 864e5).toISOString().slice(0, 10);
    const sold = [168, 121, 96, 54, 142, 77];
    return {
      kpis: { preparing: n(['accepted', 'preparing']) + 5, pending: n(['pending']), ready: n(['ready']), out: n(['picked_up']) + 10, delivered: n(['delivered']) + 26, preparing_delta: 12.5, out_delta: 8.2, delivered_delta: 38.1 },
      deliveries: merchantOrders.filter((o) => ['ready', 'picked_up'].includes(o.status)).map((o, i) => ({ id: o.id, code: o.code, status: o.status, delivery_address: o.delivery_address, delivery_lat: o.delivery_lat, delivery_lng: o.delivery_lng,
        rider_name: o.rider_name, rider_lat: o.status === 'picked_up' ? 9.548 + (o.delivery_lat - 9.548) * 0.45 : null, rider_lng: o.status === 'picked_up' ? -13.6745 + (o.delivery_lng + 13.6745) * 0.45 : null, eta_min: 18 - i * 4 })),
      trends: { monthly: Array.from({ length: 12 }, (_, i) => ({ period: month(11 - i), orders: [132, 148, 171, 160, 189, 214, 198, 225, 240, 231, 262, 276][i] })),
        weekly: Array.from({ length: 12 }, (_, i) => ({ period: 'S' + (i + 1), start: week(11 - i), orders: [48, 52, 57, 50, 61, 66, 59, 63, 70, 68, 72, 69][i] })) },
      popular: products.m1.map((p, i) => ({ ...p, sold: sold[i] ?? 0 })).sort((a, b) => b.sold - a.sold),
      recent: merchantOrders.slice(0, 6),
      store: { lat: 9.548, lng: -13.6745, name: merchants[0].name },
    };
  });
  R('GET', '/merchant/analytics', () => ({ summary: { orders: 486, delivered: 451, lost: 12, sales: 15820000, avg_prep_min: 17.4, rating: 4.8, ratingCount: 412 },
    daily: days(30).map((d, i) => ({ day: d, orders: 10 + Math.round(8 * Math.sin(i / 3) + rnd() * 6), sales: r500(400000 + rnd() * 500000 + 150000 * Math.sin(i / 3)) })),
    topProducts: products.m1.slice(0, 5).map((p, i) => ({ name: p.name_fr, qty: 220 - i * 37, revenue: (220 - i * 37) * p.price })),
    ordersByHour: Array.from({ length: 24 }, (_, h) => ({ hour: h, orders: Math.max(0, Math.round(30 * Math.exp(-((h - 13) ** 2) / 8) + 22 * Math.exp(-((h - 20) ** 2) / 6))) })) }));
  R('GET', '/merchant/wallet', () => ({ balance: 3245000, entries: merchantOrders.filter((o) => o.status === 'delivered').map((o, i) => ({ id: i, direction: 'credit', reason: 'order_settlement', amount: Math.round(o.subtotal * .88), memo: 'Commande ' + o.code, created_at: o.created_at })), payouts: [{ id: 'p', amount: 2500000, status: 'paid', method: 'orange_money', created_at: ago(60 * 48) }] }));
  R('POST', '/merchant/payouts', (b) => ({ payout: { amount: b.amount, status: 'requested' } }));

  // Admin
  R('GET', '/admin/overview', () => ({ live: { active_trips: allTrips.filter((t) => ['accepted', 'driver_arriving', 'in_progress'].includes(t.status)).length + 41, searching: 6, online_drivers: 312, drivers_to_review: 5, open_disputes: 6, sla_breached: 1, open_sos: 1, merchants_to_review: 3, payouts_to_review: 3 },
    today: { trips: 2847, completed: 2563, gmv: 71450000, revenue: 10290000, unfulfilled_pct: 3.8, avg_accept_s: 24 },
    byService: [['moto_taxi', 1290], ['ride_car', 812], ['package', 296], ['food', 248], ['ride_comfort', 121], ['tricycle', 52], ['shopping', 28]].map(([service, trips]) => ({ service, trips })),
    byChannel: [['app', 2104], ['web', 211], ['sms', 318], ['call_center', 214]].map(([channel, trips]) => ({ channel, trips })) }));
  R('GET', '/admin/live', () => ({ activeTrips: allTrips.filter((t) => !['completed', 'cancelled_by_customer', 'no_driver_found'].includes(t.status)), drivers: drivers.filter((d) => d.is_online).map((d) => ({ id: d.user_id, full_name: d.full_name, lat: d.current_lat, lng: d.current_lng, busy: d.busy, heading: Math.floor(rnd() * 360) })) }));
  R('GET', '/admin/drivers', (_b, q) => ({ drivers: drivers.filter((d) => !q.get('status') || d.status === q.get('status')) }));
  R('GET', '/admin/drivers/:id', (_b, _q, p) => { const d = drivers.find((x) => x.user_id === p.id) || drivers[0]; return { driver: d, vehicles: d.vehicles.map((v) => ({ kind: v.kind, plate_number: v.plate, make: v.model.split(' ')[0], model: v.model.split(' ').slice(1).join(' '), color: 'Vert', year: 2017 })),
    documents: ['driver_license', 'national_id', 'profile_photo', 'vehicle_registration', 'insurance', 'criminal_record'].map((t, i) => ({ id: d.user_id + '-doc' + i, doc_type: t, status: d.status === 'under_review' && i % 2 ? 'pending' : d.status === 'pending_documents' && i > 2 ? 'pending' : 'approved', expires_on: '2027-03-31', created_at: ago(600 + i * 30) })),
    recentTrips: allTrips.slice(10, 18), ratings: [{ stars: 5, tags: ['polite', 'clean_car'], comment: 'Très bon chauffeur, ponctuel.', created_at: ago(300) }, { stars: 4, tags: ['safe_driving'], comment: null, created_at: ago(900) }], wallet: { balance: -18500 } }; });
  R('POST', '/admin/drivers/:id/documents/:doc/review', (b) => ({ document: { status: b.status } }));
  R('POST', '/admin/drivers/:id/approve', (_b, _q, p) => { const d = drivers.find((x) => x.user_id === p.id); if (d) d.status = 'approved'; return { driver: d }; });
  R('POST', '/admin/drivers/:id/suspend', (_b, _q, p) => { const d = drivers.find((x) => x.user_id === p.id); if (d) d.status = 'suspended'; return { driver: d }; });
  R('POST', '/admin/drivers/:id/reinstate', (_b, _q, p) => { const d = drivers.find((x) => x.user_id === p.id); if (d) d.status = 'approved'; return { driver: d }; });
  R('GET', '/admin/trips', () => ({ trips: allTrips }));
  R('GET', '/admin/disputes', () => ({ disputes }));
  R('GET', '/admin/disputes/:id', (_b, _q, p) => { const d = disputes.find((x) => x.id === p.id); return { dispute: d, messages: disputeMessages[p.id] || [], trip: allTrips.find((t) => t.id === d.trip_id), payments: [{ id: 'pay1', method: 'orange_money', amount: 32000, status: 'succeeded', created_at: d.created_at }] }; });
  R('POST', '/admin/disputes/:id/assign', (_b, _q, p) => { const d = disputes.find((x) => x.id === p.id); d.assigned_name = 'Vous'; d.status = 'investigating'; return { dispute: d }; });
  R('POST', '/admin/disputes/:id/messages', (b, _q, p) => { (disputeMessages[p.id] = disputeMessages[p.id] || []).push({ id: Date.now(), author: 'Vous', author_role: 'admin', body: b.body, is_internal: b.internal, created_at: new Date().toISOString() }); return { message: {} }; });
  R('POST', '/admin/disputes/:id/resolve', (b, _q, p) => { const d = disputes.find((x) => x.id === p.id); d.status = b.outcome; d.resolution = b.resolution; return { dispute: d }; });
  R('GET', '/admin/sos', () => ({ alerts: [{ id: 'sos1', full_name: 'Hawa Kouyaté', phone: '+224628441122', trip_code: allTrips[2].code, status: 'open', lat: 9.58, lng: -13.63, created_at: ago(4) }] }));
  R('POST', '/admin/sos/:id/:action', () => ({ alert: { status: 'acknowledged' } }));
  R('GET', '/admin/payments', () => ({ payments: allTrips.filter((t) => t.status === 'completed').map((t, i) => ({ id: 'pay' + i, payer_name: t.customer_name, method: t.payment_method, amount: t.final_fare, status: i === 3 ? 'failed' : i === 5 ? 'refunded' : 'succeeded', created_at: t.requested_at, provider_reference: t.payment_method === 'cash' ? null : 'MP' + (240000 + i * 37) })) }));
  R('POST', '/admin/payments/:id/refund', () => ({ payment: { status: 'refunded' } }));
  R('GET', '/admin/payouts', () => ({ payouts }));
  R('POST', '/admin/payouts/:id/review', (b, _q, p) => { const x = payouts.find((y) => y.id === p.id); x.status = b.approve ? (x.method === 'mtn_momo' ? 'processing' : 'processing') : 'rejected'; return { payout: x }; });
  R('GET', '/admin/promos', () => ({ promos }));
  R('POST', '/admin/promos', (b) => { const p = { id: id(), code: b.code.toUpperCase(), description: b.description, discount_pct: b.discountPct, discount_flat: b.discountFlat, used: 0, usage_limit: b.usageLimit, is_active: true, services: b.services || [] }; promos.unshift(p); return { promo: p }; });
  R('PATCH', '/admin/promos/:id', (b, _q, p) => { const x = promos.find((y) => y.id === p.id); x.is_active = b.isActive; return { promo: x }; });
  R('POST', '/admin/notifications/broadcast', () => ({ sent: 18452 }));
  // ---------- approvals & legal templates (demo data) ----------
  const STEP_ROWS = [["driver", 1, "documents", "Vérification des documents", "Document check", "drivers.verify", 48], ["driver", 2, "legal_check", "Contrôle juridique (permis, casier, assurance)", "Legal check (licence, record, insurance)", "applications.legal_review", 72], ["driver", 3, "final", "Validation finale", "Final approval", "applications.approve", 24], ["merchant", 1, "legal_documents", "Documents légaux (RCCM, NIF, contrat)", "Legal documents (RCCM, tax ID, contract)", "applications.legal_review", 72], ["merchant", 2, "store_check", "Vérification de la boutique", "Store check", "merchants.approve", 48], ["merchant", 3, "final", "Validation finale", "Final approval", "applications.approve", 24], ["staff", 1, "contract", "Contrat et confidentialité signés", "Contract and confidentiality signed", "applications.legal_review", 48], ["staff", 2, "final", "Validation par la direction", "Management approval", "roles.manage", 24]];
  const approvalSteps = STEP_ROWS.map(([account_type, position, step_key, name_fr, name_en, permission, sla_hours], i) => ({ id: i + 1, account_type, position, step_key, name_fr, name_en, permission, sla_hours, is_active: true }));
  const TPL_ROWS = [["received", "customer", "fr", "ConakryGo : bonjour {{first_name}}, nous avons bien reçu votre inscription (réf. {{reference}}). Délai de traitement : {{processing_time}}. Vous serez informé(e) par SMS.", "Inscription reçue", "bonjour {{first_name}}, nous avons bien reçu votre inscription (réf. {{reference}}). Délai de traitement : {{processing_time}}. Vous serez informé(e) par SMS."], ["received", "customer", "en", "ConakryGo: hello {{first_name}}, we have received your sign-up (ref. {{reference}}). Processing time: {{processing_time}}. We will let you know by SMS.", "Sign-up received", "hello {{first_name}}, we have received your sign-up (ref. {{reference}}). Processing time: {{processing_time}}. We will let you know by SMS."], ["info_requested", "customer", "fr", "ConakryGo : {{first_name}}, il manque une information pour votre dossier {{reference}} : {{reason}}. Mettez-la à jour dans l'application. Aide : {{support_phone}}", "Information manquante", "{{first_name}}, il manque une information pour votre dossier {{reference}} : {{reason}}. Mettez-la à jour dans l'application. Aide : {{support_phone}}"], ["info_requested", "customer", "en", "ConakryGo: {{first_name}}, we need one more thing for your file {{reference}}: {{reason}}. Please update it in the app. Help: {{support_phone}}", "Information needed", "{{first_name}}, we need one more thing for your file {{reference}}: {{reason}}. Please update it in the app. Help: {{support_phone}}"], ["approved", "customer", "fr", "ConakryGo : Félicitations {{first_name}} ! Votre compte ConakryGo est activé. Commandez une course, une moto, un colis ou un repas dès maintenant. Bienvenue !", "Bienvenue sur ConakryGo !", "Félicitations {{first_name}} ! Votre compte ConakryGo est activé. Commandez une course, une moto, un colis ou un repas dès maintenant. Bienvenue !"], ["approved", "customer", "en", "ConakryGo: Congratulations {{first_name}}! Your ConakryGo account is active. Book a ride, a moto, a package or a meal right now. Welcome!", "Welcome to ConakryGo!", "Congratulations {{first_name}}! Your ConakryGo account is active. Book a ride, a moto, a package or a meal right now. Welcome!"], ["rejected", "customer", "fr", "ConakryGo : {{first_name}}, votre inscription (réf. {{reference}}) n'a pas pu être acceptée. Motif : {{reason}}. Vous pouvez contester cette décision sous 15 jours au {{support_phone}}.", "Inscription non acceptée", "{{first_name}}, votre inscription (réf. {{reference}}) n'a pas pu être acceptée. Motif : {{reason}}. Vous pouvez contester cette décision sous 15 jours au {{support_phone}}."], ["rejected", "customer", "en", "ConakryGo: {{first_name}}, your sign-up (ref. {{reference}}) could not be accepted. Reason: {{reason}}. You may contest this decision within 15 days on {{support_phone}}.", "Sign-up not accepted", "{{first_name}}, your sign-up (ref. {{reference}}) could not be accepted. Reason: {{reason}}. You may contest this decision within 15 days on {{support_phone}}."], ["deactivated", "customer", "fr", "ConakryGo : {{first_name}}, votre compte a été désactivé. Motif : {{reason}}. Vous pouvez contester cette décision sous 15 jours au {{support_phone}}.", "Compte désactivé", "{{first_name}}, votre compte a été désactivé. Motif : {{reason}}. Vous pouvez contester cette décision sous 15 jours au {{support_phone}}."], ["deactivated", "customer", "en", "ConakryGo: {{first_name}}, your account has been deactivated. Reason: {{reason}}. You may contest this decision within 15 days on {{support_phone}}.", "Account deactivated", "{{first_name}}, your account has been deactivated. Reason: {{reason}}. You may contest this decision within 15 days on {{support_phone}}."], ["reactivated", "customer", "fr", "ConakryGo : Bonne nouvelle {{first_name}} : votre compte est de nouveau actif. Merci de votre confiance.", "Compte réactivé", "Bonne nouvelle {{first_name}} : votre compte est de nouveau actif. Merci de votre confiance."], ["reactivated", "customer", "en", "ConakryGo: Good news {{first_name}}: your account is active again. Thank you for your trust.", "Account reactivated", "Good news {{first_name}}: your account is active again. Thank you for your trust."], ["received", "driver", "fr", "ConakryGo : {{first_name}}, nous avons bien reçu votre candidature chauffeur (réf. {{reference}}). Nous vérifions votre dossier. Délai de traitement : {{processing_time}}. Vous serez informé par SMS.", "Candidature reçue", "{{first_name}}, nous avons bien reçu votre candidature chauffeur (réf. {{reference}}). Nous vérifions votre dossier. Délai de traitement : {{processing_time}}. Vous serez informé par SMS."], ["received", "driver", "en", "ConakryGo: {{first_name}}, we have received your driver application (ref. {{reference}}). We are reviewing your file. Processing time: {{processing_time}}. We will let you know by SMS.", "Application received", "{{first_name}}, we have received your driver application (ref. {{reference}}). We are reviewing your file. Processing time: {{processing_time}}. We will let you know by SMS."], ["info_requested", "driver", "fr", "ConakryGo : {{first_name}}, votre dossier chauffeur {{reference}} est incomplet : {{reason}}. Corrigez-le dans l'application Chauffeur ; le traitement reprend dès réception.", "Dossier incomplet", "{{first_name}}, votre dossier chauffeur {{reference}} est incomplet : {{reason}}. Corrigez-le dans l'application Chauffeur ; le traitement reprend dès réception."], ["info_requested", "driver", "en", "ConakryGo: {{first_name}}, your driver file {{reference}} is incomplete: {{reason}}. Please fix it in the Driver app; review resumes as soon as we receive it.", "Application incomplete", "{{first_name}}, your driver file {{reference}} is incomplete: {{reason}}. Please fix it in the Driver app; review resumes as soon as we receive it."], ["approved", "driver", "fr", "ConakryGo : Félicitations {{first_name}} ! Votre compte chauffeur ConakryGo est approuvé. Ouvrez l'application, passez en ligne et commencez à gagner dès aujourd'hui. Bienvenue dans l'équipe !", "Félicitations, vous êtes chauffeur !", "Félicitations {{first_name}} ! Votre compte chauffeur ConakryGo est approuvé. Ouvrez l'application, passez en ligne et commencez à gagner dès aujourd'hui. Bienvenue dans l'équipe !"], ["approved", "driver", "en", "ConakryGo: Congratulations {{first_name}}! Your ConakryGo driver account is approved. Open the app, go online and start earning today. Welcome to the team!", "Congratulations, you're a driver!", "Congratulations {{first_name}}! Your ConakryGo driver account is approved. Open the app, go online and start earning today. Welcome to the team!"], ["rejected", "driver", "fr", "ConakryGo : {{first_name}}, votre candidature chauffeur (réf. {{reference}}) n'a pas été retenue. Motif : {{reason}}. Vous pouvez la contester sous 15 jours au {{support_phone}} ou postuler à nouveau dans 30 jours.", "Candidature non retenue", "{{first_name}}, votre candidature chauffeur (réf. {{reference}}) n'a pas été retenue. Motif : {{reason}}. Vous pouvez la contester sous 15 jours au {{support_phone}} ou postuler à nouveau dans 30 jours."], ["rejected", "driver", "en", "ConakryGo: {{first_name}}, your driver application (ref. {{reference}}) was not accepted. Reason: {{reason}}. You may contest it within 15 days on {{support_phone}} or apply again in 30 days.", "Application not accepted", "{{first_name}}, your driver application (ref. {{reference}}) was not accepted. Reason: {{reason}}. You may contest it within 15 days on {{support_phone}} or apply again in 30 days."], ["deactivated", "driver", "fr", "ConakryGo : {{first_name}}, votre compte chauffeur est désactivé à compter de ce jour et vous ne recevrez plus de courses. Motif : {{reason}}. Les gains dus restent payables. Contestation possible sous 15 jours au {{support_phone}}.", "Compte chauffeur désactivé", "{{first_name}}, votre compte chauffeur est désactivé à compter de ce jour et vous ne recevrez plus de courses. Motif : {{reason}}. Les gains dus restent payables. Contestation possible sous 15 jours au {{support_phone}}."], ["deactivated", "driver", "en", "ConakryGo: {{first_name}}, your driver account is deactivated as of today and you will not receive rides. Reason: {{reason}}. Earnings owed remain payable. You may contest within 15 days on {{support_phone}}.", "Driver account deactivated", "{{first_name}}, your driver account is deactivated as of today and you will not receive rides. Reason: {{reason}}. Earnings owed remain payable. You may contest within 15 days on {{support_phone}}."], ["reactivated", "driver", "fr", "ConakryGo : {{first_name}}, votre compte chauffeur est réactivé. Vous pouvez de nouveau passer en ligne et recevoir des courses.", "Compte chauffeur réactivé", "{{first_name}}, votre compte chauffeur est réactivé. Vous pouvez de nouveau passer en ligne et recevoir des courses."], ["reactivated", "driver", "en", "ConakryGo: {{first_name}}, your driver account is active again. You can go online and receive rides.", "Driver account reactivated", "{{first_name}}, your driver account is active again. You can go online and receive rides."], ["received", "merchant", "fr", "ConakryGo : Nous avons bien reçu la demande d'inscription de {{business_name}} (réf. {{reference}}). Délai de traitement : {{processing_time}}. Notre équipe pourra vous appeler pour vérifier vos documents.", "Demande reçue", "Nous avons bien reçu la demande d'inscription de {{business_name}} (réf. {{reference}}). Délai de traitement : {{processing_time}}. Notre équipe pourra vous appeler pour vérifier vos documents."], ["received", "merchant", "en", "ConakryGo: We have received the sign-up request for {{business_name}} (ref. {{reference}}). Processing time: {{processing_time}}. Our team may call you to check your documents.", "Request received", "We have received the sign-up request for {{business_name}} (ref. {{reference}}). Processing time: {{processing_time}}. Our team may call you to check your documents."], ["info_requested", "merchant", "fr", "ConakryGo : Le dossier de {{business_name}} ({{reference}}) est incomplet : {{reason}}. Merci de nous transmettre ces éléments ; le traitement reprend dès réception. Aide : {{support_phone}}", "Dossier incomplet", "Le dossier de {{business_name}} ({{reference}}) est incomplet : {{reason}}. Merci de nous transmettre ces éléments ; le traitement reprend dès réception. Aide : {{support_phone}}"], ["info_requested", "merchant", "en", "ConakryGo: The file for {{business_name}} ({{reference}}) is incomplete: {{reason}}. Please send us these items; review resumes as soon as we receive them. Help: {{support_phone}}", "File incomplete", "The file for {{business_name}} ({{reference}}) is incomplete: {{reason}}. Please send us these items; review resumes as soon as we receive them. Help: {{support_phone}}"], ["approved", "merchant", "fr", "ConakryGo : Félicitations ! {{business_name}} est désormais en ligne sur ConakryGo. Ouvrez le portail marchand pour ajouter vos produits et recevoir vos premières commandes.", "Félicitations, votre boutique est en ligne !", "Félicitations ! {{business_name}} est désormais en ligne sur ConakryGo. Ouvrez le portail marchand pour ajouter vos produits et recevoir vos premières commandes."], ["approved", "merchant", "en", "ConakryGo: Congratulations! {{business_name}} is now live on ConakryGo. Open the merchant portal to add your products and receive your first orders.", "Congratulations, your store is live!", "Congratulations! {{business_name}} is now live on ConakryGo. Open the merchant portal to add your products and receive your first orders."], ["rejected", "merchant", "fr", "ConakryGo : La demande d'inscription de {{business_name}} (réf. {{reference}}) n'a pas été acceptée. Motif : {{reason}}. Vous pouvez la contester sous 15 jours au {{support_phone}} ou déposer une nouvelle demande dans 30 jours.", "Demande non acceptée", "La demande d'inscription de {{business_name}} (réf. {{reference}}) n'a pas été acceptée. Motif : {{reason}}. Vous pouvez la contester sous 15 jours au {{support_phone}} ou déposer une nouvelle demande dans 30 jours."], ["rejected", "merchant", "en", "ConakryGo: The sign-up request for {{business_name}} (ref. {{reference}}) was not accepted. Reason: {{reason}}. You may contest it within 15 days on {{support_phone}} or apply again in 30 days.", "Request not accepted", "The sign-up request for {{business_name}} (ref. {{reference}}) was not accepted. Reason: {{reason}}. You may contest it within 15 days on {{support_phone}} or apply again in 30 days."], ["deactivated", "merchant", "fr", "ConakryGo : La boutique {{business_name}} est désactivée et n'est plus visible des clients. Motif : {{reason}}. Les sommes dues restent payables. Contestation possible sous 15 jours au {{support_phone}}.", "Boutique désactivée", "La boutique {{business_name}} est désactivée et n'est plus visible des clients. Motif : {{reason}}. Les sommes dues restent payables. Contestation possible sous 15 jours au {{support_phone}}."], ["deactivated", "merchant", "en", "ConakryGo: The store {{business_name}} is deactivated and no longer visible to customers. Reason: {{reason}}. Amounts owed remain payable. You may contest within 15 days on {{support_phone}}.", "Store deactivated", "The store {{business_name}} is deactivated and no longer visible to customers. Reason: {{reason}}. Amounts owed remain payable. You may contest within 15 days on {{support_phone}}."], ["reactivated", "merchant", "fr", "ConakryGo : {{business_name}} est de nouveau visible sur ConakryGo et peut recevoir des commandes.", "Boutique réactivée", "{{business_name}} est de nouveau visible sur ConakryGo et peut recevoir des commandes."], ["reactivated", "merchant", "en", "ConakryGo: {{business_name}} is visible again on ConakryGo and can receive orders.", "Store reactivated", "{{business_name}} is visible again on ConakryGo and can receive orders."], ["received", "staff", "fr", "ConakryGo : {{first_name}}, votre compte équipe ConakryGo ({{role}}) a été créé et est en cours de validation (réf. {{reference}}). Délai : {{processing_time}}.", "Accès en cours de validation", "{{first_name}}, votre compte équipe ConakryGo ({{role}}) a été créé et est en cours de validation (réf. {{reference}}). Délai : {{processing_time}}."], ["received", "staff", "en", "ConakryGo: {{first_name}}, your ConakryGo team account ({{role}}) has been created and is being reviewed (ref. {{reference}}). Processing time: {{processing_time}}.", "Access being reviewed", "{{first_name}}, your ConakryGo team account ({{role}}) has been created and is being reviewed (ref. {{reference}}). Processing time: {{processing_time}}."], ["info_requested", "staff", "fr", "ConakryGo : {{first_name}}, il manque un élément pour valider votre accès ({{reference}}) : {{reason}}. Merci de contacter votre responsable.", "Information demandée", "{{first_name}}, il manque un élément pour valider votre accès ({{reference}}) : {{reason}}. Merci de contacter votre responsable."], ["info_requested", "staff", "en", "ConakryGo: {{first_name}}, one item is missing to approve your access ({{reference}}): {{reason}}. Please contact your manager.", "Information needed", "{{first_name}}, one item is missing to approve your access ({{reference}}): {{reason}}. Please contact your manager."], ["approved", "staff", "fr", "ConakryGo : Félicitations {{first_name}} et bienvenue dans l'équipe ConakryGo ! Votre accès {{role}} est activé : connectez-vous à la console avec votre email.", "Bienvenue dans l'équipe !", "Félicitations {{first_name}} et bienvenue dans l'équipe ConakryGo ! Votre accès {{role}} est activé : connectez-vous à la console avec votre email."], ["approved", "staff", "en", "ConakryGo: Congratulations {{first_name}} and welcome to the ConakryGo team! Your {{role}} access is active: sign in to the console with your email.", "Welcome to the team!", "Congratulations {{first_name}} and welcome to the ConakryGo team! Your {{role}} access is active: sign in to the console with your email."], ["rejected", "staff", "fr", "ConakryGo : {{first_name}}, votre accès à la console ConakryGo ({{reference}}) n'a pas été validé. Motif : {{reason}}.", "Accès non validé", "{{first_name}}, votre accès à la console ConakryGo ({{reference}}) n'a pas été validé. Motif : {{reason}}."], ["rejected", "staff", "en", "ConakryGo: {{first_name}}, your ConakryGo console access ({{reference}}) was not approved. Reason: {{reason}}.", "Access not approved", "{{first_name}}, your ConakryGo console access ({{reference}}) was not approved. Reason: {{reason}}."], ["deactivated", "staff", "fr", "ConakryGo : {{first_name}}, votre accès à la console ConakryGo est désactivé. Motif : {{reason}}. Pour toute question, contactez la direction.", "Accès désactivé", "{{first_name}}, votre accès à la console ConakryGo est désactivé. Motif : {{reason}}. Pour toute question, contactez la direction."], ["deactivated", "staff", "en", "ConakryGo: {{first_name}}, your ConakryGo console access is deactivated. Reason: {{reason}}. For any question, contact management.", "Access deactivated", "{{first_name}}, your ConakryGo console access is deactivated. Reason: {{reason}}. For any question, contact management."], ["reactivated", "staff", "fr", "ConakryGo : {{first_name}}, votre accès à la console ConakryGo est rétabli.", "Accès rétabli", "{{first_name}}, votre accès à la console ConakryGo est rétabli."], ["reactivated", "staff", "en", "ConakryGo: {{first_name}}, your ConakryGo console access is restored.", "Access restored", "{{first_name}}, your ConakryGo console access is restored."]];
  const templates = TPL_ROWS.map(([event, account_type, language, sms_body, push_title, push_body], i) => ({ id: i + 1, event, account_type, language, sms_body, push_title, push_body, send_sms: true, is_active: true, version: 1, updated_at: ago(60 * 24 * 3), updated_by_name: null }));
  const templateVersions = {};
  const PH = { received: ['reference', 'processing_time'], info_requested: ['reference', 'reason'], approved: ['reference'], rejected: ['reference', 'reason'], deactivated: ['reason'], reactivated: [] };
  const placeholders = (ev, type) => ['first_name', 'name', 'app_name', 'support_phone', ...PH[ev], ...(type === 'merchant' ? ['business_name'] : type === 'staff' ? ['role'] : [])];
  const GSM = '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà^{}\\[~]|€';
  const smsInfo = (txt) => { const c = [...txt]; const gsm = c.every((x) => GSM.includes(x)); const len = c.length; const [a, b] = gsm ? [160, 153] : [70, 67]; return { encoding: gsm ? 'GSM-7' : 'UCS-2', length: len, parts: len <= a ? 1 : Math.ceil(len / b), nonGsmChars: gsm ? [] : [...new Set(c.filter((x) => !GSM.includes(x)))] }; };
  const SAMPLE = { first_name: 'Mariama', name: 'Mariama Camara', app_name: 'ConakryGo', support_phone: '620 00 00 00', reference: 'CHA-7K2Q9M', processing_time: '6 jours ouvrables', reason: 'la photo du permis est illisible', business_name: 'Chez Fatou', role: 'Support client' };
  const fill = (t) => t.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_m, k) => SAMPLE[k] ?? '');
  const withMeta = (t) => ({ ...t, sms: smsInfo(fill(t.sms_body)), placeholders: placeholders(t.event, t.account_type) });
  R('GET', '/admin/templates', () => ({ templates: templates.map(withMeta), events: Object.keys(PH) }));
  R('PUT', '/admin/templates/:id', (b, _q, p) => {
    const t = templates.find((x) => String(x.id) === p.id);
    (templateVersions[t.id] = templateVersions[t.id] || []).unshift({ version: t.version, sms_body: t.sms_body, push_title: t.push_title, push_body: t.push_body, send_sms: t.send_sms, is_active: t.is_active, changed_by_name: t.updated_by_name, changed_at: t.updated_at });
    Object.assign(t, { sms_body: b.smsBody, push_title: b.pushTitle, push_body: b.pushBody, send_sms: b.sendSms, is_active: b.isActive, version: t.version + 1, updated_at: new Date().toISOString(), updated_by_name: 'Me Aïcha Diallo' });
    return { template: withMeta(t) };
  });
  R('GET', '/admin/templates/:id/versions', (_b, _q, p) => ({ versions: templateVersions[p.id] || [] }));
  R('POST', '/admin/templates/preview', (b) => { const sms = fill(b.smsBody); const allowed = placeholders(b.event, b.accountType); const used = [...new Set([...`${b.smsBody} ${b.pushTitle} ${b.pushBody}`.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/g)].map((m) => m[1]))];
    return { sms, pushTitle: fill(b.pushTitle), pushBody: fill(b.pushBody), smsInfo: smsInfo(sms), unknown: used.filter((u) => !allowed.includes(u)), placeholders: allowed }; });
  R('GET', '/admin/approval-steps', () => ({ steps: approvalSteps }));
  R('PUT', '/super/approval-steps/:type', (b, _q, p) => {
    for (const s of approvalSteps.filter((x) => x.account_type === p.type)) s.is_active = false;
    b.steps.forEach((s, i) => { const ex = approvalSteps.find((x) => x.account_type === p.type && x.step_key === s.stepKey);
      const row = { account_type: p.type, position: i + 1, step_key: s.stepKey, name_fr: s.nameFr, name_en: s.nameEn, permission: s.permission, sla_hours: s.slaHours, is_active: s.isActive };
      if (ex) Object.assign(ex, row); else approvalSteps.push({ id: approvalSteps.length + 1, ...row }); });
    return { steps: approvalSteps.filter((x) => x.account_type === p.type) };
  });
  const stepsOf = (type) => approvalSteps.filter((s) => s.account_type === type && s.is_active).sort((a, b) => a.position - b.position);
  const applications = [
    ['driver', 'Ousmane Barry', '+224622451020', null, 'documents', 'in_review', 30],
    ['driver', 'Thierno Diallo', '+224628110233', null, 'legal_check', 'in_review', 80],
    ['driver', 'Moussa Camara', '+224621904455', null, 'documents', 'info_requested', 20, 'La photo du permis de conduire est illisible.'],
    ['merchant', 'Hadja Kourouma', '+224625667788', 'Pharmacie du Port', 'legal_documents', 'in_review', 50],
    ['merchant', 'Alseny Sylla', '+224624330011', 'Supermarché Bonfi', 'store_check', 'in_review', 10],
    ['staff', 'Fanta Cissé', '+224620551122', null, 'contract', 'in_review', 4],
    ['driver', 'Mamadou Bah', '+224622778899', null, null, 'approved', 300],
    ['driver', 'Saliou Keïta', '+224628001122', null, null, 'rejected', 500, 'Permis de conduire expiré depuis 2024.'],
  ].map(([account_type, full_name, phone, merchant_name, current_step, status, hours, reason], i) => ({
    id: 'app-' + i, reference: ({ driver: 'CHA', merchant: 'MAR', staff: 'EQU' })[account_type] + '-' + ['7K2Q9M', 'R4TB8X', 'H3NW2P', 'Z9QK4D', 'M2XC7V', 'P8LD3K', 'B5RT9W', 'Q7HN2F'][i],
    account_type, user_id: 'u-app-' + i, full_name, phone, merchant_name, current_step, status, reason: reason || null, role: account_type === 'staff' ? 'legal' : null,
    submitted_at: ago(60 * (hours + 30)), step_started_at: ago(60 * hours), decided_at: ['approved', 'rejected'].includes(status) ? ago(60 * (hours - 20)) : null,
    decisions: [],
  }));
  const appRow = (a) => { const s = stepsOf(a.account_type).find((x) => x.step_key === a.current_step);
    const waiting = Math.round((Date.now() - new Date(a.step_started_at)) / 3600e3);
    return { ...a, step_name_fr: s?.name_fr, step_name_en: s?.name_en, step_permission: s?.permission, sla_hours: s?.sla_hours, waiting_hours: waiting, overdue: a.status === 'in_review' && s && waiting > s.sla_hours }; };
  const appCounts = () => ({ mine: applications.filter((a) => a.status === 'in_review').length, open: applications.filter((a) => ['in_review', 'info_requested'].includes(a.status)).length, overdue: applications.map(appRow).filter((a) => a.overdue).length });
  R('GET', '/admin/approvals', (_b, q) => {
    const st = q.get('status') || 'open', type = q.get('accountType');
    const list = applications.filter((a) => (st === 'open' ? ['in_review', 'info_requested'].includes(a.status) : st === 'all' || a.status === st) && (!type || a.account_type === type) && (q.get('mine') !== '1' || a.status === 'in_review'));
    return { applications: list.map(appRow), counts: appCounts() };
  });
  R('GET', '/admin/approvals/:id', (_b, _q, p) => {
    const a = applications.find((x) => x.id === p.id);
    const steps = approvalSteps.filter((s) => s.account_type === a.account_type).sort((x, y) => x.position - y.position);
    const docs = a.account_type === 'driver' ? ['driver_license', 'national_id', 'profile_photo', 'vehicle_registration', 'insurance'].map((t, i) => ({ id: 'doc' + i, doc_type: t, status: a.status === 'approved' || a.current_step !== 'documents' ? 'approved' : i < 3 ? 'approved' : 'pending' })) : null;
    const idx = steps.findIndex((s) => s.step_key === a.current_step);
    const past = (a.status === 'approved' ? steps : steps.slice(0, Math.max(0, idx))).map((s, i) => ({ step_key: s.step_key, decision: 'approved', decided_by_name: s.permission === 'applications.legal_review' ? 'Me Aïcha Diallo' : 'Boubacar Fofana', created_at: ago(60 * (40 - i * 5)), note: null }));
    if (a.status === 'rejected') past.push({ step_key: steps[1]?.step_key || 'documents', decision: 'rejected', decided_by_name: 'Me Aïcha Diallo', created_at: a.decided_at, note: a.reason });
    if (a.status === 'info_requested') past.push({ step_key: a.current_step, decision: 'info_requested', decided_by_name: 'Nènè Bangoura', created_at: a.step_started_at, note: a.reason });
    return { application: a, steps, decisions: [...past, ...a.decisions], documents: docs, canDecide: a.status === 'in_review' };
  });
  R('POST', '/admin/approvals/:id/decide', (b, _q, p) => {
    const a = applications.find((x) => x.id === p.id); const steps = stepsOf(a.account_type); const i = steps.findIndex((s) => s.step_key === a.current_step);
    a.decisions.push({ step_key: a.current_step, decision: b.decision, note: b.note || null, decided_by_name: 'Boubacar Fofana', created_at: new Date().toISOString() });
    if (b.decision === 'rejected') Object.assign(a, { status: 'rejected', reason: b.note, decided_at: new Date().toISOString() });
    else if (b.decision === 'info_requested') Object.assign(a, { status: 'info_requested', reason: b.note });
    else if (steps[i + 1]) Object.assign(a, { current_step: steps[i + 1].step_key, step_started_at: new Date().toISOString() });
    else Object.assign(a, { status: 'approved', current_step: null, decided_at: new Date().toISOString() });
    return { application: a };
  });
  R('POST', '/admin/approvals/:id/resume', (b, _q, p) => { const a = applications.find((x) => x.id === p.id); a.decisions.push({ step_key: a.current_step, decision: 'resubmitted', note: b.note, decided_by_name: 'Boubacar Fofana', created_at: new Date().toISOString() }); Object.assign(a, { status: 'in_review', step_started_at: new Date().toISOString() }); return { application: a }; });
  const demoUsers = Array.from({ length: 14 }, (_, i) => ({ id: 'usr-' + i, full_name: name(), phone: '+2246221' + String(10000 + i * 37), email: null, role: i % 4 === 1 ? 'driver' : i % 7 === 3 ? 'merchant_owner' : 'customer', status: i === 5 ? 'suspended' : 'active', created_at: ago(60 * 24 * (i * 9 + 2)) }));
  R('GET', '/admin/users', (_b, q) => ({ users: demoUsers.filter((u) => (!q.get('role') || u.role === q.get('role')) && (!q.get('q') || u.full_name.toLowerCase().includes(q.get('q').toLowerCase()) || u.phone.includes(q.get('q')))) }));
  R('PATCH', '/admin/users/:id/status', (b, _q, p) => { const u = demoUsers.find((x) => x.id === p.id); if (u) u.status = b.status; return { user: u }; });
  R('GET', '/admin/merchants', () => ({ merchants: merchants.map((m, i) => ({ ...m, status: i === 4 ? 'pending' : 'active', application_id: i === 4 ? 'app-3' : null, owner_name: name(), owner_phone: '+22462230000' + i, commission_pct: 12, orders_30d: 486 - i * 80 })) }));
  R('PATCH', '/admin/merchants/:id', (b) => ({ merchant: b }));
  R('GET', '/admin/analytics', () => {
    const d = days(30);
    return { daily: d.map((day, i) => { const req = Math.round(2300 + i * 22 + 300 * Math.sin(i / 2.2) + rnd() * 150); const completed = Math.round(req * (.86 + rnd() * .06)); return { day, requests: req, completed, cancelled: Math.round(req * .07), unfulfilled: Math.round(req * .04), gmv: completed * 26500, commission: Math.round(completed * 26500 * .145) }; }),
      paymentMix: [['cash', 1490, 0.4], ['orange_money', 812, 2.1], ['mtn_momo', 455, 3.4], ['wallet', 90, 0]].map(([method, payments, failure_pct]) => ({ method, payments, collected: payments * 26000, failure_pct })),
      channelMix: [['app', 2104], ['web', 211], ['sms', 318], ['call_center', 214]].map(([channel, trips]) => ({ channel, trips })),
      zones: zones.slice(0, 5).map((z, i) => ({ name: z.name, trips: [9120, 7410, 6020, 18200, 14880][i], gmv: [9120, 7410, 6020, 18200, 14880][i] * 26000 })),
      topDrivers: drivers.slice(8, 16).map((x, i) => ({ full_name: x.full_name, trips: 410 - i * 23, rating: x.rating_avg, gmv: (410 - i * 23) * 25500 })),
      funnel: { requested: 79210, matched: 75090, started: 71480, completed: 69940 }, hours: Array.from({ length: 24 }, (_, h) => ({ hour: h, trips: Math.round(4000 * Math.exp(-((h - 8) ** 2) / 5) + 4600 * Math.exp(-((h - 18) ** 2) / 6) + 300) })) };
  });

  // Call center
  const findPlace = (txt) => PLACES.find((p) => p.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(String(txt || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(' ').pop())) || PLACES[1];
  R('GET', '/callcenter/customers', () => ({ customer: { id: 'c1', full_name: 'Mariama Soumah', rating_avg: 4.9, phone: '+224628445566' }, recentTrips: myTrips.slice(0, 3), places: [], openDisputes: [] }));
  R('POST', '/callcenter/quote', (b) => { const a = findPlace(b.pickup.text), c = findPlace(b.dropoff.text); const f = fare(b.service, a, c); return { pickup: a, dropoff: c, total: f.total, distanceM: f.distanceM, durationS: f.durationS, surge: 1 }; });
  R('POST', '/callcenter/trips', (b) => ({ trip: { id: id(), code: code('CG'), status: b.scheduledFor ? 'requested' : 'searching', scheduled_for: b.scheduledFor || null, safety_pin: String(1000 + Math.floor(rnd() * 8999)), channel: 'call_center' }, customer: { fullName: b.callerName } }));

  // Super admin
  R('GET', '/super/roles', () => ({ permissions: PERMS, roles: Object.keys(matrix), staffRoles: CG.STAFF_ROLES, matrix }));
  R('GET', '/admin/commissions', () => ({
    services: Object.keys(RULES).map((service) => ({ service, zone_id: null, zone_name: null, commission_pct: service === 'moto_taxi' ? 12 : 15, is_active: true })),
    merchants: merchants.map((m, i) => ({ id: m.id, name: m.name, category: m.category, status: i === 4 ? 'pending' : 'active', commission_pct: 12, sales_30d: r500(4200000 - i * 600000) })),
  }));
  R('PUT', '/admin/commissions/services/:service', (b, _q, p) => ({ rule: { service: p.service, zone_id: b.zoneId, commission_pct: b.commissionPct } }));
  R('GET', '/admin/referrals', () => {
    const top = Array.from({ length: 6 }, (_, i) => ({ id: 'ref-' + i, full_name: name(), role: i % 3 === 1 ? 'driver' : 'customer', referral_code: 'CG' + (0xA1B2C3 + i * 977).toString(16).toUpperCase(), referred: 14 - i * 2, converted: 9 - i }));
    const recent = Array.from({ length: 8 }, (_, i) => ({ full_name: name(), role: 'customer', created_at: ago(i * 300 + 40), referrer_name: top[i % 6].full_name, referral_code: top[i % 6].referral_code, converted: i % 3 !== 0 }));
    return { totals: { referred: 62, converted: 38, referrers: 21 }, top, recent };
  });
  R('PUT', '/super/roles/:role/permissions', (b, _q, p) => { matrix[p.role] = b.permissions; return { role: p.role, permissions: b.permissions }; });
  R('GET', '/super/staff', () => ({ staff }));
  const demoTitles = { 'Abdoulaye Kanté': 'Driver Success Manager', 'Fatoumata Bangoura': 'Merchant Partnership Manager', 'Nènè Bangoura': 'Customer Success Manager' };
  staff.forEach((s) => { s.job_title = demoTitles[s.full_name] || null; });
  R('POST', '/super/staff', (b) => { const j = CG.JOB_TITLES[b.jobTitle]; const s = { id: id(), full_name: b.fullName, role: b.role || j?.role, email: b.email, phone: b.phone, status: 'pending', job_title: j ? j.en : b.jobTitle || null }; staff.push(s); return { staff: s, application: { reference: 'EQU-' + code('').slice(-6), status: 'in_review' } }; });
  R('PATCH', '/super/staff/:id', (b, _q, p) => { const s = staff.find((x) => x.id === p.id); const { jobTitle, ...rest } = b; Object.assign(s, rest);
    if (jobTitle !== undefined) s.job_title = jobTitle ? (CG.JOB_TITLES[jobTitle]?.en || jobTitle) : null; return { staff: s }; });
  R('GET', '/super/pricing', () => ({ rules: pricing }));
  R('PUT', '/super/pricing', (b) => { const r = pricing.find((x) => x.service === b.service); Object.assign(r, { base_fare: b.baseFare, per_km: b.perKm, per_minute: b.perMinute, minimum_fare: b.minimumFare, commission_pct: b.commissionPct, max_surge: b.maxSurge }); return { rule: r }; });
  R('GET', '/super/zones', () => ({ zones }));
  R('PATCH', '/super/zones/:id', (b, _q, p) => { const z = zones.find((x) => String(x.id) === p.id); Object.assign(z, { is_active: b.isActive ?? z.is_active }); return { zone: z }; });
  R('GET', '/super/settings', () => ({ settings: [
    { key: 'dispatch', value: { search_radius_m: 4000, max_radius_m: 8000, offer_timeout_s: 20, max_offers: 6 }, description: 'Driver matching parameters' },
    { key: 'low_data', value: { map_tiles: false, image_quality: 'low', poll_interval_s: 15 }, description: 'Low-data defaults' },
    { key: 'sms', value: { shortcode: '1414', sender_id: 'ConakryGo', session_ttl_min: 15 }, description: 'SMS booking' },
    { key: 'payments', value: { orange_money: true, mtn_momo: true, cash: true, wallet: true }, description: 'Payment methods enabled' },
    { key: 'support', value: { sla_hours: { urgent: 2, high: 12, normal: 48, low: 96 } }, description: 'Dispute SLA targets' }] }));
  R('PUT', '/super/settings/:key', (b) => ({ setting: b }));
  R('GET', '/super/audit', () => ({ entries: audit }));
  R('GET', '/super/system', () => ({ database: { ok: true, version: 'PostgreSQL 16.4' }, redis: true, integrations: { googleMaps: true, browserMapsKey: true, firebase: true, orangeMoney: true, mtnMomo: true, mtnDisbursement: false, sms: 'orange' }, environment: 'demo', momoTarget: 'mtnguineaconakry', uptimeS: 431122 }));

  async function handle(method, path, body) {
    await wait(180 + rnd() * 220);
    const [p, query] = path.split('?');
    const q = new URLSearchParams(query || '');
    for (const r of routes) {
      if (r.method !== method) continue;
      const m = p.match(r.re);
      if (m) return JSON.parse(JSON.stringify(r.fn(body || {}, q, m.groups || {})));
    }
    console.warn('[demo] no mock for', method, path);
    return {};
  }

  window.CGDemo = { handle, subscribe: (h) => { subs.push(h); }, emit: (ev, p) => { if (ev === 'trip:join') return; }, PLACES, drivers, allTrips };
})();
