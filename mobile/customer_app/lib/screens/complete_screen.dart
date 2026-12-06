import 'package:conakrygo_core/conakrygo_core.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../state/booking.dart';

/// Trip completed: rating, tags, tip, then mobile-money payment (OM redirect or MoMo USSD approval).
class CompleteScreen extends StatefulWidget {
  const CompleteScreen({super.key});
  @override
  State<CompleteScreen> createState() => _CompleteScreenState();
}

class _CompleteScreenState extends State<CompleteScreen> {
  int _stars = 5;
  int _tip = 0;
  final _tags = <String>{};
  bool _busy = false;

  static const _tagKeys = ['safe_driving', 'polite', 'clean_car', 'on_time'];
  static const _tagFr = ['Conduite prudente', 'Poli', 'Voiture propre', 'Ponctuel'];
  static const _tagEn = ['Safe driving', 'Polite', 'Clean car', 'On time'];

  Future<void> _finish() async {
    final api = context.read<Api>();
    final b = context.read<BookingState>();
    final trip = b.trip!;
    setState(() => _busy = true);
    try {
      await api.post('/trips/${trip.id}/rate', {'stars': _stars, 'tags': _tags.toList()});
      if (_tip > 0) await api.post('/trips/${trip.id}/tip', {'amount': _tip});
      if (trip.paymentMethod != 'cash') {
        final r = await api.post('/trips/${trip.id}/pay', {if (b.msisdn != null) 'msisdn': b.msisdn});
        final action = Map<String, dynamic>.from(r['action'] as Map? ?? {});
        final paymentId = (r['payment'] as Map?)?['id'] as String?;
        if (action['type'] == 'redirect') await launchUrl(Uri.parse(action['url'] as String), mode: LaunchMode.inAppBrowserView);
        if (action['type'] != 'none' && paymentId != null && mounted) await _awaitPayment(paymentId);
      }
      b.setTrip(null);
      if (mounted) context.go('/home');
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Poll the server (which polls Orange/MTN) until the payment is confirmed.
  Future<void> _awaitPayment(String paymentId) => showModalBottomSheet(
        context: context,
        isDismissible: false,
        builder: (ctx) => Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            const CircularProgressIndicator(color: CGColors.green500),
            const SizedBox(height: 16),
            Text(ctx.tr('approve_phone'), style: Theme.of(ctx).textTheme.titleMedium, textAlign: TextAlign.center),
            const SizedBox(height: 6),
            const Text('Orange Money : #144#  ·  MTN MoMo : *440#', style: TextStyle(color: CGColors.muted)),
            const SizedBox(height: 16),
            ElevatedButton(
              onPressed: () async {
                final r = await context.read<Api>().post('/payments/$paymentId/refresh');
                final status = (r['payment'] as Map)['status'];
                if (!ctx.mounted) return;
                if (status == 'succeeded') {
                  Navigator.pop(ctx);
                } else {
                  showSnack(ctx, status == 'failed' ? 'Paiement échoué' : 'En attente de validation…');
                }
              },
              child: const Text('J\'ai validé / I approved'),
            ),
          ]),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final b = context.watch<BookingState>();
    final lang = context.watch<Session>().lang;
    final trip = b.trip;
    if (trip == null) return const Scaffold();
    final driverName = (b.driver?['name'] ?? trip.driverName ?? '') as String;
    return Scaffold(
      body: SafeArea(child: ListView(padding: const EdgeInsets.all(20), children: [
        const SizedBox(height: 20),
        const Center(child: CircleAvatar(radius: 38, backgroundColor: CGColors.green50, child: Icon(Icons.check, size: 38, color: CGColors.green600))),
        const SizedBox(height: 12),
        Center(child: Text(context.tr('completed'), style: Theme.of(context).textTheme.headlineMedium)),
        Center(child: Text('${trip.pickupAddress} → ${trip.dropoffAddress}', style: const TextStyle(color: CGColors.muted), textAlign: TextAlign.center)),
        const SizedBox(height: 6),
        Center(child: Text(gnf(trip.finalFare, locale: lang), style: const TextStyle(fontSize: 36, fontWeight: FontWeight.w800))),
        const SizedBox(height: 20),
        Card(child: Padding(padding: const EdgeInsets.all(16), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [InitialsAvatar(driverName), const SizedBox(width: 12), Expanded(child: Text(context.tr('rate_driver'), style: const TextStyle(fontWeight: FontWeight.w700)))]),
          StarRating(value: _stars, onChanged: (v) => setState(() => _stars = v)),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (var i = 0; i < _tagKeys.length; i++)
              FilterChip(label: Text(lang == 'en' ? _tagEn[i] : _tagFr[i]), selected: _tags.contains(_tagKeys[i]),
                  onSelected: (v) => setState(() => v ? _tags.add(_tagKeys[i]) : _tags.remove(_tagKeys[i]))),
          ]),
          const SizedBox(height: 14),
          Text(context.tr('tip'), style: const TextStyle(fontWeight: FontWeight.w600)),
          const SizedBox(height: 6),
          Wrap(spacing: 8, children: [
            for (final v in [0, 2000, 5000, 10000]) ChoiceChip(label: Text(v == 0 ? '—' : gnf(v, locale: lang)), selected: _tip == v, onSelected: (_) => setState(() => _tip = v)),
          ]),
        ]))),
        const SizedBox(height: 18),
        ElevatedButton(
          onPressed: _busy ? null : _finish,
          child: Text(trip.paymentMethod == 'cash' ? context.tr('confirm') : '${context.tr('pay')} · ${context.tr(trip.paymentMethod)}'),
        ),
      ])),
    );
  }
}
