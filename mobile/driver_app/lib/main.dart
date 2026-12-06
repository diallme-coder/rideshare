import 'package:conakrygo_core/conakrygo_core.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import 'screens/documents_screen.dart';
import 'screens/earnings_screen.dart';
import 'screens/home_screen.dart';
import 'screens/login_screen.dart';
import 'screens/profile_screen.dart';
import 'state/driver_state.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  try {
    await Firebase.initializeApp();
  } catch (_) {/* push + document upload need Firebase config; see mobile/README.md */}
  final session = Session('driver');
  await session.load();
  final api = Api(session);
  final rt = Realtime(session);
  runApp(MultiProvider(
    providers: [
      ChangeNotifierProvider.value(value: session),
      Provider.value(value: api),
      Provider.value(value: rt),
      ChangeNotifierProvider(create: (_) => DriverState(api, rt)),
    ],
    child: const DriverApp(),
  ));
}

class DriverApp extends StatefulWidget {
  const DriverApp({super.key});
  @override
  State<DriverApp> createState() => _DriverAppState();
}

class _DriverAppState extends State<DriverApp> {
  late final GoRouter _router;

  @override
  void initState() {
    super.initState();
    final session = context.read<Session>();
    _router = GoRouter(
      initialLocation: '/home',
      refreshListenable: session,
      redirect: (_, s) => !session.isSignedIn ? (s.matchedLocation == '/login' ? null : '/login') : (s.matchedLocation == '/login' ? '/home' : null),
      routes: [
        GoRoute(path: '/login', builder: (_, __) => const LoginScreen()),
        GoRoute(path: '/trip/:id', builder: (_, s) => TripDetailsScreen(tripId: s.pathParameters['id']!)),
        ShellRoute(
          builder: (context, state, child) => _Tabs(location: state.matchedLocation, child: child),
          routes: [
            GoRoute(path: '/home', builder: (_, __) => const DriverHomeScreen()),
            GoRoute(path: '/earnings', builder: (_, __) => const EarningsScreen()),
            GoRoute(path: '/documents', builder: (_, __) => const DocumentsScreen()),
            GoRoute(path: '/profile', builder: (_, __) => const DriverProfileScreen()),
          ],
        ),
      ],
    );
    if (session.isSignedIn) {
      context.read<Realtime>().connect();
      Push.register(context.read<Api>(), app: 'driver').catchError((_) {});
    }
  }

  @override
  Widget build(BuildContext context) => MaterialApp.router(
        title: 'ConakryGo Chauffeur',
        debugShowCheckedModeBanner: false,
        theme: CGTheme.light(),
        locale: Locale(context.watch<Session>().lang),
        supportedLocales: L10n.supported,
        localizationsDelegates: const [L10n.delegate, GlobalMaterialLocalizations.delegate, GlobalWidgetsLocalizations.delegate, GlobalCupertinoLocalizations.delegate],
        routerConfig: _router,
      );
}

class _Tabs extends StatelessWidget {
  const _Tabs({required this.location, required this.child});
  final String location;
  final Widget child;
  static const _paths = ['/home', '/earnings', '/documents', '/profile'];
  @override
  Widget build(BuildContext context) => Scaffold(
        body: child,
        bottomNavigationBar: NavigationBar(
          selectedIndex: _paths.indexWhere(location.startsWith).clamp(0, 3),
          onDestinationSelected: (i) => context.go(_paths[i]),
          destinations: [
            NavigationDestination(icon: const Icon(Icons.home_outlined), label: context.tr('home')),
            NavigationDestination(icon: const Icon(Icons.bar_chart), label: context.tr('earnings')),
            NavigationDestination(icon: const Icon(Icons.description_outlined), label: context.tr('documents')),
            NavigationDestination(icon: const Icon(Icons.person_outline), label: context.tr('profile')),
          ],
        ),
      );
}
