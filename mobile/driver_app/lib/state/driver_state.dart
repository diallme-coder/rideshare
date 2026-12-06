import 'dart:async';

import 'package:conakrygo_core/conakrygo_core.dart';
import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';
import 'package:wakelock_plus/wakelock_plus.dart';

/// Online status, live location streaming, incoming offers and the active job.
class DriverState extends ChangeNotifier {
  DriverState(this.api, this.rt);
  final Api api;
  final Realtime rt;

  bool online = false;
  Position? position;
  Map<String, dynamic>? offer;
  Map<String, dynamic>? trip;
  StreamSubscription<Position>? _gps;
  Timer? _restFallback;

  Future<void> setOnline(bool value, {required bool lowData}) async {
    if (value) {
      var perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied) perm = await Geolocator.requestPermission();
      if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) throw ApiException('GPS', 'Localisation requise / Location required');
      position = await Geolocator.getCurrentPosition();
    }
    await api.post('/driver/status', {'online': value, if (position != null) 'lat': position!.latitude, if (position != null) 'lng': position!.longitude});
    online = value;
    if (value) {
      _startTracking(lowData);
      WakelockPlus.enable();
    } else {
      await _gps?.cancel();
      _restFallback?.cancel();
      WakelockPlus.disable();
    }
    notifyListeners();
  }

  void _startTracking(bool lowData) {
    rt.connect();
    rt.on('trip:offer', (d) { offer = Map<String, dynamic>.from(d as Map); notifyListeners(); });
    rt.on('trip:offer_closed', (_) { offer = null; notifyListeners(); });
    rt.on('trip:cancelled', (_) { trip = null; notifyListeners(); });
    // Data saver: fewer, coarser fixes; the socket is throttled server-side anyway (1 / 2 s)
    _gps = Geolocator.getPositionStream(locationSettings: LocationSettings(
      accuracy: lowData ? LocationAccuracy.medium : LocationAccuracy.high,
      distanceFilter: lowData ? 50 : 10,
    )).listen((p) {
      position = p;
      rt.emit('driver:location', {'lat': p.latitude, 'lng': p.longitude, 'heading': p.heading.round()});
    });
    // REST heartbeat keeps the position fresh even if the socket is down on 2G
    _restFallback = Timer.periodic(Duration(seconds: lowData ? 30 : 60), (_) {
      if (position != null) api.post('/driver/location', {'lat': position!.latitude, 'lng': position!.longitude}).catchError((_) => <String, dynamic>{});
    });
  }

  Future<void> accept() async {
    final r = await api.post('/driver/offers/${offer!['tripId']}/accept');
    trip = Map<String, dynamic>.from(r['trip'] as Map);
    offer = null;
    notifyListeners();
  }

  Future<void> decline() async {
    final id = offer?['tripId'];
    offer = null;
    notifyListeners();
    if (id != null) await api.post('/driver/offers/$id/decline');
  }

  /// step: arriving | arrived | start | complete | cancel
  Future<Map<String, dynamic>> step(String step, [Map<String, dynamic> body = const {}]) async {
    final r = await api.post('/driver/trips/${trip!['id']}/$step', body);
    final t = Map<String, dynamic>.from(r['trip'] as Map);
    trip = {...trip!, ...t};
    if (['completed', 'cancelled_by_driver'].contains(trip!['status'])) trip = null;
    notifyListeners();
    return r;
  }

  @override
  void dispose() {
    _gps?.cancel();
    _restFallback?.cancel();
    super.dispose();
  }
}
