import 'dart:io';

import 'package:conakrygo_core/conakrygo_core.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';

/// Driver verification: upload licence, ID, selfie, registration, insurance.
/// Files go to a private Firebase Storage path; the API stores the path and admins review it.
class DocumentsScreen extends StatefulWidget {
  const DocumentsScreen({super.key});
  @override
  State<DocumentsScreen> createState() => _DocumentsScreenState();
}

class _DocumentsScreenState extends State<DocumentsScreen> {
  Map<String, dynamic>? _me;
  static const _types = ['driver_license', 'national_id', 'profile_photo', 'vehicle_registration', 'insurance', 'criminal_record'];
  static const _fr = {'driver_license': 'Permis de conduire', 'national_id': 'Carte d\'identité', 'profile_photo': 'Photo de profil', 'vehicle_registration': 'Carte grise', 'insurance': 'Assurance', 'criminal_record': 'Casier judiciaire'};
  static const _en = {'driver_license': 'Driver licence', 'national_id': 'National ID', 'profile_photo': 'Profile photo', 'vehicle_registration': 'Vehicle registration', 'insurance': 'Insurance', 'criminal_record': 'Criminal record'};

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final r = await context.read<Api>().get('/driver/me');
    if (mounted) setState(() => _me = r);
  }

  Future<void> _upload(String type) async {
    final lowData = context.read<Session>().lowData;
    final img = await ImagePicker().pickImage(source: type == 'profile_photo' ? ImageSource.camera : ImageSource.gallery,
        imageQuality: lowData ? 55 : 75, maxWidth: lowData ? 1280 : 1920);
    if (img == null || !mounted) return;
    final uid = context.read<Session>().user!.id;
    final path = 'driver-documents/$uid/$type-${DateTime.now().millisecondsSinceEpoch}.jpg';
    try {
      // Storage rules only allow writes to driver-documents/{auth.uid}/ — sign in with an API-issued custom token
      if (FirebaseAuth.instance.currentUser?.uid != uid) {
        final t = await context.read<Api>().post('/me/firebase-token');
        await FirebaseAuth.instance.signInWithCustomToken(t['token'] as String);
      }
      await FirebaseStorage.instance.ref(path).putFile(File(img.path), SettableMetadata(contentType: 'image/jpeg'));
      if (!mounted) return;
      await context.read<Api>().post('/driver/documents', {'docType': type, 'fileUrl': path});
      if (mounted) showSnack(context, '✓');
      _load();
    } catch (e) {
      if (mounted) showSnack(context, '$e');
    }
  }

  @override
  Widget build(BuildContext context) {
    final en = context.watch<Session>().lang == 'en';
    final docs = ((_me?['documents'] as List?) ?? []).cast<Map>();
    final status = (_me?['driver'] as Map?)?['status'];
    return Scaffold(
      appBar: AppBar(title: Text(context.tr('documents'))),
      body: _me == null ? const Center(child: CircularProgressIndicator()) : ListView(padding: const EdgeInsets.symmetric(horizontal: 18), children: [
        Card(child: ListTile(
          leading: Icon(status == 'approved' ? Icons.verified : Icons.hourglass_top, color: status == 'approved' ? CGColors.green600 : CGColors.amber, size: 36),
          title: Text(status == 'approved' ? (en ? 'Account verified' : 'Compte vérifié') : (en ? 'Verification in progress' : 'Vérification en cours'), style: const TextStyle(fontWeight: FontWeight.w800)),
          subtitle: Text(en ? 'Documents are reviewed within 24h' : 'Documents vérifiés sous 24 h'),
        )),
        const SizedBox(height: 12),
        Card(child: Column(children: [
          for (final t in _types)
            Builder(builder: (_) {
              final d = docs.where((x) => x['doc_type'] == t).firstOrNull;
              final st = d?['status'] as String?;
              return ListTile(
                leading: const Icon(Icons.description_outlined, color: CGColors.green600),
                title: Text((en ? _en : _fr)[t]!, style: const TextStyle(fontWeight: FontWeight.w700)),
                subtitle: d?['rejection_reason'] != null ? Text('${d!['rejection_reason']}', style: const TextStyle(color: CGColors.flagRed)) : null,
                trailing: st == 'approved'
                    ? const Icon(Icons.check_circle, color: CGColors.green500)
                    : st == 'pending'
                        ? Chip(label: Text(en ? 'Pending' : 'En attente'))
                        : FilledButton.tonal(onPressed: () => _upload(t), child: Text(en ? 'Upload' : 'Envoyer')),
              );
            }),
        ])),
      ]),
    );
  }
}
