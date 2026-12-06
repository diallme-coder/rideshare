import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'models.dart';

/// Holds tokens (secure storage) and user preferences (language, data saver).
class Session extends ChangeNotifier {
  Session(this.appName);
  final String appName; // 'customer' | 'driver'

  static const _secure = FlutterSecureStorage(aOptions: AndroidOptions(encryptedSharedPreferences: true));
  late SharedPreferences _prefs;

  String? accessToken;
  String? refreshToken;
  AppUser? user;
  String lang = 'fr';
  bool lowData = false;

  bool get isSignedIn => accessToken != null && user != null;

  Future<void> load() async {
    _prefs = await SharedPreferences.getInstance();
    lang = _prefs.getString('lang') ?? (PlatformDispatcher.instance.locale.languageCode == 'en' ? 'en' : 'fr');
    lowData = _prefs.getBool('lowData') ?? false;
    accessToken = await _secure.read(key: '$appName.access');
    refreshToken = await _secure.read(key: '$appName.refresh');
    final u = _prefs.getString('$appName.user');
    if (u != null) user = AppUser.fromJson(jsonDecode(u) as Map<String, dynamic>);
    notifyListeners();
  }

  Future<void> signIn(Map<String, dynamic> authResponse) async {
    accessToken = authResponse['accessToken'] as String;
    refreshToken = authResponse['refreshToken'] as String;
    user = AppUser.fromJson(authResponse['user'] as Map<String, dynamic>);
    await _secure.write(key: '$appName.access', value: accessToken);
    await _secure.write(key: '$appName.refresh', value: refreshToken);
    await _prefs.setString('$appName.user', jsonEncode(user!.toJson()));
    notifyListeners();
  }

  Future<void> updateTokens(String access, String refresh) async {
    accessToken = access;
    refreshToken = refresh;
    await _secure.write(key: '$appName.access', value: access);
    await _secure.write(key: '$appName.refresh', value: refresh);
  }

  Future<void> signOut() async {
    accessToken = null;
    refreshToken = null;
    user = null;
    await _secure.delete(key: '$appName.access');
    await _secure.delete(key: '$appName.refresh');
    await _prefs.remove('$appName.user');
    notifyListeners();
  }

  Future<void> setLang(String l) async {
    lang = l;
    await _prefs.setString('lang', l);
    notifyListeners();
  }

  Future<void> setLowData(bool v) async {
    lowData = v;
    await _prefs.setBool('lowData', v);
    notifyListeners();
  }
}
