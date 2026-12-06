import 'package:flutter/material.dart';

import 'l10n.dart';
import 'money.dart';
import 'theme.dart';

const serviceIcons = <String, IconData>{
  'moto_taxi': Icons.two_wheeler,
  'ride_car': Icons.local_taxi,
  'ride_comfort': Icons.directions_car_filled,
  'tricycle': Icons.electric_rickshaw,
  'package': Icons.inventory_2,
  'food': Icons.restaurant,
  'shopping': Icons.shopping_bag,
};

/// Guinea flag tricolour accent (red · yellow · green)
class FlagBar extends StatelessWidget {
  const FlagBar({super.key, this.width = 42});
  final double width;
  @override
  Widget build(BuildContext context) => ClipRRect(
        borderRadius: BorderRadius.circular(4),
        child: SizedBox(width: width, height: 4, child: const Row(children: [
          Expanded(child: ColoredBox(color: CGColors.flagRed)),
          Expanded(child: ColoredBox(color: CGColors.flagYellow)),
          Expanded(child: ColoredBox(color: CGColors.green500)),
        ])),
      );
}

class CGLogo extends StatelessWidget {
  const CGLogo({super.key, this.size = 32, this.light = false});
  final double size;
  final bool light;
  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
        Container(
          width: size, height: size,
          decoration: BoxDecoration(color: light ? Colors.white : CGColors.green500, borderRadius: BorderRadius.circular(size * .3)),
          child: Icon(Icons.navigation_rounded, color: light ? CGColors.forest : Colors.white, size: size * .6),
        ),
        const SizedBox(width: 8),
        Text.rich(TextSpan(children: [
          TextSpan(text: 'Conakry', style: TextStyle(color: light ? Colors.white : CGColors.ink)),
          TextSpan(text: 'Go', style: TextStyle(color: light ? const Color(0xFF7FE0A6) : CGColors.green500)),
        ]), style: TextStyle(fontSize: size * .56, fontWeight: FontWeight.w800, letterSpacing: -0.5)),
      ]);
}

class InitialsAvatar extends StatelessWidget {
  const InitialsAvatar(this.name, {super.key, this.size = 44, this.ring = false, this.checked = false});
  final String name;
  final double size;
  final bool ring;
  final bool checked;
  static const _colors = [Color(0xFF23A35E), Color(0xFFF2A93B), Color(0xFF2F80ED), Color(0xFF9B51E0), Color(0xFFE5484D), Color(0xFF12362A), Color(0xFF0EA5A4)];

  @override
  Widget build(BuildContext context) {
    final initials = name.trim().split(RegExp(r'\s+')).where((p) => p.isNotEmpty).take(2).map((p) => p[0].toUpperCase()).join();
    final color = _colors[name.codeUnits.fold<int>(0, (h, c) => (h * 31 + c) & 0x7fffffff) % _colors.length];
    final avatar = Container(
      width: size, height: size, alignment: Alignment.center,
      decoration: BoxDecoration(color: color, shape: BoxShape.circle,
          border: ring ? Border.all(color: Colors.white, width: 3) : null,
          boxShadow: ring ? const [BoxShadow(color: CGColors.green500, spreadRadius: 2)] : null),
      child: Text(initials, style: TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: size * .38)),
    );
    if (!checked) return avatar;
    return Stack(clipBehavior: Clip.none, children: [
      avatar,
      Positioned(right: -2, top: -2, child: Container(
        width: 20, height: 20, decoration: BoxDecoration(color: CGColors.green500, shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 2)),
        child: const Icon(Icons.check, size: 12, color: Colors.white),
      )),
    ]);
  }
}

class ServiceTile extends StatelessWidget {
  const ServiceTile({super.key, required this.service, required this.onTap});
  final String service;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Material(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        child: InkWell(
          borderRadius: BorderRadius.circular(18),
          onTap: onTap,
          child: Container(
            padding: const EdgeInsets.symmetric(vertical: 14),
            decoration: BoxDecoration(borderRadius: BorderRadius.circular(18), border: Border.all(color: CGColors.line)),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              Container(width: 46, height: 46, decoration: BoxDecoration(color: CGColors.green50, borderRadius: BorderRadius.circular(14)),
                  child: Icon(serviceIcons[service], color: CGColors.green600, size: 26)),
              const SizedBox(height: 6),
              Text(context.tr(service), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5)),
            ]),
          ),
        ),
      );
}

class PayLogo extends StatelessWidget {
  const PayLogo(this.method, {super.key, this.size = 40});
  final String method;
  final double size;
  @override
  Widget build(BuildContext context) {
    final (Color bg, Color fg, Widget child) = switch (method) {
      'orange_money' => (Colors.black, CGColors.orangeMoney, const Text('OM', style: TextStyle(fontWeight: FontWeight.w900, color: CGColors.orangeMoney))),
      'mtn_momo' => (CGColors.mtn, Colors.black, const Text('MoMo', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 11))),
      'wallet' => (CGColors.forest, Colors.white, const Text('CG', style: TextStyle(fontWeight: FontWeight.w900, color: Colors.white))),
      _ => (CGColors.green50, CGColors.green700, const Icon(Icons.payments_outlined, color: CGColors.green700)),
    };
    return Container(width: size, height: size, alignment: Alignment.center, decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(12)),
        child: DefaultTextStyle.merge(style: TextStyle(color: fg), child: child));
  }
}

class SafetyPinCard extends StatelessWidget {
  const SafetyPinCard({super.key, required this.pin});
  final String pin;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(color: CGColors.green50, borderRadius: BorderRadius.circular(16), border: Border.all(color: CGColors.green100)),
        child: Row(children: [
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(context.tr('safety_pin'), style: const TextStyle(fontWeight: FontWeight.w700, color: CGColors.green700, fontSize: 13)),
            Text(context.tr('pin_hint'), style: Theme.of(context).textTheme.bodySmall),
          ])),
          Text(pin, style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w800, letterSpacing: 6, color: CGColors.forest)),
        ]),
      );
}

/// Dark forest "It's a match!" toast (Dribbble reference)
class MatchToast extends StatelessWidget {
  const MatchToast({super.key, required this.driverName});
  final String driverName;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: CGColors.forest, borderRadius: BorderRadius.circular(16), boxShadow: const [BoxShadow(blurRadius: 30, color: Colors.black26, offset: Offset(0, 10))]),
        child: Row(children: [
          InitialsAvatar(driverName, size: 34),
          const SizedBox(width: 12),
          Expanded(child: Text.rich(TextSpan(children: [
            TextSpan(text: '${context.tr('match_title')} ', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800)),
            TextSpan(text: '$driverName ${context.tr('match_body')}', style: const TextStyle(color: Color(0xFFB9D9C8))),
          ]))),
        ]),
      );
}

class WalletCard extends StatelessWidget {
  const WalletCard({super.key, required this.balance, this.onTopUp, this.lang = 'fr'});
  final int balance;
  final VoidCallback? onTopUp;
  final String lang;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(18),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(24),
          gradient: const RadialGradient(center: Alignment.topRight, radius: 1.6, colors: [Color(0xFF2BB36B), Color(0xFF167241), Color(0xFF0F3424)], stops: [0, .45, 1]),
          boxShadow: const [BoxShadow(color: Color(0x59167241), blurRadius: 30, offset: Offset(0, 14))],
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
            Text(context.tr('balance'), style: const TextStyle(color: Color(0xFFC8E8D5), fontSize: 13)),
            const FlagBar(),
          ]),
          const SizedBox(height: 4),
          Text(gnf(balance, locale: lang), style: const TextStyle(color: Colors.white, fontSize: 30, fontWeight: FontWeight.w800, letterSpacing: -0.5)),
          const SizedBox(height: 12),
          Row(children: [
            _chip('Orange Money', Colors.black, CGColors.orangeMoney),
            const SizedBox(width: 6),
            _chip('MTN MoMo', CGColors.mtn, Colors.black),
            const Spacer(),
            if (onTopUp != null)
              FilledButton.icon(
                onPressed: onTopUp,
                style: FilledButton.styleFrom(backgroundColor: Colors.white, foregroundColor: CGColors.forest),
                icon: const Icon(Icons.add, size: 18),
                label: Text(context.tr('top_up')),
              ),
          ]),
        ]),
      );

  Widget _chip(String label, Color bg, Color fg) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(99)),
        child: Text(label, style: TextStyle(color: fg, fontSize: 11.5, fontWeight: FontWeight.w700)),
      );
}

class StarRating extends StatelessWidget {
  const StarRating({super.key, required this.value, required this.onChanged});
  final int value;
  final ValueChanged<int> onChanged;
  @override
  Widget build(BuildContext context) => Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: List.generate(5, (i) => IconButton(
              iconSize: 38,
              onPressed: () => onChanged(i + 1),
              icon: Icon(i < value ? Icons.star_rounded : Icons.star_outline_rounded, color: i < value ? const Color(0xFFF5B400) : const Color(0xFFD5DCD8)),
            )),
      );
}

/// Round action button used in the trip sheet (Your driver · Chat · Safety)
class RoundAction extends StatelessWidget {
  const RoundAction({super.key, required this.icon, required this.label, required this.onTap, this.badge, this.child});
  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final int? badge;
  final Widget? child;
  @override
  Widget build(BuildContext context) => InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(16),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Stack(clipBehavior: Clip.none, children: [
            child ?? Container(width: 54, height: 54, decoration: const BoxDecoration(color: Color(0xFFF3F5F4), shape: BoxShape.circle), child: Icon(icon, color: CGColors.ink2)),
            if (badge != null)
              Positioned(right: -2, top: -2, child: Container(width: 18, height: 18, alignment: Alignment.center,
                  decoration: const BoxDecoration(color: Color(0xFFE5484D), shape: BoxShape.circle),
                  child: Text('$badge', style: const TextStyle(color: Colors.white, fontSize: 10.5, fontWeight: FontWeight.w800)))),
          ]),
          const SizedBox(height: 6),
          Text(label, style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: CGColors.ink2)),
        ]),
      );
}

void showSnack(BuildContext context, String message) =>
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message), behavior: SnackBarBehavior.floating));
