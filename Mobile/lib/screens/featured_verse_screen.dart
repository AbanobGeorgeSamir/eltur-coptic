import 'dart:async';

import 'package:material_ui/material_ui.dart';
import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../theme/app_theme.dart';

class FeaturedVerseScreen extends StatefulWidget {
  const FeaturedVerseScreen({super.key});

  @override
  State<FeaturedVerseScreen> createState() => _FeaturedVerseScreenState();
}

class _FeaturedVerseScreenState extends State<FeaturedVerseScreen> {
  static const _grades = <({String id, String label})>[
    (id: 'primary_1_3', label: 'المرحلة الابتدائية الأولى'),
    (id: 'primary_4_6', label: 'المرحلة الابتدائية الثانية'),
    (id: 'preparatory', label: 'المرحلة الإعدادية'),
    (id: 'secondary', label: 'المرحلة الثانوية'),
    (id: 'university', label: 'المرحلة الجامعية'),
    (id: 'expatriates', label: 'مرحلة المغتربين'),
  ];

  final _formKey = GlobalKey<FormState>();
  final _textController = TextEditingController();
  final _referenceController = TextEditingController();
  String _selectedGrade = '';
  bool _loading = true;
  bool _saving = false;
  bool _clearing = false;
  String? _error;

  String get _selectedGradeLabel {
    if (_selectedGrade.isEmpty) return 'كل المراحل';
    for (final item in _grades) {
      if (item.id == _selectedGrade) return item.label;
    }
    return _selectedGrade;
  }

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  @override
  void dispose() {
    _textController.dispose();
    _referenceController.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    if (mounted) setState(() => _loading = true);
    try {
      final verse = await ApiService.getFeaturedVerse(grade: _selectedGrade);
      if (!mounted) return;
      _textController.text = verse?['text']?.toString() ?? '';
      _referenceController.text = verse?['reference']?.toString() ?? '';
      setState(() {
        _loading = false;
        _error = null;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = error.toString().replaceFirst('Exception: ', '');
      });
    }
  }

  Future<void> _clearGradeOverride() async {
    if (_selectedGrade.isEmpty || _clearing) return;
    setState(() {
      _clearing = true;
      _error = null;
    });
    try {
      await ApiService.deleteFeaturedVerse(grade: _selectedGrade);
      await _load();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'تم إلغاء تخصيص $_selectedGradeLabel والعودة للآية العامة.',
          ),
        ),
      );
    } catch (error) {
      if (mounted) {
        setState(() {
          _error = error.toString().replaceFirst('Exception: ', '');
        });
      }
    } finally {
      if (mounted) setState(() => _clearing = false);
    }
  }

  Future<void> _save() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await ApiService.updateFeaturedVerse(
        text: _textController.text.trim(),
        reference: _referenceController.text.trim(),
        grade: _selectedGrade,
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            _selectedGrade.isEmpty
                ? 'تم نشر الآية لجميع المراحل.'
                : 'تم نشر الآية لـ $_selectedGradeLabel.',
          ),
        ),
      );
    } catch (error) {
      if (mounted) {
        setState(
          () => _error = error.toString().replaceFirst('Exception: ', ''),
        );
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (AuthService.currentUser?.role != 'admin') {
      return Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(
          appBar: AppBar(title: const Text('إدارة آية اليوم')),
          body: const SafeArea(
            child: Center(child: Text('هذه الصفحة متاحة للمسؤول فقط.')),
          ),
        ),
      );
    }

    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('إدارة آية اليوم'),
          actions: [
            IconButton(
              tooltip: 'تحديث الآية',
              onPressed: _loading ? null : _load,
              icon: const Icon(Icons.refresh),
            ),
          ],
        ),
        body: SafeArea(
          top: false,
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Text(
                'حدّث نص الآية ومرجعها، ويمكنك إرسالها لكل المراحل أو لمرحلة محددة فقط.',
                style: TextStyle(
                  color: AppTheme.textSecondary(context),
                  height: 1.5,
                ),
              ),
              const SizedBox(height: 16),
              DropdownButtonFormField<String>(
                key: ValueKey('verse-grade-$_selectedGrade'),
                initialValue: _selectedGrade,
                isExpanded: true,
                decoration: const InputDecoration(
                  labelText: 'المرحلة المستهدفة',
                ),
                items: [
                  const DropdownMenuItem(
                    value: '',
                    child: Text('كل المراحل (للجميع)'),
                  ),
                  ..._grades.map(
                    (item) => DropdownMenuItem(
                      value: item.id,
                      child: Text(item.label),
                    ),
                  ),
                ],
                onChanged: _saving
                    ? null
                    : (value) {
                        final next = value ?? '';
                        if (next == _selectedGrade) return;
                        setState(() => _selectedGrade = next);
                        unawaited(_load());
                      },
              ),
              const SizedBox(height: 16),
              if (_loading)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 32),
                  child: Center(child: CircularProgressIndicator()),
                )
              else
                Form(
                  key: _formKey,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      TextFormField(
                        controller: _textController,
                        maxLength: 1200,
                        maxLines: 5,
                        decoration: const InputDecoration(
                          labelText: 'نص الآية',
                          alignLabelWithHint: true,
                        ),
                        validator: (value) =>
                            value == null || value.trim().isEmpty
                            ? 'اكتب نص الآية.'
                            : null,
                      ),
                      const SizedBox(height: 12),
                      TextFormField(
                        controller: _referenceController,
                        maxLength: 160,
                        decoration: const InputDecoration(
                          labelText: 'المرجع',
                        ),
                        validator: (value) =>
                            value == null || value.trim().isEmpty
                            ? 'اكتب مرجع الآية.'
                            : null,
                      ),
                      if (_error != null) ...[
                        const SizedBox(height: 8),
                        Text(
                          _error!,
                          style: TextStyle(
                            color: Theme.of(context).colorScheme.error,
                          ),
                        ),
                      ],
                      const SizedBox(height: 12),
                      ElevatedButton.icon(
                        onPressed: _saving ? null : _save,
                        icon: _saving
                            ? const SizedBox(
                                width: 18,
                                height: 18,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                ),
                              )
                            : const Icon(Icons.publish),
                        label: Text(
                          _saving
                              ? 'جارٍ النشر…'
                              : 'نشر الآية ($_selectedGradeLabel)',
                        ),
                      ),
                      if (_selectedGrade.isNotEmpty) ...[
                        const SizedBox(height: 10),
                        OutlinedButton.icon(
                          onPressed: _saving || _clearing ? null : _clearGradeOverride,
                          icon: _clearing
                              ? const SizedBox(
                                  width: 18,
                                  height: 18,
                                  child: CircularProgressIndicator(strokeWidth: 2),
                                )
                              : const Icon(Icons.restore),
                          label: Text(
                            _clearing
                                ? 'جارٍ إلغاء التخصيص…'
                                : 'إلغاء تخصيص المرحلة والعودة للعام',
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
