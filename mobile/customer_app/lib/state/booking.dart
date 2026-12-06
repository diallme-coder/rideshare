import 'package:conakrygo_core/conakrygo_core.dart';
import 'package:flutter/foundation.dart';

/// In-progress booking (pickup/destination, service, payment, optional reservation time) and the live trip.
class BookingState extends ChangeNotifier {
  static const defaultPickup = LatLngAddress(lat: 9.5420, lng: -13.6730, address: 'Université Gamal Abdel Nasser', landmark: 'Dixinn');

  LatLngAddress pickup = defaultPickup;
  LatLngAddress? dropoff;
  String service = 'moto_taxi';
  String payment = 'cash';
  String? msisdn;
  String? promo;

  /// null = ride now; otherwise a reservation (tomorrow .. +7 days, UTC = Conakry time)
  DateTime? scheduledFor;
  bool reserveMode = false;

  Trip? trip;
  Map<String, dynamic>? driver;
  int etaMin = 4;
  List<Quote> quotes = [];

  void setPickup(LatLngAddress p) { pickup = p; notifyListeners(); }
  void setDropoff(LatLngAddress p) { dropoff = p; notifyListeners(); }
  void setService(String s) { service = s; notifyListeners(); }
  void setPayment(String m, {String? number}) { payment = m; msisdn = number ?? msisdn; notifyListeners(); }
  void setReserveMode(bool v) { reserveMode = v; if (!v) scheduledFor = null; notifyListeners(); }
  void setScheduledFor(DateTime? t) { scheduledFor = t; notifyListeners(); }
  void setTrip(Trip? t) { trip = t; if (t == null) driver = null; notifyListeners(); }
  void update() => notifyListeners();

  Map<String, dynamic> toTripRequest() => {
        'service': service,
        'pickup': pickup.toJson(),
        'dropoff': dropoff!.toJson(),
        'paymentMethod': payment,
        if (msisdn != null && msisdn!.isNotEmpty) 'msisdn': msisdn,
        if (promo != null && promo!.isNotEmpty) 'promoCode': promo,
        if (reserveMode && scheduledFor != null) 'scheduledFor': scheduledFor!.toUtc().toIso8601String(),
      };
}
