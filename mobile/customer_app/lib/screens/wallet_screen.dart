import 'package:conakrygo_core/conakrygo_core.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

class WalletScreen extends StatefulWidget {
  const WalletScreen({super.key});
  @override
  State<WalletScreen> createState() => _WalletScreenState();
}

class _WalletScreenState extends State<WalletScreen> {
  int _balance = 0;
  List<Map<String, dynamic>> _entries = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final w = await context.read<Api>().get('/me/wallet');
    if (!mounted) return;
    setState(() {
      _balance = (w['balance'] as num).toInt();
      _entries = List<Map<String, dynamic>>.from(w['entries'] as List);
    });
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.watch<Session>().lang;
    return Scaffold(
      appBar: AppBar(title: Text(context.tr('wallet'))),
      body: RefreshIndicator(onRefresh: _load, child: ListView(padding: const EdgeInsets.symmetric(horizontal: 18), children: [
        WalletCard(balance: _balance, lang: lang, onTopUp: () => showTopUpSheet(context).then((_) => _load())),
        const SizedBox(height: 18),
        Card(child: Column(children: [
          for (final e in _entries)
            ListTile(
              leading: CircleAvatar(backgroundColor: e['direction'] == 'credit' ? CGColors.green50 : const Color(0xFFF1F4F2),
                  child: Icon(e['direction'] == 'credit' ? Icons.south_west : Icons.north_east, color: e['direction'] == 'credit' ? CGColors.green600 : CGColors.ink, size: 18)),
              title: Text((e['memo'] ?? e['reason']) as String, style: const TextStyle(fontWeight: FontWeight.w700)),
              subtitle: Text(DateFormat.MMMd(lang).format(DateTime.parse(e['created_at'] as String).toLocal())),
              trailing: Text('${e['direction'] == 'credit' ? '+' : '−'}${gnf(e['amount'] as num, locale: lang)}',
                  style: TextStyle(fontWeight: FontWeight.w800, color: e['direction'] == 'credit' ? CGColors.green600 : CGColors.ink)),
            ),
        ])),
      ])),
    );
  }
}

/// Top up the ConakryGo wallet from Orange Money or MTN MoMo.
Future<void> showTopUpSheet(BuildContext context) {
  final amount = TextEditingController(text: '50000');
  final number = TextEditingController(text: context.read<Session>().user?.phone.replaceFirst('+224', '') ?? '');
  var method = 'orange_money';
  return showModalBottomSheet(
    context: context,
    isScrollControlled: true,
    builder: (ctx) => StatefulBuilder(builder: (ctx, setS) => Padding(
      padding: EdgeInsets.fromLTRB(20, 0, 20, MediaQuery.of(ctx).viewInsets.bottom + 20),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(ctx.tr('top_up'), style: Theme.of(ctx).textTheme.titleLarge),
        const SizedBox(height: 12),
        Wrap(spacing: 8, children: [for (final v in [25000, 50000, 100000, 200000]) ActionChip(label: Text(gnf(v)), onPressed: () => amount.text = '$v')]),
        const SizedBox(height: 10),
        TextField(controller: amount, keyboardType: TextInputType.number, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800), decoration: const InputDecoration(suffixText: 'GNF')),
        const SizedBox(height: 10),
        Row(children: [
          for (final m in ['orange_money', 'mtn_momo'])
            Expanded(child: Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: ChoiceChip(avatar: PayLogo(m, size: 26), label: Text(ctx.tr(m)), selected: method == m, onSelected: (_) => setS(() => method = m)))),
        ]),
        const SizedBox(height: 10),
        TextField(controller: number, keyboardType: TextInputType.phone, decoration: const InputDecoration(prefixText: '+224 ', labelText: 'Mobile Money')),
        const SizedBox(height: 14),
        ElevatedButton(onPressed: () async {
          try {
            final r = await context.read<Api>().post('/payments/top-up', {'amount': int.parse(amount.text), 'method': method, 'msisdn': normalizeGuineaPhone(number.text) ?? number.text});
            final action = Map<String, dynamic>.from(r['action'] as Map);
            if (action['type'] == 'redirect') await launchUrl(Uri.parse(action['url'] as String), mode: LaunchMode.inAppBrowserView);
            if (ctx.mounted) {
              Navigator.pop(ctx);
              showSnack(context, context.tr('approve_phone'));
            }
          } on ApiException catch (e) {
            if (ctx.mounted) showSnack(ctx, e.message);
          }
        }, child: Text(ctx.tr('top_up'))),
      ]),
    )),
  );
}
