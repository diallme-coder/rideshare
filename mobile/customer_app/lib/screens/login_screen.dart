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
  bool _codeSent = false;
  bool _busy = false;

  Future<void> _submit() async {
    final api = context.read<Api>();
    final session = context.read<Session>();
    setState(() => _busy = true);
    try {
      if (!_codeSent) {
        final phone = normalizeGuineaPhone(_phone.text);
        if (phone == null) throw ApiException('PHONE', session.lang == 'en' ? 'Invalid number (e.g. 622 12 34 56)' : 'Numéro invalide (ex : 622 12 34 56)');
        final r = await api.post('/auth/otp/request', {'phone': phone, 'language': session.lang});
        if (r['devCode'] != null) _code.text = r['devCode'] as String;
        setState(() => _codeSent = true);
      } else {
        final r = await api.post('/auth/otp/verify', {'phone': normalizeGuineaPhone(_phone.text), 'code': _code.text.trim(), 'role': 'customer', 'language': session.lang});
        await session.signIn(r);
        if (!mounted) return;
        context.read<Realtime>().connect();
        Push.register(api, app: 'customer').catchError((_) {});
      }
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final session = context.watch<Session>();
    return Scaffold(
      body: Container(
        decoration: const BoxDecoration(gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Color(0xFFE3F4EA), CGColors.bg], stops: [0, .6])),
        child: SafeArea(
          child: ListView(padding: const EdgeInsets.fromLTRB(22, 32, 22, 22), children: [
            const Align(alignment: Alignment.centerLeft, child: CGLogo(size: 40)),
            const SizedBox(height: 40),
            const FlagBar(),
            const SizedBox(height: 14),
            Text(context.tr('welcome'), style: const TextStyle(fontSize: 32, fontWeight: FontWeight.w800, height: 1.1, letterSpacing: -0.6)),
            const SizedBox(height: 8),
            Text(context.tr('welcome_sub'), style: const TextStyle(fontSize: 16, color: CGColors.muted)),
            const SizedBox(height: 26),
            Row(children: [
              for (final s in ['moto_taxi', 'ride_car', 'package']) ...[
                Expanded(child: ServiceTile(service: s, onTap: () {})),
                if (s != 'package') const SizedBox(width: 10),
              ],
            ]),
            const SizedBox(height: 26),
            Text(context.tr('phone_number'), style: const TextStyle(fontWeight: FontWeight.w600, color: CGColors.ink2)),
            const SizedBox(height: 6),
            TextField(
              controller: _phone,
              keyboardType: TextInputType.phone,
              style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700, letterSpacing: 1),
              decoration: const InputDecoration(prefixText: '🇬🇳 +224  ', hintText: '622 12 34 56'),
            ),
            if (_codeSent) ...[
              const SizedBox(height: 12),
              TextField(controller: _code, keyboardType: TextInputType.number, maxLength: 6, textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w800, letterSpacing: 10), decoration: const InputDecoration(counterText: '', hintText: '••••••')),
            ],
            const SizedBox(height: 16),
            ElevatedButton(onPressed: _busy ? null : _submit, child: Text(context.tr(_codeSent ? 'verify' : 'send_code'))),
            const SizedBox(height: 20),
            Center(child: SegmentedButton<String>(
              segments: const [ButtonSegment(value: 'fr', label: Text('Français')), ButtonSegment(value: 'en', label: Text('English'))],
              selected: {session.lang},
              onSelectionChanged: (s) => session.setLang(s.first),
            )),
            const SizedBox(height: 14),
            Text('${context.tr('sms_booking')} : TAXI Kipé A Kaloum → ${AppConfig.smsShortcode}', textAlign: TextAlign.center, style: Theme.of(context).textTheme.bodySmall),
          ]),
        ),
      ),
    );
  }
}
