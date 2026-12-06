import 'package:conakrygo_core/conakrygo_core.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

/// "Report a problem" on a past trip: the complaint is attached to the trip and the driver concerned
/// can read it in their trip details (safety reports are reviewed by support first).
Future<void> reportIssue(BuildContext context, Map<String, dynamic> trip) async {
  final lang = context.read<Session>().lang;
  final api = context.read<Api>();
  const cats = [
    ('overcharge', 'Prix incorrect', 'Wrong fare'),
    ('lost_item', 'Objet perdu', 'Lost item'),
    ('driver_behavior', 'Comportement du chauffeur', 'Driver behaviour'),
    ('safety', 'Sécurité', 'Safety'),
    ('other', 'Autre', 'Other'),
  ];
  var cat = cats.first.$1;
  final desc = TextEditingController();
  final sent = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    builder: (ctx) => StatefulBuilder(builder: (ctx, setSt) => Padding(
      padding: EdgeInsets.fromLTRB(18, 18, 18, 18 + MediaQuery.of(ctx).viewInsets.bottom),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(ctx.tr('report_issue'), style: Theme.of(ctx).textTheme.titleLarge),
        const SizedBox(height: 10),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final c in cats) ChoiceChip(label: Text(lang == 'en' ? c.$3 : c.$2), selected: cat == c.$1, onSelected: (_) => setSt(() => cat = c.$1)),
        ]),
        const SizedBox(height: 12),
        TextField(controller: desc, minLines: 3, maxLines: 6, maxLength: 2000, decoration: InputDecoration(hintText: ctx.tr('describe_issue'))),
        SizedBox(width: double.infinity, child: FilledButton(
          onPressed: () async {
            if (desc.text.trim().length < 10) {
              showSnack(ctx, lang == 'en' ? 'Please describe it in a few words' : 'Décrivez-le en quelques mots');
              return;
            }
            try {
              await api.post('/disputes', {'tripId': trip['id'], 'category': cat, 'description': desc.text.trim()});
              if (ctx.mounted) Navigator.pop(ctx, true);
            } on ApiException catch (e) {
              if (ctx.mounted) showSnack(ctx, e.message);
            }
          },
          child: Text(ctx.tr('send')),
        )),
      ]),
    )),
  );
  desc.dispose();
  if (sent == true && context.mounted) showSnack(context, context.tr('issue_sent'));
}
