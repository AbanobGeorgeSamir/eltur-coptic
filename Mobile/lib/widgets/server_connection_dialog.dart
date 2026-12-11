import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';

import '../services/api_service.dart';

Future<void> showServerConnectionDialog(BuildContext context) async {
  if (!kDebugMode) return;
  final controller = TextEditingController(text: ApiService.baseUrl);
  final value = await showDialog<String>(
    context: context,
    builder: (dialogContext) => AlertDialog(
      scrollable: true,
      title: const Text('إعداد اتصال الخادم'),
      content: TextField(
        controller: controller,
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
          onPressed: () => Navigator.pop(dialogContext),
          child: const Text('إلغاء'),
        ),
        ElevatedButton(
          onPressed: () => Navigator.pop(dialogContext, controller.text),
          child: const Text('حفظ وفحص الاتصال'),
        ),
      ],
    ),
  );
  controller.dispose();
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
