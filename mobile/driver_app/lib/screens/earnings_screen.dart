import 'package:conakrygo_core/conakrygo_core.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

class EarningsScreen extends StatefulWidget {
  const EarningsScreen({super.key});
  @override
  State<EarningsScreen> createState() => _EarningsScreenState();
}

class _EarningsScreenState extends State<EarningsScreen> {
  String _period = 'week';
  Map<String, dynamic>? _e;
  int _balance = 0;
  List<Map<String, dynamic>> _trips = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final api = context.read<Api>();
    final e = await api.get('/driver/earnings', query: {'period': _period});
    final me = await api.get('/driver/me');
    final trips = await api.get('/driver/trips', query: {'limit': 20});
    if (mounted) {
      setState(() {
        _e = e;
        _balance = ((me['wallet'] as Map)['balance'] as num).toInt();
        _trips = [for (final t in trips['trips'] as List) Map<String, dynamic>.from(t as Map)];
      });
    }
  }

  Future<void> _settle() async {
    final api = context.read<Api>();
    final phone = context.read<Session>().user?.phone ?? '';
    await api.post('/driver/wallet/top-up', {'amount': _balance.abs(), 'method': 'orange_money', 'msisdn': phone});
    if (mounted) showSnack(context, context.tr('approve_phone'));
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.watch<Session>().lang;
    final e = _e;
    final daily = (e?['daily'] as List?) ?? [];
    final maxNet = daily.fold<num>(1, (m, d) => ((d as Map)['net'] as num) > m ? d['net'] as num : m);
    return Scaffold(
      appBar: AppBar(title: Text(context.tr('earnings'))),
      body: e == null ? const Center(child: CircularProgressIndicator()) : ListView(padding: const EdgeInsets.symmetric(horizontal: 18), children: [
        SegmentedButton<String>(
          segments: [ButtonSegment(value: 'today', label: Text(context.tr('today'))), const ButtonSegment(value: 'week', label: Text('7 j')), const ButtonSegment(value: 'month', label: Text('30 j'))],
          selected: {_period}, onSelectionChanged: (s) { setState(() => _period = s.first); _load(); },
        ),
        const SizedBox(height: 14),
        WalletCard(balance: (e['net'] as num).toInt(), lang: lang),
        const SizedBox(height: 14),
        Card(child: Padding(padding: const EdgeInsets.all(16), child: SizedBox(height: 150, child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
          for (final d in daily)
            Expanded(child: Column(mainAxisAlignment: MainAxisAlignment.end, children: [
              Container(height: 110 * (((d as Map)['net'] as num) / maxNet), margin: const EdgeInsets.symmetric(horizontal: 5),
                  decoration: BoxDecoration(color: CGColors.green500, borderRadius: BorderRadius.circular(6))),
              const SizedBox(height: 6),
              Text((d['day'] as String).substring(8), style: Theme.of(context).textTheme.bodySmall),
            ])),
        ])))),
        const SizedBox(height: 14),
        Card(child: Column(children: [
          for (final row in [
            (lang == 'en' ? 'Gross fares' : 'Courses brutes', e['gross'] as num),
            (lang == 'en' ? 'Tips' : 'Pourboires', e['tips'] as num),
            ('Commission ConakryGo', -(e['commission'] as num)),
            (lang == 'en' ? 'Cash collected' : 'Espèces encaissées', e['cash_collected'] as num),
          ])
            ListTile(dense: true, title: Text(row.$1), trailing: Text('${row.$2 < 0 ? '−' : ''}${gnf(row.$2.abs(), locale: lang)}', style: const TextStyle(fontWeight: FontWeight.w800))),
        ])),
        const SizedBox(height: 14),
        Card(child: ListTile(
          title: Text(lang == 'en' ? 'Wallet balance' : 'Solde portefeuille'),
          subtitle: _balance < 0 ? Text(lang == 'en' ? 'Commission owed on cash trips' : 'Commission due sur les courses en espèces') : null,
          trailing: Text(gnf(_balance, locale: lang), style: TextStyle(fontWeight: FontWeight.w800, color: _balance < 0 ? CGColors.flagRed : CGColors.ink)),
        )),
        if (_balance < 0) Padding(padding: const EdgeInsets.only(top: 10), child: ElevatedButton(onPressed: _settle, child: Text(lang == 'en' ? 'Pay commission (Orange Money)' : 'Régler la commission (Orange Money)'))),
        const SizedBox(height: 18),
        // Recent trips; a flag shows complaints to read and answer in the trip details
        Text(lang == 'en' ? 'Recent trips' : 'Courses récentes', style: Theme.of(context).textTheme.titleMedium),
        const SizedBox(height: 8),
        Card(child: Column(children: [
          if (_trips.isEmpty) Padding(padding: const EdgeInsets.all(16), child: Text(lang == 'en' ? 'No trips yet' : 'Aucune course', style: const TextStyle(color: CGColors.muted))),
          for (final t in _trips)
            ListTile(
              title: Text('${t['dropoff_address'] ?? ''}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700)),
              subtitle: Text('${t['code']}'),
              trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                if (((t['open_complaints'] ?? 0) as num) > 0) Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: Chip(
                    avatar: const Icon(Icons.flag_outlined, size: 16, color: Color(0xFFB8761A)),
                    label: Text('${t['open_complaints']}'),
                    visualDensity: VisualDensity.compact,
                  ),
                ),
                Text(gnf((t['final_fare'] ?? t['estimated_fare'] ?? 0) as num, locale: lang), style: const TextStyle(fontWeight: FontWeight.w800)),
              ]),
              onTap: () => context.push('/trip/${t['id']}'),
            ),
        ])),
        const SizedBox(height: 24),
      ]),
    );
  }
}
