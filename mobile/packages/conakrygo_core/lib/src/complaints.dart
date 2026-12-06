import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import 'api_client.dart';
import 'session.dart';
import 'theme.dart';
import 'widgets.dart';

/// Complaints attached to a trip or order, as returned by GET /trips/:id or /orders/:id (`complaints`).
/// Same card in the customer and driver apps: the complaint, support replies meant for this person,
/// their own messages and a reply box. A driver's reply is read by support, not by the customer.
class ComplaintsCard extends StatefulWidget {
  const ComplaintsCard({super.key, required this.complaints, this.onChanged});
  final List<Map<String, dynamic>> complaints;
  final VoidCallback? onChanged;

  @override
  State<ComplaintsCard> createState() => _ComplaintsCardState();
}

class _ComplaintsCardState extends State<ComplaintsCard> {
  final _boxes = <String, TextEditingController>{};
  final _sending = <String>{};

  @override
  void dispose() {
    for (final c in _boxes.values) {
      c.dispose();
    }
    super.dispose();
  }

  TextEditingController _box(String id) => _boxes.putIfAbsent(id, TextEditingController.new);

  Future<void> _send(String id, String lang) async {
    final text = _box(id).text.trim();
    if (text.isEmpty) return;
    setState(() => _sending.add(id));
    try {
      await context.read<Api>().post('/disputes/$id/messages', {'body': text});
      _box(id).clear();
      if (mounted) showSnack(context, lang == 'en' ? 'Sent to support' : 'Envoyé au support');
      widget.onChanged?.call();
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message);
    } finally {
      if (mounted) setState(() => _sending.remove(id));
    }
  }

  static const _status = {
    'open': ('En cours d\'examen', 'Under review', CGColors.amber),
    'investigating': ('En cours d\'examen', 'Under review', CGColors.amber),
    'awaiting_reply': ('Réponse attendue', 'Reply needed', CGColors.amber),
    'escalated': ('Escaladée', 'Escalated', CGColors.flagRed),
    'resolved': ('Résolue', 'Resolved', CGColors.green600),
    'rejected': ('Clôturée', 'Closed', CGColors.muted),
  };

  @override
  Widget build(BuildContext context) {
    if (widget.complaints.isEmpty) return const SizedBox.shrink();
    final lang = context.watch<Session>().lang;
    String l(String fr, String en) => lang == 'en' ? en : fr;
    return Card(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18), side: const BorderSide(color: Color(0xFFF6D9A8), width: 1.5)),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            const Icon(Icons.flag_outlined, color: Color(0xFFB8761A), size: 20),
            const SizedBox(width: 8),
            Text('${l('Réclamations', 'Complaints')} (${widget.complaints.length})', style: const TextStyle(fontWeight: FontWeight.w800)),
          ]),
          for (final c in widget.complaints) ...[
            const Divider(height: 24),
            Row(children: [
              Expanded(child: Text('${c['category_label'] ?? c['category']}', style: const TextStyle(fontWeight: FontWeight.w700))),
              Builder(builder: (_) {
                final s = _status[c['status']] ?? (c['status'] as String, c['status'] as String, CGColors.muted);
                return Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(color: s.$3.withAlpha(30), borderRadius: BorderRadius.circular(20)),
                  child: Text(lang == 'en' ? s.$2 : s.$1, style: TextStyle(color: s.$3, fontSize: 12, fontWeight: FontWeight.w700)),
                );
              }),
            ]),
            Text('${c['code']} · ${c['side'] == 'opener' ? l('envoyée par vous', 'sent by you') : l('concerne votre course', 'about your trip')}',
                style: const TextStyle(color: CGColors.muted, fontSize: 12)),
            const SizedBox(height: 8),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(color: c['protected'] == true ? const Color(0xFFF1F4F2) : const Color(0xFFFFF8EC), borderRadius: BorderRadius.circular(10)),
              child: Text(c['protected'] == true
                  ? l('Un signalement de sécurité est en cours d\'examen par le support. Vous serez contacté si nécessaire.',
                      'A safety report is being reviewed by support. You will be contacted if needed.')
                  : '${c['description'] ?? ''}'),
            ),
            if (c['resolution'] != null) Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text('${l('Décision du support', 'Support decision')} : ${c['resolution']}', style: const TextStyle(fontSize: 13)),
            ),
            for (final m in (c['messages'] as List? ?? const []).cast<Map>()) Container(
              width: double.infinity,
              margin: const EdgeInsets.only(top: 6),
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(color: m['mine'] == true ? CGColors.green50 : const Color(0xFFF1F4F2), borderRadius: BorderRadius.circular(10)),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(m['mine'] == true ? l('Vous', 'You') : (m['is_staff'] == true ? l('Support ConakryGo', 'ConakryGo support') : '${m['author']}'),
                    style: const TextStyle(color: CGColors.muted, fontSize: 11.5)),
                Text('${m['body']}', style: const TextStyle(fontSize: 13.5)),
              ]),
            ),
            if (c['can_reply'] == true) ...[
              const SizedBox(height: 8),
              Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
                Expanded(child: TextField(
                  controller: _box(c['id'] as String),
                  minLines: 1, maxLines: 4, maxLength: 2000,
                  decoration: InputDecoration(
                    hintText: c['side'] == 'involved' ? l('Donnez votre version au support…', 'Give your side to support…') : l('Ajouter une précision…', 'Add a detail…'),
                    counterText: '',
                  ),
                )),
                const SizedBox(width: 8),
                FilledButton(
                  onPressed: _sending.contains(c['id']) ? null : () => _send(c['id'] as String, lang),
                  child: Text(l('Envoyer', 'Send')),
                ),
              ]),
              if (c['side'] == 'involved') Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(l('Votre message est lu par le support, pas par le client.', 'Your message is read by support, not by the customer.'),
                    style: const TextStyle(color: CGColors.muted, fontSize: 11.5)),
              ),
            ],
          ],
        ]),
      ),
    );
  }
}
