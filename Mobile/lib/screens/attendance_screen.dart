import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:intl/intl.dart' show DateFormat;
import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../models/user_model.dart';
import '../models/attendance_model.dart';
import '../theme/app_theme.dart';

class AttendanceScreen extends StatefulWidget {
  const AttendanceScreen({super.key});

  @override
  State<AttendanceScreen> createState() => _AttendanceScreenState();
}

class _AttendanceScreenState extends State<AttendanceScreen> {
  static const _grades = <({String id, String label})>[
    (id: 'primary_1_3', label: 'المرحلة الابتدائية الأولى'),
    (id: 'primary_4_6', label: 'المرحلة الابتدائية الثانية'),
    (id: 'preparatory', label: 'المرحلة الإعدادية'),
    (id: 'secondary', label: 'المرحلة الثانوية'),
    (id: 'university', label: 'المرحلة الجامعية'),
    (id: 'expatriates', label: 'مرحلة المغتربين'),
  ];

  List<UserModel> _students = [];
  String _selectedGrade = '';
  final Map<String, String> _attendanceMap = {};

  bool get _isGlobalAdmin => AuthService.currentUser?.role == 'admin';

  List<UserModel> get _visibleStudents => _selectedGrade.isEmpty
      ? _students
      : _students.where((student) => student.grade == _selectedGrade).toList();
  Map<String, List<AttendanceModel>> _recordsByStudent = {};
  Map<String, Map<String, dynamic>> _summaryByStudent = {};
  Map<String, dynamic> _summary = {};
  bool _isLoading = true;
  bool _isSavingAll = false;
  String _selectedDate = DateTime.now().toString().split(' ')[0];
  String? _error;

  @override
  void initState() {
    super.initState();
    unawaited(_loadData());
  }

  void _syncSelectedDateMap() {
    _attendanceMap.clear();
    for (final student in _students) {
      final records = _recordsByStudent[student.id] ?? const [];
      AttendanceModel? match;
      for (final record in records) {
        if (record.date.split('T').first == _selectedDate) {
          match = record;
          break;
        }
      }
      _attendanceMap[student.id] = match?.status ?? 'absent';
    }
  }

  Future<void> _loadData() async {
    setState(() => _isLoading = true);
    try {
      final results = await Future.wait([
        ApiService.getUsers(role: 'student'),
        ApiService.getAttendanceRecords(
          date: _selectedDate,
          grade: _isGlobalAdmin && _selectedGrade.isNotEmpty
              ? _selectedGrade
              : null,
        ),
        ApiService.getAttendanceSummary(),
      ]);
      final students = results[0] as List<UserModel>;
      final records = results[1] as List<AttendanceModel>;
      final summary = results[2] as Map<String, dynamic>;
      if (!mounted) return;
      final indexed = _indexAttendanceData(records, summary);
      setState(() {
        _students = students;
        _recordsByStudent = indexed.recordsByStudent;
        _summaryByStudent = indexed.summaryByStudent;
        _summary = summary;
        _syncSelectedDateMap();
        _error = null;
        _isLoading = false;
      });
    } catch (error) {
      if (mounted) {
        setState(() {
          _error = error.toString().replaceFirst('Exception: ', '');
          _isLoading = false;
        });
      }
    }
  }

  Future<void> _saveSessionAttendance() async {
    final targetStudents = _visibleStudents;
    if (_isSavingAll || targetStudents.isEmpty) return;
    setState(() => _isSavingAll = true);
    try {
      final payload = targetStudents
          .map(
            (student) => {
              'studentId': student.id,
              'date': _selectedDate,
              'service': 'Sunday service',
              'status': _attendanceMap[student.id] ?? 'absent',
              'note': 'تسجيل من شاشة الخدمة',
            },
          )
          .toList();
      await ApiService.saveAttendanceBatch(payload);
      final refreshed = await Future.wait([
        ApiService.getAttendanceRecords(
          date: _selectedDate,
          grade: _isGlobalAdmin && _selectedGrade.isNotEmpty
              ? _selectedGrade
              : null,
        ),
        ApiService.getAttendanceSummary(),
      ]);
      if (!mounted) return;
      final refreshedRecords = refreshed[0] as List<AttendanceModel>;
      final refreshedSummary = refreshed[1] as Map<String, dynamic>;
      final indexed = _indexAttendanceData(refreshedRecords, refreshedSummary);
      setState(() {
        _recordsByStudent = indexed.recordsByStudent;
        _summaryByStudent = indexed.summaryByStudent;
        _summary = refreshedSummary;
        _syncSelectedDateMap();
        _error = null;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'تم حفظ حضور جميع الطلاب ليوم ${_formatAttendanceDate(_selectedDate)} بنجاح',
          ),
        ),
      );
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(error.toString().replaceFirst('Exception: ', '')),
          ),
        );
      }
    } finally {
      if (mounted) {
        setState(() => _isSavingAll = false);
      }
    }
  }

  String _getStatusArabic(String status) {
    switch (status) {
      case 'present':
        return 'حاضر';
      case 'absent':
        return 'غائب';
      case 'late':
        return 'متأخر';
      case 'excused':
        return 'بعذر';
      default:
        return 'غائب';
    }
  }

  String _formatAttendanceDate(String value) {
    final dateOnly = value.split('T').first;
    final parsed = DateTime.tryParse('${dateOnly}T12:00:00');
    if (parsed == null) return dateOnly;
    return DateFormat('dd/MM/yyyy').format(parsed);
  }

  Color _statusColor(String status) {
    final semantic = SemanticColors.of(context);
    switch (status) {
      case 'present':
        return semantic.success;
      case 'late':
        return semantic.warning;
      case 'absent':
        return semantic.danger;
      case 'excused':
        return AppTheme.textSecondary(context);
      default:
        return AppTheme.textSecondary(context);
    }
  }

  ({
    Map<String, List<AttendanceModel>> recordsByStudent,
    Map<String, Map<String, dynamic>> summaryByStudent,
  })
  _indexAttendanceData(
    List<AttendanceModel> records,
    Map<String, dynamic> summary,
  ) {
    final recordsByStudent = <String, List<AttendanceModel>>{};
    final seenByStudentDate = <String>{};
    for (final record in records) {
      final dateOnly = record.date.split('T').first;
      final key = '${record.studentId}:$dateOnly';
      if (seenByStudentDate.add(key)) {
        recordsByStudent.putIfAbsent(record.studentId, () => []).add(record);
      }
    }
    for (final list in recordsByStudent.values) {
      list.sort((a, b) => b.date.compareTo(a.date));
    }
    final summaryByStudent = <String, Map<String, dynamic>>{};
    final entries = summary['students'];
    if (entries is List) {
      for (final entry in entries) {
        if (entry is Map<String, dynamic>) {
          final studentId = entry['studentId']?.toString() ?? '';
          if (studentId.isNotEmpty) {
            summaryByStudent[studentId] = Map<String, dynamic>.from(entry);
          }
        }
      }
    }
    return (
      recordsByStudent: recordsByStudent,
      summaryByStudent: summaryByStudent,
    );
  }

  String _percentage(Map<String, dynamic>? summary) {
    final value = summary?['percentage'];
    if (value is! num) return '—';
    final percent = value.toDouble();
    return '${percent == percent.roundToDouble() ? percent.toStringAsFixed(0) : percent.toStringAsFixed(1)}%';
  }

  Widget _buildSummaryCard() {
    final overallValue = _summary['overall'];
    final overall = overallValue is Map<String, dynamic>
        ? Map<String, dynamic>.from(overallValue)
        : null;
    final attended = overall?['attended'] ?? 0;
    final total = overall?['total'] ?? 0;
    final studentsWithRecords = ((_summary['students'] as List?) ?? const [])
        .whereType<Map<String, dynamic>>()
        .where((item) => (item['total'] as num? ?? 0) > 0)
        .length;
    final targetStudents = _visibleStudents;
    final presentToday = targetStudents.where((s) {
      final st = _attendanceMap[s.id] ?? 'absent';
      return st == 'present' || st == 'late';
    }).length;

    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'ملخص حضور المجموعة',
              style: TextStyle(
                fontWeight: FontWeight.bold,
                color: Theme.of(context).colorScheme.primary,
              ),
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 24,
              runSpacing: 12,
              children: [
                _SummaryMetric(
                  label: 'نسبة حضور جميع الطلاب',
                  value: _percentage(overall),
                ),
                _SummaryMetric(
                  label: 'حضور اليوم المحدد',
                  value: '$presentToday من ${targetStudents.length}',
                ),
                _SummaryMetric(
                  label: 'حضور محتسب',
                  value: '$attended من $total',
                ),
                _SummaryMetric(
                  label: 'طلاب لهم سجل',
                  value: '$studentsWithRecords من ${_students.length}',
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              'حدد الطلاب الحاضرين ثم اضغط "حفظ حضور اليوم" ليُسجل الباقون غيابًا تلقائيًا.',
              style: TextStyle(
                fontSize: 12,
                color: AppTheme.textSecondary(context),
              ),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        appBar: AppBar(
          title: const Text(
            'الحضور والغياب',
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
          actions: [
            IconButton(
              tooltip: 'تحديث بيانات الحضور',
              onPressed: _isLoading ? null : _loadData,
              icon: const Icon(Icons.refresh),
            ),
          ],
        ),
        body: SafeArea(
          top: false,
          child: _isLoading
              ? const Center(child: CircularProgressIndicator())
              : Column(
                  children: [
                    if (_error != null)
                      Padding(
                        padding: const EdgeInsets.all(12),
                        child: Text(
                          _error!,
                          style: TextStyle(
                            color: Theme.of(context).colorScheme.error,
                          ),
                        ),
                      ),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 12,
                      ),
                      color: Theme.of(context).brightness == Brightness.dark
                          ? AppTheme.accentGold.withValues(alpha: 0.14)
                          : AppTheme.lightGold,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Wrap(
                            alignment: WrapAlignment.spaceBetween,
                            crossAxisAlignment: WrapCrossAlignment.center,
                            spacing: 12,
                            runSpacing: 8,
                            children: [
                              Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(
                                    Icons.calendar_month,
                                    color: Theme.of(context).colorScheme.primary,
                                  ),
                                  const SizedBox(width: 8),
                                  Text(
                                    'التاريخ: ${_formatAttendanceDate(_selectedDate)}',
                                    style: TextStyle(
                                      fontSize: 15,
                                      fontWeight: FontWeight.bold,
                                      color: Theme.of(
                                        context,
                                      ).colorScheme.primary,
                                    ),
                                  ),
                                ],
                              ),
                              OutlinedButton.icon(
                                onPressed: _isSavingAll
                                    ? null
                                    : () async {
                                        final picked = await showDatePicker(
                                          context: context,
                                          initialDate:
                                              DateTime.tryParse(_selectedDate) ??
                                              DateTime.now(),
                                          firstDate: DateTime(2024),
                                          lastDate: DateTime(2030),
                                        );
                                        if (picked != null && mounted) {
                                          setState(() {
                                            _selectedDate =
                                                picked.toString().split(' ')[0];
                                          });
                                          unawaited(_loadData());
                                        }
                                      },
                                icon: const Icon(Icons.edit_calendar, size: 16),
                                label: const Text('تغيير التاريخ'),
                              ),
                            ],
                          ),
                          if (_isGlobalAdmin) ...[
                            const SizedBox(height: 10),
                            DropdownButtonFormField<String>(
                              key: ValueKey('attendance-grade-$_selectedGrade'),
                              initialValue: _selectedGrade,
                              isExpanded: true,
                              decoration: const InputDecoration(
                                labelText: 'تصفية حسب المرحلة',
                              ),
                              items: [
                                const DropdownMenuItem(
                                  value: '',
                                  child: Text('كل المراحل'),
                                ),
                                ..._grades.map(
                                  (item) => DropdownMenuItem(
                                    value: item.id,
                                    child: Text(item.label),
                                  ),
                                ),
                              ],
                              onChanged: _isSavingAll
                                  ? null
                                  : (value) {
                                      setState(
                                        () => _selectedGrade = value ?? '',
                                      );
                                      unawaited(_loadData());
                                    },
                            ),
                          ],
                          if (_visibleStudents.isNotEmpty) ...[
                            const SizedBox(height: 10),
                            ElevatedButton.icon(
                              onPressed: _isSavingAll
                                  ? null
                                  : _saveSessionAttendance,
                              icon: _isSavingAll
                                  ? const SizedBox(
                                      width: 18,
                                      height: 18,
                                      child: CircularProgressIndicator(
                                        strokeWidth: 2,
                                      ),
                                    )
                                  : const Icon(Icons.how_to_reg),
                              label: Text(
                                _isSavingAll
                                    ? 'جارٍ حفظ الحضور...'
                                    : 'حفظ حضور اليوم (${_formatAttendanceDate(_selectedDate)})',
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                    Expanded(
                      child: _visibleStudents.isEmpty
                          ? const Center(
                              child: Text('لا يوجد مخدومين في النطاق المختار حالياً'),
                            )
                          : ListView.builder(
                              padding: const EdgeInsets.all(16),
                              itemCount: _visibleStudents.length + 1,
                              itemBuilder: (context, index) {
                                if (index == 0) return _buildSummaryCard();
                                final student = _visibleStudents[index - 1];
                                final currentStatus =
                                    _attendanceMap[student.id] ?? 'absent';
                                final studentHistory =
                                    _recordsByStudent[student.id] ?? const [];
                                final studentSummary =
                                    _summaryByStudent[student.id];
                                final displayName =
                                    student.fullNameArabic.isNotEmpty
                                    ? student.fullNameArabic
                                    : student.name;

                                return Card(
                                  margin: const EdgeInsets.only(bottom: 12),
                                  child: Padding(
                                    padding: const EdgeInsets.all(14),
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.stretch,
                                      children: [
                                        Row(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            CircleAvatar(
                                              backgroundColor:
                                                  AppTheme.primaryBurgundy,
                                              child: Text(
                                                student.name.isNotEmpty
                                                    ? student.name[0]
                                                    : 'ط',
                                                style: const TextStyle(
                                                  color: AppTheme.accentGold,
                                                ),
                                              ),
                                            ),
                                            const SizedBox(width: 10),
                                            Expanded(
                                              child: Column(
                                                crossAxisAlignment:
                                                    CrossAxisAlignment.start,
                                                children: [
                                                  Text(
                                                    displayName,
                                                    style: const TextStyle(
                                                      fontWeight:
                                                          FontWeight.bold,
                                                      fontSize: 15,
                                                    ),
                                                  ),
                                                  Text(
                                                    'أب الاعتراف: ${student.confessionFather.isNotEmpty ? student.confessionFather : "لم يحدد"}',
                                                    style: TextStyle(
                                                      fontSize: 12,
                                                      color:
                                                          AppTheme.textSecondary(
                                                            context,
                                                          ),
                                                    ),
                                                  ),
                                                ],
                                              ),
                                            ),
                                            const SizedBox(width: 8),
                                            Column(
                                              crossAxisAlignment:
                                                  CrossAxisAlignment.end,
                                              children: [
                                                Text(
                                                  _percentage(studentSummary),
                                                  style: TextStyle(
                                                    fontWeight: FontWeight.bold,
                                                    fontSize: 15,
                                                    color: Theme.of(
                                                      context,
                                                    ).colorScheme.primary,
                                                  ),
                                                ),
                                                Text(
                                                  '${studentSummary?['attended'] ?? 0} من ${studentSummary?['total'] ?? 0}',
                                                  style: TextStyle(
                                                    fontSize: 11,
                                                    color:
                                                        AppTheme.textSecondary(
                                                          context,
                                                        ),
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ],
                                        ),
                                        const SizedBox(height: 12),
                                        Wrap(
                                          spacing: 8,
                                          runSpacing: 8,
                                          children: [
                                            for (final option in const [
                                              ('present', 'حاضر'),
                                              ('absent', 'غائب'),
                                              ('late', 'متأخر'),
                                              ('excused', 'بعذر'),
                                            ])
                                              ChoiceChip(
                                                label: Text(option.$2),
                                                selected:
                                                    currentStatus == option.$1,
                                                selectedColor: _statusColor(
                                                  option.$1,
                                                ).withValues(alpha: 0.22),
                                                labelStyle: TextStyle(
                                                  fontWeight: FontWeight.bold,
                                                  color:
                                                      currentStatus == option.$1
                                                      ? _statusColor(option.$1)
                                                      : Theme.of(
                                                          context,
                                                        ).colorScheme.onSurface,
                                                ),
                                                onSelected: _isSavingAll
                                                    ? null
                                                    : (_) => setState(() {
                                                        _attendanceMap[student
                                                                .id] =
                                                            option.$1;
                                                      }),
                                              ),
                                          ],
                                        ),
                                        const SizedBox(height: 8),
                                        ExpansionTile(
                                          tilePadding: EdgeInsets.zero,
                                          childrenPadding:
                                              const EdgeInsets.only(top: 6),
                                          title: Text(
                                            'سجل حضور المخدوم (${studentHistory.length})',
                                            style: const TextStyle(
                                              fontSize: 13,
                                              fontWeight: FontWeight.bold,
                                            ),
                                          ),
                                          children: [
                                            if (studentHistory.isEmpty)
                                              Padding(
                                                padding:
                                                    const EdgeInsets.symmetric(
                                                      vertical: 8,
                                                    ),
                                                child: Text(
                                                  'لا توجد سجلات حضور سابقة لهذا المخدوم.',
                                                  style: TextStyle(
                                                    fontSize: 12,
                                                    color:
                                                        AppTheme.textSecondary(
                                                          context,
                                                        ),
                                                  ),
                                                ),
                                              )
                                            else
                                              SingleChildScrollView(
                                                scrollDirection:
                                                    Axis.horizontal,
                                                child: DataTable(
                                                  columnSpacing: 28,
                                                  headingRowHeight: 36,
                                                  dataRowMinHeight: 36,
                                                  dataRowMaxHeight: 48,
                                                  columns: const [
                                                    DataColumn(
                                                      label: Text('التاريخ'),
                                                    ),
                                                    DataColumn(
                                                      label: Text('الحالة'),
                                                    ),
                                                  ],
                                                  rows: studentHistory
                                                      .take(20)
                                                      .map(
                                                        (record) => DataRow(
                                                          cells: [
                                                            DataCell(
                                                              Text(
                                                                _formatAttendanceDate(
                                                                  record.date,
                                                                ),
                                                              ),
                                                            ),
                                                            DataCell(
                                                              Text(
                                                                _getStatusArabic(
                                                                  record.status,
                                                                ),
                                                                style: TextStyle(
                                                                  color:
                                                                      _statusColor(
                                                                        record
                                                                            .status,
                                                                      ),
                                                                  fontWeight:
                                                                      FontWeight
                                                                          .bold,
                                                                ),
                                                              ),
                                                            ),
                                                          ],
                                                        ),
                                                      )
                                                      .toList(),
                                                ),
                                              ),
                                          ],
                                        ),
                                      ],
                                    ),
                                  ),
                                );
                              },
                            ),
                    ),
                  ],
                ),
        ),
      ),
    );
  }
}

class _SummaryMetric extends StatelessWidget {
  const _SummaryMetric({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          style: TextStyle(
            fontSize: 12,
            color: AppTheme.textSecondary(context),
          ),
        ),
        const SizedBox(height: 2),
        Text(
          value,
          style: TextStyle(
            fontSize: 18,
            fontWeight: FontWeight.bold,
            color: Theme.of(context).colorScheme.onSurface,
          ),
        ),
      ],
    );
  }
}
