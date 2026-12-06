import 'package:conakrygo_core/conakrygo_core.dart';
import 'package:flutter/material.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';
import 'package:provider/provider.dart';

/// Styled Google Map with pickup/dropoff/driver markers and the green route.
/// In data-saver mode a lightweight placeholder replaces the tile map (no tile downloads).
class CGMap extends StatefulWidget {
  const CGMap({super.key, this.pickup, this.dropoff, this.driver, this.polyline, this.bottomPadding = 320, this.nearbyDrivers = const []});
  final LatLng? pickup;
  final LatLng? dropoff;
  final LatLng? driver;
  final String? polyline;
  final double bottomPadding;
  final List<LatLng> nearbyDrivers;

  @override
  State<CGMap> createState() => _CGMapState();
}

class _CGMapState extends State<CGMap> {
  GoogleMapController? _ctrl;

  @override
  void didUpdateWidget(CGMap old) {
    super.didUpdateWidget(old);
    _fit();
  }

  void _fit() {
    final pts = [widget.pickup, widget.dropoff, widget.driver].whereType<LatLng>().toList();
    if (_ctrl == null || pts.isEmpty) return;
    if (pts.length == 1) {
      _ctrl!.animateCamera(CameraUpdate.newLatLngZoom(pts.first, 15));
      return;
    }
    final sw = LatLng(pts.map((p) => p.latitude).reduce((a, b) => a < b ? a : b), pts.map((p) => p.longitude).reduce((a, b) => a < b ? a : b));
    final ne = LatLng(pts.map((p) => p.latitude).reduce((a, b) => a > b ? a : b), pts.map((p) => p.longitude).reduce((a, b) => a > b ? a : b));
    _ctrl!.animateCamera(CameraUpdate.newLatLngBounds(LatLngBounds(southwest: sw, northeast: ne), 70));
  }

  @override
  Widget build(BuildContext context) {
    if (context.watch<Session>().lowData) {
      return Container(
        color: const Color(0xFFEEF1EC),
        alignment: Alignment.center,
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          const Icon(Icons.map_outlined, size: 48, color: CGColors.muted),
          const SizedBox(height: 6),
          Text(context.tr('low_data'), style: Theme.of(context).textTheme.bodySmall),
        ]),
      );
    }
    final route = widget.polyline != null
        ? decodePolyline(widget.polyline!)
        : (widget.pickup != null && widget.dropoff != null ? [widget.pickup!, widget.dropoff!] : <LatLng>[]);
    return GoogleMap(
      initialCameraPosition: CameraPosition(target: widget.pickup ?? const LatLng(AppConfig.defaultLat, AppConfig.defaultLng), zoom: 14),
      style: CGTheme.mapStyle,
      myLocationEnabled: true,
      myLocationButtonEnabled: false,
      zoomControlsEnabled: false,
      mapToolbarEnabled: false,
      padding: EdgeInsets.only(bottom: widget.bottomPadding, top: 60),
      onMapCreated: (c) { _ctrl = c; _fit(); },
      markers: {
        if (widget.pickup != null) Marker(markerId: const MarkerId('pickup'), position: widget.pickup!, icon: BitmapDescriptor.defaultMarkerWithHue(BitmapDescriptor.hueGreen)),
        if (widget.dropoff != null) Marker(markerId: const MarkerId('dropoff'), position: widget.dropoff!, icon: BitmapDescriptor.defaultMarkerWithHue(BitmapDescriptor.hueAzure)),
        if (widget.driver != null) Marker(markerId: const MarkerId('driver'), position: widget.driver!, icon: BitmapDescriptor.defaultMarkerWithHue(BitmapDescriptor.hueOrange)),
        for (var i = 0; i < widget.nearbyDrivers.length; i++)
          Marker(markerId: MarkerId('near$i'), position: widget.nearbyDrivers[i], alpha: .8, icon: BitmapDescriptor.defaultMarkerWithHue(BitmapDescriptor.hueGreen)),
      },
      polylines: {
        if (route.length > 1) ...{
          Polyline(polylineId: const PolylineId('shadow'), points: route, color: const Color(0x4012362A), width: 9),
          Polyline(polylineId: const PolylineId('route'), points: route, color: CGColors.green500, width: 5),
        },
      },
    );
  }
}

/// Google encoded polyline → points
List<LatLng> decodePolyline(String s) {
  final out = <LatLng>[];
  var index = 0, lat = 0, lng = 0;
  while (index < s.length) {
    var b = 0, shift = 0, result = 0;
    do { b = s.codeUnitAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    lat += (result & 1) != 0 ? ~(result >> 1) : (result >> 1);
    shift = 0; result = 0;
    do { b = s.codeUnitAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    lng += (result & 1) != 0 ? ~(result >> 1) : (result >> 1);
    out.add(LatLng(lat / 1e5, lng / 1e5));
  }
  return out;
}
