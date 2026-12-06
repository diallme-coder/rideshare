/// Build-time configuration, passed with --dart-define (never commit secrets):
///   flutter run --dart-define=API_BASE=https://api.conakrygo.gn
class AppConfig {
  static const apiBase = String.fromEnvironment('API_BASE', defaultValue: 'http://10.0.2.2:8080');
  static const apiPath = '/api/v1';
  static const smsShortcode = String.fromEnvironment('SMS_SHORTCODE', defaultValue: '1414');
  static const callCenter = String.fromEnvironment('CALL_CENTER', defaultValue: '+224620000000');

  /// Conakry city centre (Kaloum / Dixinn) — default camera.
  static const defaultLat = 9.5370;
  static const defaultLng = -13.6773;
}
