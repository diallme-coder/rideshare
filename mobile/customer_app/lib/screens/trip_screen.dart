import 'package:conakrygo_core/conakrygo_core.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import '../state/booking.dart';
import '../widgets/cg_map.dart';

/// Live trip: searching radar → "It's a match!" → arriving (ETA, plate, Your driver · Chat · Safety, PIN) → in progress.
class TripScreen extends StatefulWidget {
  const TripScreen({super.key});
  @override
  State<TripScreen> createState() => _TripScreenState();
}

class _TripScreenState extends State<TripScreen> {
  LatLng? _driverPos;
  bool _showMatch = false;
  late final Realtime _rt = context.read<Realtime>();

  @override
  void initState() {
    super.initState();
    final b = context.read<BookingState>();
    _rt.connect();
    _rt.joinTrip(b.trip!.id);
    _rt.on('trip:updated', _onTripUpdated);
    _rt.on('driver:location', (d) {
      final m = Map<String, dynamic>.from(d as Map);
      if (!mounted) return;
      setState(() => _driverPos = LatLng((m['lat'] as num).toDouble(), (m['lng'] as num).toDouble()));
      if (m['etaMin'] != null) { b.etaMin = (m['etaMin'] as num).toInt(); b.update(); }
    });
  }

  void _onTripUpdated(dynamic data) {
    final u = Map<String, dynamic>.from(data as Map);
    final b = context.read<BookingState>();
    if (!mounted || u['id'] != b.trip?.id) return;
    b.trip!.status = u['status'] as String;
    if (u['driver'] != null) {
      b.driver = Map<String, dynamic>.from(u['driver'] as Map);
      b.etaMin = (u['etaMin'] as num? ?? 4).toInt();
      _driverPos = LatLng((b.driver!['lat'] as num).toDouble(), (b.driver!['lng'] as num).toDouble());
      setState(() => _showMatch = true);
      Future.delayed(const Duration(seconds: 6), () { if (mounted) setState(() => _showMatch = false); });
    }
    if (u['finalFare'] != null) b.trip!.raw['final_fare'] = u['finalFare'];
    b.update();
    switch (b.trip!.status) {
      case 'completed':
        context.pushReplacement('/complete');
      case 'no_driver_found':
        showSnack(context, context.read<Session>().lang == 'en' ? 'No driver available — please try again' : 'Aucun chauffeur disponible — réessayez');
        context.pushReplacement('/ride');
      case 'cancelled_by_admin':
      case 'cancelled_by_customer':
        b.setTrip(null);
        context.go('/home');
    }
  }

  @override
  void dispose() {
    _rt.off('trip:updated');
    _rt.off('driver:location');
    super.dispose();
  }

  Future<void> _cancel() async {
    final b = context.read<BookingState>();
    final ok = await showDialog<bool>(context: context, builder: (c) => AlertDialog(
      title: Text(c.tr('cancel')),
      actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Non')), FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Oui'))],
    ));
    if (ok != true || !mounted) return;
    final r = await context.read<Api>().post('/trips/${b.trip!.id}/cancel', {'reason': 'customer'});
    if (!mounted) return;
    if ((r['cancellationFee'] as num? ?? 0) > 0) showSnack(context, 'Frais : ${gnf(r['cancellationFee'] as num)}');
    b.setTrip(null);
    context.go('/home');
  }

  Future<void> _share() async {
    final r = await context.read<Api>().post('/trips/${context.read<BookingState>().trip!.id}/share');
    await Share.share(r['url'] as String);
  }

  Future<void> _sos() async {
    final b = context.read<BookingState>();
    final r = await context.read<Api>().post('/trips/${b.trip!.id}/sos', {
      if (_driverPos != null) 'lat': _driverPos!.latitude,
      if (_driverPos != null) 'lng': _driverPos!.longitude,
    });
    await launchUrl(Uri.parse('tel:${r['emergencyNumber']}'));
  }

  @override
  Widget build(BuildContext context) {
    final b = context.watch<BookingState>();
    final trip = b.trip!;
    final lang = context.watch<Session>().lang;
    return Scaffold(
      body: Stack(children: [
        Positioned.fill(child: CGMap(pickup: LatLng(trip.pickupLat, trip.pickupLng), dropoff: LatLng(trip.dropoffLat, trip.dropoffLng),
            driver: _driverPos, polyline: trip.routePolyline, bottomPadding: MediaQuery.of(context).size.height * .5)),
        Positioned(top: MediaQuery.of(context).padding.top + 10, left: 14,
            child: CircleAvatar(backgroundColor: Colors.white, child: IconButton(icon: const Icon(Icons.arrow_back, color: CGColors.ink), onPressed: () => context.go('/home')))),
        Align(
          alignment: Alignment.bottomCenter,
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            if (_showMatch && b.driver != null) Padding(padding: const EdgeInsets.fromLTRB(14, 0, 14, 10), child: MatchToast(driverName: b.driver!['name'] as String)),
            Container(
              width: double.infinity,
              decoration: const BoxDecoration(color: Colors.white, borderRadius: BorderRadius.vertical(top: Radius.circular(28)), boxShadow: [BoxShadow(blurRadius: 40, color: Colors.black12)]),
              padding: EdgeInsets.fromLTRB(18, 14, 18, MediaQuery.of(context).padding.bottom + 16),
              child: trip.isSearching ? _searching(trip, lang) : _driverSheet(b, trip, lang),
            ),
          ]),
        ),
      ]),
    );
  }

  Widget _searching(Trip trip, String lang) => Column(mainAxisSize: MainAxisSize.min, children: [
        const SizedBox(height: 8),
        SizedBox(width: 110, height: 110, child: Stack(alignment: Alignment.center, children: [
          const CircularProgressIndicator(strokeWidth: 3, color: CGColors.green500),
          Icon(serviceIcons[trip.service], size: 44, color: CGColors.green600),
        ])),
        const SizedBox(height: 12),
        Text(context.tr('finding_driver'), style: Theme.of(context).textTheme.titleMedium),
        const SizedBox(height: 12),
        ListTile(
          contentPadding: EdgeInsets.zero,
          title: Text(trip.pickupAddress, style: const TextStyle(fontWeight: FontWeight.w700)),
          subtitle: Text(trip.dropoffAddress),
          trailing: Text(gnf(trip.estimatedFare, locale: lang), style: const TextStyle(fontWeight: FontWeight.w800)),
        ),
        OutlinedButton(onPressed: _cancel, style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(50)), child: Text(context.tr('cancel'))),
      ]);

  Widget _driverSheet(BookingState b, Trip trip, String lang) {
    final d = b.driver ?? {};
    final name = (d['name'] ?? trip.driverName ?? '') as String;
    final title = switch (trip.status) {
      'arrived' => context.tr('arrived'),
      'in_progress' => context.tr('in_progress'),
      _ => '${context.tr('arriving_in')} ${b.etaMin} ${context.tr('min')}',
    };
    return Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(title, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
      const SizedBox(height: 4),
      Row(children: [
        Text((d['vehicle'] ?? '') as String, style: const TextStyle(color: CGColors.muted)),
        const SizedBox(width: 8),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
          decoration: BoxDecoration(color: const Color(0xFFF1F3F2), borderRadius: BorderRadius.circular(6), border: Border.all(color: const Color(0xFFDADFDC))),
          child: Text((d['plate'] ?? trip.plate ?? '') as String, style: const TextStyle(fontWeight: FontWeight.w800, letterSpacing: 1)),
        ),
      ]),
      const SizedBox(height: 16),
      Row(mainAxisAlignment: MainAxisAlignment.spaceAround, children: [
        RoundAction(icon: Icons.person, label: context.tr('your_driver'), onTap: () {}, child: InitialsAvatar(name, size: 54, ring: true)),
        RoundAction(icon: Icons.chat_bubble_outline, label: context.tr('chat'), badge: 2, onTap: () => launchUrl(Uri.parse('sms:${d['phone'] ?? ''}'))),
        RoundAction(icon: Icons.shield_outlined, label: context.tr('safety'), onTap: _safetySheet),
      ]),
      const SizedBox(height: 14),
      if (trip.status != 'in_progress' && trip.safetyPin != null) SafetyPinCard(pin: trip.safetyPin!),
      const SizedBox(height: 8),
      ListTile(contentPadding: EdgeInsets.zero, dense: true, leading: const Icon(Icons.radio_button_checked, color: CGColors.green500, size: 18), title: Text(trip.pickupAddress, style: const TextStyle(fontWeight: FontWeight.w700))),
      ListTile(contentPadding: EdgeInsets.zero, dense: true, leading: const Icon(Icons.square, size: 14), title: Text(trip.dropoffAddress, style: const TextStyle(fontWeight: FontWeight.w700)),
          trailing: Text(gnf(trip.estimatedFare, locale: lang), style: const TextStyle(fontWeight: FontWeight.w800))),
      Row(children: [
        Expanded(child: FilledButton.tonalIcon(onPressed: _share, icon: const Icon(Icons.ios_share), label: Text(context.tr('share_trip')),
            style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50), backgroundColor: CGColors.green50, foregroundColor: CGColors.green700))),
        const SizedBox(width: 10),
        trip.status == 'in_progress'
            ? FilledButton(onPressed: _sos, style: FilledButton.styleFrom(minimumSize: const Size(90, 50), backgroundColor: const Color(0xFFFDECEE), foregroundColor: CGColors.flagRed), child: const Text('SOS'))
            : OutlinedButton(onPressed: _cancel, child: Text(context.tr('cancel'))),
      ]),
    ]);
  }

  void _safetySheet() => showModalBottomSheet(context: context, builder: (c) => Padding(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(c.tr('safety'), style: Theme.of(c).textTheme.titleLarge),
          const ListTile(leading: Icon(Icons.verified_user, color: CGColors.green600), title: Text('Chauffeur vérifié'), subtitle: Text('Permis, pièce d\'identité et véhicule contrôlés')),
          ListTile(leading: const Icon(Icons.ios_share, color: CGColors.green600), title: Text(c.tr('share_trip')), onTap: _share),
          FilledButton(onPressed: _sos, style: FilledButton.styleFrom(backgroundColor: CGColors.flagRed, minimumSize: const Size.fromHeight(50)), child: Text(c.tr('sos'))),
        ]),
      ));
}
