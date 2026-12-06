import 'package:conakrygo_core/conakrygo_core.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../state/booking.dart';

/// Simple in-memory cart shared by the food & shopping screens.
class Cart {
  static Merchant? merchant;
  static final items = <String, (Product, int)>{};
  static int get count => items.values.fold(0, (s, e) => s + e.$2);
  static int get subtotal => items.values.fold(0, (s, e) => s + e.$1.price * e.$2);
}

class MerchantListScreen extends StatefulWidget {
  const MerchantListScreen({super.key, required this.category});
  final String category;
  @override
  State<MerchantListScreen> createState() => _MerchantListScreenState();
}

class _MerchantListScreenState extends State<MerchantListScreen> {
  List<Merchant> _list = [];

  @override
  void initState() {
    super.initState();
    context.read<Api>().get('/merchants', query: {'category': widget.category}).then((r) {
      if (mounted) setState(() => _list = (r['merchants'] as List).map((m) => Merchant(Map<String, dynamic>.from(m as Map))).toList());
    });
  }

  @override
  Widget build(BuildContext context) {
    final lowData = context.watch<Session>().lowData;
    return Scaffold(
      appBar: AppBar(title: Text(context.tr(widget.category == 'restaurant' ? 'food' : 'shopping'))),
      body: ListView(padding: const EdgeInsets.all(18), children: [
        Wrap(spacing: 8, children: [
          for (final c in const [('restaurant', 'Restaurants'), ('pharmacy', 'Pharmacies'), ('supermarket', 'Supermarchés')])
            ChoiceChip(label: Text(c.$2), selected: c.$1 == widget.category, onSelected: (_) => context.pushReplacement('/food/${c.$1}')),
        ]),
        const SizedBox(height: 12),
        for (final m in _list)
          Opacity(
            opacity: m.isOpen ? 1 : .55,
            child: Card(
              margin: const EdgeInsets.only(bottom: 12),
              clipBehavior: Clip.antiAlias,
              child: InkWell(
                onTap: () => context.push('/merchant/${m.id}'),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  if (!lowData)
                    Container(height: 90, decoration: const BoxDecoration(gradient: LinearGradient(colors: [CGColors.amber, CGColors.forest])),
                        alignment: Alignment.bottomLeft, padding: const EdgeInsets.all(10),
                        child: Chip(label: Text('${m.prepTimeMin + 15}-${m.prepTimeMin + 30} min'))),
                  ListTile(title: Text(m.name, style: const TextStyle(fontWeight: FontWeight.w700)), subtitle: Text(m.description), trailing: Text('★ ${m.rating.toStringAsFixed(1)}')),
                ]),
              ),
            ),
          ),
      ]),
    );
  }
}

class MerchantScreen extends StatefulWidget {
  const MerchantScreen({super.key, required this.id});
  final String id;
  @override
  State<MerchantScreen> createState() => _MerchantScreenState();
}

class _MerchantScreenState extends State<MerchantScreen> {
  Merchant? _m;
  List<Product> _products = [];

  @override
  void initState() {
    super.initState();
    context.read<Api>().get('/merchants/${widget.id}').then((r) {
      if (!mounted) return;
      setState(() {
        _m = Merchant(Map<String, dynamic>.from(r['merchant'] as Map));
        _products = (r['products'] as List).map((p) => Product(Map<String, dynamic>.from(p as Map))).toList();
        if (Cart.merchant?.id != _m!.id) { Cart.merchant = _m; Cart.items.clear(); }
      });
    });
  }

  void _add(Product p, int delta) => setState(() {
        final q = (Cart.items[p.id]?.$2 ?? 0) + delta;
        if (q <= 0) Cart.items.remove(p.id); else Cart.items[p.id] = (p, q);
      });

  @override
  Widget build(BuildContext context) {
    final lang = context.watch<Session>().lang;
    return Scaffold(
      appBar: AppBar(title: Text(_m?.name ?? '')),
      body: ListView(padding: const EdgeInsets.fromLTRB(18, 0, 18, 100), children: [
        Card(child: Column(children: [
          for (final p in _products)
            ListTile(
              title: Text(p.name(lang), style: const TextStyle(fontWeight: FontWeight.w700)),
              subtitle: Text(gnf(p.price, locale: lang)),
              trailing: Cart.items.containsKey(p.id)
                  ? Row(mainAxisSize: MainAxisSize.min, children: [
                      IconButton(onPressed: () => _add(p, -1), icon: const Icon(Icons.remove_circle_outline)),
                      Text('${Cart.items[p.id]!.$2}', style: const TextStyle(fontWeight: FontWeight.w800)),
                      IconButton(onPressed: () => _add(p, 1), icon: const Icon(Icons.add_circle_outline)),
                    ])
                  : FilledButton.tonal(onPressed: () => _add(p, 1), child: Text(lang == 'en' ? 'Add' : 'Ajouter')),
            ),
        ])),
      ]),
      floatingActionButtonLocation: FloatingActionButtonLocation.centerFloat,
      floatingActionButton: Cart.count == 0 ? null : Padding(
        padding: const EdgeInsets.symmetric(horizontal: 18),
        child: FilledButton(
          style: FilledButton.styleFrom(backgroundColor: CGColors.forest, minimumSize: const Size.fromHeight(54)),
          onPressed: () => context.push('/cart'),
          child: Row(children: [Text('${Cart.count}'), const Spacer(), Text(context.tr('cart')), const Spacer(), Text(gnf(Cart.subtotal, locale: lang))]),
        ),
      ),
    );
  }
}

class CartScreen extends StatefulWidget {
  const CartScreen({super.key});
  @override
  State<CartScreen> createState() => _CartScreenState();
}

class _CartScreenState extends State<CartScreen> {
  Map<String, dynamic>? _quote;
  final _notes = TextEditingController();

  Map<String, dynamic> _body() {
    final b = context.read<BookingState>();
    return {
      'merchantId': Cart.merchant!.id,
      'kind': Cart.merchant!.category == 'restaurant' ? 'food' : 'shopping',
      'items': [for (final e in Cart.items.values) {'productId': e.$1.id, 'quantity': e.$2}],
      'delivery': b.pickup.toJson(),
      'paymentMethod': b.payment,
      if (b.msisdn != null) 'msisdn': b.msisdn,
    };
  }

  @override
  void initState() {
    super.initState();
    context.read<Api>().post('/orders/quote', _body()).then((q) { if (mounted) setState(() => _quote = q); }).catchError((e) { if (mounted) showSnack(context, '$e'); });
  }

  Future<void> _order() async {
    try {
      final r = await context.read<Api>().post('/orders', {..._body(), if (_notes.text.isNotEmpty) 'notes': _notes.text});
      Cart.items.clear();
      if (!mounted) return;
      showSnack(context, '${(r['order'] as Map)['code']} ✓');
      context.go('/activity');
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.watch<Session>().lang;
    final b = context.watch<BookingState>();
    return Scaffold(
      appBar: AppBar(title: Text(context.tr('cart'))),
      body: ListView(padding: const EdgeInsets.all(18), children: [
        Card(child: Column(children: [
          ListTile(title: Text(Cart.merchant?.name ?? '', style: const TextStyle(fontWeight: FontWeight.w800))),
          for (final e in Cart.items.values) ListTile(dense: true, leading: Text('${e.$2}×'), title: Text(e.$1.name(lang)), trailing: Text(gnf(e.$1.price * e.$2, locale: lang))),
        ])),
        const SizedBox(height: 12),
        Card(child: ListTile(leading: const Icon(Icons.place_outlined), title: Text(b.pickup.address), subtitle: Text(lang == 'en' ? 'Deliver to' : 'Livrer à'))),
        const SizedBox(height: 12),
        TextField(controller: _notes, decoration: InputDecoration(hintText: lang == 'en' ? 'Note for the restaurant / rider' : 'Note pour le restaurant / livreur')),
        const SizedBox(height: 12),
        if (_quote != null) Card(child: Padding(padding: const EdgeInsets.all(16), child: Column(children: [
          _row(lang == 'en' ? 'Subtotal' : 'Sous-total', _quote!['subtotal'] as num, lang),
          _row(lang == 'en' ? 'Delivery' : 'Livraison', _quote!['deliveryFee'] as num, lang),
          if ((_quote!['serviceFee'] as num) > 0) _row(lang == 'en' ? 'Small basket fee' : 'Frais petit panier', _quote!['serviceFee'] as num, lang),
          const Divider(),
          _row(context.tr('total'), _quote!['total'] as num, lang, bold: true),
        ]))),
        const SizedBox(height: 12),
        ListTile(leading: PayLogo(b.payment), title: Text(context.tr(b.payment == 'wallet' ? 'wallet_pay' : b.payment))),
        const SizedBox(height: 12),
        ElevatedButton(onPressed: _quote == null ? null : _order, child: Text(context.tr('checkout'))),
      ]),
    );
  }

  Widget _row(String label, num v, String lang, {bool bold = false}) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(children: [Expanded(child: Text(label, style: TextStyle(fontWeight: bold ? FontWeight.w800 : FontWeight.w400))),
          Text(gnf(v, locale: lang), style: TextStyle(fontWeight: bold ? FontWeight.w800 : FontWeight.w600))]),
      );
}
