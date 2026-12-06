import 'package:dio/dio.dart';

import 'config.dart';
import 'session.dart';

class ApiException implements Exception {
  ApiException(this.code, this.message, [this.status]);
  final String code;
  final String message;
  final int? status;
  @override
  String toString() => message;
}

/// REST client: auth header, automatic refresh-token rotation, Accept-Language,
/// X-Low-Data (server strips heavy fields), gzip, generous timeouts for 2G/3G.
class Api {
  Api(this.session) {
    _dio = Dio(BaseOptions(
      baseUrl: '${AppConfig.apiBase}${AppConfig.apiPath}',
      connectTimeout: const Duration(seconds: 15),
      receiveTimeout: const Duration(seconds: 25),
      headers: {'Accept': 'application/json', 'Accept-Encoding': 'gzip'},
    ));
    _dio.interceptors.add(InterceptorsWrapper(
      onRequest: (o, h) {
        if (session.accessToken != null) o.headers['Authorization'] = 'Bearer ${session.accessToken}';
        o.headers['Accept-Language'] = session.lang;
        if (session.lowData) o.headers['X-Low-Data'] = '1';
        h.next(o);
      },
      onError: (e, h) async {
        final isAuth = e.requestOptions.path.startsWith('/auth/');
        if (e.response?.statusCode == 401 && !isAuth && session.refreshToken != null && e.requestOptions.extra['retried'] != true) {
          try {
            final r = await Dio(BaseOptions(baseUrl: _dio.options.baseUrl)).post('/auth/refresh', data: {'refreshToken': session.refreshToken});
            await session.updateTokens(r.data['accessToken'] as String, r.data['refreshToken'] as String);
            final opts = e.requestOptions..extra['retried'] = true;
            opts.headers['Authorization'] = 'Bearer ${session.accessToken}';
            return h.resolve(await _dio.fetch(opts));
          } catch (_) {
            await session.signOut();
          }
        }
        h.next(e);
      },
    ));
  }

  final Session session;
  late final Dio _dio;

  Future<Map<String, dynamic>> get(String path, {Map<String, dynamic>? query}) => _call(() => _dio.get(path, queryParameters: query));
  Future<Map<String, dynamic>> post(String path, [Object? body]) => _call(() => _dio.post(path, data: body ?? {}));
  Future<Map<String, dynamic>> patch(String path, [Object? body]) => _call(() => _dio.patch(path, data: body ?? {}));
  Future<Map<String, dynamic>> put(String path, [Object? body]) => _call(() => _dio.put(path, data: body ?? {}));
  Future<Map<String, dynamic>> delete(String path) => _call(() => _dio.delete(path));

  Future<Map<String, dynamic>> _call(Future<Response<dynamic>> Function() fn) async {
    try {
      final r = await fn();
      return Map<String, dynamic>.from(r.data as Map);
    } on DioException catch (e) {
      final data = e.response?.data;
      if (data is Map && data['error'] is Map) {
        throw ApiException(data['error']['code'] as String? ?? 'ERROR', data['error']['message'] as String? ?? 'Erreur', e.response?.statusCode);
      }
      if (e.type == DioExceptionType.connectionTimeout || e.type == DioExceptionType.connectionError) {
        throw ApiException('OFFLINE', session.lang == 'en' ? 'No connection. Book by SMS at ${AppConfig.smsShortcode}.' : 'Pas de connexion. Réservez par SMS au ${AppConfig.smsShortcode}.');
      }
      throw ApiException('NETWORK', e.message ?? 'Network error', e.response?.statusCode);
    }
  }
}
