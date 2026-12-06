import 'package:conakrygo_core/conakrygo_core.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:provider/provider.dart';

import 'router.dart';
import 'state/booking.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  try {
    await Firebase.initializeApp(); // google-services.json / GoogleService-Info.plist added per environment
  } catch (_) {
    // Push notifications disabled until Firebase is configured; the app still works (SMS fallback).
  }
  final session = Session('customer');
  await session.load();
  final api = Api(session);
  runApp(MultiProvider(
    providers: [
      ChangeNotifierProvider.value(value: session),
      Provider.value(value: api),
      Provider(create: (_) => Realtime(session), dispose: (_, r) => r.dispose()),
      ChangeNotifierProvider(create: (_) => BookingState()),
    ],
    child: const ConakryGoApp(),
  ));
}

class ConakryGoApp extends StatefulWidget {
  const ConakryGoApp({super.key});
  @override
  State<ConakryGoApp> createState() => _ConakryGoAppState();
}

class _ConakryGoAppState extends State<ConakryGoApp> {
  late final router = buildRouter(context.read<Session>());

  @override
  void initState() {
    super.initState();
    final session = context.read<Session>();
    if (session.isSignedIn) {
      context.read<Realtime>().connect();
      Push.register(context.read<Api>(), app: 'customer').catchError((_) {});
    }
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.watch<Session>().lang;
    return MaterialApp.router(
      title: 'ConakryGo',
      debugShowCheckedModeBanner: false,
      theme: CGTheme.light(),
      locale: Locale(lang),
      supportedLocales: L10n.supported,
      localizationsDelegates: const [L10n.delegate, GlobalMaterialLocalizations.delegate, GlobalWidgetsLocalizations.delegate, GlobalCupertinoLocalizations.delegate],
      routerConfig: router,
    );
  }
}
