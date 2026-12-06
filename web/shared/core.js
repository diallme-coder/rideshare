/* ConakryGo web core: config, API client (with demo fallback), i18n, icons, map, UI helpers.
   No framework and no build step — small enough to load quickly on 3G. */
(function () {
  'use strict';

  const cfg = Object.assign({ apiBase: '/api/v1', mapsKey: '' }, window.CONAKRYGO_CONFIG || {});
  const qs = new URLSearchParams(location.search);
  const store = {
    get(k, d) { try { const v = localStorage.getItem('cg:' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('cg:' + k, JSON.stringify(v)); } catch { /* private mode */ } },
    del(k) { try { localStorage.removeItem('cg:' + k); } catch { /* ignore */ } },
  };

  const state = {
    lang: store.get('lang', (navigator.language || 'fr').startsWith('en') ? 'en' : 'fr'),
    lowData: store.get('lowData', (navigator.connection && (navigator.connection.saveData || /2g/.test(navigator.connection.effectiveType))) || false),
    demo: qs.get('demo') === '1' || store.get('demo', false) || location.protocol === 'file:',
    session: null,
  };

  // ------------------------------------------------------------------ i18n
  const dict = {
    fr: {
      hello: 'Bonjour', where_to: 'Où allez-vous ?', home: 'Accueil', activity: 'Activité', wallet: 'Portefeuille', profile: 'Profil',
      ride: 'Course', moto: 'Moto', taxi: 'Taxi', comfort: 'Confort', tricycle: 'Tricycle', package: 'Colis', food: 'Repas', shopping: 'Courses',
      pickup: 'Départ', dropoff: 'Destination', current_location: 'Position actuelle', choose_ride: 'Choisissez votre course',
      confirm: 'Confirmer', book: 'Commander', cancel: 'Annuler', continue: 'Continuer', save: 'Enregistrer', back: 'Retour',
      payment: 'Paiement', cash: 'Espèces', orange_money: 'Orange Money', mtn_momo: 'MTN MoMo', wallet_pay: 'Portefeuille ConakryGo',
      finding_driver: 'Recherche d\'un chauffeur…', finding_sub: 'Nous contactons les chauffeurs les plus proches',
      arriving_in: 'Arrivée dans', min: 'min', your_driver: 'Votre chauffeur', chat: 'Chat', safety: 'Sécurité',
      match_title: 'Chauffeur trouvé !', match_body: 'a accepté votre course', safety_pin: 'Code de sécurité',
      pin_hint: 'Donnez ce code au chauffeur au départ', share_trip: 'Partager le trajet', sos: 'Urgence SOS',
      trip_in_progress: 'Course en cours', arrived: 'Votre chauffeur est arrivé', completed: 'Course terminée',
      rate_driver: 'Comment s\'est passée la course ?', tip: 'Pourboire', pay_now: 'Payer', approve_phone: 'Validez le paiement sur votre téléphone',
      approve_phone_sub: 'Composez votre code secret Mobile Money sur la notification reçue.', paid: 'Paiement reçu',
      balance: 'Solde disponible', top_up: 'Recharger', withdraw: 'Retirer', history: 'Historique', no_trips: 'Aucune course pour le moment',
      language: 'Langue', low_data: 'Mode économie de données', low_data_sub: 'Carte simplifiée, pas d\'images, mises à jour moins fréquentes',
      sms_booking: 'Réserver par SMS', call_center: 'Réserver par téléphone', emergency_contacts: 'Contacts d\'urgence', logout: 'Déconnexion',
      phone_number: 'Numéro de téléphone', send_code: 'Recevoir le code', enter_code: 'Entrez le code reçu par SMS', verify: 'Vérifier',
      welcome: 'Bienvenue sur ConakryGo', welcome_sub: 'Courses, motos, colis et repas — partout à Conakry.',
      promo_title: '-50% sur votre 1ère course', promo_sub: 'Code BIENVENUE', saved_places: 'Lieux enregistrés',
      select_rider: 'Choisir un co-passager', select_rider_sub: 'Invitez qui vous voulez ou laissez-nous trouver un co-passager en 2 min',
      upgrade_individual: 'Passer en course individuelle', invite: 'Inviter', rides_with: 'courses avec ConakryGo', driver_since: 'Chauffeur depuis',
      restaurants: 'Restaurants', add_to_cart: 'Ajouter', cart: 'Panier', checkout: 'Valider la commande', delivery_fee: 'Livraison', subtotal: 'Sous-total', total: 'Total',
      recipient: 'Destinataire', recipient_phone: 'Téléphone du destinataire', package_size: 'Taille du colis', small: 'Petit', medium: 'Moyen', large: 'Grand',
      send_package: 'Envoyer le colis', description: 'Description', fragile: 'Fragile', promo_code: 'Code promo', apply: 'Appliquer',
      online: 'En ligne', offline: 'Hors ligne', go_online: 'Passer en ligne', go_offline: 'Passer hors ligne', today: 'Aujourd\'hui', earnings: 'Gains',
      trips: 'Courses', rating: 'Note', acceptance: 'Acceptation', new_request: 'Nouvelle demande', accept: 'Accepter', decline: 'Refuser',
      navigate: 'Naviguer', im_here: 'Je suis arrivé', start_trip: 'Démarrer', complete_trip: 'Terminer la course', enter_pin: 'Code du client',
      collect_cash: 'Encaisser', documents: 'Documents', verification: 'Vérification', week: 'Semaine', month: 'Mois',
      search_place: 'Rechercher un lieu ou un repère', demo_mode: 'Mode démo — données fictives', report_issue: 'Signaler un problème',
    },
    en: {
      hello: 'Hello', where_to: 'Where to?', home: 'Home', activity: 'Activity', wallet: 'Wallet', profile: 'Profile',
      ride: 'Ride', moto: 'Moto', taxi: 'Taxi', comfort: 'Comfort', tricycle: 'Tricycle', package: 'Package', food: 'Food', shopping: 'Shopping',
      pickup: 'Pickup', dropoff: 'Destination', current_location: 'Current location', choose_ride: 'Choose a ride',
      confirm: 'Confirm', book: 'Book', cancel: 'Cancel', continue: 'Continue', save: 'Save', back: 'Back',
      payment: 'Payment', cash: 'Cash', orange_money: 'Orange Money', mtn_momo: 'MTN MoMo', wallet_pay: 'ConakryGo Wallet',
      finding_driver: 'Finding your driver…', finding_sub: 'We\'re contacting the closest drivers',
      arriving_in: 'Arriving in', min: 'min', your_driver: 'Your driver', chat: 'Chat', safety: 'Safety',
      match_title: 'It\'s a match!', match_body: 'has accepted your ride', safety_pin: 'Safety PIN',
      pin_hint: 'Give this code to your driver at pickup', share_trip: 'Share trip', sos: 'SOS emergency',
      trip_in_progress: 'Trip in progress', arrived: 'Your driver has arrived', completed: 'Trip completed',
      rate_driver: 'How was your ride?', tip: 'Tip', pay_now: 'Pay', approve_phone: 'Approve the payment on your phone',
      approve_phone_sub: 'Enter your Mobile Money PIN on the prompt you received.', paid: 'Payment received',
      balance: 'Available balance', top_up: 'Top up', withdraw: 'Withdraw', history: 'History', no_trips: 'No trips yet',
      language: 'Language', low_data: 'Data saver mode', low_data_sub: 'Simplified map, no images, fewer updates',
      sms_booking: 'Book by SMS', call_center: 'Book by phone', emergency_contacts: 'Emergency contacts', logout: 'Log out',
      phone_number: 'Phone number', send_code: 'Get code', enter_code: 'Enter the code sent by SMS', verify: 'Verify',
      welcome: 'Welcome to ConakryGo', welcome_sub: 'Rides, motos, packages and food — all over Conakry.',
      promo_title: '50% off your first ride', promo_sub: 'Code BIENVENUE', saved_places: 'Saved places',
      select_rider: 'Select a fellow rider', select_rider_sub: 'Invite who you\'d like to share your ride with or let us match you automatically in 2 min',
      upgrade_individual: 'Upgrade to individual ride', invite: 'Invite', rides_with: 'rides with ConakryGo', driver_since: 'Driver since',
      restaurants: 'Restaurants', add_to_cart: 'Add', cart: 'Cart', checkout: 'Place order', delivery_fee: 'Delivery', subtotal: 'Subtotal', total: 'Total',
      recipient: 'Recipient', recipient_phone: 'Recipient phone', package_size: 'Package size', small: 'Small', medium: 'Medium', large: 'Large',
      send_package: 'Send package', description: 'Description', fragile: 'Fragile', promo_code: 'Promo code', apply: 'Apply',
      online: 'Online', offline: 'Offline', go_online: 'Go online', go_offline: 'Go offline', today: 'Today', earnings: 'Earnings',
      trips: 'Trips', rating: 'Rating', acceptance: 'Acceptance', new_request: 'New request', accept: 'Accept', decline: 'Decline',
      navigate: 'Navigate', im_here: 'I\'ve arrived', start_trip: 'Start trip', complete_trip: 'Complete trip', enter_pin: 'Rider PIN',
      collect_cash: 'Collect cash', documents: 'Documents', verification: 'Verification', week: 'Week', month: 'Month',
      search_place: 'Search a place or landmark', demo_mode: 'Demo mode — sample data', report_issue: 'Report an issue',
    },
  };
  const t = (k) => (dict[state.lang] && dict[state.lang][k]) || dict.fr[k] || k;

  // ------------------------------------------------------------------ formatting
  const money = (n) => new Intl.NumberFormat(state.lang === 'en' ? 'en-GB' : 'fr-FR', { maximumFractionDigits: 0 }).format(Math.round(n || 0)).replace(/ | /g, ' ') + ' GNF';
  const compact = (n) => (n >= 1e9 ? (n / 1e9).toFixed(1) + ' Md' : n >= 1e6 ? (n / 1e6).toFixed(1) + ' M' : n >= 1e3 ? Math.round(n / 1e3) + ' k' : String(n));
  const time = (d) => new Date(d).toLocaleTimeString(state.lang === 'en' ? 'en-GB' : 'fr-FR', { hour: '2-digit', minute: '2-digit' });
  const date = (d) => new Date(d).toLocaleDateString(state.lang === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'short' });
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ------------------------------------------------------------------ icons (inline SVG, stroke = currentColor)
  const I = (p, vb = '0 0 24 24') => `<svg viewBox="${vb}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
  const icons = {
    home: I('<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>'),
    clock: I('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    wallet: I('<rect x="3" y="6" width="18" height="14" rx="3"/><path d="M3 10h18M16 15h2"/>'),
    user: I('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>'),
    back: I('<path d="M15 18 9 12l6-6"/>'),
    close: I('<path d="M18 6 6 18M6 6l12 12"/>'),
    nav: I('<path d="m3 11 18-8-8 18-2-8z"/>'),
    chat: I('<path d="M4 5h16v11H8l-4 4z"/><path d="M8 9h8M8 12h5"/>'),
    shield: I('<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>'),
    phone: I('<path d="M5 3h4l2 5-3 2a11 11 0 0 0 6 6l2-3 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2"/>'),
    star: I('<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>'),
    starFill: '<svg viewBox="0 0 24 24"><path fill="#F5B400" d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>',
    pin: I('<path d="M12 21s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>'),
    search: I('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
    check: I('<path d="m5 12 5 5 9-10"/>'),
    plus: I('<path d="M12 5v14M5 12h14"/>'),
    minus: I('<path d="M5 12h14"/>'),
    share: I('<path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13"/>'),
    alert: I('<path d="M12 3 2 20h20z"/><path d="M12 9v5M12 17h.01"/>'),
    gift: I('<rect x="3" y="8" width="18" height="13" rx="2"/><path d="M12 8v13M3 12h18M12 8S10 3 7.5 4.5 9 8 12 8zM12 8s2-5 4.5-3.5S15 8 12 8z"/>'),
    sms: I('<rect x="3" y="4" width="18" height="14" rx="3"/><path d="M7 21l3-3"/><path d="M8 10h.01M12 10h.01M16 10h.01"/>'),
    globe: I('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),
    signal: I('<path d="M4 20v-3M9 20v-7M14 20v-11M19 20V5"/>'),
    logout: I('<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l-5-5 5-5M5 12h11"/>'),
    chart: I('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
    grid: I('<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>'),
    map: I('<path d="m9 4-6 2v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>'),
    car: I('<path d="M5 16V11l2-5h10l2 5v5"/><rect x="3" y="11" width="18" height="6" rx="2"/><circle cx="7.5" cy="17.5" r="1.5"/><circle cx="16.5" cy="17.5" r="1.5"/>'),
    doc: I('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>'),
    flag: I('<path d="M5 21V4h11l-2 4 2 4H5"/>'),
    cash: I('<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M6 12h.01M18 12h.01"/>'),
    tag: I('<path d="M3 12V3h9l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.5"/>'),
    bell: I('<path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>'),
    settings: I('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
    users: I('<circle cx="9" cy="8" r="3.5"/><path d="M2 20c1-3.5 4-5 7-5s6 1.5 7 5"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14c2.5 0 4 1.5 5 4"/>'),
    lock: I('<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'),
    store: I('<path d="M3 9l2-5h14l2 5M3 9h18v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM5 13v8h14v-8"/>'),
    list: I('<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>'),
    headset: I('<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="2" y="14" width="5" height="6" rx="2"/><rect x="17" y="14" width="5" height="6" rx="2"/>'),
    zap: I('<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>'),
    briefcase: I('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18"/>'),
    edit: I('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>'),
    trash: I('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),
  };

  // Illustrated service icons (filled, brand colours)
  const serviceArt = {
    moto_taxi: '<svg viewBox="0 0 48 48"><circle cx="12" cy="33" r="7" fill="#12362A"/><circle cx="12" cy="33" r="3" fill="#fff"/><circle cx="37" cy="33" r="7" fill="#12362A"/><circle cx="37" cy="33" r="3" fill="#fff"/><path d="M12 33 20 22h10l7 11" stroke="#23A35E" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M28 15h6l3 7" stroke="#12362A" stroke-width="3.5" fill="none" stroke-linecap="round"/><circle cx="24" cy="12" r="4" fill="#F2A93B"/></svg>',
    ride_car: '<svg viewBox="0 0 48 48"><path d="M8 28l4-10a4 4 0 0 1 4-3h16a4 4 0 0 1 4 3l4 10v8H8z" fill="#23A35E"/><path d="M14 18h20l2.5 7h-25z" fill="#D3EFDD"/><rect x="6" y="27" width="36" height="9" rx="4" fill="#1D8D50"/><circle cx="15" cy="36" r="4.5" fill="#12362A"/><circle cx="33" cy="36" r="4.5" fill="#12362A"/><rect x="10" y="29" width="5" height="3" rx="1.5" fill="#FCD116"/><rect x="33" y="29" width="5" height="3" rx="1.5" fill="#FCD116"/></svg>',
    ride_comfort: '<svg viewBox="0 0 48 48"><path d="M7 28l5-10a4 4 0 0 1 4-3h16a4 4 0 0 1 4 3l5 10v8H7z" fill="#12362A"/><path d="M14 18h20l3 7H11z" fill="#D3EFDD"/><rect x="5" y="27" width="38" height="9" rx="4" fill="#1B4A39"/><circle cx="15" cy="36" r="4.5" fill="#0E1A14"/><circle cx="33" cy="36" r="4.5" fill="#0E1A14"/><path d="M24 6l1.8 3.6 4 .6-2.9 2.8.7 4-3.6-1.9-3.6 1.9.7-4-2.9-2.8 4-.6z" fill="#F2A93B"/></svg>',
    tricycle: '<svg viewBox="0 0 48 48"><rect x="18" y="14" width="22" height="16" rx="4" fill="#F2A93B"/><rect x="22" y="17" width="14" height="7" rx="2" fill="#FEF3E2"/><path d="M8 30h32" stroke="#12362A" stroke-width="3.5" stroke-linecap="round"/><circle cx="11" cy="35" r="5" fill="#12362A"/><circle cx="26" cy="35" r="5" fill="#12362A"/><circle cx="37" cy="35" r="5" fill="#12362A"/><path d="M8 30 14 20h4" stroke="#12362A" stroke-width="3" fill="none" stroke-linecap="round"/></svg>',
    package: '<svg viewBox="0 0 48 48"><path d="M24 6 41 14v20L24 42 7 34V14z" fill="#F2A93B"/><path d="M24 22 41 14M24 22 7 14M24 22v20" stroke="#B8761A" stroke-width="2.5"/><path d="m15 10 17 8v6" stroke="#FEF3E2" stroke-width="3" fill="none"/></svg>',
    food: '<svg viewBox="0 0 48 48"><ellipse cx="24" cy="30" rx="18" ry="9" fill="#23A35E"/><path d="M6 29a18 12 0 0 1 36 0z" fill="#F2A93B"/><circle cx="17" cy="23" r="2.5" fill="#CE1126"/><circle cx="26" cy="20" r="2.5" fill="#1D8D50"/><circle cx="32" cy="25" r="2.5" fill="#CE1126"/><rect x="4" y="30" width="40" height="4" rx="2" fill="#12362A"/></svg>',
    shopping: '<svg viewBox="0 0 48 48"><path d="M10 16h28l-2.5 24h-23z" fill="#23A35E"/><path d="M17 20v-6a7 7 0 0 1 14 0v6" stroke="#12362A" stroke-width="3.5" fill="none" stroke-linecap="round"/><circle cx="17" cy="21" r="2" fill="#12362A"/><circle cx="31" cy="21" r="2" fill="#12362A"/><path d="M18 31h12" stroke="#D3EFDD" stroke-width="3" stroke-linecap="round"/></svg>',
  };

  const logo = (size = 34, light = false) => `
    <span class="row" style="gap:10px">
      <svg width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true">
        <rect width="40" height="40" rx="12" fill="${light ? '#fff' : '#23A35E'}"/>
        <path d="M27 13.5A9 9 0 1 0 29 22h-8" stroke="${light ? '#12362A' : '#fff'}" stroke-width="4" fill="none" stroke-linecap="round"/>
        <circle cx="29" cy="22" r="3" fill="#FCD116"/>
      </svg>
      <b style="font-size:${size * .56}px;letter-spacing:-.03em;color:${light ? '#fff' : 'var(--ink)'}">Conakry<span style="color:${light ? '#7FE0A6' : 'var(--green-500)'}">Go</span></b>
    </span>`;

  const AVATAR_COLORS = ['#23A35E', '#F2A93B', '#2F80ED', '#9B51E0', '#E5484D', '#12362A', '#0EA5A4', '#B8761A'];
  function avatar(name, cls = '', checked = false, size = null) {
    const initials = String(name || '?').split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
    let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return `<span class="avatar ${cls}" style="${size ? `--size:${size}px;` : ''}background:${AVATAR_COLORS[h % AVATAR_COLORS.length]}">${esc(initials)}${checked ? `<span class="check">${I('<path d="m5 12 5 5 9-10"/>').replace('stroke-width="2"', 'stroke-width="4" style="width:11px;height:11px;color:#fff"')}</span>` : ''}</span>`;
  }

  // ------------------------------------------------------------------ API client
  async function api(method, path, body) {
    if (state.demo && window.CGDemo) return window.CGDemo.handle(method, path, body);
    const headers = { 'Content-Type': 'application/json', 'Accept-Language': state.lang, 'X-Client': 'web' };
    if (state.lowData) headers['X-Low-Data'] = '1';
    const s = session();
    if (s?.accessToken) headers.Authorization = `Bearer ${s.accessToken}`;
    let res;
    try {
      res = await fetch(cfg.apiBase + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    } catch (err) {
      if (window.CGDemo && !state.demo) { enableDemo(); return window.CGDemo.handle(method, path, body); }
      throw err;
    }
    if (res.status === 401 && s?.refreshToken && !path.startsWith('/auth/')) {
      const r = await fetch(cfg.apiBase + '/auth/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: s.refreshToken }) });
      if (r.ok) { setSession(await r.json()); return api(method, path, body); }
      setSession(null);
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data?.error?.message || res.statusText); e.code = data?.error?.code; e.status = res.status; throw e; }
    return data;
  }
  function enableDemo() { state.demo = true; store.set('demo', true); document.body.classList.add('demo'); }
  function session() { if (state.session === null) state.session = store.get('session_' + (window.CG_APP || 'customer'), null); return state.session; }
  function setSession(s) { state.session = s; if (s) store.set('session_' + (window.CG_APP || 'customer'), s); else store.del('session_' + (window.CG_APP || 'customer')); }

  // ------------------------------------------------------------------ realtime
  let socket = null;
  function realtime(handlers) {
    if (state.demo) { window.CGDemo?.subscribe(handlers); return { emit: (ev, p) => window.CGDemo?.emit(ev, p) }; }
    if (!window.io) {
      const s = document.createElement('script'); s.src = '/socket.io/socket.io.js'; s.onload = () => realtime(handlers); document.head.appendChild(s);
      return { emit: (...a) => socket?.emit(...a) };
    }
    socket = window.io({ auth: { token: session()?.accessToken }, transports: state.lowData ? ['polling'] : ['websocket', 'polling'] });
    Object.entries(handlers).forEach(([ev, fn]) => socket.on(ev, fn));
    return { emit: (...a) => socket.emit(...a) };
  }

  // ------------------------------------------------------------------ UI helpers
  function toast(msg, ms = 2600) {
    const el = document.createElement('div'); el.className = 'toast'; el.textContent = msg; document.body.appendChild(el);
    setTimeout(() => el.remove(), ms);
  }
  function modal(html, { onMount, dismissable = true } = {}) {
    const wrap = document.createElement('div'); wrap.className = 'backdrop';
    wrap.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
    const close = () => wrap.remove();
    if (dismissable) wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
    wrap.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
    document.body.appendChild(wrap);
    onMount?.(wrap.querySelector('.modal'), close);
    return close;
  }
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  function on(root, event, selector, fn) {
    root.addEventListener(event, (e) => { const el = e.target.closest(selector); if (el && root.contains(el)) fn(e, el); });
  }

  // ------------------------------------------------------------------ Roles: name and access level (same as backend ROLE_INFO)
  const ROLES = {"super_admin": ["Super Admin", "Super Admin", "Accès complet au système", "Full system access"], "admin": ["Administrateur", "Admin", "Opérations quotidiennes", "Daily operations"], "operations_manager": ["Responsable des opérations", "Operations Manager", "Chauffeurs et courses", "Drivers & trips"], "call_center_agent": ["Dispatcheur", "Dispatcher", "Réservations manuelles et assistance", "Manual booking & support"], "finance": ["Responsable financier", "Finance Manager", "Paiements et commissions", "Payments & commissions"], "marketing_manager": ["Responsable marketing", "Marketing Manager", "Promotions et parrainages", "Promotions & referrals"], "driver_manager": ["Responsable chauffeurs", "Driver Manager", "Intégration des chauffeurs", "Driver onboarding"], "merchant_manager": ["Responsable marchands", "Merchant Manager", "Boutiques et restaurants", "Stores & restaurants"], "support_agent": ["Support client", "Customer Support", "Assistance aux clients", "Customer assistance"], "legal": ["Juriste", "Legal", "Contrôles juridiques et messages officiels", "Legal checks & official messages"], "driver": ["Chauffeur", "Driver", "Application chauffeur", "Driver app"], "merchant_owner": ["Marchand", "Merchant", "Portail marchand", "Merchant portal"], "merchant_staff": ["Employé marchand", "Merchant staff", "Portail marchand (commandes)", "Merchant portal (orders)"], "customer": ["Client", "Customer", "Application client", "Customer app"]};
  const STAFF_ROLES = ['super_admin', 'admin', 'operations_manager', 'call_center_agent', 'finance', 'marketing_manager', 'driver_manager', 'merchant_manager', 'support_agent', 'legal'];
  // Job titles (backend JOB_TITLES): stored in English, shown in the person's language
  const JOB_TITLES = {"driver_success_manager": {"fr": "Responsable succès chauffeurs", "en": "Driver Success Manager", "role": "driver_manager", "extra": ["analytics.read"], "duties_fr": "Recrutement, formation, suivi des performances et fidélisation des meilleurs chauffeurs", "duties_en": "Recruiting, training, monitoring performance and retaining top drivers"}, "merchant_partnership_manager": {"fr": "Responsable partenariats marchands", "en": "Merchant Partnership Manager", "role": "merchant_manager", "extra": ["analytics.read"], "duties_fr": "Restaurants, épiceries, pharmacies, partenaires de livraison", "duties_en": "Restaurants, grocery stores, pharmacies, courier partners"}, "customer_success_manager": {"fr": "Responsable succès clients", "en": "Customer Success Manager", "role": "support_agent", "extra": ["disputes.resolve", "payments.refund", "users.manage"], "duties_fr": "Clients VIP, réclamations, remboursements, fidélisation", "duties_en": "VIP customers, complaints, refunds, customer retention"}, "fleet_manager": {"fr": "Responsable de flotte", "en": "Fleet Manager", "role": "driver_manager", "extra": [], "duties_fr": "Véhicules des chauffeurs, inspections, suivi des assurances, partenariats garages", "duties_en": "Driver vehicles, vehicle inspections, insurance tracking, partnerships with garages"}, "fraud_safety_officer": {"fr": "Responsable fraude et sécurité", "en": "Fraud & Safety Officer", "role": "operations_manager", "extra": ["users.manage", "audit.read"], "duties_fr": "Fausses réservations, fautes de chauffeurs, abus de clients, incidents de sécurité", "duties_en": "Fake bookings, driver misconduct, customer abuse, safety incidents"}, "hr_manager": {"fr": "Responsable RH", "en": "HR Manager", "role": "support_agent", "extra": [], "duties_fr": "Recrutement, paie, dossiers du personnel, formation (les comptes équipe restent gérés par le Super Admin)", "duties_en": "Hiring, payroll, employee records, staff training (team accounts stay with the Super Admin)"}, "business_development_manager": {"fr": "Responsable développement commercial", "en": "Business Development Manager", "role": "marketing_manager", "extra": ["merchants.read"], "duties_fr": "Clients entreprises, partenariats aéroport, hôtels, contrats publics", "duties_en": "Corporate clients, airport partnerships, hotels, government contracts"}};
  const jobTitleName = (title) => { const j = Object.values(JOB_TITLES).find((x) => x.en === title); return j ? j[state.lang === 'en' ? 'en' : 'fr'] : title || ''; };
  const roleName = (r) => (ROLES[r] ? ROLES[r][state.lang === 'en' ? 1 : 0] : r);
  const roleAccess = (r) => (ROLES[r] ? ROLES[r][state.lang === 'en' ? 3 : 2] : '');

  // ------------------------------------------------------------------ Complaints attached to a trip / order
  // Same block in the customer, driver and merchant apps. `list` comes from GET /trips/:id, /orders/:id…
  const COMPLAINT_STATUS = { open: ['amber', 'En cours d\'examen', 'Under review'], investigating: ['blue', 'En cours d\'examen', 'Under review'], awaiting_reply: ['amber', 'Réponse attendue', 'Reply needed'],
    escalated: ['red', 'Escaladée', 'Escalated'], resolved: ['', 'Résolue', 'Resolved'], rejected: ['gray', 'Clôturée', 'Closed'] };
  function complaintsBlock(list) {
    if (!list || !list.length) return '';
    const L2 = (fr, e) => (state.lang === 'en' ? e : fr);
    return `<div class="card" style="margin-top:14px;border:1.5px solid #F6D9A8"><div class="row" style="gap:8px">${icons.flag.replace('<svg', '<svg style="width:18px;height:18px;color:#B8761A"')}<b>${L2('Réclamations', 'Complaints')} (${list.length})</b></div>
      ${list.map((c) => { const [cls, fr, enl] = COMPLAINT_STATUS[c.status] || ['gray', c.status, c.status]; return `<div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--line)">
        <div class="row between" style="gap:8px"><b class="small">${esc(c.category_label || c.category)}</b><span class="badge ${cls}">${esc(L2(fr, enl))}</span></div>
        <div class="tiny muted">${esc(c.code)} · ${date(c.created_at)} · ${c.side === 'opener' ? L2('envoyée par vous', 'sent by you') : c.side === 'involved' ? L2('concerne votre course / commande', 'about your trip / order') : ''}</div>
        ${c.protected ? `<div class="small" style="margin-top:6px;background:#F1F4F2;border-radius:10px;padding:8px 10px">${L2('Un signalement de sécurité est en cours d\'examen par le support. Vous serez contacté si nécessaire.', 'A safety report is being reviewed by support. You will be contacted if needed.')}</div>`
          : `<div class="small" style="margin-top:6px;background:#FFF8EC;border-radius:10px;padding:8px 10px;white-space:pre-wrap">${esc(c.description || '')}</div>`}
        ${c.resolution ? `<div class="small" style="margin-top:6px"><b>${L2('Décision du support', 'Support decision')} :</b> ${esc(c.resolution)}</div>` : ''}
        ${(c.messages || []).map((m) => `<div style="margin-top:6px;padding:8px 10px;border-radius:10px;background:${m.mine ? 'var(--green-50)' : '#F1F4F2'}"><div class="tiny muted">${m.mine ? L2('Vous', 'You') : m.is_staff ? L2('Support ConakryGo', 'ConakryGo support') : esc(m.author)} · ${time(m.created_at)}</div><div class="small" style="white-space:pre-wrap">${esc(m.body)}</div></div>`).join('')}
        ${c.can_reply ? `<div class="row" style="gap:6px;margin-top:8px"><textarea class="input" data-reply="${c.id}" rows="2" maxlength="2000" placeholder="${c.side === 'involved' ? L2('Donnez votre version au support…', 'Give your side to support…') : L2('Ajouter une précision…', 'Add a detail…')}" style="min-height:44px"></textarea>
          <button class="btn sm" data-send="${c.id}">${L2('Envoyer', 'Send')}</button></div>
          ${c.side === 'involved' ? `<div class="tiny muted" style="margin-top:4px">${L2('Votre message est lu par le support, pas par le client.', 'Your message is read by support, not by the customer.')}</div>` : ''}` : ''}
      </div>`; }).join('')}</div>`;
  }
  function bindComplaints(rootEl, onSent) {
    rootEl.querySelectorAll('[data-send]').forEach((b) => b.addEventListener('click', async () => {
      const box = rootEl.querySelector(`[data-reply="${b.dataset.send}"]`);
      if (!box.value.trim()) return;
      b.disabled = true;
      try { await api('POST', `/disputes/${b.dataset.send}/messages`, { body: box.value.trim() }); toast(state.lang === 'en' ? 'Sent to support' : 'Envoyé au support'); onSent?.(); } catch (err) { b.disabled = false; toast(err.message); }
    }));
  }

  // ------------------------------------------------------------------ Map
  // Google Maps when a browser key is configured and data saver is off; otherwise a
  // lightweight SVG map (zero network) — both draw pins, the route and drivers.
  let gmapsPromise = null;
  function loadGoogleMaps() {
    if (!cfg.mapsKey || state.lowData) return Promise.resolve(null);
    if (window.google?.maps) return Promise.resolve(window.google.maps);
    if (!gmapsPromise) {
      gmapsPromise = new Promise((resolve) => {
        window.__cgMapsReady = () => resolve(window.google.maps);
        const s = document.createElement('script');
        s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(cfg.mapsKey)}&language=${state.lang}&region=GN&callback=__cgMapsReady&loading=async&libraries=geometry`;
        s.async = true; s.onerror = () => resolve(null);
        document.head.appendChild(s);
        setTimeout(() => resolve(window.google?.maps || null), 8000);
      });
    }
    return gmapsPromise;
  }

  const MAP_STYLE = [
    { elementType: 'geometry', stylers: [{ color: '#EEF1EC' }] },
    { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
    { elementType: 'labels.text.fill', stylers: [{ color: '#6E7C74' }] },
    { elementType: 'labels.text.stroke', stylers: [{ color: '#F5F7F4' }] },
    { featureType: 'poi', stylers: [{ visibility: 'off' }] },
    { featureType: 'poi.park', elementType: 'geometry', stylers: [{ visibility: 'on' }, { color: '#D7EBDD' }] },
    { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#FFFFFF' }] },
    { featureType: 'road.arterial', elementType: 'geometry', stylers: [{ color: '#FBE9B7' }] },
    { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#F6D27A' }] },
    { featureType: 'transit', stylers: [{ visibility: 'off' }] },
    { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#CFE3EE' }] },
  ];

  async function mountMap(el, opts = {}) {
    const maps = await loadGoogleMaps();
    if (maps) return googleMap(maps, el, opts);
    return svgMap(el, opts);
  }

  // Free-moving map for choosing a spot under a fixed centre pointer. Resolves to null when Google Maps
  // is not available (no key, or data saver on) — callers then hide the "pick on the map" option.
  const canPickOnMap = () => !!cfg.mapsKey && !state.lowData;
  async function mountPickerMap(el, { center, onMove, onIdle }) {
    const maps = await loadGoogleMaps();
    if (!maps) return null;
    el.innerHTML = '';
    // Unlike the booking map, the picker shows places (mosques, schools, markets, pharmacies): they are how people find a spot
    const styles = MAP_STYLE.filter((r) => r.featureType !== 'poi' && r.elementType !== 'labels.icon');
    const map = new maps.Map(el, { center, zoom: 16, disableDefaultUI: true, zoomControl: true, styles, gestureHandling: 'greedy', clickableIcons: false });
    map.addListener('dragstart', () => onMove?.());
    map.addListener('zoom_changed', () => onMove?.());
    map.addListener('idle', () => { const c = map.getCenter(); onIdle?.({ lat: c.lat(), lng: c.lng() }); });
    return { setCenter: (p) => { onMove?.(); map.panTo(p); map.setZoom(17); } };
  }

  function googleMap(maps, el, opts) {
    el.innerHTML = '';
    const center = opts.center || opts.pickup || { lat: 9.5370, lng: -13.6773 };
    const map = new maps.Map(el, { center, zoom: opts.zoom || 14, disableDefaultUI: true, styles: MAP_STYLE, gestureHandling: 'greedy', clickableIcons: false });
    const overlays = [];
    const pinIcon = (color, square) => ({ path: square ? 'M -6,-6 6,-6 6,6 -6,6 z' : maps.SymbolPath.CIRCLE, scale: square ? 1 : 7, fillColor: color, fillOpacity: 1, strokeColor: '#fff', strokeWeight: 3 });
    function draw(o) {
      overlays.splice(0).forEach((x) => x.setMap(null));
      const bounds = new maps.LatLngBounds();
      if (o.pickup) { overlays.push(new maps.Marker({ map, position: o.pickup, icon: pinIcon('#23A35E') })); bounds.extend(o.pickup); }
      if (o.dropoff) { overlays.push(new maps.Marker({ map, position: o.dropoff, icon: pinIcon('#0E1A14', true) })); bounds.extend(o.dropoff); }
      let path = o.polyline && maps.geometry ? maps.geometry.encoding.decodePath(o.polyline) : null;
      if (!path && o.pickup && o.dropoff) path = fakeRoute(o.pickup, o.dropoff).map((p) => new maps.LatLng(p.lat, p.lng));
      if (path) {
        overlays.push(new maps.Polyline({ map, path, strokeColor: '#12362A', strokeOpacity: .25, strokeWeight: 9 }));
        overlays.push(new maps.Polyline({ map, path, strokeColor: '#23A35E', strokeWeight: 5 }));
      }
      if (o.driver) {
        overlays.push(new maps.Marker({ map, position: o.driver, icon: { path: 'M -5,-9 5,-9 6,9 -6,9 z', fillColor: '#12362A', fillOpacity: 1, strokeColor: '#fff', strokeWeight: 2, scale: 1, rotation: o.driver.heading || 0 } }));
        bounds.extend(o.driver);
      }
      (o.drivers || []).forEach((d) => overlays.push(new maps.Marker({ map, position: d, icon: pinIcon(d.busy ? '#F2A93B' : '#23A35E') })));
      if (!bounds.isEmpty() && (o.pickup || o.dropoff || o.driver)) map.fitBounds(bounds, { top: 80, bottom: o.bottomPad || 320, left: 40, right: 40 });
    }
    draw(opts);
    return { update: (o) => draw(Object.assign(opts, o)), kind: 'google' };
  }

  // Deterministic "road-like" route between two points (used when no Directions polyline)
  function fakeRoute(a, b) {
    const mid1 = { lat: a.lat + (b.lat - a.lat) * 0.15, lng: a.lng + (b.lng - a.lng) * 0.55 };
    const mid2 = { lat: a.lat + (b.lat - a.lat) * 0.7, lng: a.lng + (b.lng - a.lng) * 0.62 };
    return [a, mid1, mid2, b];
  }

  function svgMap(el, opts) {
    const W = 430, H = 900;
    function project(points) {
      const pts = points.filter(Boolean);
      if (!pts.length) return () => ({ x: W / 2, y: H / 3 });
      let minLat = Math.min(...pts.map((p) => p.lat)), maxLat = Math.max(...pts.map((p) => p.lat));
      let minLng = Math.min(...pts.map((p) => p.lng)), maxLng = Math.max(...pts.map((p) => p.lng));
      const pad = 0.006; minLat -= pad; maxLat += pad; minLng -= pad; maxLng += pad;
      const usableH = H * (opts.mapFraction || 0.55);
      const sx = (W - 80) / (maxLng - minLng || 1e-6), sy = (usableH - 120) / (maxLat - minLat || 1e-6);
      const s = Math.min(sx, sy);
      const cx = (minLng + maxLng) / 2, cy = (minLat + maxLat) / 2;
      return (p) => ({ x: W / 2 + (p.lng - cx) * s, y: usableH / 2 + 30 - (p.lat - cy) * s });
    }
    function draw(o) {
      const route = o.pickup && o.dropoff ? fakeRoute(o.pickup, o.dropoff) : null;
      const pr = project([o.pickup, o.dropoff, o.driver, ...(o.drivers || []), o.center].filter(Boolean));
      const pts = route ? route.map(pr) : [];
      const pathD = pts.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join(' ');
      // traffic colouring on the last third like Dribbble's route
      const trafficD = pts.length > 2 ? `M${pts[pts.length - 3].x} ${pts[pts.length - 3].y} L${pts[pts.length - 2].x} ${pts[pts.length - 2].y}` : '';
      const pk = o.pickup && pr(o.pickup), dp = o.dropoff && pr(o.dropoff), dv = o.driver && pr(o.driver);
      el.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMin slice" style="width:100%;height:100%;display:block">
        <defs>
          <pattern id="blocks" width="64" height="64" patternUnits="userSpaceOnUse" patternTransform="rotate(-18)">
            <rect width="64" height="64" fill="#EEF1EC"/><rect x="6" y="6" width="24" height="20" rx="3" fill="#E4E8E2"/><rect x="36" y="6" width="22" height="26" rx="3" fill="#E6EAE4"/>
            <rect x="6" y="32" width="24" height="26" rx="3" fill="#E6EAE4"/><rect x="36" y="38" width="22" height="20" rx="3" fill="#E3E7E1"/>
          </pattern>
          <filter id="sh" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="2" stdDeviation="3" flood-opacity=".25"/></filter>
        </defs>
        <rect width="${W}" height="${H}" fill="url(#blocks)"/>
        <path d="M-20 ${H * .62} C 80 ${H * .55}, 120 ${H * .78}, 0 ${H * .9} L -20 ${H} Z" fill="#CFE3EE"/>
        <path d="M${W * .72} -10 C ${W * .78} 120, ${W * .95} 160, ${W + 10} 190 L ${W + 10} -10 Z" fill="#D7EBDD"/>
        <path d="M-10 ${H * .28} L ${W + 10} ${H * .14}" stroke="#F6D27A" stroke-width="16"/>
        <path d="M-10 ${H * .28} L ${W + 10} ${H * .14}" stroke="#FBE9B7" stroke-width="11"/>
        <path d="M${W * .18} -10 L ${W * .46} ${H}" stroke="#fff" stroke-width="12"/>
        <path d="M-10 ${H * .46} L ${W + 10} ${H * .52}" stroke="#fff" stroke-width="10"/>
        <path d="M${W * .74} -10 L ${W * .6} ${H}" stroke="#fff" stroke-width="9"/>
        <path d="M-10 ${H * .08} L ${W + 10} ${H * .36}" stroke="#fff" stroke-width="7"/>
        <text x="${W * .62}" y="${H * .22}" font-size="11" fill="#8C9A92" font-family="sans-serif" transform="rotate(-8 ${W * .62} ${H * .22})">Route Le Prince</text>
        <text x="${W * .08}" y="${H * .44}" font-size="11" fill="#8C9A92" font-family="sans-serif">Corniche Nord</text>
        ${pathD ? `<path d="${pathD}" stroke="#12362A" stroke-opacity=".18" stroke-width="12" fill="none" stroke-linejoin="round" stroke-linecap="round"/>
        <path d="${pathD}" stroke="#23A35E" stroke-width="6" fill="none" stroke-linejoin="round" stroke-linecap="round"/>
        ${trafficD ? `<path d="${trafficD}" stroke="#F2A93B" stroke-width="6" fill="none" stroke-linecap="round" stroke-dasharray="40 12"/>` : ''}` : ''}
        ${(o.drivers || []).map((d) => { const p = pr(d); return `<g transform="translate(${p.x} ${p.y}) rotate(${d.heading || 0})" filter="url(#sh)"><rect x="-6" y="-10" width="12" height="20" rx="4" fill="${d.busy ? '#F2A93B' : '#12362A'}"/><rect x="-4" y="-6" width="8" height="5" rx="1.5" fill="#fff" opacity=".8"/></g>`; }).join('')}
        ${pk ? `<circle cx="${pk.x}" cy="${pk.y}" r="10" fill="#fff" filter="url(#sh)"/><circle cx="${pk.x}" cy="${pk.y}" r="6" fill="#23A35E"/>` : ''}
        ${dp ? `<rect x="${dp.x - 9}" y="${dp.y - 9}" width="18" height="18" rx="4" fill="#fff" filter="url(#sh)"/><rect x="${dp.x - 5}" y="${dp.y - 5}" width="10" height="10" rx="2" fill="#0E1A14"/>` : ''}
        ${dv ? `<g transform="translate(${dv.x} ${dv.y}) rotate(${o.driver.heading || 25})" filter="url(#sh)"><rect x="-8" y="-13" width="16" height="26" rx="5" fill="#12362A"/><rect x="-6" y="-8" width="12" height="6" rx="2" fill="#B9D9C8"/><rect x="-6" y="5" width="12" height="4" rx="2" fill="#B9D9C8"/></g>` : ''}
        ${o.center && !pk && !dv ? (() => { const c = pr(o.center); return `<circle cx="${c.x}" cy="${c.y}" r="26" fill="#23A35E" opacity=".15"/><circle cx="${c.x}" cy="${c.y}" r="9" fill="#2F80ED" stroke="#fff" stroke-width="3"/>`; })() : ''}
      </svg>
      ${pk && o.etaMin ? `<div class="eta-pin" style="left:${(pk.x / W * 100).toFixed(2)}%;top:calc(${(pk.y / H * 100).toFixed(2)}% * var(--svg-scale, 1) - 12px)">${o.etaMin}<small>min</small></div>` : ''}`;
      // position the ETA pin in rendered pixels (SVG uses slice scaling)
      const pin = el.querySelector('.eta-pin');
      if (pin) {
        const scale = Math.max(el.clientWidth / W, el.clientHeight / H) || 1;
        const offX = (el.clientWidth - W * scale) / 2;
        pin.style.left = (offX + pk.x * scale) + 'px';
        pin.style.top = (pk.y * scale - 14) + 'px';
      }
    }
    draw(opts);
    return { update: (o) => draw(Object.assign(opts, o)), kind: 'svg' };
  }

  // ------------------------------------------------------------------ Charts (tiny SVG)
  function barChart(rows, { key = 'value', label = 'label', color = '#23A35E', height = 200, fmt = compact } = {}) {
    if (!rows.length) return '<div class="empty">—</div>';
    const max = Math.max(...rows.map((r) => r[key])) || 1;
    const w = 100 / rows.length;
    return `<svg class="chart" viewBox="0 0 100 ${height / 2}" preserveAspectRatio="none" style="height:${height}px">
      ${rows.map((r, i) => { const h = (r[key] / max) * (height / 2 - 14); return `<rect x="${i * w + w * .18}" y="${height / 2 - 10 - h}" width="${w * .64}" height="${h}" rx="1.2" fill="${r.color || color}"><title>${esc(r[label])}: ${fmt(r[key])}</title></rect>`; }).join('')}
    </svg><div class="row between tiny muted" style="margin-top:-4px">${rows.map((r) => `<span style="width:${w}%;text-align:center">${esc(r[label])}</span>`).join('')}</div>`;
  }
  function lineChart(series, { height = 220, labels = [] } = {}) {
    const all = series.flatMap((s) => s.values);
    const max = Math.max(...all, 1), n = Math.max(...series.map((s) => s.values.length));
    const x = (i) => (i / Math.max(1, n - 1)) * 100, y = (v) => 95 - (v / max) * 85;
    return `<svg class="chart" viewBox="0 0 100 100" preserveAspectRatio="none" style="height:${height}px">
      ${[25, 50, 75].map((g) => `<line x1="0" x2="100" y1="${g}" y2="${g}" stroke="#E6ECE8" stroke-width=".4"/>`).join('')}
      ${series.map((s) => `<path d="${s.values.map((v, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(v)).join(' ')} L 100 100 L 0 100 Z" fill="${s.color}" opacity=".08"/>
        <path d="${s.values.map((v, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(v)).join(' ')}" fill="none" stroke="${s.color}" stroke-width="1.6" vector-effect="non-scaling-stroke" style="stroke-width:2.5px"/>`).join('')}
    </svg>
    <div class="row between tiny muted">${labels.filter((_, i) => i % Math.ceil(labels.length / 7) === 0).map((l) => `<span>${esc(l)}</span>`).join('')}</div>`;
  }
  function donut(parts, { size = 140 } = {}) {
    const total = parts.reduce((s, p) => s + p.value, 0) || 1;
    let acc = 0;
    const r = 15.9;
    return `<svg width="${size}" height="${size}" viewBox="0 0 42 42"><circle cx="21" cy="21" r="${r}" fill="none" stroke="#EEF2EF" stroke-width="6"/>
      ${parts.map((p) => { const pct = (p.value / total) * 100; const s = `<circle cx="21" cy="21" r="${r}" fill="none" stroke="${p.color}" stroke-width="6" stroke-dasharray="${pct} ${100 - pct}" stroke-dashoffset="${25 - acc}"/>`; acc += pct; return s; }).join('')}
    </svg>`;
  }

  // ------------------------------------------------------------------ boot helpers
  function applyPrefs() {
    document.documentElement.lang = state.lang;
    document.body.classList.toggle('low-data', !!state.lowData);
    document.body.classList.toggle('demo', !!state.demo);
    if (!state.lowData && !document.getElementById('cg-font')) {
      const l = document.createElement('link'); l.id = 'cg-font'; l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap';
      document.head.appendChild(l);
    }
  }
  function setLang(l) { state.lang = l; store.set('lang', l); applyPrefs(); }
  function setLowData(v) { state.lowData = !!v; store.set('lowData', !!v); applyPrefs(); }

  window.CG = { cfg, state, store, t, dict, money, compact, time, date, esc, icons, serviceArt, logo, avatar, api, session, setSession, enableDemo,
    realtime, toast, modal, $, $$, on, ROLES, STAFF_ROLES, JOB_TITLES, jobTitleName, roleName, roleAccess, complaintsBlock, bindComplaints, mountMap, mountPickerMap, canPickOnMap, fakeRoute, barChart, lineChart, donut, applyPrefs, setLang, setLowData };
  document.addEventListener('DOMContentLoaded', applyPrefs);
})();
