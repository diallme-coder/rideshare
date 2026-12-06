import 'package:conakrygo_core/conakrygo_core.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import 'screens/activity_screen.dart';
import 'screens/complete_screen.dart';
import 'screens/food_screens.dart';
import 'screens/home_screen.dart';
import 'screens/login_screen.dart';
import 'screens/map_picker_screen.dart';
import 'screens/package_screen.dart';
import 'screens/places_screen.dart';
import 'screens/profile_screen.dart';
import 'screens/report_issue.dart';
import 'screens/ride_options_screen.dart';
import 'screens/search_screen.dart';
import 'screens/trip_screen.dart';
import 'screens/wallet_screen.dart';

GoRouter buildRouter(Session session) => GoRouter(
      initialLocation: '/home',
      refreshListenable: session,
      redirect: (context, state) {
        final loggingIn = state.matchedLocation == '/login';
        if (!session.isSignedIn) return loggingIn ? null : '/login';
        if (loggingIn) return '/home';
        return null;
      },
      routes: [
        GoRoute(path: '/login', builder: (_, __) => const LoginScreen()),
        ShellRoute(
          builder: (context, state, child) => _TabShell(location: state.matchedLocation, child: child),
          routes: [
            GoRoute(path: '/home', builder: (_, __) => const HomeScreen()),
            GoRoute(path: '/activity', builder: (_, __) => const ActivityScreen()),
            GoRoute(path: '/wallet', builder: (_, __) => const WalletScreen()),
            GoRoute(path: '/profile', builder: (_, __) => const ProfileScreen()),
          ],
        ),
        GoRoute(path: '/search', builder: (_, __) => const SearchScreen()),
        GoRoute(path: '/places', builder: (_, __) => const PlacesScreen()),
        GoRoute(path: '/trip-info/:id', builder: (_, s) => TripDetailsScreen(tripId: s.pathParameters['id']!, onReport: reportIssue)),
        GoRoute(path: '/map-pick', builder: (_, s) => MapPickerScreen(args: s.extra as MapPickArgs? ?? const MapPickArgs(title: ''))),
        GoRoute(path: '/places/pick/:target', builder: (_, s) => PlacePickerScreen(target: s.pathParameters['target']!)),
        GoRoute(path: '/ride', builder: (_, __) => const RideOptionsScreen()),
        GoRoute(path: '/trip', builder: (_, __) => const TripScreen()),
        GoRoute(path: '/complete', builder: (_, __) => const CompleteScreen()),
        GoRoute(path: '/package', builder: (_, __) => const PackageScreen()),
        GoRoute(path: '/food/:category', builder: (_, s) => MerchantListScreen(category: s.pathParameters['category']!)),
        GoRoute(path: '/merchant/:id', builder: (_, s) => MerchantScreen(id: s.pathParameters['id']!)),
        GoRoute(path: '/cart', builder: (_, __) => const CartScreen()),
      ],
    );

class _TabShell extends StatelessWidget {
  const _TabShell({required this.location, required this.child});
  final String location;
  final Widget child;
  static const _tabs = ['/home', '/activity', '/wallet', '/profile'];

  @override
  Widget build(BuildContext context) {
    final idx = _tabs.indexWhere(location.startsWith).clamp(0, 3);
    return Scaffold(
      body: child,
      bottomNavigationBar: NavigationBar(
        selectedIndex: idx,
        onDestinationSelected: (i) => context.go(_tabs[i]),
        destinations: [
          NavigationDestination(icon: const Icon(Icons.home_outlined), selectedIcon: const Icon(Icons.home, color: CGColors.green600), label: context.tr('home')),
          NavigationDestination(icon: const Icon(Icons.schedule_outlined), selectedIcon: const Icon(Icons.schedule, color: CGColors.green600), label: context.tr('activity')),
          NavigationDestination(icon: const Icon(Icons.account_balance_wallet_outlined), selectedIcon: const Icon(Icons.account_balance_wallet, color: CGColors.green600), label: context.tr('wallet')),
          NavigationDestination(icon: const Icon(Icons.person_outline), selectedIcon: const Icon(Icons.person, color: CGColors.green600), label: context.tr('profile')),
        ],
      ),
    );
  }
}
