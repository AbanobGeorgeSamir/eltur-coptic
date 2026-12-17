import 'package:material_ui/material_ui.dart';

import '../models/user_model.dart';
import '../utils/roles.dart';

class GradeScopeFields extends StatelessWidget {
  static const _grades = <({String id, String label})>[
    (id: 'primary_1_3', label: 'المرحلة الابتدائية الأولى'),
    (id: 'primary_4_6', label: 'المرحلة الابتدائية الثانية'),
    (id: 'preparatory', label: 'المرحلة الإعدادية'),
    (id: 'secondary', label: 'المرحلة الثانوية'),
    (id: 'university', label: 'المرحلة الجامعية'),
    (id: 'expatriates', label: 'مرحلة المغتربين'),
  ];

  final UserModel? user;
  final String grade;
  final void Function(String key, String value) onChanged;

  const GradeScopeFields({
    super.key,
    required this.user,
    required this.grade,
    required this.onChanged,
  });

  bool get _isGlobalAdmin => user?.role == 'admin';
  bool get _isStageAdmin => isGradeAdminRole(user?.role);
  String get _selectedGrade => _isStageAdmin ? (user?.grade ?? '') : grade;

  String _gradeLabel(String value) {
    for (final item in _grades) {
      if (item.id == value) return item.label;
    }
    return 'مرحلتك';
  }

  @override
  Widget build(BuildContext context) {
    if (_isGlobalAdmin) {
      return DropdownButtonFormField<String>(
        key: ValueKey('audience-grade-$grade'),
        initialValue: _grades.any((item) => item.id == grade) ? grade : '',
        isExpanded: true,
        decoration: const InputDecoration(labelText: 'المرحلة المستهدفة'),
        items: [
          const DropdownMenuItem(
            value: '',
            child: Text('كل المراحل (محتوى عام)'),
          ),
          ..._grades.map(
            (item) => DropdownMenuItem(value: item.id, child: Text(item.label)),
          ),
        ],
        onChanged: (value) => onChanged('grade', value ?? ''),
      );
    }

    return InputDecorator(
      decoration: const InputDecoration(labelText: 'المرحلة'),
      child: Text(_gradeLabel(_selectedGrade)),
    );
  }
}
