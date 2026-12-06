import 'dart:async';

import 'package:conakrygo_core/conakrygo_core.dart';
import 'package:flutter/material.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../state/driver_state.dart';

class DriverHomeScreen extends StatefulWidget {
  const DriverHomeScreen({super.key});
  @override
  State<DriverHomeScreen> createState() => _DriverHomeScreenState();
}

class _DriverHomeScreenState extends State<DriverHomeScreen> {
  Map<String, dynamic>? _today;
  final _pin = TextEditingController();

  @override
  void initState() {
    super.initState();
    context.read<Api>().get('/driver/earnings', query: {'period': 'today'}).then((r) { if (mounted) setState(() => _today = r); }).catchError((_) {});
  }

  Future<void> _toggle(DriverState s) async {
    try {
      await s.setOnline(!s.online, lowData: context.read<Session>().lowData);
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = context.watch<DriverState>();
    final lang = context.watch<Session>().lang;
    final pos = s.position;
    final trip = s.trip;
    return Stack(children: [
      Positioned.fill(child: context.watch<Session>().lowData
          ? const ColoredBox(color: Color(0xFFEEF1EC))
          : GoogleMap(
              initialCameraPosition: CameraPosition(target: LatLng(pos?.latitude ?? AppConfig.defaultLat, pos?.longitude ?? AppConfig.defaultLng), zoom: 15),
              style: CGTheme.mapStyle, myLocationEnabled: true, zoomControlsEnabled: false, myLocationButtonEnabled: false,
              padding: const EdgeInsets.only(bottom: 260),
              markers: {
                if (trip != null) Marker(markerId: const MarkerId('p'), position: LatLng((trip['pickup_lat'] as num).toDouble(), (trip['pickup_lng'] as num).toDouble())),
                if (trip != null) Marker(markerId: const MarkerId('d'), position: LatLng((trip['dropoff_lat'] as num).toDouble(), (trip['dropoff_lng'] as num).toDouble()), icon: BitmapDescriptor.defaultMarkerWithHue(BitmapDescriptor.hueAzure)),
              },
            )),
      Positioned(top: MediaQuery.of(context).padding.top + 10, left: 0, right: 0, child: Center(child: FilledButton.icon(
        onPressed: trip == null ? () => _toggle(s) : null,
        style: FilledButton.styleFrom(backgroundColor: s.online ? CGColors.green500 : CGColors.forest, minimumSize: const Size(190, 50), elevation: 6),
        icon: Icon(s.online ? Icons.circle : Icons.power_settings_new, size: s.online ? 10 : 20),
        label: Text(context.tr(s.online ? 'online' : 'go_online')),
      ))),
      Align(alignment: Alignment.bottomCenter, child: Container(
        width: double.infinity,
        padding: const EdgeInsets.fromLTRB(18, 16, 18, 16),
        decoration: const BoxDecoration(color: Colors.white, borderRadius: BorderRadius.vertical(top: Radius.circular(28)), boxShadow: [BoxShadow(blurRadius: 40, color: Colors.black12)]),
        child: trip != null ? _tripPanel(s, trip, lang) : _idlePanel(s, lang),
      )),
      if (s.offer != null) _OfferOverlay(offer: s.offer!, onAccept: s.accept, onDecline: s.decline),
    ]);
  }

  Widget _idlePanel(DriverState s, String lang) => Column(mainAxisSize: MainAxisSize.min, children: [
        Row(children: [
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(context.tr('today'), style: Theme.of(context).textTheme.bodySmall),
            Text(gnf((_today?['net'] as num?) ?? 0, locale: lang), style: const TextStyle(fontSize: 30, fontWeight: FontWeight.w800)),
          ])),
          Chip(avatar: Icon(Icons.circle, size: 10, color: s.online ? CGColors.green500 : CGColors.muted), label: Text(context.tr(s.online ? 'online' : 'offline'))),
        ]),
        const SizedBox(height: 12),
        Row(children: [
          _stat('${_today?['trips'] ?? 0}', context.tr('trips')),
          _stat('★ ${_today?['rating'] ?? '—'}', context.tr('rating')),
          _stat('${_today?['acceptanceRate'] ?? '—'}%', lang == 'en' ? 'Acceptance' : 'Acceptation'),
        ]),
      ]);

  Widget _stat(String v, String l) => Expanded(child: Container(
        margin: const EdgeInsets.symmetric(horizontal: 4),
        padding: const EdgeInsets.symmetric(vertical: 12),
        decoration: BoxDecoration(border: Border.all(color: CGColors.line), borderRadius: BorderRadius.circular(16)),
        child: Column(children: [Text(v, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 18)), Text(l, style: Theme.of(context).textTheme.bodySmall)]),
      ));

  Widget _tripPanel(DriverState s, Map<String, dynamic> trip, String lang) {
    final status = trip['status'] as String;
    final ride = const ['ride_car', 'ride_comfort', 'moto_taxi', 'tricycle'].contains(trip['service']);
    final toDropoff = status == 'in_progress';
    final dest = toDropoff ? trip['dropoff_address'] : trip['pickup_address'];
    final (String step, String label) = switch (status) {
      'arrived' => ('start', context.tr('start_trip')),
      'in_progress' => ('complete', context.tr('complete_trip')),
      _ => ('arrived', context.tr('im_here')),
    };
    return Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [
        InitialsAvatar((trip['customer_name'] ?? 'Client') as String),
        const SizedBox(width: 12),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text((trip['customer_name'] ?? '') as String, style: const TextStyle(fontWeight: FontWeight.w700)),
          Text('${context.tr(trip['payment_method'] as String? ?? 'cash')} · ${gnf((trip['estimated_fare'] as num?) ?? 0, locale: lang)}', style: Theme.of(context).textTheme.bodySmall),
        ])),
        IconButton.filledTonal(onPressed: () => launchUrl(Uri.parse('tel:${trip['customer_phone']}')), icon: const Icon(Icons.call)),
      ]),
      const SizedBox(height: 10),
      ListTile(
        contentPadding: EdgeInsets.zero,
        leading: Icon(toDropoff ? Icons.square : Icons.radio_button_checked, color: toDropoff ? CGColors.ink : CGColors.green500),
        title: Text('$dest', style: const TextStyle(fontWeight: FontWeight.w700)),
        trailing: FilledButton.tonalIcon(
          icon: const Icon(Icons.navigation, size: 18), label: const Text('Maps'),
          onPressed: () {
            final lat = toDropoff ? trip['dropoff_lat'] : trip['pickup_lat'];
            final lng = toDropoff ? trip['dropoff_lng'] : trip['pickup_lng'];
            launchUrl(Uri.parse('https://www.google.com/maps/dir/?api=1&destination=$lat,$lng&travelmode=driving'), mode: LaunchMode.externalApplication);
          },
        ),
      ),
      if (status == 'arrived' && ride)
        TextField(controller: _pin, keyboardType: TextInputType.number, maxLength: 4, textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w800, letterSpacing: 12), decoration: InputDecoration(labelText: context.tr('enter_pin'), counterText: '')),
      if (status == 'in_progress' && trip['service'] == 'package')
        TextField(controller: _pin, keyboardType: TextInputType.number, maxLength: 4, textAlign: TextAlign.center,
            decoration: InputDecoration(labelText: lang == 'en' ? 'Recipient delivery code' : 'Code de livraison du destinataire', counterText: '')),
      const SizedBox(height: 8),
      ElevatedButton(onPressed: () async {
        try {
          final body = <String, dynamic>{
            if (step == 'start' && ride) 'pin': _pin.text,
            if (step == 'complete' && trip['service'] == 'package') 'deliveryOtp': _pin.text,
          };
          final r = await s.step(step, body);
          _pin.clear();
          final t = Map<String, dynamic>.from(r['trip'] as Map);
          if (t['status'] == 'completed' && mounted) {
            showDialog(context: context, builder: (c) => AlertDialog(
              title: Text(c.tr('completed')),
              content: Text('${gnf((t['final_fare'] as num?) ?? 0, locale: lang)}\n${t['payment_method'] == 'cash' ? (lang == 'en' ? 'Collect this amount in cash.' : 'Encaissez ce montant en espèces.') : (lang == 'en' ? 'Rider is paying by mobile money.' : 'Le client paie par Mobile Money.')}'),
              actions: [FilledButton(onPressed: () => Navigator.pop(c), child: const Text('OK'))],
            ));
          }
        } on ApiException catch (e) {
          if (mounted) showSnack(context, e.message);
        }
      }, child: Text(label)),
      if (status != 'in_progress')
        TextButton(onPressed: () => s.step('cancel', {'reason': status == 'arrived' ? 'customer_no_show' : 'driver_cancel'}),
            child: Text(status == 'arrived' ? (lang == 'en' ? 'Rider no-show' : 'Client absent') : context.tr('cancel'))),
    ]);
  }
}

/// Incoming offer with countdown ring (auto-decline on expiry)
class _OfferOverlay extends StatefulWidget {
  const _OfferOverlay({required this.offer, required this.onAccept, required this.onDecline});
  final Map<String, dynamic> offer;
  final Future<void> Function() onAccept;
  final Future<void> Function() onDecline;
  @override
  State<_OfferOverlay> createState() => _OfferOverlayState();
}

class _OfferOverlayState extends State<_OfferOverlay> {
  late final DateTime _expires = DateTime.parse(widget.offer['expiresAt'] as String);
  late final int _total = _expires.difference(DateTime.now()).inSeconds.clamp(1, 60);
  Timer? _t;

  @override
  void initState() {
    super.initState();
    _t = Timer.periodic(const Duration(seconds: 1), (_) {
      if (DateTime.now().isAfter(_expires)) { _t?.cancel(); widget.onDecline(); }
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _t?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final o = widget.offer;
    final lang = context.watch<Session>().lang;
    final left = _expires.difference(DateTime.now()).inSeconds.clamp(0, 60);
    return Container(
      color: Colors.black45,
      alignment: Alignment.bottomCenter,
      child: Container(
        padding: const EdgeInsets.all(20),
        decoration: const BoxDecoration(color: Colors.white, borderRadius: BorderRadius.vertical(top: Radius.circular(28))),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Chip(label: Text(context.tr('new_request')), backgroundColor: CGColors.green50),
            const Spacer(),
            SizedBox(width: 64, height: 64, child: Stack(alignment: Alignment.center, children: [
              CircularProgressIndicator(value: left / _total, strokeWidth: 6, color: CGColors.green500, backgroundColor: const Color(0xFFE3E9E5)),
              Text('$left', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
            ])),
          ]),
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Icon(serviceIcons[o['service']], size: 40, color: CGColors.green600),
            title: Text(context.tr(o['service'] as String), style: Theme.of(context).textTheme.titleLarge),
            subtitle: Text('${((o['distanceToPickupM'] as num) / 1000).toStringAsFixed(1)} km · ${(((o['tripDistanceM'] as num?) ?? 0) / 1000).toStringAsFixed(1)} km'),
            trailing: Text(gnf(o['driverEarning'] as num, locale: lang), style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
          ),
          Text((o['pickup'] as Map)['address'] as String, style: const TextStyle(fontWeight: FontWeight.w700)),
          Text('→ ${(o['dropoff'] as Map)['address']}', style: const TextStyle(color: CGColors.muted)),
          const SizedBox(height: 16),
          Row(children: [
            OutlinedButton(onPressed: widget.onDecline, child: Text(context.tr('decline'))),
            const SizedBox(width: 10),
            Expanded(child: ElevatedButton(onPressed: () async {
              try { await widget.onAccept(); } on ApiException catch (e) { if (context.mounted) showSnack(context, e.message); }
            }, child: Text(context.tr('accept')))),
          ]),
        ]),
      ),
    );
  }
}
