import 'package:conakrygo_core/conakrygo_core.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../state/booking.dart';

/// Package delivery: the recipient receives a 4-digit code by SMS and gives it to the rider at hand-over.
class PackageScreen extends StatefulWidget {
  const PackageScreen({super.key});
  @override
  State<PackageScreen> createState() => _PackageScreenState();
}

class _PackageScreenState extends State<PackageScreen> {
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _desc = TextEditingController();
  String _size = 'small';
  bool _fragile = false;
  LatLngAddress? _to;
  List<Map<String, dynamic>> _landmarks = [];

  @override
  void initState() {
    super.initState();
    context.read<Api>().get('/landmarks').then((r) { if (mounted) setState(() => _landmarks = List<Map<String, dynamic>>.from(r['landmarks'] as List)); });
  }

  Future<void> _send() async {
    final b = context.read<BookingState>();
    final s = context.read<Session>();
    final phone = normalizeGuineaPhone(_phone.text);
    if (_to == null || phone == null) {
      showSnack(context, s.lang == 'en' ? 'Destination and recipient phone required' : 'Destination et téléphone du destinataire requis');
      return;
    }
    try {
      final r = await context.read<Api>().post('/trips', {
        'service': 'package', 'pickup': b.pickup.toJson(), 'dropoff': _to!.toJson(), 'paymentMethod': b.payment,
        'package': {'senderName': s.user?.fullName ?? 'Client', 'senderPhone': s.user?.phone ?? '', 'recipientName': _name.text.isEmpty ? 'Destinataire' : _name.text,
          'recipientPhone': phone, 'size': _size, 'description': _desc.text, 'isFragile': _fragile},
      });
      b.setTrip(Trip(Map<String, dynamic>.from(r['trip'] as Map)));
      if (mounted) context.pushReplacement('/trip');
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final b = context.watch<BookingState>();
    final en = context.watch<Session>().lang == 'en';
    return Scaffold(
      appBar: AppBar(title: Text(context.tr('send_package'))),
      body: ListView(padding: const EdgeInsets.all(18), children: [
        Card(child: ListTile(leading: const Icon(Icons.inventory_2, color: CGColors.amber, size: 36),
            title: Text(en ? 'Delivered by moto in under an hour' : 'Livré à moto en moins d\'une heure', style: const TextStyle(fontWeight: FontWeight.w700)),
            subtitle: Text(en ? 'The recipient gets a 4-digit code by SMS' : 'Le destinataire reçoit un code à 4 chiffres par SMS'))),
        const SizedBox(height: 14),
        TextField(enabled: false, decoration: InputDecoration(labelText: context.tr('pickup'), hintText: b.pickup.address), controller: TextEditingController(text: b.pickup.address)),
        const SizedBox(height: 10),
        DropdownButtonFormField<Map<String, dynamic>>(
          decoration: const InputDecoration(labelText: 'Destination'),
          items: [for (final l in _landmarks) DropdownMenuItem(value: l, child: Text(l['name'] as String))],
          onChanged: (l) => setState(() => _to = l == null ? null : LatLngAddress.fromLandmark(l)),
        ),
        const SizedBox(height: 10),
        TextField(controller: _name, decoration: InputDecoration(labelText: en ? 'Recipient name' : 'Nom du destinataire')),
        const SizedBox(height: 10),
        TextField(controller: _phone, keyboardType: TextInputType.phone, decoration: InputDecoration(labelText: context.tr('recipient_phone'), prefixText: '+224 ')),
        const SizedBox(height: 14),
        SegmentedButton<String>(
          segments: [ButtonSegment(value: 'small', label: Text(en ? 'Small' : 'Petit')), ButtonSegment(value: 'medium', label: Text(en ? 'Medium' : 'Moyen')), ButtonSegment(value: 'large', label: Text(en ? 'Large' : 'Grand'))],
          selected: {_size}, onSelectionChanged: (s) => setState(() => _size = s.first),
        ),
        const SizedBox(height: 10),
        TextField(controller: _desc, decoration: InputDecoration(labelText: en ? 'Description' : 'Description')),
        SwitchListTile(contentPadding: EdgeInsets.zero, title: Text(en ? 'Fragile' : 'Fragile'), value: _fragile, onChanged: (v) => setState(() => _fragile = v)),
        const SizedBox(height: 10),
        ElevatedButton(onPressed: _send, child: Text(context.tr('send_package'))),
      ]),
    );
  }
}
