import 'package:flutter/material.dart';

/// ConakryGo design tokens — white surfaces, emerald green, forest toasts,
/// Guinea flag accents (red · yellow · green). Mirrors web/shared/styles.css.
class CGColors {
  static const green50 = Color(0xFFEAF7EF);
  static const green100 = Color(0xFFD3EFDD);
  static const green400 = Color(0xFF3DBB74);
  static const green500 = Color(0xFF23A35E);
  static const green600 = Color(0xFF1D8D50);
  static const green700 = Color(0xFF167241);
  static const forest = Color(0xFF12362A);
  static const forest2 = Color(0xFF1B4A39);
  static const ink = Color(0xFF0E1A14);
  static const ink2 = Color(0xFF33423A);
  static const muted = Color(0xFF6E7C74);
  static const line = Color(0xFFE6ECE8);
  static const bg = Color(0xFFF5F7F4);
  static const amber = Color(0xFFF2A93B);
  static const flagRed = Color(0xFFCE1126);
  static const flagYellow = Color(0xFFFCD116);
  static const orangeMoney = Color(0xFFFF7900);
  static const mtn = Color(0xFFFFCB05);
}

class CGTheme {
  static ThemeData light() {
    final base = ThemeData(
      useMaterial3: true,
      colorScheme: ColorScheme.fromSeed(seedColor: CGColors.green500, primary: CGColors.green500, surface: Colors.white),
      scaffoldBackgroundColor: CGColors.bg,
    );
    return base.copyWith(
      textTheme: base.textTheme.apply(bodyColor: CGColors.ink, displayColor: CGColors.ink).copyWith(
            headlineMedium: const TextStyle(fontSize: 26, fontWeight: FontWeight.w800, letterSpacing: -0.5, color: CGColors.ink),
            titleLarge: const TextStyle(fontSize: 21, fontWeight: FontWeight.w800, letterSpacing: -0.4, color: CGColors.ink),
            titleMedium: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: CGColors.ink),
            bodySmall: const TextStyle(fontSize: 13, color: CGColors.muted),
          ),
      appBarTheme: const AppBarTheme(backgroundColor: CGColors.bg, elevation: 0, foregroundColor: CGColors.ink, centerTitle: false,
          titleTextStyle: TextStyle(fontSize: 19, fontWeight: FontWeight.w800, color: CGColors.ink)),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: CGColors.green500, foregroundColor: Colors.white, minimumSize: const Size.fromHeight(52), elevation: 0,
          shape: const StadiumBorder(), textStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(minimumSize: const Size(0, 52), shape: const StadiumBorder(), foregroundColor: CGColors.ink,
            side: const BorderSide(color: CGColors.line, width: 1.5), textStyle: const TextStyle(fontWeight: FontWeight.w700)),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true, fillColor: Colors.white, contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: CGColors.line, width: 1.5)),
        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: CGColors.line, width: 1.5)),
        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: CGColors.green400, width: 1.5)),
      ),
      cardTheme: CardThemeData(color: Colors.white, elevation: 0, margin: EdgeInsets.zero, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20))),
      bottomSheetTheme: const BottomSheetThemeData(backgroundColor: Colors.white, showDragHandle: true,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(28)))),
      navigationBarTheme: NavigationBarThemeData(backgroundColor: Colors.white, indicatorColor: CGColors.green50,
          labelTextStyle: WidgetStateProperty.all(const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600))),
      chipTheme: ChipThemeData(backgroundColor: Colors.white, selectedColor: CGColors.green50, side: const BorderSide(color: CGColors.line),
          shape: const StadiumBorder(), labelStyle: const TextStyle(fontWeight: FontWeight.w600, color: CGColors.ink)),
    );
  }

  /// Google Maps JSON style matching the Dribbble-inspired light map (beige/yellow roads, soft parks).
  static const mapStyle = '''
[{"elementType":"geometry","stylers":[{"color":"#EEF1EC"}]},{"elementType":"labels.icon","stylers":[{"visibility":"off"}]},
{"elementType":"labels.text.fill","stylers":[{"color":"#6E7C74"}]},{"elementType":"labels.text.stroke","stylers":[{"color":"#F5F7F4"}]},
{"featureType":"poi","stylers":[{"visibility":"off"}]},{"featureType":"poi.park","elementType":"geometry","stylers":[{"visibility":"on"},{"color":"#D7EBDD"}]},
{"featureType":"road","elementType":"geometry","stylers":[{"color":"#FFFFFF"}]},{"featureType":"road.arterial","elementType":"geometry","stylers":[{"color":"#FBE9B7"}]},
{"featureType":"road.highway","elementType":"geometry","stylers":[{"color":"#F6D27A"}]},{"featureType":"transit","stylers":[{"visibility":"off"}]},
{"featureType":"water","elementType":"geometry","stylers":[{"color":"#CFE3EE"}]}]
''';

  /// Address picker: same look, but places (mosques, schools, markets, pharmacies) stay visible,
  /// since that is how people find a spot in Conakry.
  static const pickerMapStyle = '''
[{"elementType":"geometry","stylers":[{"color":"#EEF1EC"}]},
{"elementType":"labels.text.fill","stylers":[{"color":"#6E7C74"}]},{"elementType":"labels.text.stroke","stylers":[{"color":"#F5F7F4"}]},
{"featureType":"poi.park","elementType":"geometry","stylers":[{"color":"#D7EBDD"}]},
{"featureType":"road","elementType":"geometry","stylers":[{"color":"#FFFFFF"}]},{"featureType":"road.arterial","elementType":"geometry","stylers":[{"color":"#FBE9B7"}]},
{"featureType":"road.highway","elementType":"geometry","stylers":[{"color":"#F6D27A"}]},{"featureType":"transit","stylers":[{"visibility":"off"}]},
{"featureType":"water","elementType":"geometry","stylers":[{"color":"#CFE3EE"}]}]
''';
}
