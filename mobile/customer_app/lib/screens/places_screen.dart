import 'package:conakrygo_core/conakrygo_core.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import 'map_picker_screen.dart';

/// Icon for a saved place, by kind.
IconData placeIcon(String kind) => switch (kind) {
      'home' => Icons.home_outlined,
      'work' => Icons.work_outline,
      _ => Icons.place_outlined,
    };

/// Loads the customer's places with the home and work slots always present.
Future<List<SavedPlace>> loadPlaces(BuildContext context) async {
  final lang = context.read<Session>().lang;
  final r = await context.read<Api>().get('/me/places');
  final places = [for (final j in r['places'] as List) SavedPlace.fromJson(Map<String, dynamic>.from(j as Map))];
  return SavedPlace.withSlots(places, lang);
}

/// Rename dialog. Returns true when the new name was saved.
Future<bool> renamePlace(BuildContext context, SavedPlace place) async {
  final api = context.read<Api>();
  final ctrl = TextEditingController(text: place.label);
  final saved = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(ctx.tr('rename')),
      content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (place.address != null) Text(place.address!, style: const TextStyle(color: CGColors.muted, fontSize: 13)),
        const SizedBox(height: 12),
        TextField(controller: ctrl, autofocus: true, maxLength: 40, textCapitalization: TextCapitalization.sentences),
      ]),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(ctx.tr('cancel'))),
        FilledButton(
          onPressed: () async {
            final name = ctrl.text.trim();
            if (name.isEmpty) return;
            try {
              await api.patch('/me/places/${place.id}', {'label': name});
              if (ctx.mounted) Navigator.pop(ctx, true);
            } on ApiException catch (e) {
              if (ctx.mounted) showSnack(ctx, e.message);
            }
          },
          child: Text(ctx.tr('save')),
        ),
      ],
    ),
  );
  ctrl.dispose();
  if (saved == true && context.mounted) showSnack(context, context.tr('name_saved'));
  return saved == true;
}

/// Home, work and other saved places: set an address, rename, move, clear or delete.
class PlacesScreen extends StatefulWidget {
  const PlacesScreen({super.key});
  @override
  State<PlacesScreen> createState() => _PlacesScreenState();
}

class _PlacesScreenState extends State<PlacesScreen> {
  List<SavedPlace>? _places;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final places = await loadPlaces(context);
      if (mounted) setState(() => _places = places);
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message);
    }
  }

  Future<void> _pick(String target) async {
    final created = await context.push<SavedPlace>('/places/pick/$target');
    await _load();
    // A brand-new place gets its name right away ("Chez Tata", "École des enfants"…)
    if (created != null && created.kind == 'other' && mounted && await renamePlace(context, created)) await _load();
  }

  Future<void> _delete(SavedPlace p) async {
    final slot = p.kind != 'other';
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(ctx.tr(slot ? 'clear_address_q' : 'delete_place_q')),
        content: Text('${p.label} · ${p.address ?? ''}'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(ctx.tr('cancel'))),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: CGColors.flagRed),
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(ctx.tr(slot ? 'clear' : 'delete')),
          ),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    try {
      await context.read<Api>().delete('/me/places/${p.id}');
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message);
    }
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    final places = _places;
    return Scaffold(
      appBar: AppBar(title: Text(context.tr('my_places'))),
      body: places == null
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(padding: const EdgeInsets.symmetric(horizontal: 18), children: [
                Text(context.tr('places_intro'), style: const TextStyle(color: CGColors.muted, fontSize: 13.5)),
                const SizedBox(height: 12),
                Card(child: Column(children: [
                  for (final p in places)
                    ListTile(
                      leading: Container(
                        width: 40, height: 40,
                        decoration: BoxDecoration(color: CGColors.green50, borderRadius: BorderRadius.circular(12)),
                        child: Icon(placeIcon(p.kind), color: CGColors.green700, size: 21),
                      ),
                      title: Text(p.label, style: const TextStyle(fontWeight: FontWeight.w700)),
                      subtitle: Text(p.isEmpty ? context.tr('no_address') : p.address!, maxLines: 1, overflow: TextOverflow.ellipsis),
                      trailing: p.isEmpty
                          ? const Icon(Icons.chevron_right)
                          : Row(mainAxisSize: MainAxisSize.min, children: [
                              IconButton(tooltip: context.tr('rename'), icon: const Icon(Icons.edit_outlined, size: 20),
                                  onPressed: () async { if (await renamePlace(context, p)) await _load(); }),
                              IconButton(tooltip: context.tr('delete'), icon: const Icon(Icons.delete_outline, size: 20), onPressed: () => _delete(p)),
                            ]),
                      onTap: () => _pick(p.isEmpty ? p.kind : p.id!), // set the address, or move the place
                    ),
                ])),
                const SizedBox(height: 12),
                OutlinedButton.icon(onPressed: () => _pick('new'), icon: const Icon(Icons.add), label: Text(context.tr('add_place'))),
                const SizedBox(height: 24),
              ]),
            ),
    );
  }
}

/// Address picker for saved places. [target] is 'home', 'work', 'new' or a place id.
/// Pops with the saved [SavedPlace].
class PlacePickerScreen extends StatefulWidget {
  const PlacePickerScreen({super.key, required this.target});
  final String target;
  @override
  State<PlacePickerScreen> createState() => _PlacePickerScreenState();
}

class _PlacePickerScreenState extends State<PlacePickerScreen> {
  List<Map<String, dynamic>> _results = [];
  bool _saving = false;

  bool get _isSlot => widget.target == 'home' || widget.target == 'work';

  @override
  void initState() {
    super.initState();
    _search('');
  }

  Future<void> _search(String q) async {
    try {
      final r = await context.read<Api>().get('/landmarks', query: q.isEmpty ? null : {'q': q});
      if (mounted) setState(() => _results = List<Map<String, dynamic>>.from(r['landmarks'] as List));
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message);
    }
  }

  Future<void> _chooseOnMap(String title) async {
    LatLngAddress? start;
    try {
      final places = await loadPlaces(context);
      final current = places.where((p) => !p.isEmpty && (p.id == widget.target || p.kind == widget.target));
      if (current.isNotEmpty) start = current.first.toLatLngAddress();
    } on ApiException {
      // start from the city centre
    }
    if (!mounted) return;
    final spot = await context.push<LatLngAddress>('/map-pick', extra: MapPickArgs(title: title, start: start));
    if (spot != null && mounted) await _save(spot);
  }

  Future<void> _choose(Map<String, dynamic> landmark) => _save(LatLngAddress.fromLandmark(landmark));

  Future<void> _save(LatLngAddress chosen) async {
    if (_saving) return;
    setState(() => _saving = true);
    final api = context.read<Api>();
    final spot = chosen.toJson();
    try {
      final Map<String, dynamic> r;
      if (_isSlot) {
        r = await api.post('/me/places', {'kind': widget.target, ...spot});
      } else if (widget.target == 'new') {
        final name = spot['address'] as String;
        r = await api.post('/me/places', {'kind': 'other', 'label': name.length > 40 ? name.substring(0, 40) : name, ...spot});
      } else {
        r = await api.patch('/me/places/${widget.target}', spot);
      }
      if (!mounted) return;
      showSnack(context, context.tr('address_saved'));
      context.pop(SavedPlace.fromJson(Map<String, dynamic>.from(r['place'] as Map)));
    } on ApiException catch (e) {
      if (mounted) {
        showSnack(context, e.message);
        setState(() => _saving = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final lang = context.watch<Session>().lang;
    final title = _isSlot
        ? '${context.tr('address')} · ${SavedPlace.slotName(widget.target, lang)}'
        : context.tr(widget.target == 'new' ? 'new_place' : 'change_address');
    return Scaffold(
      appBar: AppBar(title: Text(title)),
      body: ListView(padding: const EdgeInsets.symmetric(horizontal: 18), children: [
        Card(child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
          child: TextField(
            autofocus: true,
            onChanged: _search,
            decoration: InputDecoration(prefixIcon: const Icon(Icons.search), hintText: context.tr('search_address'), border: InputBorder.none),
          ),
        )),
        if (_saving) const LinearProgressIndicator(),
        const SizedBox(height: 14),
        ChooseOnMapTile(onTap: () => _chooseOnMap(title)),
        const SizedBox(height: 4),
        Card(child: Column(children: [
          for (final l in _results)
            ListTile(
              leading: Container(width: 36, height: 36, decoration: BoxDecoration(color: const Color(0xFFF1F4F2), borderRadius: BorderRadius.circular(12)), child: const Icon(Icons.place_outlined, size: 20)),
              title: Text(l['name'] as String, style: const TextStyle(fontWeight: FontWeight.w700)),
              subtitle: const Text('Conakry'),
              onTap: () => _choose(l),
            ),
        ])),
      ]),
    );
  }
}
