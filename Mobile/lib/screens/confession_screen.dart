import 'dart:async';

import 'package:material_ui/material_ui.dart';
import '../models/confession_model.dart';
import '../models/user_model.dart';
import '../services/api_service.dart';
import '../utils/roles.dart';
import '../services/auth_service.dart';

class ConfessionScreen extends StatefulWidget {
  const ConfessionScreen({super.key});

  @override
  State<ConfessionScreen> createState() => _ConfessionScreenState();
}

class _ConfessionScreenState extends State<ConfessionScreen> {
  List<UserModel> _students = [];
  List<ConfessionModel> _records = [];
  String? _selectedStudentId;
  final _dateController = TextEditingController(
    text: DateTime.now().toString().split(' ').first,
  );
  final _noteController = TextEditingController();
  bool _isLoading = true;
  bool _saving = false;
  String? _error;

  UserModel? get _user => AuthService.currentUser;
  UserModel? get _selectedStudent {
    final id = _selectedStudentId;
    if (id == null || id.isEmpty) return null;
    for (final student in _students) {
      if (student.id == id) return student;
    }
    return null;
  }

  bool get _isAdmin => isAdminRole(_user?.role);
  bool get _canRecord => _isAdmin || _user?.role == 'student';

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  Future<void> _load() async {
    if (mounted) {
      setState(() {
        _isLoading = true;
        _error = null;
      });
    }
    try {
      List<UserModel>? loadedStudents;
      String? nextSelectedStudentId = _selectedStudentId;
      if (_isAdmin || _user?.role == 'parent') {
        final users = await ApiService.getUsers(role: 'student');
        if (!mounted) return;
        final uniqueStudents = <String, UserModel>{};
        for (final student in users) {
          if (student.id.isNotEmpty) {
            uniqueStudents.putIfAbsent(student.id, () => student);
          }
        }
        loadedStudents = uniqueStudents.values.toList();
        if (_isAdmin &&
            !loadedStudents.any((student) => student.id == nextSelectedStudentId)) {
          nextSelectedStudentId = loadedStudents.isEmpty
              ? null
              : loadedStudents.first.id;
        }
      }
      final records = await ApiService.getConfessions();
      if (mounted) {
        setState(() {
          if (loadedStudents != null) {
            _students = loadedStudents;
            _selectedStudentId = nextSelectedStudentId;
          }
          _records = records;
          _isLoading = false;
        });
      }
    } catch (error) {
      if (mounted) {
        setState(() {
          _error = error.toString().replaceFirst('Exception: ', '');
          _isLoading = false;
        });
      }
    }
  }

  List<ConfessionModel> get _visibleRecords {
    if (_isAdmin || _user?.role == 'student') return _records;
    final children = _students.map((student) => student.id).toSet();
    return _records
        .where((record) => children.contains(record.studentId))
        .toList();
  }

  Map<String, ConfessionModel> get _latestByStudent {
    final latest = <String, ConfessionModel>{};
    for (final record in _records) {
      latest.putIfAbsent(record.studentId, () => record);
    }
    return latest;
  }

  ConfessionModel? get _latestForCurrentView {
    if (_isAdmin && _selectedStudent != null) {
      for (final record in _records) {
        if (record.studentId == _selectedStudent!.id) return record;
      }
      return null;
    }
    return _visibleRecords.isEmpty ? null : _visibleRecords.first;
  }

  Future<void> _pickConfessionDate() async {
    final now = DateTime.now();
    final firstDate = DateTime(2020);
    final parsed =
        DateTime.tryParse(_dateController.text.trim())?.toLocal() ?? now;
    final initial = parsed.isBefore(firstDate)
        ? firstDate
        : (parsed.isAfter(now) ? now : parsed);
    final picked = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: firstDate,
      lastDate: now,
    );
    if (picked != null && mounted) {
      setState(() {
        _dateController.text = picked.toString().split(' ').first;
      });
    }
  }

  Future<void> _recordConfession() async {
    final studentId = _isAdmin ? _selectedStudent?.id : _user?.id;
    if (studentId == null) return;
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await ApiService.recordConfession(
        studentId: studentId,
        date: _dateController.text.trim(),
        note: _noteController.text.trim(),
      );
      if (!mounted) return;
      _noteController.clear();
      await _load();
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

  Future<void> _editConfession(ConfessionModel record) async {
    final initialDate =
        DateTime.tryParse(record.date)?.toLocal() ?? DateTime.now();
    final result = await showDialog<({DateTime date, String note})>(
      context: context,
      builder: (_) => _EditConfessionDialog(
        studentName: record.studentName,
        initialDate: initialDate,
        initialNote: record.note,
      ),
    );
    if (result == null || !mounted) return;
    try {
      await ApiService.updateConfession(
        id: record.id,
        date: result.date.toString().split(' ').first,
        note: result.note,
      );
      await _load();
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(const SnackBar(content: Text('تم تعديل سجل الاعتراف.')));
      }
    } catch (error) {
      if (mounted) {
        setState(
          () => _error = error.toString().replaceFirst('Exception: ', ''),
        );
      }
    }
  }

  @override
  void dispose() {
    _dateController.dispose();
    _noteController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final latest = _latestForCurrentView;
    final studentOptions = _students
        .where((student) => student.id.isNotEmpty)
        .toList();
    final selectedStudentId =
        studentOptions.any((student) => student.id == _selectedStudentId)
        ? _selectedStudentId
        : null;
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        appBar: AppBar(
          title: Text(_isAdmin ? 'متابعة سجلات الاعتراف' : 'سجل الاعتراف'),
        ),
        body: SafeArea(
          top: false,
          child: _isLoading
              ? const Center(child: CircularProgressIndicator())
              : RefreshIndicator(
                onRefresh: _load,
                child: ListView(
                  padding: const EdgeInsets.all(20),
                  children: [
                    if (_error != null)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 12),
                        child: Text(
                          _error!,
                          style: TextStyle(
                            color: Theme.of(context).colorScheme.error,
                          ),
                        ),
                      ),
                    if (_isAdmin || _user?.role == 'student') ...[
                      if (_isAdmin) ...[
                        DropdownButtonFormField<String>(
                          key: ValueKey(
                            'confession-student-${studentOptions.length}-$selectedStudentId',
                          ),
                          initialValue: selectedStudentId,
                          isExpanded: true,
                          decoration: const InputDecoration(
                            labelText: 'اختر الطالب',
                          ),
                          hint: const Text('لا يوجد طلاب للاختيار'),
                          items: studentOptions
                              .map(
                                (student) => DropdownMenuItem(
                                  value: student.id,
                                  child: Text(student.name),
                                ),
                              )
                              .toList(),
                          onChanged: studentOptions.isEmpty
                              ? null
                              : (studentId) => setState(
                                  () => _selectedStudentId = studentId,
                                ),
                        ),
                        const SizedBox(height: 12),
                      ],
                      Card(
                        child: ListTile(
                          leading: Icon(
                            Icons.history_edu,
                            color: Theme.of(context).colorScheme.primary,
                          ),
                          title: Text(
                            _isAdmin
                                ? _selectedStudent?.name ?? 'آخر سجل'
                                : 'آخر اعتراف مسجل',
                          ),
                          subtitle: Text(
                            latest == null
                                ? 'لا توجد سجلات اعتراف محفوظة.'
                                : '${latest.date.split('T').first}\n${latest.note}',
                          ),
                          trailing: latest == null || _isAdmin
                              ? null
                              : IconButton(
                                  tooltip: 'تعديل آخر اعتراف',
                                  onPressed: () =>
                                      unawaited(_editConfession(latest)),
                                  icon: const Icon(Icons.edit_outlined),
                                ),
                        ),
                      ),
                      const SizedBox(height: 12),
                      if (_canRecord) ...[
                        TextField(
                          controller: _dateController,
                          readOnly: true,
                          onTap: _pickConfessionDate,
                          decoration: const InputDecoration(
                            labelText: 'تاريخ الاعتراف',
                            suffixIcon: Icon(Icons.calendar_month),
                          ),
                        ),
                        const SizedBox(height: 12),
                        TextField(
                          controller: _noteController,
                          maxLength: 1000,
                          maxLines: 3,
                          decoration: const InputDecoration(
                            labelText: 'ملاحظة اختيارية',
                          ),
                        ),
                        const SizedBox(height: 16),
                        ElevatedButton(
                          onPressed:
                              _saving || (_isAdmin && _selectedStudent == null)
                              ? null
                              : _recordConfession,
                          child: Text(
                            _saving ? 'جارٍ الحفظ...' : 'حفظ موعد آخر اعتراف',
                          ),
                        ),
                      ],
                    ],
                    if (_user?.role == 'parent') ...[
                      Text(
                        'سجل اعتراف الأبناء (${_students.length})',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                      const SizedBox(height: 8),
                      if (_students.isEmpty)
                        const Card(
                          child: Padding(
                            padding: EdgeInsets.all(16),
                            child: Text('لا يوجد أبناء مرتبطون بحسابك حالياً.'),
                          ),
                        )
                      else
                        ..._students.map((student) {
                          final record = _latestByStudent[student.id];
                          return Card(
                            margin: const EdgeInsets.only(bottom: 10),
                            child: ListTile(
                              leading: Icon(
                                Icons.history_edu,
                                color: Theme.of(context).colorScheme.primary,
                              ),
                              title: Text(student.name),
                              subtitle: Text(
                                record == null
                                    ? 'لم يُسجَّل موعد اعتراف بعد'
                                    : '${record.date.split('T').first}${record.note.isEmpty ? '' : '\n${record.note}'}',
                              ),
                              isThreeLine: record?.note.isNotEmpty ?? false,
                            ),
                          );
                        }),
                    ],
                    if (_isAdmin) ...[
                      const SizedBox(height: 20),
                      Text(
                        'آخر موعد اعتراف لكل طالب (${_students.length})',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                      const SizedBox(height: 8),
                      if (_students.isEmpty)
                        const Card(
                          child: Padding(
                            padding: EdgeInsets.all(16),
                            child: Text('لا يوجد طلاب في مجموعتك بعد.'),
                          ),
                        )
                      else
                        ..._students.map((student) {
                          final record = _latestByStudent[student.id];
                          return Card(
                            margin: const EdgeInsets.only(bottom: 10),
                            child: ListTile(
                              leading: Icon(
                                Icons.event_available,
                                color: Theme.of(context).colorScheme.primary,
                              ),
                              title: Text(student.name),
                              subtitle: Text(
                                record == null
                                    ? 'لم يسجل موعداً بعد'
                                    : '${record.date.split('T').first}${record.note.isEmpty ? '' : '\n${record.note}'}',
                              ),
                              isThreeLine: record?.note.isNotEmpty ?? false,
                              trailing: record == null
                                  ? null
                                  : IconButton(
                                      tooltip: 'تعديل السجل',
                                      onPressed: () =>
                                          unawaited(_editConfession(record)),
                                      icon: const Icon(Icons.edit_outlined),
                                    ),
                            ),
                          );
                        }),
                    ],
                  ],
                ),
              ),
        ),
      ),
    );
  }
}

class _EditConfessionDialog extends StatefulWidget {
  const _EditConfessionDialog({
    required this.studentName,
    required this.initialDate,
    required this.initialNote,
  });

  final String studentName;
  final DateTime initialDate;
  final String initialNote;

  @override
  State<_EditConfessionDialog> createState() => _EditConfessionDialogState();
}

class _EditConfessionDialogState extends State<_EditConfessionDialog> {
  late final TextEditingController _noteController;
  late DateTime _date;

  @override
  void initState() {
    super.initState();
    _noteController = TextEditingController(text: widget.initialNote);
    _date = widget.initialDate;
  }

  @override
  void dispose() {
    _noteController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      scrollable: true,
      title: Text('تعديل اعتراف ${widget.studentName}'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          OutlinedButton.icon(
            onPressed: () async {
              final now = DateTime.now();
              final firstDate = DateTime(2020);
              final clampedInitial = _date.isBefore(firstDate)
                  ? firstDate
                  : (_date.isAfter(now) ? now : _date);
              final picked = await showDatePicker(
                context: context,
                initialDate: clampedInitial,
                firstDate: firstDate,
                lastDate: now,
              );
              if (picked != null && mounted) {
                setState(() => _date = picked);
              }
            },
            icon: const Icon(Icons.calendar_month),
            label: Text(_date.toString().split(' ').first),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _noteController,
            maxLength: 1000,
            maxLines: 3,
            decoration: const InputDecoration(labelText: 'ملاحظة'),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('إلغاء'),
        ),
        FilledButton(
          onPressed: () => Navigator.pop(
            context,
            (date: _date, note: _noteController.text.trim()),
          ),
          child: const Text('حفظ التعديل'),
        ),
      ],
    );
  }
}
