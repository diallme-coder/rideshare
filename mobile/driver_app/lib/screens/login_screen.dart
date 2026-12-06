import 'package:conakrygo_core/conakrygo_core.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});
  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _phone = TextEditingController();
  final _code = TextEditingController();
  bool _sent = false;

  Future<void> _submit() async {
    final api = context.read<Api>();
    final session = context.read<Session>();
    try {
      final phone = normalizeGuineaPhone(_phone.text);
      if (phone == null) throw ApiException('PHONE', 'Numéro invalide');
      if (!_sent) {
        final r = await api.post('/auth/otp/request', {'phone': phone});
        if (r['devCode'] != null) _code.text = r['devCode'] as String;
        setState(() => _sent = true);
        return;
      }
      await session.signIn(await api.post('/auth/otp/verify', {'phone': phone, 'code': _code.text.trim(), 'role': 'driver', 'language': session.lang}));
      if (mounted) {
        context.read<Realtime>().connect();
        Push.register(api, app: 'driver').catchError((_) {});
      }
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final en = context.watch<Session>().lang == 'en';
    return Scaffold(
      backgroundColor: CGColors.forest,
      body: SafeArea(child: ListView(padding: const EdgeInsets.all(22), children: [
        const Align(alignment: Alignment.centerLeft, child: CGLogo(size: 40, light: true)),
        const SizedBox(height: 14),
        Align(alignment: Alignment.centerLeft, child: Chip(label: Text(en ? 'DRIVER' : 'CHAUFFEUR'), backgroundColor: CGColors.flagYellow)),
        const SizedBox(height: 36),
        Text(en ? 'Drive, deliver and earn every day in Conakry.' : 'Conduisez, livrez et gagnez chaque jour à Conakry.',
            style: const TextStyle(color: Colors.white, fontSize: 30, fontWeight: FontWeight.w800, height: 1.15)),
        const SizedBox(height: 10),
        Text(en ? 'Paid daily by Orange Money or MTN MoMo.' : 'Payé chaque jour par Orange Money ou MTN MoMo.', style: const TextStyle(color: Color(0xFFB9D9C8))),
        const SizedBox(height: 60),
        TextField(controller: _phone, keyboardType: TextInputType.phone, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700),
            decoration: const InputDecoration(prefixText: '+224 ', hintText: '622 20 00 01')),
        if (_sent) ...[
          const SizedBox(height: 12),
          TextField(controller: _code, keyboardType: TextInputType.number, maxLength: 6, textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w800, letterSpacing: 10), decoration: const InputDecoration(counterText: '')),
        ],
        const SizedBox(height: 14),
        ElevatedButton(onPressed: _submit, child: Text(context.tr(_sent ? 'verify' : 'send_code'))),
      ])),
    );
  }
}
