import 'package:conakrygo_core/conakrygo_core.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final session = context.watch<Session>();
    final api = context.read<Api>();
    final u = session.user;
    return Scaffold(
      appBar: AppBar(title: Text(context.tr('profile'))),
      body: ListView(padding: const EdgeInsets.symmetric(horizontal: 18), children: [
        Card(child: ListTile(
          contentPadding: const EdgeInsets.all(14),
          leading: InitialsAvatar(u?.fullName ?? '?', size: 56),
          title: Text(u?.fullName ?? '', style: Theme.of(context).textTheme.titleMedium),
          subtitle: Text(u?.phone ?? ''),
          trailing: Chip(label: Text('★ ${u?.rating ?? '5.0'}')),
        )),
        const SizedBox(height: 12),
        Card(child: Column(children: [
          ListTile(
            leading: const Icon(Icons.language, color: CGColors.green600),
            title: Text(context.tr('language'), style: const TextStyle(fontWeight: FontWeight.w700)),
            trailing: SegmentedButton<String>(
              segments: const [ButtonSegment(value: 'fr', label: Text('FR')), ButtonSegment(value: 'en', label: Text('EN'))],
              selected: {session.lang},
              onSelectionChanged: (s) { session.setLang(s.first); api.patch('/me', {'language': s.first}); },
            ),
          ),
          SwitchListTile(
            secondary: const Icon(Icons.signal_cellular_alt, color: CGColors.green600),
            title: Text(context.tr('low_data'), style: const TextStyle(fontWeight: FontWeight.w700)),
            subtitle: Text(context.tr('low_data_sub')),
            value: session.lowData,
            onChanged: (v) { session.setLowData(v); api.patch('/me', {'lowDataMode': v}); },
          ),
          ListTile(leading: const Icon(Icons.home_outlined, color: CGColors.green600), title: Text(context.tr('my_places'), style: const TextStyle(fontWeight: FontWeight.w700)),
              subtitle: Text(context.tr('my_places_sub')), trailing: const Icon(Icons.chevron_right), onTap: () => context.push('/places')),
          ListTile(leading: const Icon(Icons.schedule, color: CGColors.green600), title: Text(context.tr('reservations'), style: const TextStyle(fontWeight: FontWeight.w700)),
              trailing: const Icon(Icons.chevron_right), onTap: () => context.go('/activity')),
        ])),
        const SizedBox(height: 12),
        Card(color: CGColors.green50, child: ListTile(
          contentPadding: const EdgeInsets.all(14),
          leading: const Icon(Icons.sms_outlined, color: CGColors.green700),
          title: Text('${context.tr('sms_booking')} — ${AppConfig.smsShortcode}', style: const TextStyle(fontWeight: FontWeight.w700)),
          subtitle: const Text('TAXI Kipé A Kaloum\nMOTO Madina A Bambeto DEMAIN 7H30\nCOLIS Madina A Kipé 622123456\nSTATUT · ANNULER · AIDE'),
          onTap: () => launchUrl(Uri.parse('sms:${AppConfig.smsShortcode}')),
        )),
        const SizedBox(height: 12),
        Card(child: ListTile(
          leading: const Icon(Icons.headset_mic_outlined, color: CGColors.green700),
          title: Text(context.tr('call_center'), style: const TextStyle(fontWeight: FontWeight.w700)),
          subtitle: const Text('620 00 00 00 · 6h–23h · Français, Pular, Malinké, Soussou'),
          onTap: () => launchUrl(Uri.parse('tel:${AppConfig.callCenter}')),
        )),
        const SizedBox(height: 16),
        OutlinedButton(onPressed: () => session.signOut(), child: Text(context.tr('logout'))),
        const SizedBox(height: 24),
      ]),
    );
  }
}
