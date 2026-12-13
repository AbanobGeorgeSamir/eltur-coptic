import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:intl/intl.dart' show DateFormat;
import '../services/api_service.dart';
import '../models/user_model.dart';
import '../models/attendance_model.dart';
import '../theme/app_theme.dart';

class AttendanceScreen extends StatefulWidget {
  const AttendanceScreen({super.key});

  @override
  State<AttendanceScreen> createState() => _AttendanceScreenState();
}

class _AttendanceScreenState extends State<AttendanceScreen> {
  List<UserModel> _students = [];
  final Map<String, String> _attendanceMap = {};
  final Set<String> _savingStudentIds = {};
  Map<String, List<AttendanceModel>> _recordsByStudent = {};
  Map<String, Map<String, dynamic>> _summaryByStudent = {};
  Map<String, dynamic> _summary = {};
  bool _isLoading = true;
  String _selectedDate = DateTime.now().toString().split(' ')[0];
  String? _error;

  @override
  void initState() {
    super.initState();
    unawaited(_loadData());
  }

  Future<void> _loadData() async {
    setState(() => _isLoading = true);
    try {
      final results = await Future.wait([
        // Admin accounts can manage the full student roster across groups.
        ApiService.getUsers(role: 'student'),
        ApiService.getAttendanceRecords(),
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
        _attendanceMap
          ..clear()
          ..addEntries(
            records
                .where(
                  (record) => record.date.split('T').first == _selectedDate,
                )
                .map((record) => MapEntry(record.studentId, record.status)),
          );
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

  Future<void> _saveAttendance(UserModel student, String status) async {
    if (_savingStudentIds.contains(student.id)) return;
    setState(() => _savingStudentIds.add(student.id));
    try {
      await ApiService.recordAttendance(
        studentId: student.id,
        date: _selectedDate,
        status: status,
        note: 'تسجيل من شاشة الخدمة',
      );
      final refreshed = await Future.wait([
        ApiService.getAttendanceRecords(),
        ApiService.getAttendanceSummary(),
      ]);
      if (mounted) {
        final refreshedRecords = refreshed[0] as List<AttendanceModel>;
        final refreshedSummary = refreshed[1] as Map<String, dynamic>;
        final indexed = _indexAttendanceData(
          refreshedRecords,
          refreshedSummary,
        );
        setState(() {
          _attendanceMap[student.id] = status;
          _recordsByStudent = indexed.recordsByStudent;
          _summaryByStudent = indexed.summaryByStudent;
          _summary = refreshedSummary;
        });
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              'تم تسجيل ${student.name} - ${_getStatusArabic(status)} بنجاح',
            ),
            duration: const Duration(seconds: 1),
          ),
        );
      }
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
        setState(() => _savingStudentIds.remove(student.id));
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
        return 'غير محدد';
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
    for (final record in records) {
      recordsByStudent.putIfAbsent(record.studentId, () => []).add(record);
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
              'المتأخر يُحسب حضوراً، وحالات العذر لا تخفض النسبة.',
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
                    child: Wrap(
                      alignment: WrapAlignment.spaceBetween,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      spacing: 12,
                      runSpacing: 8,
                      children: [
                        ConstrainedBox(
                          constraints: const BoxConstraints(maxWidth: 230),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(
                                Icons.calendar_month,
                                color: Theme.of(context).colorScheme.primary,
                              ),
                              const SizedBox(width: 8),
                              Flexible(
                                child: Text(
                                  'تاريخ الخدمة: $_selectedDate',
                                  style: TextStyle(
                                    fontSize: 15,
                                    fontWeight: FontWeight.bold,
                                    color: Theme.of(context).colorScheme.primary,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                        ElevatedButton.icon(
                          onPressed: () async {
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
                                _selectedDate = picked.toString().split(' ')[0];
                                _attendanceMap
                                  ..clear()
                                  ..addEntries(
                                    _recordsByStudent.values
                                        .expand((list) => list)
                                        .where(
                                          (record) =>
                                              record.date.split('T').first ==
                                              _selectedDate,
                                        )
                                        .map(
                                          (record) => MapEntry(
                                            record.studentId,
                                            record.status,
                                          ),
                                        ),
                                  );
                              });
                            }
                          },
                          icon: const Icon(Icons.edit_calendar, size: 16),
                          label: const Text('تغيير'),
                          style: ElevatedButton.styleFrom(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 12,
                              vertical: 8,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                  Expanded(
                    child: _students.isEmpty
                        ? const Center(
                            child: Text('لا يوجد مخدومين مضافين حالياً'),
                          )
                        : ListView.builder(
                            padding: const EdgeInsets.all(16),
                            itemCount: _students.length + 1,
                            itemBuilder: (context, index) {
                              if (index == 0) return _buildSummaryCard();
                              final student = _students[index - 1];
                              final String? currentStatus =
                                  _attendanceMap[student.id];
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
                                                    fontWeight: FontWeight.bold,
                                                    fontSize: 15,
                                                  ),
                                                ),
                                                Text(
                                                  'أب الاعتراف: ${student.confessionFather.isNotEmpty ? student.confessionFather : "لم يحدد"}',
                                                  style: TextStyle(
                                                    fontSize: 12,
                                                    color: AppTheme.textSecondary(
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
                                                  color: Theme.of(
                                                    context,
                                                  ).colorScheme.primary,
                                                ),
                                              ),
                                              Text(
                                                'الحضور',
                                                style: TextStyle(
                                                  fontSize: 11,
                                                  color: AppTheme.textSecondary(
                                                    context,
                                                  ),
                                                ),
                                              ),
                                            ],
                                          ),
                                        ],
                                      ),
                                      const SizedBox(height: 12),
                                      DropdownButtonFormField<String>(
                                        key: ValueKey(
                                          '${student.id}-$currentStatus',
                                        ),
                                        initialValue: const {
                                          'present',
                                          'absent',
                                          'late',
                                          'excused',
                                        }.contains(currentStatus)
                                            ? currentStatus
                                            : null,
                                        isExpanded: true,
                                        decoration: const InputDecoration(
                                          labelText: 'حالة الحضور',
                                          prefixIcon: Icon(
                                            Icons.fact_check_outlined,
                                          ),
                                        ),
                                        items: const [
                                          DropdownMenuItem(
                                            value: 'present',
                                            child: Text('حاضر'),
                                          ),
                                          DropdownMenuItem(
                                            value: 'absent',
                                            child: Text('غائب'),
                                          ),
                                          DropdownMenuItem(
                                            value: 'late',
                                            child: Text('متأخر'),
                                          ),
                                          DropdownMenuItem(
                                            value: 'excused',
                                            child: Text('بعذر'),
                                          ),
                                        ],
                                        onChanged:
                                            _savingStudentIds.contains(
                                              student.id,
                                            )
                                            ? null
                                            : (value) {
                                                if (value != null &&
                                                    value != currentStatus) {
                                                  unawaited(
                                                    _saveAttendance(
                                                      student,
                                                      value,
                                                    ),
                                                  );
                                                }
                                              },
                                      ),
                                      const SizedBox(height: 14),
                                      Row(
                                        children: [
                                          Expanded(
                                            child: Text(
                                              'سجل الحضور الكامل',
                                              style: TextStyle(
                                                fontWeight: FontWeight.bold,
                                                color: Theme.of(
                                                  context,
                                                ).colorScheme.primary,
                                              ),
                                            ),
                                          ),
                                          Text(
                                            '${studentHistory.length} سجلاً',
                                            style: TextStyle(
                                              fontSize: 12,
                                              color: AppTheme.textSecondary(
                                                context,
                                              ),
                                            ),
                                          ),
                                        ],
                                      ),
                                      const SizedBox(height: 6),
                                      if (studentHistory.isEmpty)
                                        Text(
                                          'لا توجد سجلات سابقة لهذا الطالب.',
                                          style: TextStyle(
                                            fontSize: 12,
                                            color: AppTheme.textSecondary(
                                              context,
                                            ),
                                          ),
                                        )
                                      else
                                        SingleChildScrollView(
                                          scrollDirection: Axis.horizontal,
                                          child: DataTable(
                                            horizontalMargin: 8,
                                            columnSpacing: 16,
                                            headingRowHeight: 42,
                                            dataRowMinHeight: 44,
                                            dataRowMaxHeight: 60,
                                            columns: const [
                                              DataColumn(
                                                label: Text('التاريخ'),
                                              ),
                                              DataColumn(label: Text('الخدمة')),
                                              DataColumn(label: Text('الحضور')),
                                            ],
                                            rows: studentHistory.map((record) {
                                              final color = _statusColor(
                                                record.status,
                                              );
                                              return DataRow(
                                                cells: [
                                                  DataCell(
                                                    Text(
                                                      _formatAttendanceDate(
                                                        record.date,
                                                      ),
                                                      textDirection:
                                                          TextDirection.ltr,
                                                      style: const TextStyle(
                                                        fontSize: 12,
                                                      ),
                                                    ),
                                                  ),
                                                  DataCell(
                                                    SizedBox(
                                                      width: 112,
                                                      child: Text(
                                                        record.service,
                                                        maxLines: 2,
                                                        overflow: TextOverflow
                                                            .ellipsis,
                                                        style: const TextStyle(
                                                          fontSize: 12,
                                                        ),
                                                      ),
                                                    ),
                                                  ),
                                                  DataCell(
                                                    Container(
                                                      padding:
                                                          const EdgeInsets.symmetric(
                                                            horizontal: 9,
                                                            vertical: 5,
                                                          ),
                                                      decoration: BoxDecoration(
                                                        color: color.withValues(
                                                          alpha: 0.1,
                                                        ),
                                                        borderRadius:
                                                            BorderRadius.circular(
                                                              20,
                                                            ),
                                                      ),
                                                      child: Text(
                                                        record.statusInArabic,
                                                        style: TextStyle(
                                                          color: color,
                                                          fontSize: 12,
                                                          fontWeight:
                                                              FontWeight.bold,
                                                        ),
                                                      ),
                                                    ),
                                                  ),
                                                ],
                                              );
                                            }).toList(),
                                          ),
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
  Widget build(BuildContext context) => SizedBox(
    width: 135,
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          value,
          style: TextStyle(
            fontSize: 22,
            fontWeight: FontWeight.bold,
            color: Theme.of(context).colorScheme.primary,
          ),
        ),
        Text(
          label,
          style: TextStyle(
            fontSize: 12,
            color: AppTheme.textSecondary(context),
          ),
        ),
      ],
    ),
  );
}
