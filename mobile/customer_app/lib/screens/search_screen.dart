import 'package:conakrygo_core/conakrygo_core.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../state/booking.dart';
import 'map_picker_screen.dart';

/// Pickup / destination search using Conakry landmarks (works without Google quota and
/// matches how people give directions: quartier + repère).
class SearchScreen extends StatefulWidget {
  const SearchScreen({super.key});
  @override
  State<SearchScreen> createState() => _SearchScreenState();
}

class _SearchScreenState extends State<SearchScreen> {
  late final _from = TextEditingController(text: context.read<BookingState>().pickup.address);
  final _to = TextEditingController();
  bool _editingPickup = false;
  List<Map<String, dynamic>> _results = [];

  @override
  void initState() {
    super.initState();
    _search('');
  }

  Future<void> _search(String q) async {
    final r = await context.read<Api>().get('/landmarks', query: q.isEmpty ? null : {'q': q});
    if (mounted) setState(() => _results = List<Map<String, dynamic>>.from(r['landmarks'] as List));
  }

  @override
  Widget build(BuildContext context) {
    final booking = context.watch<BookingState>();
    return Scaffold(
      appBar: AppBar(title: Text(booking.reserveMode ? context.tr('reserve') : context.tr('where_to'))),
      body: ListView(padding: const EdgeInsets.symmetric(horizontal: 18), children: [
        Card(child: Padding(
          padding: const EdgeInsets.all(14),
          child: Row(children: [
            const Column(children: [
              Icon(Icons.radio_button_checked, color: CGColors.green500, size: 16),
              SizedBox(height: 34, child: VerticalDivider(color: CGColors.line, thickness: 2)),
              Icon(Icons.square, color: CGColors.ink, size: 12),
            ]),
            const SizedBox(width: 10),
            Expanded(child: Column(children: [
              TextField(controller: _from, onTap: () => setState(() => _editingPickup = true), onChanged: _search, decoration: InputDecoration(hintText: context.tr('pickup'))),
              const SizedBox(height: 8),
              TextField(controller: _to, autofocus: true, onTap: () => setState(() => _editingPickup = false), onChanged: _search, decoration: const InputDecoration(hintText: 'Destination')),
            ])),
          ]),
        )),
        const SizedBox(height: 14),
        ChooseOnMapTile(onTap: () async {
          final forPickup = _editingPickup;
          final spot = await context.push<LatLngAddress>('/map-pick', extra: MapPickArgs(
            title: forPickup ? context.tr('pickup') : 'Destination',
            start: forPickup ? booking.pickup : (booking.dropoff ?? booking.pickup),
          ));
          if (spot == null || !context.mounted) return;
          if (forPickup) {
            booking.setPickup(spot);
            _from.text = spot.address;
            setState(() => _editingPickup = false);
          } else {
            booking.setDropoff(spot);
            context.pushReplacement('/ride');
          }
        }),
        const SizedBox(height: 4),
        Card(child: Column(children: [
          for (final l in _results)
            ListTile(
              leading: Container(width: 36, height: 36, decoration: BoxDecoration(color: const Color(0xFFF1F4F2), borderRadius: BorderRadius.circular(12)), child: const Icon(Icons.place_outlined, size: 20)),
              title: Text(l['name'] as String, style: const TextStyle(fontWeight: FontWeight.w700)),
              subtitle: const Text('Conakry'),
              onTap: () {
                final place = LatLngAddress.fromLandmark(l);
                if (_editingPickup) {
                  booking.setPickup(place);
                  _from.text = place.address;
                  setState(() => _editingPickup = false);
                  return;
                }
                booking.setDropoff(place);
                context.pushReplacement('/ride');
              },
            ),
        ])),
      ]),
    );
  }
}
