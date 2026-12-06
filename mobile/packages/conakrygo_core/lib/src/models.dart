/// Plain models mapped from the REST API (snake_case JSON).
class LatLngAddress {
  const LatLngAddress({required this.lat, required this.lng, required this.address, this.landmark});
  final double lat;
  final double lng;
  final String address;
  final String? landmark;

  Map<String, dynamic> toJson() => {'lat': lat, 'lng': lng, 'address': address, if (landmark != null) 'landmark': landmark};
  factory LatLngAddress.fromLandmark(Map<String, dynamic> j) =>
      LatLngAddress(lat: (j['lat'] as num).toDouble(), lng: (j['lng'] as num).toDouble(), address: j['name'] as String);
}

/// A customer's saved address. `home` and `work` are single slots that always exist in the UI
/// (empty until set); `other` places are unlimited. The label is free text and can be renamed.
class SavedPlace {
  const SavedPlace({this.id, required this.kind, required this.label, this.address, this.landmark, this.lat, this.lng});
  final String? id;
  final String kind;
  final String label;
  final String? address;
  final String? landmark;
  final double? lat;
  final double? lng;

  bool get isEmpty => id == null;

  factory SavedPlace.fromJson(Map<String, dynamic> j) => SavedPlace(
        id: j['id'] as String,
        kind: (j['kind'] as String?) ?? 'other',
        label: j['label'] as String,
        address: j['address'] as String?,
        landmark: j['landmark'] as String?,
        lat: (j['lat'] as num?)?.toDouble(),
        lng: (j['lng'] as num?)?.toDouble(),
      );

  LatLngAddress toLatLngAddress() => LatLngAddress(lat: lat!, lng: lng!, address: address!, landmark: landmark);

  static String slotName(String kind, String lang) =>
      kind == 'home' ? (lang == 'en' ? 'Home' : 'Maison') : (lang == 'en' ? 'Work' : 'Bureau');

  /// Home and work first (placeholders when not set), then the other places.
  static List<SavedPlace> withSlots(Iterable<SavedPlace> places, String lang) {
    SavedPlace slot(String kind) => places.firstWhere((p) => p.kind == kind, orElse: () => SavedPlace(kind: kind, label: slotName(kind, lang)));
    return [slot('home'), slot('work'), ...places.where((p) => p.kind == 'other')];
  }
}

class AppUser {
  AppUser({required this.id, required this.phone, required this.fullName, required this.role, this.language = 'fr', this.lowDataMode = false, this.rating});
  final String id;
  final String phone;
  final String fullName;
  final String role;
  final String language;
  final bool lowDataMode;
  final num? rating;

  factory AppUser.fromJson(Map<String, dynamic> j) => AppUser(
        id: j['id'] as String, phone: (j['phone'] ?? '') as String, fullName: (j['fullName'] ?? '') as String, role: (j['role'] ?? 'customer') as String,
        language: (j['language'] ?? 'fr') as String, lowDataMode: (j['lowDataMode'] ?? false) as bool, rating: j['rating'] as num?);
  Map<String, dynamic> toJson() => {'id': id, 'phone': phone, 'fullName': fullName, 'role': role, 'language': language, 'lowDataMode': lowDataMode, 'rating': rating};
}

class Quote {
  Quote({required this.service, required this.total, required this.subtotal, required this.discount, required this.distanceM, required this.durationS, this.surge = 1, this.polyline});
  final String service;
  final int total;
  final int subtotal;
  final int discount;
  final int distanceM;
  final int durationS;
  final num surge;
  final String? polyline;

  factory Quote.fromJson(Map<String, dynamic> j) => Quote(
        service: j['service'] as String, total: (j['total'] as num).toInt(), subtotal: (j['subtotal'] as num? ?? j['total'] as num).toInt(),
        discount: (j['discount'] as num? ?? 0).toInt(), distanceM: (j['distanceM'] as num).toInt(), durationS: (j['durationS'] as num).toInt(),
        surge: j['surge'] as num? ?? 1, polyline: j['polyline'] as String?);
}

class Trip {
  Trip(this.raw);
  final Map<String, dynamic> raw;

  String get id => raw['id'] as String;
  String get code => raw['code'] as String? ?? '';
  String get service => raw['service'] as String? ?? 'ride_car';
  String get status => raw['status'] as String? ?? 'requested';
  set status(String s) => raw['status'] = s;
  String get pickupAddress => raw['pickup_address'] as String? ?? '';
  String get dropoffAddress => raw['dropoff_address'] as String? ?? '';
  double get pickupLat => (raw['pickup_lat'] as num).toDouble();
  double get pickupLng => (raw['pickup_lng'] as num).toDouble();
  double get dropoffLat => (raw['dropoff_lat'] as num).toDouble();
  double get dropoffLng => (raw['dropoff_lng'] as num).toDouble();
  int get estimatedFare => (raw['estimated_fare'] as num? ?? 0).toInt();
  int get finalFare => (raw['final_fare'] as num? ?? estimatedFare).toInt();
  String get paymentMethod => raw['payment_method'] as String? ?? 'cash';
  String? get safetyPin => raw['safety_pin'] as String?;
  String? get driverName => raw['driver_name'] as String?;
  String? get plate => raw['plate_number'] as String?;
  String? get routePolyline => raw['route_polyline'] as String?;
  DateTime? get scheduledFor => raw['scheduled_for'] == null ? null : DateTime.parse(raw['scheduled_for'] as String);
  bool get isSearching => status == 'requested' || status == 'searching';
  bool get isActive => const ['requested', 'searching', 'accepted', 'driver_arriving', 'arrived', 'in_progress'].contains(status);
}

/// Reservation window returned by GET /trips/reservations/window
class ReservationWindow {
  ReservationWindow(this.min, this.max, this.dispatchLeadMin);
  final DateTime min;
  final DateTime max;
  final int dispatchLeadMin;
  factory ReservationWindow.fromJson(Map<String, dynamic> j) =>
      ReservationWindow(DateTime.parse(j['min'] as String).toUtc(), DateTime.parse(j['max'] as String).toUtc(), (j['dispatchLeadMin'] as num? ?? 15).toInt());

  /// Calendar days a customer can choose (Conakry = UTC+0, no DST).
  List<DateTime> get days {
    final out = <DateTime>[];
    for (var d = DateTime.utc(min.year, min.month, min.day); !d.isAfter(max); d = d.add(const Duration(days: 1))) {
      out.add(d);
    }
    return out;
  }

  bool contains(DateTime t) => !t.isBefore(min) && !t.isAfter(max);
}

class Merchant {
  Merchant(this.raw);
  final Map<String, dynamic> raw;
  String get id => raw['id'] as String;
  String get name => raw['name'] as String;
  String get category => raw['category'] as String;
  String get description => raw['description'] as String? ?? '';
  bool get isOpen => raw['is_open'] as bool? ?? false;
  num get rating => raw['rating_avg'] as num? ?? 5;
  int get prepTimeMin => (raw['prep_time_min'] as num? ?? 20).toInt();
  int get ratingCount => (raw['rating_count'] as num? ?? 0).toInt();
  String get landmark => raw['landmark'] as String? ?? raw['address'] as String? ?? '';
  int get minOrder => (raw['min_order'] as num? ?? 0).toInt();
  int? get fromPrice => (raw['from_price'] as num?)?.toInt();
  bool get hasPromo => raw['has_promo'] as bool? ?? false;
  /// Up to 3 dish photos, used as the store's cover.
  List<String> get photos => [for (final x in (raw['photos'] as List? ?? const [])) if (x is String) x];
}

class Product {
  Product(this.raw);
  final Map<String, dynamic> raw;
  String get id => raw['id'] as String;
  String name(String lang) => (lang == 'en' ? raw['name_en'] : raw['name_fr']) as String;
  int get price => (raw['price'] as num).toInt();
  String? description(String lang) => (lang == 'en' ? raw['description_en'] : raw['description_fr']) as String?;
  String? get imageUrl => raw['image_url'] as String?;
  String? get categoryId => raw['category_id'] as String?;
  int get sold => (raw['sold'] as num? ?? 0).toInt();
  /// Discount in percent when a "was" price is set, else 0.
  int get offPercent => compareAtPrice == null ? 0 : ((1 - price / compareAtPrice!) * 100).round();
  /// "Was" price shown struck through when higher than [price].
  int? get compareAtPrice {
    final v = (raw['compare_at_price'] as num?)?.toInt();
    return v != null && v > price ? v : null;
  }
}
