import 'package:flutter/widgets.dart';

/// Lightweight FR/EN localisation (French default). Strings mirror web/shared/core.js.
class L10n {
  L10n(this.lang);
  final String lang;

  static L10n of(BuildContext context) => Localizations.of<L10n>(context, L10n) ?? L10n('fr');
  static const supported = [Locale('fr'), Locale('en')];
  static const delegate = _L10nDelegate();

  static const _fr = <String, String>{
    'where_to': 'Où allez-vous ?', 'later': 'Plus tard', 'home': 'Accueil', 'activity': 'Activité', 'wallet': 'Portefeuille', 'profile': 'Profil',
    'moto_taxi': 'Moto', 'ride_car': 'Taxi', 'ride_comfort': 'Confort', 'tricycle': 'Tricycle', 'package': 'Colis', 'food': 'Repas', 'shopping': 'Courses',
    'choose_ride': 'Choisissez votre course', 'now': 'Maintenant', 'reserve': 'Réserver', 'book': 'Commander', 'cancel': 'Annuler', 'confirm': 'Confirmer',
    'reservation_hint': 'De demain jusqu\'à 7 jours · chauffeur assigné 15 min avant · sans majoration',
    'my_places': 'Mes adresses', 'my_places_sub': 'Maison, bureau et lieux enregistrés', 'add_place': 'Ajouter une adresse', 'new_place': 'Nouvelle adresse',
    'places_intro': 'Enregistrez votre maison, votre bureau et vos lieux habituels pour commander en un geste. Renommez-les quand vous voulez.',
    'no_address': 'Aucune adresse — touchez pour ajouter', 'rename': 'Renommer', 'delete': 'Supprimer', 'clear': 'Effacer', 'save': 'Enregistrer',
    'change_address': 'Modifier l\'adresse', 'address': 'Adresse', 'search_address': 'Quartier, repère, rue…', 'address_saved': 'Adresse enregistrée',
    'name_saved': 'Nom enregistré', 'clear_address_q': 'Effacer cette adresse ?', 'delete_place_q': 'Supprimer ce lieu ?',
    'choose_on_map': 'Choisir sur la carte', 'choose_on_map_sub': 'Placez le pointeur sur le bon endroit', 'move_map_hint': 'Déplacez la carte sous le pointeur',
    'confirm_address': 'Confirmer cette adresse', 'my_location': 'Ma position', 'location_denied': 'Autorisez la localisation pour utiliser votre position',
    'report_issue': 'Signaler un problème', 'describe_issue': 'Décrivez ce qui s\'est passé…', 'send': 'Envoyer', 'issue_sent': 'Réclamation envoyée',
    'pickup_time': 'Heure de départ', 'reserved': 'Course réservée', 'reservations': 'Réservations à venir', 'no_reservations': 'Aucune réservation',
    'finding_driver': 'Recherche d\'un chauffeur…', 'arriving_in': 'Arrivée dans', 'min': 'min', 'your_driver': 'Votre chauffeur', 'chat': 'Chat', 'safety': 'Sécurité',
    'match_title': 'Chauffeur trouvé !', 'match_body': 'a accepté votre course', 'safety_pin': 'Code de sécurité', 'pin_hint': 'Donnez ce code au chauffeur au départ',
    'share_trip': 'Partager le trajet', 'arrived': 'Votre chauffeur est arrivé', 'in_progress': 'Course en cours', 'completed': 'Course terminée',
    'rate_driver': 'Comment s\'est passée la course ?', 'tip': 'Pourboire', 'pay': 'Payer', 'approve_phone': 'Validez le paiement sur votre téléphone',
    'payment': 'Paiement', 'cash': 'Espèces', 'orange_money': 'Orange Money', 'mtn_momo': 'MTN MoMo', 'wallet_pay': 'Portefeuille ConakryGo',
    'balance': 'Solde disponible', 'top_up': 'Recharger', 'phone_number': 'Numéro de téléphone', 'send_code': 'Recevoir le code', 'verify': 'Vérifier',
    'welcome': 'Bienvenue sur ConakryGo', 'welcome_sub': 'Courses, motos, colis et repas — partout à Conakry.', 'language': 'Langue',
    'low_data': 'Économie de données', 'low_data_sub': 'Carte simplifiée, pas d\'images, mises à jour moins fréquentes', 'logout': 'Déconnexion',
    'online': 'En ligne', 'offline': 'Hors ligne', 'go_online': 'Passer en ligne', 'new_request': 'Nouvelle demande', 'accept': 'Accepter', 'decline': 'Refuser',
    'im_here': 'Je suis arrivé', 'start_trip': 'Démarrer', 'complete_trip': 'Terminer la course', 'enter_pin': 'Code du client', 'earnings': 'Gains', 'today': 'Aujourd\'hui',
    'documents': 'Documents', 'trips': 'Courses', 'rating': 'Note', 'sms_booking': 'Réserver par SMS', 'call_center': 'Réserver par téléphone', 'sos': 'Urgence SOS',
    'send_package': 'Envoyer un colis', 'recipient_phone': 'Téléphone du destinataire', 'cart': 'Panier', 'checkout': 'Valider la commande', 'total': 'Total',
  };
  static const _en = <String, String>{
    'where_to': 'Where to?', 'later': 'Later', 'home': 'Home', 'activity': 'Activity', 'wallet': 'Wallet', 'profile': 'Profile',
    'moto_taxi': 'Moto', 'ride_car': 'Taxi', 'ride_comfort': 'Comfort', 'tricycle': 'Tricycle', 'package': 'Package', 'food': 'Food', 'shopping': 'Shopping',
    'choose_ride': 'Choose a ride', 'now': 'Now', 'reserve': 'Reserve', 'book': 'Book', 'cancel': 'Cancel', 'confirm': 'Confirm',
    'reservation_hint': 'From tomorrow up to 7 days ahead · driver assigned 15 min before · no surge',
    'my_places': 'My places', 'my_places_sub': 'Home, work and saved places', 'add_place': 'Add a place', 'new_place': 'New place',
    'places_intro': 'Save your home, work and usual places to book in one tap. Rename them any time.',
    'no_address': 'No address yet — tap to add', 'rename': 'Rename', 'delete': 'Delete', 'clear': 'Clear', 'save': 'Save',
    'change_address': 'Change address', 'address': 'Address', 'search_address': 'Neighbourhood, landmark, street…', 'address_saved': 'Address saved',
    'name_saved': 'Name saved', 'clear_address_q': 'Clear this address?', 'delete_place_q': 'Delete this place?',
    'choose_on_map': 'Choose on the map', 'choose_on_map_sub': 'Put the pointer on the exact spot', 'move_map_hint': 'Move the map under the pointer',
    'confirm_address': 'Confirm this address', 'my_location': 'My location', 'location_denied': 'Allow location access to use your position',
    'report_issue': 'Report a problem', 'describe_issue': 'Describe what happened…', 'send': 'Send', 'issue_sent': 'Complaint sent',
    'pickup_time': 'Pickup time', 'reserved': 'Ride reserved', 'reservations': 'Upcoming reservations', 'no_reservations': 'No reservations',
    'finding_driver': 'Finding your driver…', 'arriving_in': 'Arriving in', 'min': 'min', 'your_driver': 'Your driver', 'chat': 'Chat', 'safety': 'Safety',
    'match_title': 'It\'s a match!', 'match_body': 'has accepted your ride', 'safety_pin': 'Safety PIN', 'pin_hint': 'Give this code to your driver at pickup',
    'share_trip': 'Share trip', 'arrived': 'Your driver has arrived', 'in_progress': 'Trip in progress', 'completed': 'Trip completed',
    'rate_driver': 'How was your ride?', 'tip': 'Tip', 'pay': 'Pay', 'approve_phone': 'Approve the payment on your phone',
    'payment': 'Payment', 'cash': 'Cash', 'orange_money': 'Orange Money', 'mtn_momo': 'MTN MoMo', 'wallet_pay': 'ConakryGo Wallet',
    'balance': 'Available balance', 'top_up': 'Top up', 'phone_number': 'Phone number', 'send_code': 'Get code', 'verify': 'Verify',
    'welcome': 'Welcome to ConakryGo', 'welcome_sub': 'Rides, motos, packages and food — all over Conakry.', 'language': 'Language',
    'low_data': 'Data saver', 'low_data_sub': 'Simplified map, no images, fewer updates', 'logout': 'Log out',
    'online': 'Online', 'offline': 'Offline', 'go_online': 'Go online', 'new_request': 'New request', 'accept': 'Accept', 'decline': 'Decline',
    'im_here': 'I\'ve arrived', 'start_trip': 'Start trip', 'complete_trip': 'Complete trip', 'enter_pin': 'Rider PIN', 'earnings': 'Earnings', 'today': 'Today',
    'documents': 'Documents', 'trips': 'Trips', 'rating': 'Rating', 'sms_booking': 'Book by SMS', 'call_center': 'Book by phone', 'sos': 'SOS emergency',
    'send_package': 'Send a package', 'recipient_phone': 'Recipient phone', 'cart': 'Cart', 'checkout': 'Place order', 'total': 'Total',
  };

  String t(String key) => (lang == 'en' ? _en[key] : _fr[key]) ?? _fr[key] ?? key;
}

class _L10nDelegate extends LocalizationsDelegate<L10n> {
  const _L10nDelegate();
  @override
  bool isSupported(Locale locale) => ['fr', 'en'].contains(locale.languageCode);
  @override
  Future<L10n> load(Locale locale) async => L10n(locale.languageCode);
  @override
  bool shouldReload(_L10nDelegate old) => false;
}

extension L10nX on BuildContext {
  String tr(String key) => L10n.of(this).t(key);
}
