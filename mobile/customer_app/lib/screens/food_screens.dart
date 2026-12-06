import 'dart:async';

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

const _accent = Color(0xFFFF6B3D);
const _accentSoft = Color(0xFFFFF1EA);
const _promo = Color(0xFFE5484D);

/// Dish photo, or a soft placeholder when there is none (or data saver is on).
class _Pic extends StatelessWidget {
  const _Pic(this.url, {this.radius = 16});
  final String? url;
  final double radius;
  @override
  Widget build(BuildContext context) {
    final lowData = context.watch<Session>().lowData;
    final placeholder = Container(color: _accentSoft, alignment: Alignment.center, child: const Icon(Icons.restaurant, color: _accent, size: 30));
    return ClipRRect(
      borderRadius: BorderRadius.circular(radius),
      child: url == null || lowData
          ? placeholder
          : Image.network(url!, fit: BoxFit.cover, errorBuilder: (_, __, ___) => placeholder),
    );
  }
}

Widget _price(Product p, String lang, {bool stacked = false}) {
  final now = Text(gnf(p.price, locale: lang), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14.5, color: CGColors.ink));
  if (p.compareAtPrice == null) return now;
  final was = Text(gnf(p.compareAtPrice!, locale: lang), style: const TextStyle(decoration: TextDecoration.lineThrough, color: CGColors.muted, fontSize: 12));
  return stacked
      ? Column(crossAxisAlignment: CrossAxisAlignment.start, children: [now, was])
      : Wrap(crossAxisAlignment: WrapCrossAlignment.center, spacing: 6, children: [now, was]);
}

Widget _offBadge(int pct) => Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(color: _promo, borderRadius: BorderRadius.circular(99)),
      child: Text('−$pct%', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 11)),
    );

String _eta(Merchant m) => '${m.prepTimeMin + 10}–${m.prepTimeMin + 25} min';

class MerchantListScreen extends StatefulWidget {
  const MerchantListScreen({super.key, required this.category});
  final String category;
  @override
  State<MerchantListScreen> createState() => _MerchantListScreenState();
}

class _MerchantListScreenState extends State<MerchantListScreen> {
  static const _cats = [
    ('restaurant', '🍲', 'Restaurants', 'Restaurants'), ('supermarket', '🛒', 'Supermarchés', 'Supermarkets'),
    ('pharmacy', '💊', 'Pharmacies', 'Pharmacies'), ('grocery', '🥬', 'Épiceries', 'Groceries'),
    ('electronics', '📱', 'Électronique', 'Electronics'), ('fashion', '👗', 'Mode', 'Fashion'),
  ];
  List<Merchant> _list = [];
  bool _loading = true;
  String _q = '';
  String _filter = 'all';
  Timer? _debounce;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _debounce?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final r = await context.read<Api>().get('/merchants', query: {'category': widget.category, if (_q.isNotEmpty) 'q': _q});
      if (mounted) setState(() { _list = (r['merchants'] as List).map((m) => Merchant(Map<String, dynamic>.from(m as Map))).toList(); _loading = false; });
    } on ApiException catch (e) {
      if (mounted) { setState(() => _loading = false); showSnack(context, e.message); }
    }
  }

  bool _keep(Merchant m) => switch (_filter) {
        'open' => m.isOpen,
        'promo' => m.hasPromo,
        'fast' => m.prepTimeMin <= 20,
        'top' => m.rating >= 4.5,
        _ => true,
      };

  @override
  Widget build(BuildContext context) {
    final lang = context.watch<Session>().lang;
    String l(String fr, String en) => lang == 'en' ? en : fr;
    final list = _list.where(_keep).toList();
    final promo = _list.where((m) => m.hasPromo && m.isOpen).firstOrNull;
    final title = _cats.where((c) => c.$1 == widget.category).map((c) => lang == 'en' ? c.$4 : c.$3).firstOrNull ?? context.tr('food');
    return Scaffold(
      appBar: AppBar(title: Text(title), actions: [
        if (Cart.count > 0) IconButton(onPressed: () => context.push('/cart'), icon: Badge(label: Text('${Cart.count}'), child: const Icon(Icons.shopping_bag_outlined))),
      ]),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(padding: const EdgeInsets.fromLTRB(18, 4, 18, 24), children: [
          TextField(
            textInputAction: TextInputAction.search,
            decoration: InputDecoration(prefixIcon: const Icon(Icons.search), hintText: l('Plat, restaurant, produit…', 'Dish, restaurant, product…'),
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(99))),
            onChanged: (v) { _debounce?.cancel(); _debounce = Timer(const Duration(milliseconds: 350), () { _q = v.trim(); _load(); }); },
          ),
          const SizedBox(height: 16),
          SizedBox(
            height: 96,
            child: ListView(scrollDirection: Axis.horizontal, children: [
              for (final c in _cats)
                Padding(
                  padding: const EdgeInsets.only(right: 10),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(18),
                    onTap: c.$1 == widget.category ? null : () => context.pushReplacement('/food/${c.$1}'),
                    child: SizedBox(width: 74, child: Column(children: [
                      Container(width: 62, height: 62, alignment: Alignment.center,
                          decoration: BoxDecoration(color: c.$1 == widget.category ? CGColors.green50 : Colors.white, borderRadius: BorderRadius.circular(20),
                              border: Border.all(color: c.$1 == widget.category ? CGColors.green500 : CGColors.line, width: 2)),
                          child: Text(c.$2, style: const TextStyle(fontSize: 28))),
                      const SizedBox(height: 6),
                      Text(lang == 'en' ? c.$4 : c.$3, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                    ])),
                  ),
                ),
            ]),
          ),
          SizedBox(
            height: 44,
            child: ListView(scrollDirection: Axis.horizontal, children: [
              for (final f in [('all', l('Tout', 'All')), ('open', l('Ouverts', 'Open now')), ('promo', l('🔥 Promos', '🔥 Deals')), ('fast', l('⚡ Rapides', '⚡ Fast')), ('top', '★ 4.5+')])
                Padding(padding: const EdgeInsets.only(right: 8), child: ChoiceChip(label: Text(f.$2), selected: _filter == f.$1, onSelected: (_) => setState(() => _filter = f.$1))),
            ]),
          ),
          if (promo != null && _filter == 'all' && _q.isEmpty) ...[
            const SizedBox(height: 12),
            _PromoBanner(m: promo, lang: lang),
          ],
          const SizedBox(height: 18),
          if (_loading) const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()))
          else if (list.isEmpty)
            Padding(padding: const EdgeInsets.all(24), child: Text(_q.isEmpty ? l('Aucune boutique ici pour le moment.', 'No stores here yet.') : l('Rien trouvé. Essayez un autre mot.', 'Nothing found. Try another word.'),
                textAlign: TextAlign.center, style: const TextStyle(color: CGColors.muted)))
          else ...[
            Text(_q.isEmpty ? l('Près de vous', 'Near you') : l('Résultats', 'Results'), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
            const SizedBox(height: 10),
            for (final m in list) _StoreCard(m: m, lang: lang),
          ],
        ]),
      ),
    );
  }
}

class _PromoBanner extends StatelessWidget {
  const _PromoBanner({required this.m, required this.lang});
  final Merchant m;
  final String lang;
  @override
  Widget build(BuildContext context) {
    final lowData = context.watch<Session>().lowData;
    return InkWell(
      onTap: () => context.push('/merchant/${m.id}'),
      borderRadius: BorderRadius.circular(20),
      child: Container(
        height: 104,
        clipBehavior: Clip.antiAlias,
        decoration: BoxDecoration(borderRadius: BorderRadius.circular(20), gradient: const LinearGradient(colors: [Color(0xFFFF9A5A), Color(0xFFFF5A5F)])),
        child: Stack(children: [
          if (m.photos.isNotEmpty && !lowData)
            Positioned(right: -14, bottom: -18, width: 132, height: 132, child: ClipOval(child: Image.network(m.photos.first, fit: BoxFit.cover, errorBuilder: (_, __, ___) => const SizedBox()))),
          Padding(
            padding: const EdgeInsets.fromLTRB(18, 16, 130, 12),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${lang == 'en' ? 'Deals at' : 'Promos chez'} ${m.name.split('—').first.trim()}', maxLines: 2, overflow: TextOverflow.ellipsis,
                  style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 17)),
              const SizedBox(height: 4),
              Text(lang == 'en' ? 'Lower prices on selected dishes today.' : 'Prix réduits sur une sélection de plats.', style: const TextStyle(color: Colors.white, fontSize: 12.5)),
            ]),
          ),
        ]),
      ),
    );
  }
}

class _StoreCard extends StatelessWidget {
  const _StoreCard({required this.m, required this.lang});
  final Merchant m;
  final String lang;
  @override
  Widget build(BuildContext context) {
    final lowData = context.watch<Session>().lowData;
    final photos = lowData ? const <String>[] : m.photos;
    Widget img(String u) => Image.network(u, fit: BoxFit.cover, errorBuilder: (_, __, ___) => Container(color: _accentSoft));
    final cover = photos.isEmpty
        ? Container(decoration: const BoxDecoration(gradient: LinearGradient(colors: [CGColors.green500, CGColors.forest])))
        : photos.length < 3
            ? img(photos.first)
            : Row(children: [
                Expanded(flex: 2, child: img(photos[0])),
                const SizedBox(width: 2),
                Expanded(child: Column(children: [Expanded(child: img(photos[1])), const SizedBox(height: 2), Expanded(child: img(photos[2]))])),
              ]);
    return Card(
      margin: const EdgeInsets.only(bottom: 14),
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
      child: InkWell(
        onTap: () => context.push('/merchant/${m.id}'),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SizedBox(height: 140, child: Stack(fit: StackFit.expand, children: [
            cover,
            Positioned(left: 10, top: 10, right: 10, child: Row(children: [
              _pill(Row(mainAxisSize: MainAxisSize.min, children: [const Icon(Icons.schedule, size: 13), const SizedBox(width: 4), Text(_eta(m))])),
              const Spacer(),
              if (m.hasPromo) _pill(Text(lang == 'en' ? 'Deal' : 'Promo', style: const TextStyle(color: Colors.white)), color: _promo),
            ])),
            if (!m.isOpen)
              Container(color: Colors.black.withAlpha(140), alignment: Alignment.center,
                  child: Text(lang == 'en' ? 'Closed for now' : 'Fermé pour le moment', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 15))),
          ])),
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 12, 14, 14),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Expanded(child: Text(m.name, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16))),
                const Icon(Icons.star_rounded, color: CGColors.amber, size: 18),
                Text(' ${m.rating.toStringAsFixed(1)}', style: const TextStyle(fontWeight: FontWeight.w700)),
                Text(' (${m.ratingCount})', style: const TextStyle(color: CGColors.muted, fontSize: 12)),
              ]),
              if (m.description.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 3), child: Text(m.description, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: CGColors.muted, fontSize: 13))),
              const SizedBox(height: 4),
              Text.rich(TextSpan(style: const TextStyle(color: CGColors.muted, fontSize: 12.5), children: [
                if (m.landmark.isNotEmpty) TextSpan(text: m.landmark),
                if (m.landmark.isNotEmpty && m.fromPrice != null) const TextSpan(text: '  ·  '),
                if (m.fromPrice != null) ...[TextSpan(text: lang == 'en' ? 'from ' : 'dès '), TextSpan(text: gnf(m.fromPrice!, locale: lang), style: const TextStyle(color: CGColors.ink, fontWeight: FontWeight.w700))],
              ])),
            ]),
          ),
        ]),
      ),
    );
  }

  Widget _pill(Widget child, {Color color = Colors.white}) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
        decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(99)),
        child: DefaultTextStyle.merge(style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: CGColors.ink), child: child),
      );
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
  List<Map<String, dynamic>> _categories = [];
  String _q = '';

  @override
  void initState() {
    super.initState();
    context.read<Api>().get('/merchants/${widget.id}').then((r) {
      if (!mounted) return;
      setState(() {
        _m = Merchant(Map<String, dynamic>.from(r['merchant'] as Map));
        _products = (r['products'] as List).map((p) => Product(Map<String, dynamic>.from(p as Map))).toList();
        _categories = [for (final c in (r['categories'] as List? ?? const [])) Map<String, dynamic>.from(c as Map)];
        if (Cart.merchant?.id != _m!.id) { Cart.merchant = _m; Cart.items.clear(); }
      });
    }).catchError((Object e) { if (mounted) showSnack(context, '$e'); });
  }

  int _qty(Product p) => Cart.items[p.id]?.$2 ?? 0;
  void _set(Product p, int q) => setState(() { if (q <= 0) Cart.items.remove(p.id); else Cart.items[p.id] = (p, q); });

  // Dish sheet: big photo, description, quantity, then add
  Future<void> _open(Product p, String lang) async {
    final m = _m!;
    var n = _qty(p) > 0 ? _qty(p) : 1;
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: false,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(26))),
      clipBehavior: Clip.antiAlias,
      builder: (ctx) => StatefulBuilder(builder: (ctx, setSheet) {
        final desc = p.description(lang) ?? '';
        return SafeArea(child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          SizedBox(height: 230, width: double.infinity, child: Stack(fit: StackFit.expand, children: [
            _Pic(p.imageUrl, radius: 0),
            Positioned(top: 12, right: 12, child: IconButton.filledTonal(onPressed: () => Navigator.pop(ctx), icon: const Icon(Icons.close))),
            if (p.offPercent > 0) Positioned(top: 18, left: 16, child: _offBadge(p.offPercent)),
          ])),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 18, 20, 20),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(p.name(lang), style: const TextStyle(fontSize: 21, fontWeight: FontWeight.w800)),
              if (desc.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text(desc, style: const TextStyle(color: CGColors.muted, height: 1.4))),
              const SizedBox(height: 10),
              _price(p, lang),
              const SizedBox(height: 18),
              Row(children: [
                Container(
                  decoration: BoxDecoration(color: CGColors.green50, borderRadius: BorderRadius.circular(99)),
                  child: Row(children: [
                    IconButton(onPressed: () => setSheet(() => n = n > (_qty(p) > 0 ? 0 : 1) ? n - 1 : n), icon: const Icon(Icons.remove)),
                    Text('$n', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
                    IconButton(onPressed: () => setSheet(() => n = n < 50 ? n + 1 : n), icon: const Icon(Icons.add)),
                  ]),
                ),
                const SizedBox(width: 12),
                Expanded(child: FilledButton(
                  style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
                  onPressed: m.isOpen ? () { _set(p, n); Navigator.pop(ctx); } : null,
                  child: Text('${_qty(p) > 0 ? (lang == 'en' ? 'Update' : 'Mettre à jour') : (lang == 'en' ? 'Add' : 'Ajouter')} · ${gnf(n * p.price, locale: lang)}'),
                )),
              ]),
              if (!m.isOpen) Padding(padding: const EdgeInsets.only(top: 8), child: Text(lang == 'en' ? 'The restaurant is closed for now.' : 'Le restaurant est fermé pour le moment.', style: const TextStyle(color: CGColors.muted, fontSize: 12))),
            ]),
          ),
        ]));
      }),
    );
  }

  Widget _addButton(Product p, String lang) {
    final q = _qty(p);
    return Material(
      color: q > 0 ? CGColors.green500 : Colors.white,
      shape: const CircleBorder(),
      elevation: 3,
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: () => _m!.isOpen ? _set(p, q + 1) : _open(p, lang),
        child: SizedBox(width: 36, height: 36, child: Center(child: q > 0
            ? Text('$q', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800))
            : const Icon(Icons.add, color: CGColors.green700, size: 20))),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.watch<Session>().lang;
    final lowData = context.watch<Session>().lowData;
    String l(String fr, String en) => lang == 'en' ? en : fr;
    final m = _m;
    if (m == null) return Scaffold(appBar: AppBar(), body: const Center(child: CircularProgressIndicator()));
    bool match(Product p) => _q.isEmpty || '${p.name(lang)} ${p.description(lang) ?? ''}'.toLowerCase().contains(_q);
    final popular = ([..._products]..sort((a, b) => b.sold != a.sold ? b.sold - a.sold : b.offPercent - a.offPercent)).take(6).toList();
    final groups = <(String, List<Product>)>[
      for (final c in _categories) ((lang == 'en' ? c['name_en'] : c['name_fr']) as String, _products.where((p) => p.categoryId == c['id'] && match(p)).toList()),
    ];
    final rest = _products.where((p) => !_categories.any((c) => c['id'] == p.categoryId) && match(p)).toList();
    if (rest.isNotEmpty) groups.add((_categories.isEmpty ? l('Menu', 'Menu') : l('Autres', 'More'), rest));
    final shown = groups.where((g) => g.$2.isNotEmpty).toList();
    final photos = lowData ? const <String>[] : _products.map((p) => p.imageUrl).whereType<String>().toSet().take(3).toList();

    return Scaffold(
      body: CustomScrollView(slivers: [
        SliverAppBar(
          pinned: true,
          expandedHeight: 210,
          backgroundColor: CGColors.bg,
          actions: [
            if (Cart.count > 0) IconButton(onPressed: () => context.push('/cart'), icon: Badge(label: Text('${Cart.count}'), child: const Icon(Icons.shopping_bag_outlined))),
          ],
          flexibleSpace: FlexibleSpaceBar(
            background: photos.isEmpty
                ? Container(decoration: const BoxDecoration(gradient: LinearGradient(colors: [CGColors.green500, CGColors.forest])))
                : Row(children: [
                    Expanded(flex: 2, child: Image.network(photos.first, fit: BoxFit.cover, height: double.infinity, errorBuilder: (_, __, ___) => Container(color: _accentSoft))),
                    if (photos.length > 1) ...[const SizedBox(width: 2), Expanded(child: Column(children: [
                      for (final u in photos.skip(1)) Expanded(child: Image.network(u, fit: BoxFit.cover, width: double.infinity, errorBuilder: (_, __, ___) => Container(color: _accentSoft))),
                    ]))],
                  ]),
          ),
        ),
        SliverToBoxAdapter(child: Padding(
          padding: const EdgeInsets.fromLTRB(14, 12, 14, 0),
          child: Card(
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
            child: Padding(padding: const EdgeInsets.all(16), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Expanded(child: Text(m.name, style: const TextStyle(fontSize: 21, fontWeight: FontWeight.w800))),
                Chip(label: Text(m.isOpen ? l('Ouvert', 'Open') : l('Fermé', 'Closed')), visualDensity: VisualDensity.compact,
                    backgroundColor: m.isOpen ? CGColors.green50 : CGColors.line),
              ]),
              if (m.description.isNotEmpty) Text(m.description, style: const TextStyle(color: CGColors.muted)),
              if (m.landmark.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Row(children: [
                const Icon(Icons.place_outlined, size: 15, color: CGColors.muted), const SizedBox(width: 4),
                Expanded(child: Text(m.landmark, style: const TextStyle(color: CGColors.muted, fontSize: 13))),
              ])),
              const Divider(height: 24),
              IntrinsicHeight(child: Row(children: [
                _fact('★ ${m.rating.toStringAsFixed(1)}', '${m.ratingCount} ${l('avis', 'reviews')}'),
                const VerticalDivider(),
                _fact(_eta(m), l('Livraison', 'Delivery')),
                const VerticalDivider(),
                _fact(m.minOrder > 0 ? gnf(m.minOrder, locale: lang) : '—', 'Minimum'),
              ])),
            ])),
          ),
        )),
        SliverToBoxAdapter(child: Padding(
          padding: const EdgeInsets.fromLTRB(18, 14, 18, 0),
          child: TextField(
            decoration: InputDecoration(prefixIcon: const Icon(Icons.search), hintText: l('Rechercher dans le menu', 'Search the menu'),
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(99))),
            onChanged: (v) => setState(() => _q = v.trim().toLowerCase()),
          ),
        )),
        if (_q.isEmpty && popular.length > 2) ...[
          SliverToBoxAdapter(child: Padding(padding: const EdgeInsets.fromLTRB(18, 22, 18, 10),
              child: Text(l('Les plus commandés', 'Most ordered'), style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800)))),
          SliverToBoxAdapter(child: SizedBox(height: 214, child: ListView.separated(
            padding: const EdgeInsets.symmetric(horizontal: 18),
            scrollDirection: Axis.horizontal,
            itemCount: popular.length,
            separatorBuilder: (_, __) => const SizedBox(width: 12),
            itemBuilder: (_, i) {
              final p = popular[i];
              return SizedBox(width: 158, child: Card(
                margin: EdgeInsets.zero,
                clipBehavior: Clip.antiAlias,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
                child: InkWell(onTap: () => _open(p, lang), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  SizedBox(height: 116, child: Stack(fit: StackFit.expand, children: [
                    _Pic(p.imageUrl, radius: 0),
                    if (p.offPercent > 0) Positioned(left: 8, top: 8, child: _offBadge(p.offPercent)),
                    Positioned(right: 8, bottom: 8, child: _addButton(p, lang)),
                  ])),
                  Padding(padding: const EdgeInsets.fromLTRB(11, 9, 11, 0), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(p.name(lang), maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5)),
                    const SizedBox(height: 2),
                    _price(p, lang, stacked: true),
                  ])),
                ])),
              ));
            },
          ))),
        ],
        for (final g in shown) ...[
          SliverToBoxAdapter(child: Padding(padding: const EdgeInsets.fromLTRB(18, 22, 18, 2),
              child: Text(g.$1, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800)))),
          SliverList.separated(
            itemCount: g.$2.length,
            separatorBuilder: (_, __) => const Divider(indent: 18, endIndent: 18, height: 1),
            itemBuilder: (_, i) {
              final p = g.$2[i];
              final desc = p.description(lang) ?? '';
              final hasPic = p.imageUrl != null && !lowData;
              return InkWell(
                onTap: () => _open(p, lang),
                child: Padding(padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Wrap(spacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
                      Text(p.name(lang), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
                      if (p.offPercent > 0) Container(padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                          decoration: BoxDecoration(color: _accentSoft, borderRadius: BorderRadius.circular(99)),
                          child: Text('−${p.offPercent}%', style: const TextStyle(color: _accent, fontWeight: FontWeight.w800, fontSize: 11))),
                    ]),
                    if (desc.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 3), child: Text(desc, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(color: CGColors.muted, fontSize: 12.5))),
                    const SizedBox(height: 6),
                    _price(p, lang),
                    if (p.sold >= 20) Padding(padding: const EdgeInsets.only(top: 4), child: Text('🔥 ${l('Populaire', 'Popular')}', style: const TextStyle(fontSize: 12, color: CGColors.muted))),
                  ])),
                  const SizedBox(width: 14),
                  hasPic
                      ? SizedBox(width: 104, height: 104, child: Stack(clipBehavior: Clip.none, children: [
                          Positioned.fill(child: _Pic(p.imageUrl, radius: 18)),
                          Positioned(right: -6, bottom: -8, child: _addButton(p, lang)),
                        ]))
                      : _addButton(p, lang),
                ])),
              );
            },
          ),
        ],
        if (shown.isEmpty) SliverToBoxAdapter(child: Padding(padding: const EdgeInsets.all(28),
            child: Text(l('Aucun plat ne correspond.', 'No dish matches.'), textAlign: TextAlign.center, style: const TextStyle(color: CGColors.muted)))),
        const SliverToBoxAdapter(child: SizedBox(height: 110)),
      ]),
      floatingActionButtonLocation: FloatingActionButtonLocation.centerFloat,
      floatingActionButton: Cart.count == 0 ? null : Padding(
        padding: const EdgeInsets.symmetric(horizontal: 18),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: CGColors.forest, minimumSize: const Size.fromHeight(56), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18))),
            onPressed: () => context.push('/cart').then((_) { if (mounted) setState(() {}); }),
            child: Row(children: [
              Container(padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2), decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(99)),
                  child: Text('${Cart.count}', style: const TextStyle(color: CGColors.forest, fontWeight: FontWeight.w800))),
              const Spacer(), Text(l('Voir le panier', 'View cart')), const Spacer(), Text(gnf(Cart.subtotal, locale: lang)),
            ]),
          ),
          if (m.minOrder > 0 && Cart.subtotal < m.minOrder) Padding(padding: const EdgeInsets.only(top: 6),
              child: Text('${l('Encore', 'Add')} ${gnf(m.minOrder - Cart.subtotal, locale: lang)} ${l('pour le minimum de commande', 'to reach the minimum order')}',
                  style: const TextStyle(fontSize: 12, color: CGColors.muted))),
        ]),
      ),
    );
  }

  Widget _fact(String value, String label) => Expanded(child: Column(children: [
        Text(value, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14.5)),
        Text(label, style: const TextStyle(fontSize: 11.5, color: CGColors.muted)),
      ]));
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
          for (final e in Cart.items.values) ListTile(
            leading: e.$1.imageUrl == null ? null : SizedBox(width: 46, height: 46, child: _Pic(e.$1.imageUrl, radius: 12)),
            title: Text('${e.$2}× ${e.$1.name(lang)}'),
            trailing: Text(gnf(e.$1.price * e.$2, locale: lang), style: const TextStyle(fontWeight: FontWeight.w700)),
          ),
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
