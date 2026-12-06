import 'package:conakrygo_core/conakrygo_core.dart';
import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:go_router/go_router.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';
import 'package:provider/provider.dart';

/// Arguments for `/map-pick` (passed as GoRouter `extra`).
class MapPickArgs {
  const MapPickArgs({required this.title, this.start});
  final String title;
  final LatLngAddress? start;
}

/// "Choose on the map" row shown above address search results (hidden in data-saver mode).
class ChooseOnMapTile extends StatelessWidget {
  const ChooseOnMapTile({super.key, required this.onTap});
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    if (context.watch<Session>().lowData) return const SizedBox.shrink();
    return Card(child: ListTile(
      leading: Container(
        width: 36, height: 36,
        decoration: BoxDecoration(color: CGColors.green50, borderRadius: BorderRadius.circular(12)),
        child: const Icon(Icons.map_outlined, color: CGColors.green700, size: 20),
      ),
      title: Text(context.tr('choose_on_map'), style: const TextStyle(fontWeight: FontWeight.w700)),
      subtitle: Text(context.tr('choose_on_map_sub')),
      trailing: const Icon(Icons.chevron_right),
      onTap: onTap,
    ));
  }
}

/// Pick a spot by moving the map under a fixed centre pointer. Pops with the chosen [LatLngAddress].
class MapPickerScreen extends StatefulWidget {
  const MapPickerScreen({super.key, required this.args});
  final MapPickArgs args;
  @override
  State<MapPickerScreen> createState() => _MapPickerScreenState();
}

class _MapPickerScreenState extends State<MapPickerScreen> {
  GoogleMapController? _ctrl;
  late LatLng _center = LatLng(
    widget.args.start?.lat ?? AppConfig.defaultLat,
    widget.args.start?.lng ?? AppConfig.defaultLng,
  );
  LatLngAddress? _spot;
  String? _near;
  bool _moving = false;
  int _seq = 0;

  void _onMoveStarted() => setState(() {
        _seq++;
        _moving = true;
        _spot = null;
        _near = null;
      });

  Future<void> _onIdle() async {
    final mine = ++_seq;
    final c = _center;
    setState(() => _moving = false);
    final session = context.read<Session>();
    try {
      final r = await context.read<Api>().get('/locate', query: {
        'lat': c.latitude.toStringAsFixed(6),
        'lng': c.longitude.toStringAsFixed(6),
        'lang': session.lang,
      });
      if (!mounted || mine != _seq) return; // the map moved again meanwhile
      final address = r['address'] as String;
      final landmark = r['landmark'] as String?;
      final dist = (r['landmarkDistanceM'] as num?)?.toInt() ?? 0;
      setState(() {
        _spot = LatLngAddress(
          lat: double.parse(c.latitude.toStringAsFixed(6)),
          lng: double.parse(c.longitude.toStringAsFixed(6)),
          address: address,
          landmark: landmark,
        );
        _near = landmark == null || landmark == address
            ? 'Conakry'
            : '${session.lang == 'en' ? 'Landmark' : 'Repère'} : $landmark · ${dist < 1000 ? '$dist m' : '${(dist / 1000).toStringAsFixed(1)} km'}';
      });
    } on ApiException catch (e) {
      if (mounted && mine == _seq) setState(() => _near = e.message);
    }
  }

  Future<void> _goToMyLocation() async {
    try {
      var perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied) perm = await Geolocator.requestPermission();
      if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) {
        if (mounted) showSnack(context, context.tr('location_denied'));
        return;
      }
      final pos = await Geolocator.getCurrentPosition();
      await _ctrl?.animateCamera(CameraUpdate.newLatLngZoom(LatLng(pos.latitude, pos.longitude), 17));
    } catch (_) {
      if (mounted) showSnack(context, context.tr('location_denied'));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.args.title),
        actions: [IconButton(tooltip: context.tr('my_location'), icon: const Icon(Icons.my_location), onPressed: _goToMyLocation)],
      ),
      body: Column(children: [
        Expanded(
          child: Stack(alignment: Alignment.center, children: [
            GoogleMap(
              initialCameraPosition: CameraPosition(target: _center, zoom: 16),
              style: CGTheme.pickerMapStyle,
              myLocationButtonEnabled: false,
              zoomControlsEnabled: false,
              mapToolbarEnabled: false,
              onMapCreated: (c) => _ctrl = c,
              onCameraMoveStarted: _onMoveStarted,
              onCameraMove: (pos) => _center = pos.target,
              onCameraIdle: _onIdle,
            ),
            // Fixed pointer: its tip marks the map centre; it lifts while the map moves
            IgnorePointer(
              child: AnimatedSlide(
                duration: const Duration(milliseconds: 180),
                offset: Offset(0, _moving ? -0.68 : -0.5),
                child: const Icon(Icons.location_on, size: 56, color: CGColors.forest),
              ),
            ),
            IgnorePointer(
              child: Container(width: 12, height: 5, decoration: BoxDecoration(color: Colors.black26, borderRadius: BorderRadius.circular(6))),
            ),
          ]),
        ),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(18, 14, 18, 14),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(context.tr('move_map_hint').toUpperCase(),
                  style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, letterSpacing: .6, color: CGColors.muted)),
              const SizedBox(height: 10),
              Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Icon(Icons.place_outlined, color: CGColors.green700),
                const SizedBox(width: 10),
                Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(_spot?.address ?? '…', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
                  if (_near != null) Text(_near!, style: const TextStyle(color: CGColors.muted, fontSize: 13)),
                ])),
              ]),
              const SizedBox(height: 14),
              SizedBox(
                width: double.infinity,
                child: FilledButton(
                  onPressed: _spot == null ? null : () => context.pop(_spot),
                  child: Text(context.tr('confirm_address')),
                ),
              ),
            ]),
          ),
        ),
      ]),
    );
  }
}
