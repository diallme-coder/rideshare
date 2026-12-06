import 'package:intl/intl.dart';

/// Guinean franc formatting. GNF has no minor unit; fares are rounded to 500 GNF server-side.
String gnf(num amount, {String locale = 'fr'}) {
  final f = NumberFormat.decimalPattern(locale == 'en' ? 'en_GB' : 'fr_FR');
  return '${f.format(amount.round()).replaceAll(' ', ' ').replaceAll(' ', ' ')} GNF';
}

/// Normalise a Guinean mobile number to E.164 (+2246XXXXXXXX). Returns null if invalid.
String? normalizeGuineaPhone(String input) {
  var d = input.replaceAll(RegExp(r'[^\d+]'), '');
  if (d.startsWith('+')) d = d.substring(1);
  if (d.startsWith('00')) d = d.substring(2);
  if (d.startsWith('224')) d = d.substring(3);
  if (d.length == 10 && d.startsWith('0')) d = d.substring(1);
  return RegExp(r'^6\d{8}$').hasMatch(d) ? '+224$d' : null;
}
