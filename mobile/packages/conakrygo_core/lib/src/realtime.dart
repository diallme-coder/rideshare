import 'package:socket_io_client/socket_io_client.dart' as io;

import 'config.dart';
import 'session.dart';

/// Socket.IO connection (trip updates, driver location, offers, payments).
/// In data-saver mode we use long-polling only, which survives flaky 2G better.
class Realtime {
  Realtime(this.session);
  final Session session;
  io.Socket? _socket;

  void connect() {
    if (_socket != null || session.accessToken == null) return;
    _socket = io.io(
      AppConfig.apiBase,
      io.OptionBuilder()
          .setTransports(session.lowData ? ['polling'] : ['websocket', 'polling'])
          .setAuth({'token': session.accessToken})
          .enableReconnection()
          .setReconnectionDelay(2000)
          .disableAutoConnect()
          .build(),
    );
    _socket!.connect();
  }

  void on(String event, void Function(dynamic data) handler) => _socket?.on(event, handler);
  void off(String event) => _socket?.off(event);
  void emit(String event, Map<String, dynamic> data) => _socket?.emit(event, data);
  void joinTrip(String tripId) => emit('trip:join', {'tripId': tripId});

  void dispose() {
    _socket?.dispose();
    _socket = null;
  }
}
