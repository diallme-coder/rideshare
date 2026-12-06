import 'package:conakrygo_core/conakrygo_core.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';

import '../state/booking.dart';
import '../widgets/cg_map.dart';

/// "Choose a ride": fares for every ride product, payment method, and Now / Reserve
/// (reservation from tomorrow up to 7 days ahead, no surge).
class RideOptionsScreen extends StatefulWidget {
  const RideOptionsScreen({super.key});
  @override
  State<RideOptionsScreen> createState() => _RideOptionsScreenState();
}

class _RideOptionsScreenState extends State<RideOptionsScreen> {
  bool _loading = true;
  bool _booking = false;
  String? _error;
  ReservationWindow? _window;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final api = context.read<Api>();
    final b = context.read<BookingState>();
    try {
      final r = await api.post('/quotes', {'pickup': b.pickup.toJson(), 'dropoff': b.dropoff!.toJson(), if (b.promo != null) 'promoCode': b.promo});
      b.quotes = (r['quotes'] as List).map((q) => Quote.fromJson(Map<String, dynamic>.from(q as Map))).toList();
      if (!b.quotes.any((q) => q.service == b.service) && b.quotes.isNotEmpty) b.service = b.quotes.first.service;
      _window = ReservationWindow.fromJson(await api.get('/trips/reservations/window'));
      if (b.reserveMode && b.scheduledFor == null) b.setScheduledFor(_window!.min.add(const Duration(hours: 8)));
    } on ApiException catch (e) {
      _error = e.message;
    }
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _book() async {
    final api = context.read<Api>();
    final b = context.read<BookingState>();
    setState(() => _booking = true);
    try {
      final r = await api.post('/trips', b.toTripRequest());
      final trip = Trip(Map<String, dynamic>.from(r['trip'] as Map));
      if (!mounted) return;
      if (b.reserveMode) {
        b.setReserveMode(false);
        await _showReserved(trip);
        if (mounted) context.go('/activity');
      } else {
        b.setTrip(trip);
        context.pushReplacement('/trip');
      }
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message);
    } finally {
      if (mounted) setState(() => _booking = false);
    }
  }

  Future<void> _showReserved(Trip trip) => showModalBottomSheet(
        context: context,
        builder: (ctx) => Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            const CircleAvatar(radius: 36, backgroundColor: CGColors.green50, child: Icon(Icons.check, color: CGColors.green600, size: 36)),
            const SizedBox(height: 12),
            Text(ctx.tr('reserved'), style: Theme.of(ctx).textTheme.titleLarge),
            Text(DateFormat.MMMMEEEEd(context.read<Session>().lang).add_Hm().format(trip.scheduledFor!), style: const TextStyle(color: CGColors.muted)),
            const SizedBox(height: 12),
            SafetyPinCard(pin: trip.safetyPin ?? ''),
            const SizedBox(height: 12),
            ElevatedButton(onPressed: () => Navigator.pop(ctx), child: const Text('OK')),
          ]),
        ),
      );

  Widget _schedulePicker(BookingState b, String lang) {
    final w = _window;
    if (w == null) return const SizedBox.shrink();
    final sel = b.scheduledFor ?? w.min.add(const Duration(hours: 8));
    final slots = [for (var h = 5; h <= 23; h++) for (final m in [0, 30]) Duration(hours: h, minutes: m)];
    return Container(
      margin: const EdgeInsets.only(top: 12),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(border: Border.all(color: CGColors.line), borderRadius: BorderRadius.circular(16)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        SingleChildScrollView(scrollDirection: Axis.horizontal, child: Row(children: [
          for (final d in w.days)
            Padding(padding: const EdgeInsets.only(right: 8), child: ChoiceChip(
              label: Text(DateFormat.MMMEd(lang).format(d)),
              selected: d.year == sel.year && d.month == sel.month && d.day == sel.day,
              onSelected: (_) {
                final t = d.add(Duration(hours: sel.hour, minutes: sel.minute));
                if (w.contains(t)) b.setScheduledFor(t); else showSnack(context, lang == 'en' ? 'Outside the reservation window' : 'Hors de la période de réservation');
              },
            )),
        ])),
        const SizedBox(height: 8),
        Row(children: [
          Expanded(child: Text(context.tr('pickup_time'), style: Theme.of(context).textTheme.bodySmall)),
          DropdownButton<Duration>(
            value: slots.firstWhere((s) => s.inMinutes == sel.hour * 60 + sel.minute, orElse: () => slots[6]),
            items: [for (final s in slots) DropdownMenuItem(value: s, child: Text('${s.inHours.toString().padLeft(2, '0')}:${(s.inMinutes % 60).toString().padLeft(2, '0')}'))],
            onChanged: (s) {
              final t = DateTime.utc(sel.year, sel.month, sel.day).add(s!);
              if (w.contains(t)) b.setScheduledFor(t); else showSnack(context, lang == 'en' ? 'Outside the reservation window' : 'Hors de la période de réservation');
            },
          ),
        ]),
        Text(context.tr('reservation_hint'), style: Theme.of(context).textTheme.bodySmall),
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    final b = context.watch<BookingState>();
    final lang = context.watch<Session>().lang;
    final selected = b.quotes.where((q) => q.service == b.service).firstOrNull;
    return Scaffold(
      body: Stack(children: [
        Positioned.fill(child: CGMap(pickup: LatLng(b.pickup.lat, b.pickup.lng), dropoff: LatLng(b.dropoff!.lat, b.dropoff!.lng),
            polyline: selected?.polyline, bottomPadding: MediaQuery.of(context).size.height * .55)),
        Positioned(top: MediaQuery.of(context).padding.top + 10, left: 14,
            child: CircleAvatar(backgroundColor: Colors.white, child: IconButton(icon: const Icon(Icons.arrow_back, color: CGColors.ink), onPressed: () => context.pop()))),
        DraggableScrollableSheet(
          initialChildSize: .58, minChildSize: .4, maxChildSize: .9,
          builder: (ctx, scroll) => Container(
            decoration: const BoxDecoration(color: Colors.white, borderRadius: BorderRadius.vertical(top: Radius.circular(28)), boxShadow: [BoxShadow(blurRadius: 40, color: Colors.black12)]),
            child: ListView(controller: scroll, padding: const EdgeInsets.fromLTRB(18, 10, 18, 20), children: [
              Center(child: Container(width: 40, height: 5, decoration: BoxDecoration(color: const Color(0xFFDDE3DF), borderRadius: BorderRadius.circular(9)))),
              const SizedBox(height: 12),
              Row(children: [
                Expanded(child: Text(context.tr('choose_ride'), style: Theme.of(context).textTheme.titleMedium)),
                SegmentedButton<bool>(
                  showSelectedIcon: false,
                  segments: [ButtonSegment(value: false, label: Text(context.tr('now'))), ButtonSegment(value: true, icon: const Icon(Icons.schedule, size: 16), label: Text(context.tr('reserve')))],
                  selected: {b.reserveMode},
                  onSelectionChanged: (s) {
                    b.setReserveMode(s.first);
                    if (s.first && _window != null) b.setScheduledFor(_window!.min.add(const Duration(hours: 8)));
                  },
                ),
              ]),
              if (b.reserveMode) _schedulePicker(b, lang),
              const SizedBox(height: 8),
              if (_loading) const Padding(padding: EdgeInsets.all(30), child: Center(child: CircularProgressIndicator())),
              if (_error != null) Padding(padding: const EdgeInsets.all(20), child: Text(_error!, textAlign: TextAlign.center)),
              for (final q in b.quotes)
                Container(
                  margin: const EdgeInsets.only(top: 4),
                  decoration: BoxDecoration(
                    color: q.service == b.service ? CGColors.green50 : Colors.transparent,
                    border: Border.all(color: q.service == b.service ? CGColors.green500 : Colors.transparent, width: 1.5),
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: ListTile(
                    onTap: () => b.setService(q.service),
                    leading: Icon(serviceIcons[q.service], size: 34, color: CGColors.green600),
                    title: Text('${context.tr(q.service)} · ${(q.durationS / 60).round()} ${context.tr('min')}', style: const TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: Text('${(q.distanceM / 1000).toStringAsFixed(1)} km${q.surge > 1 && !b.reserveMode ? ' · x${q.surge}' : ''}'),
                    trailing: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [
                      Text(gnf(q.total, locale: lang), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
                      if (q.discount > 0) Text(gnf(q.subtotal, locale: lang), style: const TextStyle(decoration: TextDecoration.lineThrough, color: CGColors.muted, fontSize: 12)),
                    ]),
                  ),
                ),
              const Divider(height: 28),
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: PayLogo(b.payment),
                title: Text(context.tr(b.payment == 'wallet' ? 'wallet_pay' : b.payment), style: const TextStyle(fontWeight: FontWeight.w700)),
                subtitle: Text(b.promo != null ? 'Promo ${b.promo}' : (lang == 'en' ? 'Promo code?' : 'Code promo ?')),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => showPaymentSheet(context),
              ),
              const SizedBox(height: 8),
              ElevatedButton(
                onPressed: _booking || selected == null || (b.reserveMode && b.scheduledFor == null) ? null : _book,
                child: Text([
                  context.tr(b.reserveMode ? 'reserve' : 'book'),
                  context.tr(b.service),
                  if (selected != null) '· ${gnf(selected.total, locale: lang)}',
                  if (b.reserveMode && b.scheduledFor != null) '· ${DateFormat.E(lang).add_Hm().format(b.scheduledFor!)}',
                ].join(' ')),
              ),
            ]),
          ),
        ),
      ]),
    );
  }
}

/// Payment method picker (Orange Money, MTN MoMo, cash, wallet) + promo code
Future<void> showPaymentSheet(BuildContext context) {
  final b = context.read<BookingState>();
  final number = TextEditingController(text: b.msisdn ?? context.read<Session>().user?.phone.replaceFirst('+224', '') ?? '');
  final promo = TextEditingController(text: b.promo ?? '');
  var method = b.payment;
  return showModalBottomSheet(
    context: context,
    isScrollControlled: true,
    builder: (ctx) => StatefulBuilder(builder: (ctx, setS) => Padding(
      padding: EdgeInsets.fromLTRB(20, 0, 20, MediaQuery.of(ctx).viewInsets.bottom + 20),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(ctx.tr('payment'), style: Theme.of(ctx).textTheme.titleLarge),
        const SizedBox(height: 12),
        for (final m in ['orange_money', 'mtn_momo', 'cash', 'wallet'])
          Padding(padding: const EdgeInsets.only(bottom: 8), child: ListTile(
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: BorderSide(color: m == method ? CGColors.green500 : CGColors.line, width: 1.5)),
            leading: PayLogo(m),
            title: Text(ctx.tr(m == 'wallet' ? 'wallet_pay' : m), style: const TextStyle(fontWeight: FontWeight.w700)),
            onTap: () => setS(() => method = m),
          )),
        if (method == 'orange_money' || method == 'mtn_momo')
          TextField(controller: number, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Mobile Money', prefixText: '+224 ')),
        const SizedBox(height: 8),
        TextField(controller: promo, textCapitalization: TextCapitalization.characters, decoration: const InputDecoration(labelText: 'Promo', hintText: 'BIENVENUE')),
        const SizedBox(height: 14),
        ElevatedButton(onPressed: () {
          b.promo = promo.text.trim().isEmpty ? null : promo.text.trim().toUpperCase();
          b.setPayment(method, number: normalizeGuineaPhone(number.text));
          Navigator.pop(ctx);
        }, child: Text(ctx.tr('confirm'))),
      ]),
    )),
  );
}
