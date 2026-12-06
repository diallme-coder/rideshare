import 'package:conakrygo_core/conakrygo_core.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

class DriverProfileScreen extends StatelessWidget {
  const DriverProfileScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final s = context.watch<Session>();
    final en = s.lang == 'en';
    return Scaffold(
      appBar: AppBar(title: Text(context.tr('profile'))),
      body: ListView(padding: const EdgeInsets.symmetric(horizontal: 18), children: [
        Card(child: ListTile(contentPadding: const EdgeInsets.all(14), leading: InitialsAvatar(s.user?.fullName ?? '?', size: 56),
            title: Text(s.user?.fullName ?? '', style: Theme.of(context).textTheme.titleMedium), subtitle: Text(s.user?.phone ?? ''))),
        const SizedBox(height: 12),
        Card(child: Column(children: [
          ListTile(title: Text(context.tr('language')), trailing: SegmentedButton<String>(
            segments: const [ButtonSegment(value: 'fr', label: Text('FR')), ButtonSegment(value: 'en', label: Text('EN'))],
            selected: {s.lang}, onSelectionChanged: (v) => s.setLang(v.first))),
          SwitchListTile(title: Text(context.tr('low_data')), subtitle: Text(en ? 'GPS every 50 m, simplified map' : 'GPS tous les 50 m, carte simplifiée'), value: s.lowData, onChanged: s.setLowData),
        ])),
        const SizedBox(height: 12),
        Card(child: ListTile(leading: const Icon(Icons.headset_mic_outlined, color: CGColors.green700), title: Text(en ? 'Driver support' : 'Support chauffeurs'),
            subtitle: const Text('620 00 00 00'), onTap: () => launchUrl(Uri.parse('tel:${AppConfig.callCenter}')))),
        const SizedBox(height: 16),
        OutlinedButton(onPressed: s.signOut, child: Text(context.tr('logout'))),
      ]),
    );
  }
}
