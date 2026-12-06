import 'package:conakrygo_core/conakrygo_core.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';

import '../state/booking.dart';

/// Upcoming reservations (cancel / reschedule) + trip history.
class ActivityScreen extends StatefulWidget {
  const ActivityScreen({super.key});
  @override
  State<ActivityScreen> createState() => _ActivityScreenState();
}

class _ActivityScreenState extends State<ActivityScreen> {
  List<Trip> _reservations = [];
  List<Map<String, dynamic>> _history = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final api = context.read<Api>();
    try {
      final res = await api.get('/trips/reservations');
      final hist = await api.get('/me/trips');
      _reservations = (res['reservations'] as List).map((r) => Trip(Map<String, dynamic>.from(r as Map))).toList();
      _history = List<Map<String, dynamic>>.from(hist['trips'] as List);
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message);
    }
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _cancel(Trip t) async {
    await context.read<Api>().post('/trips/${t.id}/cancel', {'reason': 'reservation_cancelled'});
    _load();
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.watch<Session>().lang;
    final fmt = DateFormat.MMMEd(lang).add_Hm();
    return Scaffold(
      appBar: AppBar(title: Text(context.tr('activity'))),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.symmetric(horizontal: 18), children: [
          Row(children: [
            Expanded(child: Text(context.tr('reservations'), style: Theme.of(context).textTheme.titleMedium)),
            TextButton.icon(onPressed: () { context.read<BookingState>().setReserveMode(true); context.push('/search'); }, icon: const Icon(Icons.add), label: Text(context.tr('reserve'))),
          ]),
          if (_loading) const Padding(padding: EdgeInsets.all(20), child: Center(child: CircularProgressIndicator())),
          if (!_loading && _reservations.isEmpty)
            Card(child: Padding(padding: const EdgeInsets.all(16), child: Text('${context.tr('no_reservations')} · ${context.tr('reservation_hint')}', style: const TextStyle(color: CGColors.muted)))),
          for (final r in _reservations)
            Card(
              margin: const EdgeInsets.only(bottom: 10),
              child: Container(
                decoration: const BoxDecoration(border: Border(left: BorderSide(color: CGColors.green500, width: 4))),
                padding: const EdgeInsets.all(14),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Icon(serviceIcons[r.service], color: CGColors.green600),
                    const SizedBox(width: 10),
                    Expanded(child: Text(fmt.format(r.scheduledFor!), style: const TextStyle(fontWeight: FontWeight.w800))),
                    Text(gnf(r.estimatedFare, locale: lang), style: const TextStyle(fontWeight: FontWeight.w800)),
                  ]),
                  const SizedBox(height: 4),
                  Text('${r.pickupAddress} → ${r.dropoffAddress}', style: const TextStyle(color: CGColors.muted)),
                  Row(children: [
                    Expanded(child: Text('${r.code} · PIN ${r.safetyPin ?? ''}', style: Theme.of(context).textTheme.bodySmall)),
                    OutlinedButton(onPressed: () => _cancel(r), style: OutlinedButton.styleFrom(minimumSize: const Size(0, 36)), child: Text(context.tr('cancel'))),
                  ]),
                ]),
              ),
            ),
          const SizedBox(height: 18),
          Text(lang == 'en' ? 'History' : 'Historique', style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 8),
          Card(child: Column(children: [
            for (final t in _history)
              ListTile(
                leading: Icon(serviceIcons[t['service']], color: CGColors.green600),
                title: Text(t['dropoff_address'] as String, style: const TextStyle(fontWeight: FontWeight.w700)),
                subtitle: Text('${DateFormat.MMMd(lang).add_Hm().format(DateTime.parse(t['requested_at'] as String).toLocal())} · ${t['code']}'),
                trailing: Text(gnf((t['final_fare'] ?? t['estimated_fare']) as num, locale: lang), style: const TextStyle(fontWeight: FontWeight.w800)),
                onTap: () => context.push('/trip-info/${t['id']}'),
              ),
          ])),
          const SizedBox(height: 20),
        ]),
      ),
    );
  }
}
