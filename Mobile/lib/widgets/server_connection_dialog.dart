import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';

import '../services/api_service.dart';

Future<void> showServerConnectionDialog(BuildContext context) async {
  if (!kDebugMode) return;
  final value = await showDialog<String>(
    context: context,
    builder: (_) => _ServerConnectionDialog(initialUrl: ApiService.baseUrl),
  );
  if (value == null || !context.mounted) return;

  try {
    final result = await ApiService.checkHealthAt(value);
    if (!context.mounted) return;
    final connected = result['status'] == 'ok';
    if (!connected) {
      throw Exception('استجاب الخادم، لكن قاعدة البيانات غير متاحة حالياً.');
    }
    await ApiService.configureBaseUrl(value);
    if (!context.mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('تم الاتصال بالخادم وحفظ العنوان بنجاح.')),
    );
  } catch (error) {
    if (!context.mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(error.toString().replaceFirst('Exception: ', ''))),
    );
  }
}

class _ServerConnectionDialog extends StatefulWidget {
  const _ServerConnectionDialog({required this.initialUrl});

  final String initialUrl;

  @override
  State<_ServerConnectionDialog> createState() =>
      _ServerConnectionDialogState();
}

class _ServerConnectionDialogState extends State<_ServerConnectionDialog> {
  late final TextEditingController _controller;

  @override
  void initState() {
    super.initState();
    _controller = TextEditingController(text: widget.initialUrl);
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      scrollable: true,
      title: const Text('إعداد اتصال الخادم'),
      content: TextField(
        controller: _controller,
        keyboardType: TextInputType.url,
        textDirection: TextDirection.ltr,
        decoration: const InputDecoration(
          labelText: 'رابط API',
          hintText: 'https://example.org/api',
          helperText: 'على الهاتف الحقيقي استخدم عنوان الخادم على الشبكة.',
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('إلغاء'),
        ),
        ElevatedButton(
          onPressed: () => Navigator.pop(context, _controller.text),
          child: const Text('حفظ وفحص الاتصال'),
        ),
      ],
    );
  }
}
