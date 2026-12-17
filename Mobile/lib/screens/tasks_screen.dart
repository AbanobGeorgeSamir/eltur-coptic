import 'dart:async';

import 'package:material_ui/material_ui.dart';
import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../utils/roles.dart';
import '../models/task_model.dart';
import '../theme/app_theme.dart';
import '../widgets/grade_scope_fields.dart';
import '../widgets/skeleton_loader.dart';
import 'task_assign_screen.dart';

class TasksScreen extends StatefulWidget {
  const TasksScreen({super.key});

  @override
  State<TasksScreen> createState() => _TasksScreenState();
}

class _TasksScreenState extends State<TasksScreen> {
  List<TaskModel> _tasks = [];
  final _searchController = TextEditingController();
  Timer? _searchDebounce;
  String _searchQuery = '';
  String _filter = 'all';
  bool _isLoading = true;
  String? _error;
  Map<String, Map<String, String>> _taskAudiences = {};
  String? _savingScopeId;

  @override
  void initState() {
    super.initState();
    unawaited(_loadTasks());
  }

  Future<void> _loadTasks() async {
    if (!mounted) return;
    setState(() => _isLoading = true);
    final user = AuthService.currentUser;
    final studentId = user?.id ?? '';

    try {
      final tasks = await ApiService.getStudentTasks(studentId);
      if (mounted) {
        setState(() {
          _tasks = tasks;
          _taskAudiences = {
            for (final task in tasks.where((task) => task.isGroupTask))
              task.id: {'grade': task.grade},
          };
          _error = null;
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

  Future<void> _saveTaskAudience(TaskModel task) async {
    setState(() => _savingScopeId = task.id);
    try {
      await ApiService.updateTaskAudience(
        task.id,
        _taskAudiences[task.id] ?? const {'grade': ''},
      );
      if (!mounted) return;
      await _loadTasks();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('تم تحديث نطاق ظهور المهمة.')),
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
      if (mounted) setState(() => _savingScopeId = null);
    }
  }

  @override
  void dispose() {
    _searchDebounce?.cancel();
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _submitTask(TaskModel task) async {
    try {
      final note = await showDialog<String>(
        context: context,
        builder: (_) => _SubmitTaskDialog(taskTitle: task.title),
      );
      if (note == null || !mounted) return;
      await ApiService.toggleTaskComplete(task.id, completionNote: note);
      if (!mounted) return;
      await _loadTasks();
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(error.toString().replaceFirst('Exception: ', '')),
          ),
        );
      }
    }
  }

  Future<void> _deleteTask(TaskModel task) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        scrollable: true,
        title: const Text('حذف المهمة'),
        content: Text('هل أنت متأكد من حذف المهمة "${task.title}" نهائياً؟'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: const Text('إلغاء'),
          ),
          FilledButton.icon(
            onPressed: () => Navigator.pop(dialogContext, true),
            icon: const Icon(Icons.delete_outline),
            label: const Text('حذف'),
            style: FilledButton.styleFrom(
              backgroundColor: Theme.of(dialogContext).colorScheme.error,
              foregroundColor: Theme.of(dialogContext).colorScheme.onError,
            ),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    try {
      await ApiService.deleteTask(task.id);
      if (!mounted) return;
      await _loadTasks();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('تم حذف المهمة بنجاح.')),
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
    }
  }

  @override
  Widget build(BuildContext context) {
    final userRole = AuthService.currentUser?.role ?? 'student';
    final isServantOrAdmin = isAdminRole(userRole);
    final completedCount = _tasks.where((task) => task.isCompleted).length;
    final pendingCount = _tasks.length - completedCount;
    final progress = _tasks.isEmpty ? 0.0 : completedCount / _tasks.length;
    final query = _searchQuery;
    final visibleTasks = _tasks.where((task) {
      final statusMatches =
          _filter == 'all' ||
          (_filter == 'pending' && !task.isCompleted) ||
          (_filter == 'completed' && task.isCompleted);
      final textMatches =
          query.isEmpty ||
          '${task.title} ${task.description}'.toLowerCase().contains(query);
      return statusMatches && textMatches;
    }).toList();

    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        appBar: AppBar(title: const Text('مهام ومسئوليات إعدادي خدمة')),
        floatingActionButton: isServantOrAdmin
            ? FloatingActionButton.extended(
                onPressed: () async {
                  final res = await Navigator.of(context).push<bool>(MaterialPageRoute<bool>(builder: (_) => const TaskAssignScreen()),
                  );
                  if (!mounted) return;
                  if (res == true) await _loadTasks();
                },
                icon: const Icon(Icons.add_task),
                label: const Text('إسناد مهمة جديدة'),
              )
            : null,
        body: SafeArea(
          top: false,
          child: _isLoading
            ? const SkeletonCardList(count: 4)
            : RefreshIndicator(
                onRefresh: _loadTasks,
                child: ListView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: const EdgeInsets.fromLTRB(16, 16, 16, 88),
                  children: [
                    if (_error != null)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 10),
                        child: Text(
                          _error!,
                          style: TextStyle(
                            color: Theme.of(context).colorScheme.error,
                          ),
                        ),
                      ),
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                const Expanded(
                                  child: Text(
                                    'إنجاز المهام',
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                      fontWeight: FontWeight.bold,
                                    ),
                                  ),
                                ),
                                Text(
                                  '${(progress * 100).round()}%',
                                  style: TextStyle(
                                    color: Theme.of(context).colorScheme.primary,
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 10),
                            LinearProgressIndicator(
                              value: progress,
                              minHeight: 8,
                              borderRadius: BorderRadius.circular(8),
                            ),
                            const SizedBox(height: 8),
                            Text(
                              '$completedCount مكتملة · $pendingCount قيد التنفيذ',
                              style: TextStyle(
                                fontSize: 12,
                                color: AppTheme.textSecondary(context),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 8,
                      children: [
                        for (final choice in [
                          ('all', 'الكل'),
                          ('pending', 'قيد التنفيذ'),
                          ('completed', 'مكتملة'),
                        ])
                          ChoiceChip(
                            label: Text(choice.$2),
                            selected: _filter == choice.$1,
                            onSelected: (_) =>
                                setState(() => _filter = choice.$1),
                          ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: _searchController,
                      onChanged: (value) {
                        _searchDebounce?.cancel();
                        _searchDebounce = Timer(
                          const Duration(milliseconds: 300),
                          () {
                            if (mounted) {
                              setState(() {
                                _searchQuery = value.trim().toLowerCase();
                              });
                            }
                          },
                        );
                      },
                      decoration: InputDecoration(
                        prefixIcon: const Icon(Icons.search),
                        suffixIcon: _searchController.text.isEmpty && query.isEmpty
                            ? null
                            : IconButton(
                                tooltip: 'مسح البحث',
                                onPressed: () {
                                  _searchDebounce?.cancel();
                                  _searchController.clear();
                                  setState(() => _searchQuery = '');
                                },
                                icon: const Icon(Icons.close),
                              ),
                        hintText: 'ابحث في المهام',
                      ),
                    ),
                    const SizedBox(height: 12),
                    if (_tasks.isEmpty)
                      Card(
                        margin: const EdgeInsets.symmetric(vertical: 20),
                        child: Padding(
                          padding: const EdgeInsets.all(32),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Container(
                                width: 56,
                                height: 56,
                                decoration: BoxDecoration(
                                  color: AppTheme.accentGold.withValues(alpha: 0.15),
                                  shape: BoxShape.circle,
                                ),
                                child: Icon(
                                  Icons.checklist_rounded,
                                  color: Theme.of(context).colorScheme.primary,
                                  size: 28,
                                ),
                              ),
                              const SizedBox(height: 16),
                              Text(
                                'لا توجد مهام حالياً',
                                style: TextStyle(
                                  fontSize: 16,
                                  fontWeight: FontWeight.bold,
                                  color: Theme.of(context).colorScheme.primary,
                                ),
                              ),
                              const SizedBox(height: 6),
                              Text(
                                'ستظهر المهام والواجبات الروحية الجديدة هنا فور إسنادها.',
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                  fontSize: 13,
                                  color: AppTheme.textSecondary(context),
                                ),
                              ),
                            ],
                          ),
                        ),
                      )
                    else if (visibleTasks.isEmpty)
                      const Card(
                        child: Padding(
                          padding: EdgeInsets.all(18),
                          child: Text('لا توجد مهام مطابقة لهذا الاختيار.'),
                        ),
                      )
                    else
                      ...visibleTasks.map(
                        (task) => Card(
                          margin: const EdgeInsets.only(bottom: 12),
                          child: CheckboxListTile(
                            value: task.isCompleted,
                            activeColor: Theme.of(context).colorScheme.primary,
                            controlAffinity: ListTileControlAffinity.leading,
                            title: Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    task.title,
                                    style: TextStyle(
                                      fontWeight: FontWeight.bold,
                                      decoration: task.isCompleted
                                          ? TextDecoration.lineThrough
                                          : null,
                                    ),
                                  ),
                                ),
                                if (isServantOrAdmin)
                                  IconButton(
                                    tooltip: 'حذف المهمة',
                                    icon: Icon(
                                      Icons.delete_outline,
                                      color: Theme.of(context).colorScheme.error,
                                      size: 20,
                                    ),
                                    onPressed: () =>
                                        unawaited(_deleteTask(task)),
                                  ),
                              ],
                            ),
                            subtitle: Padding(
                              padding: const EdgeInsets.only(top: 4),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  if (task.description.isNotEmpty)
                                    Text(task.description),
                                  if (task.isGroupTask &&
                                      isAdminRole(userRole)) ...[
                                    const SizedBox(height: 6),
                                    Text(
                                      'مهمة للمجموعة · أكملها ${task.completedCount} طالب',
                                    ),
                                  ],
                                  if (isAdminRole(userRole) &&
                                      task.studentName.isNotEmpty) ...[
                                    const SizedBox(height: 6),
                                    Text('الطالب: ${task.studentName}'),
                                  ],
                                  const SizedBox(height: 6),
                                  Wrap(
                                    spacing: 8,
                                    runSpacing: 5,
                                    children: [
                                      Text(
                                        'الخادم: ${task.adminName}',
                                        style: const TextStyle(fontSize: 12),
                                      ),
                                      if (task.dueAt.isNotEmpty)
                                        Text(
                                          'الموعد: ${task.dueAt}',
                                          style: const TextStyle(fontSize: 12),
                                        ),
                                      if (task.completionNote.isNotEmpty &&
                                          !(isAdminRole(userRole) &&
                                              task.isGroupTask))
                                        Text(
                                          'ملاحظة التسليم: ${task.completionNote}',
                                          style: const TextStyle(fontSize: 12),
                                        ),
                                    ],
                                  ),
                                  if (isAdminRole(userRole) &&
                                      task.isGroupTask) ...[
                                    if (task.audienceMode.isEmpty)
                                      Container(
                                        margin: const EdgeInsets.only(top: 10),
                                        padding: const EdgeInsets.all(10),
                                        decoration: BoxDecoration(
                                          color: SemanticColors.of(
                                            context,
                                          ).warning.withValues(alpha: 0.1),
                                          borderRadius: BorderRadius.circular(
                                            10,
                                          ),
                                        ),
                                        child: const Text(
                                          'مهمة قديمة بلا نطاق مرحلة محفوظ؛ هي مخفية عن الطلاب حتى حفظ نطاقها.',
                                          style: TextStyle(fontSize: 12),
                                        ),
                                      ),
                                    const SizedBox(height: 10),
                                    GradeScopeFields(
                                      user: AuthService.currentUser,
                                      grade:
                                          _taskAudiences[task.id]?['grade'] ??
                                          '',
                                      onChanged: (key, value) => setState(() {
                                        final audience =
                                            Map<String, String>.from(
                                              _taskAudiences[task.id] ??
                                                  const {},
                                            );
                                        if (key == 'grade') {
                                          audience['grade'] = value;
                                        }
                                        _taskAudiences[task.id] = audience;
                                      }),
                                    ),
                                    Align(
                                      alignment:
                                          AlignmentDirectional.centerStart,
                                      child: OutlinedButton(
                                        onPressed: _savingScopeId == task.id
                                            ? null
                                            : () => unawaited(
                                                _saveTaskAudience(task),
                                              ),
                                        child: Text(
                                          _savingScopeId == task.id
                                              ? 'جارٍ حفظ النطاق...'
                                              : 'حفظ نطاق المهمة',
                                        ),
                                      ),
                                    ),
                                    const SizedBox(height: 8),
                                    const SizedBox(height: 10),
                                    const Text(
                                      'تسليمات وملاحظات الطلاب:',
                                      style: TextStyle(
                                        fontWeight: FontWeight.bold,
                                      ),
                                    ),
                                    const SizedBox(height: 5),
                                    if (task.completions.isEmpty)
                                      const Text(
                                        'لم يسلّم أي طالب هذه المهمة بعد.',
                                      ),
                                    ...task.completions.map(
                                      (completion) => Container(
                                        width: double.infinity,
                                        margin: const EdgeInsets.only(
                                          bottom: 6,
                                        ),
                                        padding: const EdgeInsets.all(10),
                                        decoration: BoxDecoration(
                                          color: SemanticColors.of(
                                            context,
                                          ).success.withValues(alpha: 0.08),
                                          borderRadius: BorderRadius.circular(
                                            10,
                                          ),
                                          border: Border.all(
                                            color: SemanticColors.of(
                                              context,
                                            ).success.withValues(alpha: 0.22),
                                          ),
                                        ),
                                        child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              completion.studentName,
                                              style: const TextStyle(
                                                fontWeight: FontWeight.w600,
                                              ),
                                            ),
                                            if (completion
                                                .completedAt
                                                .isNotEmpty)
                                              Text(
                                                'تاريخ التسليم: ${completion.completedAt.split('T').first}',
                                                style: const TextStyle(
                                                  fontSize: 12,
                                                ),
                                              ),
                                            Text(
                                              completion.completionNote.isEmpty
                                                  ? 'لا توجد ملاحظة مرفقة.'
                                                  : 'ملاحظة التسليم: ${completion.completionNote}',
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                            onChanged:
                                userRole == 'student' && !task.isCompleted
                                ? (_) => unawaited(_submitTask(task))
                                : null,
                          ),
                        ),
                      ),
                  ],
                ),
              ),
        ),
      ),
    );
  }
}

class _SubmitTaskDialog extends StatefulWidget {
  const _SubmitTaskDialog({required this.taskTitle});

  final String taskTitle;

  @override
  State<_SubmitTaskDialog> createState() => _SubmitTaskDialogState();
}

class _SubmitTaskDialogState extends State<_SubmitTaskDialog> {
  final _noteController = TextEditingController();

  @override
  void dispose() {
    _noteController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      scrollable: true,
      title: const Text('تسليم المهمة'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            widget.taskTitle,
            style: const TextStyle(fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _noteController,
            maxLength: 2000,
            maxLines: 4,
            decoration: const InputDecoration(
              labelText: 'ملاحظات التسليم (اختياري)',
              alignLabelWithHint: true,
            ),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('إلغاء'),
        ),
        FilledButton(
          onPressed: () => Navigator.pop(context, _noteController.text.trim()),
          child: const Text('تسليم المهمة'),
        ),
      ],
    );
  }
}
