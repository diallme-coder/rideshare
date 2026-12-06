import 'dart:io' show Platform;

import 'package:firebase_messaging/firebase_messaging.dart';

import 'api_client.dart';

/// Registers the device for FCM push (trip updates, offers, payments, reservation reminders).
class Push {
  static Future<void> register(Api api, {required String app}) async {
    final fm = FirebaseMessaging.instance;
    final perm = await fm.requestPermission(alert: true, badge: true, sound: true);
    if (perm.authorizationStatus == AuthorizationStatus.denied) return;
    final token = await fm.getToken();
    if (token != null) {
      await api.post('/me/devices', {'fcmToken': token, 'platform': Platform.isIOS ? 'ios' : 'android', 'app': app});
    }
    fm.onTokenRefresh.listen((t) => api.post('/me/devices', {'fcmToken': t, 'platform': Platform.isIOS ? 'ios' : 'android', 'app': app}));
  }
}
