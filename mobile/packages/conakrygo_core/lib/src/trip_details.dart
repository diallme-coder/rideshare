import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';

import 'api_client.dart';
import 'complaints.dart';
import 'l10n.dart';
import 'money.dart';
import 'session.dart';
import 'theme.dart';
import 'widgets.dart';

/// A past trip with the complaints attached to it (GET /trips/:id). Used by the customer and driver apps.
class TripDetailsScreen extends StatefulWidget {
  const TripDetailsScreen({super.key, required this.tripId, this.onReport});
  final String tripId;
  /// Customer app: opens the "report a problem" form for this trip.
  final Future<void> Function(BuildContext context, Map<String, dynamic> trip)? onReport;

  @override
  State<TripDetailsScreen> createState() => _TripDetailsScreenState();
}

class _TripDetailsScreenState extends State<TripDetailsScreen> {
  Map<String, dynamic>? _trip;
  List<Map<String, dynamic>> _complaints = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final r = await context.read<Api>().get('/trips/${widget.tripId}');
      if (!mounted) return;
      setState(() {
        _trip = Map<String, dynamic>.from(r['trip'] as Map);
        _complaints = [for (final c in (r['complaints'] as List? ?? const [])) Map<String, dynamic>.from(c as Map)];
      });
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.watch<Session>().lang;
    final t = _trip;
    return Scaffold(
      appBar: AppBar(title: Text(lang == 'en' ? 'Trip details' : 'Détail de la course')),
      body: t == null
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(padding: const EdgeInsets.symmetric(horizontal: 18), children: [
                Card(child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      Expanded(child: Text(context.tr('${t['service']}'), style: const TextStyle(fontWeight: FontWeight.w800))),
                      Text('${t['code']}', style: const TextStyle(color: CGColors.muted, fontSize: 12)),
                    ]),
                    const SizedBox(height: 10),
                    Row(children: [
                      const Icon(Icons.radio_button_checked, color: CGColors.green500, size: 16),
                      const SizedBox(width: 8),
                      Expanded(child: Text('${t['pickup_address']}')),
                    ]),
                    const SizedBox(height: 8),
                    Row(children: [
                      const Icon(Icons.square, color: CGColors.ink, size: 12),
                      const SizedBox(width: 10),
                      Expanded(child: Text('${t['dropoff_address']}')),
                    ]),
                    const SizedBox(height: 12),
                    Row(children: [
                      Expanded(child: Text(
                        '${DateFormat.MMMd(lang).add_Hm().format(DateTime.parse(t['requested_at'] as String).toLocal())}'
                        '${t['driver_name'] != null && widget.onReport != null ? ' · ${t['driver_name']}' : ''}',
                        style: const TextStyle(color: CGColors.muted, fontSize: 13),
                      )),
                      Text(gnf((t['final_fare'] ?? t['estimated_fare'] ?? 0) as num, locale: lang), style: const TextStyle(fontWeight: FontWeight.w800)),
                    ]),
                  ]),
                )),
                const SizedBox(height: 12),
                if (_complaints.isEmpty && widget.onReport == null)
                  Card(child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Text(lang == 'en' ? 'No complaint about this trip.' : 'Aucune réclamation sur cette course.', style: const TextStyle(color: CGColors.muted)),
                  )),
                ComplaintsCard(complaints: _complaints, onChanged: _load),
                if (widget.onReport != null && t['status'] == 'completed') Padding(
                  padding: const EdgeInsets.only(top: 12),
                  child: OutlinedButton.icon(
                    onPressed: () async {
                      await widget.onReport!(context, t);
                      await _load();
                    },
                    icon: const Icon(Icons.flag_outlined),
                    label: Text(context.tr('report_issue')),
                  ),
                ),
                const SizedBox(height: 24),
              ]),
            ),
    );
  }
}
