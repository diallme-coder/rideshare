import 'package:conakrygo_core/conakrygo_core.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';
import 'package:provider/provider.dart';

import '../state/booking.dart';
import '../widgets/cg_map.dart';
import 'places_screen.dart';
import 'wallet_screen.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});
  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  int? _balance;
  List<SavedPlace> _places = [];

  @override
  void initState() {
    super.initState();
    final api = context.read<Api>();
    api.get('/me/wallet').then((w) => mounted ? setState(() => _balance = (w['balance'] as num).toInt()) : null).catchError((_) => null);
    _loadPlaces();
  }

  Future<void> _loadPlaces() async {
    try {
      final places = await loadPlaces(context);
      if (mounted) setState(() => _places = places);
    } on ApiException {
      // places are optional on the home screen
    }
  }

  Future<void> _openPlaces(String path) async {
    await context.push(path);
    await _loadPlaces();
  }

  @override
  Widget build(BuildContext context) {
    final session = context.watch<Session>();
    final booking = context.read<BookingState>();
    final p = booking.pickup;
    return ListView(padding: EdgeInsets.zero, children: [
      SizedBox(
        height: 330,
        child: Stack(children: [
          Positioned.fill(child: CGMap(pickup: LatLng(p.lat, p.lng), bottomPadding: 60,
              nearbyDrivers: [for (final d in const [[.004, .003], [-.003, .005], [.006, -.004], [-.005, -.006]]) LatLng(p.lat + d[0], p.lng + d[1])])),
          Positioned(left: 14, right: 14, top: MediaQuery.of(context).padding.top + 10, child: Row(children: [
            Container(padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8), decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14)), child: const CGLogo(size: 26)),
            const Spacer(),
            const CircleAvatar(backgroundColor: Colors.white, child: Icon(Icons.notifications_none, color: CGColors.ink)),
          ])),
        ]),
      ),
      Transform.translate(
        offset: const Offset(0, -46),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 18),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Material(
              color: Colors.white,
              elevation: 2,
              shadowColor: Colors.black12,
              borderRadius: BorderRadius.circular(18),
              child: InkWell(
                borderRadius: BorderRadius.circular(18),
                onTap: () { booking.setReserveMode(false); context.push('/search'); },
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                  child: Row(children: [
                    Container(width: 10, height: 10, decoration: BoxDecoration(color: CGColors.ink, borderRadius: BorderRadius.circular(2))),
                    const SizedBox(width: 12),
                    Expanded(child: Text(context.tr('where_to'), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700))),
                    ActionChip(
                      avatar: const Icon(Icons.schedule, size: 16),
                      label: Text(context.tr('later')),
                      onPressed: () { booking.setReserveMode(true); context.push('/search'); },
                    ),
                  ]),
                ),
              ),
            ),
            const SizedBox(height: 10),
            SingleChildScrollView(scrollDirection: Axis.horizontal, child: Row(children: [
              // Home and work are always offered: a dashed "+ Maison" chip until the address is set
              for (final pl in _places)
                Padding(padding: const EdgeInsets.only(right: 8), child: ActionChip(
                  avatar: Icon(pl.isEmpty ? Icons.add : placeIcon(pl.kind), size: 16, color: pl.isEmpty ? CGColors.muted : null),
                  label: Text(pl.label, style: pl.isEmpty ? const TextStyle(color: CGColors.muted) : null),
                  backgroundColor: pl.isEmpty ? Colors.transparent : null,
                  side: pl.isEmpty ? const BorderSide(color: CGColors.line, width: 1.5) : null,
                  onPressed: () {
                    if (pl.isEmpty) {
                      _openPlaces('/places/pick/${pl.kind}');
                      return;
                    }
                    booking.setDropoff(pl.toLatLngAddress());
                    context.push('/ride');
                  },
                )),
              ActionChip(
                avatar: const Icon(Icons.edit_outlined, size: 16),
                label: Text(context.tr('my_places')),
                onPressed: () => _openPlaces('/places'),
              ),
            ])),
            const SizedBox(height: 18),
            Text('${session.lang == 'en' ? 'Hello' : 'Bonjour'}, ${session.user?.fullName.split(' ').first ?? ''} 👋', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 10),
            GridView.count(
              crossAxisCount: 3, shrinkWrap: true, physics: const NeverScrollableScrollPhysics(), mainAxisSpacing: 10, crossAxisSpacing: 10, childAspectRatio: 1.05,
              children: [
                for (final s in ['moto_taxi', 'ride_car', 'ride_comfort', 'package', 'food', 'shopping'])
                  ServiceTile(service: s, onTap: () {
                    switch (s) {
                      case 'food':
                        context.push('/food/restaurant');
                      case 'shopping':
                        context.push('/food/supermarket');
                      case 'package':
                        context.push('/package');
                      default:
                        booking.setService(s);
                        context.push('/search');
                    }
                  }),
              ],
            ),
            const SizedBox(height: 16),
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(color: CGColors.forest, borderRadius: BorderRadius.circular(20)),
              child: Row(children: [
                const Icon(Icons.card_giftcard, color: CGColors.flagYellow, size: 30),
                const SizedBox(width: 14),
                Expanded(child: Text(session.lang == 'en' ? '50% off your first ride\nCode BIENVENUE' : '-50% sur votre 1ère course\nCode BIENVENUE',
                    style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700))),
                FilledButton(
                  style: FilledButton.styleFrom(backgroundColor: CGColors.flagYellow, foregroundColor: CGColors.forest),
                  onPressed: () { booking.promo = 'BIENVENUE'; showSnack(context, 'BIENVENUE ✓'); },
                  child: Text(session.lang == 'en' ? 'Apply' : 'Appliquer'),
                ),
              ]),
            ),
            const SizedBox(height: 16),
            WalletCard(balance: _balance ?? 0, lang: session.lang, onTopUp: () => showTopUpSheet(context)),
          ]),
        ),
      ),
    ]);
  }
}
