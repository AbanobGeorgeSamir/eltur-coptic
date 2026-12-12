import 'dart:async';

import 'package:material_ui/material_ui.dart';
import '../services/api_service.dart';
import '../utils/roles.dart';
import '../services/auth_service.dart';
import '../models/quiz_model.dart';
import '../theme/app_theme.dart';
import '../widgets/grade_scope_fields.dart';
import 'quiz_solver_screen.dart';
import 'quiz_creator_screen.dart';

class QuizScreen extends StatefulWidget {
  const QuizScreen({super.key});

  @override
  State<QuizScreen> createState() => _QuizScreenState();
}

class _QuizScreenState extends State<QuizScreen> {
  List<QuizModel> _quizzes = [];
  List<QuizAttemptModel> _myAttempts = [];
  List<Map<String, dynamic>> _parentAttempts = [];
  Map<String, List<QuizResultModel>> _adminResults = {};
  final Set<String> _loadingResultsIds = {};
  Map<String, Map<String, String>> _quizAudiences = {};
  String? _savingAudienceId;
  bool _isLoading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    unawaited(_loadData());
  }

  Future<void> _loadData() async {
    if (!mounted) return;
    final user = AuthService.currentUser;
    if (user?.role != 'student' &&
        user?.role != 'parent' &&
        !isAdminRole(user?.role)) {
      if (mounted) {
        setState(() {
          _quizzes = [];
          _myAttempts = [];
          _parentAttempts = [];
          _adminResults = {};
          _error = null;
          _isLoading = false;
        });
      }
      return;
    }
    setState(() => _isLoading = true);
    final studentId = user?.id ?? '';

    try {
      final quizzes = await ApiService.getQuizzes();
      final attempts = user?.role == 'student'
          ? await ApiService.getStudentQuizAttempts(studentId)
          : <QuizAttemptModel>[];
      final parentAttempts = user?.role == 'parent'
          ? await ApiService.getParentQuizAttempts()
          : <Map<String, dynamic>>[];
      final adminResults = <String, List<QuizResultModel>>{};
      if (mounted) {
        setState(() {
          _quizzes = quizzes;
          _quizAudiences = {
            for (final quiz in quizzes)
              quiz.id: {'grade': quiz.grade, 'meetingGroup': quiz.meetingGroup},
          };
          _myAttempts = attempts;
          _parentAttempts = parentAttempts;
          _adminResults = adminResults;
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

  Future<void> _loadQuizResults(String quizId) async {
    if (_loadingResultsIds.contains(quizId)) return;
    setState(() => _loadingResultsIds.add(quizId));
    try {
      final results = await ApiService.getQuizResults(quizId);
      if (!mounted) return;
      setState(() {
        _adminResults[quizId] = results;
      });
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
        setState(() => _loadingResultsIds.remove(quizId));
      }
    }
  }

  Widget _buildParentQuizResults() {
    final attemptsByQuiz = <String, List<Map<String, dynamic>>>{};
    for (final attempt in _parentAttempts) {
      final quiz = attempt['quiz'];
      final quizId = quiz is Map
          ? (quiz['_id'] ?? quiz['id'] ?? '').toString()
          : (quiz ?? '').toString();
      if (quizId.isEmpty) continue;
      attemptsByQuiz.putIfAbsent(quizId, () => []).add(attempt);
    }

    return RefreshIndicator(
      onRefresh: _loadData,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          const Text(
            'نتائج اختبارات الأبناء',
            style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 8),
          const Text('يمكنك متابعة الاختبارات التي قدمها الأبناء ودرجاتهم.'),
          if (_error != null) ...[
            const SizedBox(height: 12),
            Text(
              _error!,
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
          ],
          if (_quizzes.isEmpty)
            const Padding(
              padding: EdgeInsets.only(top: 24),
              child: Text('لا توجد اختبارات منشورة حالياً.'),
            ),
          for (final quiz in _quizzes)
            Card(
              margin: const EdgeInsets.only(top: 12),
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      quiz.title,
                      style: const TextStyle(fontWeight: FontWeight.bold),
                    ),
                    if (quiz.description.isNotEmpty) ...[
                      const SizedBox(height: 4),
                      Text(quiz.description),
                    ],
                    const SizedBox(height: 8),
                    for (final attempt in attemptsByQuiz[quiz.id] ?? const [])
                      Builder(
                        builder: (context) {
                          final student = attempt['student'];
                          final studentName = student is Map
                              ? student['name']?.toString() ?? 'أحد الأبناء'
                              : 'أحد الأبناء';
                          return ListTile(
                            contentPadding: EdgeInsets.zero,
                            title: Text(studentName),
                            subtitle: Text(
                              'النتيجة: ${attempt['score'] ?? 0} / ${attempt['total'] ?? 0}',
                            ),
                          );
                        },
                      ),
                    if ((attemptsByQuiz[quiz.id] ?? const []).isEmpty)
                      const Text('لم يقدم أحد الأبناء هذا الاختبار بعد.'),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }

  Future<void> _saveQuizAudience(QuizModel quiz) async {
    setState(() => _savingAudienceId = quiz.id);
    try {
      await ApiService.updateQuizAudience(
        quiz.id,
        _quizAudiences[quiz.id] ?? const {'grade': '', 'meetingGroup': ''},
      );
      await _loadData();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('تم تحديث مرحلة الاختبار واجتماعه.')),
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
      if (mounted) setState(() => _savingAudienceId = null);
    }
  }

  Future<void> _deleteQuiz(QuizModel quiz) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        scrollable: true,
        title: const Text('حذف الاختبار'),
        content: Text('هل أنت متأكد من حذف الاختبار "${quiz.title}" وجميع نتائجه نهائياً؟'),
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
      await ApiService.deleteQuiz(quiz.id);
      await _loadData();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('تم حذف الاختبار بنجاح.')),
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

    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('مسابقات واختبارات كتابية (MCQs)'),
          actions: [
            IconButton(
              tooltip: 'تحديث الاختبارات والنتائج',
              onPressed: _isLoading ? null : _loadData,
              icon: const Icon(Icons.refresh),
            ),
          ],
        ),
        floatingActionButton: isServantOrAdmin
            ? FloatingActionButton.extended(
                onPressed: () async {
                  final res = await Navigator.of(context).push<bool>(MaterialPageRoute<bool>(
                      builder: (_) => const QuizCreatorScreen(),
                    ),
                  );
                  if (!mounted) return;
                  if (res == true) await _loadData();
                },
                icon: const Icon(Icons.add),
                label: const Text('إنشاء اختبار جديد'),
              )
            : null,
        body: SafeArea(
          top: false,
          child: _isLoading
            ? const Center(child: CircularProgressIndicator())
            : userRole == 'parent'
            ? _buildParentQuizResults()
            : userRole != 'student' && !isAdminRole(userRole)
            ? const Center(
                child: Padding(
                  padding: EdgeInsets.all(24),
                  child: Text(
                    'حل الاختبارات متاح لحسابات الطلاب فقط.',
                    textAlign: TextAlign.center,
                  ),
                ),
              )
            : RefreshIndicator(
                onRefresh: _loadData,
                child: SingleChildScrollView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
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
                      if (_myAttempts.isNotEmpty) ...[
                        Text(
                          'نتائج ودرجات الاختبارات السابقة:',
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.bold,
                            color: Theme.of(context).colorScheme.primary,
                          ),
                        ),
                        const SizedBox(height: 10),
                        ..._myAttempts.map(
                          (att) => Card(
                            color: Theme.of(context).colorScheme.secondaryContainer.withValues(alpha: 0.5),
                            margin: const EdgeInsets.only(bottom: 8),
                            child: ListTile(
                              leading: Icon(
                                Icons.fact_check_outlined,
                                color: Theme.of(context).colorScheme.primary,
                                size: 32,
                              ),
                              title: Text(
                                att.quizTitle,
                                style: const TextStyle(
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                              trailing: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 12,
                                  vertical: 6,
                                ),
                                decoration: BoxDecoration(
                                  color: Theme.of(context).colorScheme.primary,
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: Text(
                                  'الدرجة: ${att.score} / ${att.total}',
                                  style: TextStyle(
                                    color: Theme.of(context).colorScheme.onPrimary,
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(height: 20),
                      ],

                      Text(
                        isServantOrAdmin
                            ? 'الاختبارات ونتائج الطلاب:'
                            : 'الاختبارات المتاحة للحل:',
                        style: TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.bold,
                          color: Theme.of(context).colorScheme.onSurface,
                        ),
                      ),
                      const SizedBox(height: 10),

                      _quizzes.isEmpty
                          ? const Center(
                              child: Text('لا توجد اختبارات متاحة حالياً'),
                            )
                          : ListView.builder(
                              shrinkWrap: true,
                              physics: const NeverScrollableScrollPhysics(),
                              itemCount: _quizzes.length,
                              itemBuilder: (context, index) {
                                final quiz = _quizzes[index];
                                QuizAttemptModel? previousAttempt;
                                for (final attempt in _myAttempts) {
                                  if (attempt.quizId == quiz.id) {
                                    previousAttempt = attempt;
                                    break;
                                  }
                                }
                                return Card(
                                  margin: const EdgeInsets.only(bottom: 12),
                                  child: Padding(
                                    padding: const EdgeInsets.all(16.0),
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Row(
                                          children: [
                                            Expanded(
                                              child: Text(
                                                quiz.title,
                                                style: TextStyle(
                                                  fontSize: 18,
                                                  fontWeight: FontWeight.bold,
                                                  color: Theme.of(context).colorScheme.primary,
                                                ),
                                              ),
                                            ),
                                            if (isServantOrAdmin)
                                              IconButton(
                                                tooltip: 'حذف الاختبار',
                                                icon: Icon(
                                                  Icons.delete_outline,
                                                  color: Theme.of(
                                                    context,
                                                  ).colorScheme.error,
                                                  size: 20,
                                                ),
                                                onPressed: () =>
                                                    unawaited(_deleteQuiz(quiz)),
                                              ),
                                          ],
                                        ),
                                        const SizedBox(height: 6),
                                        Text(quiz.description),
                                        if (isServantOrAdmin) ...[
                                          const SizedBox(height: 12),
                                          if (quiz.audienceMode.isEmpty)
                                            Container(
                                              margin: const EdgeInsets.only(
                                                bottom: 10,
                                              ),
                                              padding: const EdgeInsets.all(10),
                                              decoration: BoxDecoration(
                                                color: SemanticColors.of(
                                                  context,
                                                ).warning.withValues(
                                                  alpha: 0.1,
                                                ),
                                                borderRadius:
                                                    BorderRadius.circular(10),
                                              ),
                                              child: const Text(
                                                'اختبار قديم بلا نطاق مرحلة محفوظ؛ هو مخفي عن الطلاب حتى حفظ نطاقه.',
                                                style: TextStyle(fontSize: 12),
                                              ),
                                            ),
                                          GradeScopeFields(
                                            user: AuthService.currentUser,
                                            grade:
                                                _quizAudiences[quiz
                                                    .id]?['grade'] ??
                                                '',
                                            meetingGroup:
                                                _quizAudiences[quiz
                                                    .id]?['meetingGroup'] ??
                                                '',
                                            onChanged: (key, value) => setState(
                                              () {
                                                final audience =
                                                    Map<String, String>.from(
                                                      _quizAudiences[quiz.id] ??
                                                          const {},
                                                    );
                                                if (key == 'grade') {
                                                  audience['grade'] = value;
                                                  audience['meetingGroup'] = '';
                                                } else {
                                                  audience['meetingGroup'] =
                                                      value;
                                                }
                                                _quizAudiences[quiz.id] =
                                                    audience;
                                              },
                                            ),
                                          ),
                                          Align(
                                            alignment: AlignmentDirectional
                                                .centerStart,
                                            child: OutlinedButton(
                                              onPressed:
                                                  _savingAudienceId == quiz.id
                                                  ? null
                                                  : () => unawaited(
                                                      _saveQuizAudience(quiz),
                                                    ),
                                              child: Text(
                                                _savingAudienceId == quiz.id
                                                    ? 'جارٍ الحفظ...'
                                                    : 'حفظ نطاق الاختبار',
                                              ),
                                            ),
                                          ),
                                          const SizedBox(height: 14),
                                          ExpansionTile(
                                            tilePadding: EdgeInsets.zero,
                                            title: Text(
                                              _adminResults.containsKey(quiz.id)
                                                  ? 'نتائج الطلاب (${_adminResults[quiz.id]!.length})'
                                                  : 'عرض نتائج الطلاب',
                                              style: TextStyle(
                                                fontWeight: FontWeight.bold,
                                                color: Theme.of(context).colorScheme.primary,
                                              ),
                                            ),
                                            onExpansionChanged: (expanded) {
                                              if (expanded &&
                                                  !_adminResults.containsKey(quiz.id)) {
                                                unawaited(
                                                  _loadQuizResults(quiz.id),
                                                );
                                              }
                                            },
                                            children: [
                                              if (_loadingResultsIds.contains(quiz.id))
                                                const Padding(
                                                  padding: EdgeInsets.all(12),
                                                  child: Center(
                                                    child: CircularProgressIndicator(),
                                                  ),
                                                )
                                              else
                                                _buildResultsTable(
                                                  _adminResults[quiz.id] ?? const [],
                                                ),
                                            ],
                                          ),
                                        ],
                                        if (userRole == 'student') ...[
                                          const SizedBox(height: 8),
                                          Text(
                                            'تنبيه: يُسمح بإرسال هذا الاختبار مرة واحدة فقط.',
                                            style: TextStyle(
                                              color: SemanticColors.of(
                                                context,
                                              ).warning,
                                              fontSize: 12,
                                              fontWeight: FontWeight.w600,
                                            ),
                                          ),
                                        ],
                                        const SizedBox(height: 10),
                                        Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.stretch,
                                          children: [
                                            Text(
                                              'عدد الأسئلة: ${quiz.questions.length} أسئلة اختيار من متعدد',
                                            ),
                                            if (userRole == 'student')
                                              Padding(
                                                padding: const EdgeInsets.only(
                                                  top: 10,
                                                ),
                                                child: previousAttempt == null
                                                    ? Align(
                                                        alignment:
                                                            AlignmentDirectional
                                                                .centerStart,
                                                        child: ElevatedButton.icon(
                                                          onPressed: () async {
                                                            final res =
                                                                await Navigator.of(
                                                                  context,
                                                                 ).push<bool>(MaterialPageRoute<bool>(
                                                                    builder: (_) =>
                                                                        QuizSolverScreen(
                                                                          quiz:
                                                                              quiz,
                                                                        ),
                                                                  ),
                                                                );
                                                            if (!mounted) return;
                                                            if (res == true) {
                                                              await _loadData();
                                                            }
                                                          },
                                                          icon: const Icon(
                                                            Icons.play_arrow,
                                                          ),
                                                          label: const Text(
                                                            'بدء الاختبار',
                                                          ),
                                                        ),
                                                      )
                                                    : Container(
                                                        width: double.infinity,
                                                        padding:
                                                            const EdgeInsets.all(
                                                              12,
                                                            ),
                                                        decoration: BoxDecoration(
                                                          color: SemanticColors.of(
                                                            context,
                                                          ).success.withValues(
                                                            alpha: 0.1,
                                                          ),
                                                          border: Border.all(
                                                            color: SemanticColors.of(
                                                              context,
                                                            ).success.withValues(
                                                              alpha: 0.25,
                                                            ),
                                                          ),
                                                          borderRadius:
                                                              BorderRadius.circular(
                                                                14,
                                                              ),
                                                        ),
                                                        child: Text(
                                                          'تم تقديم هذا الاختبار مسبقاً · الدرجة: ${previousAttempt.score} / ${previousAttempt.total}',
                                                          style: TextStyle(
                                                            color: SemanticColors.of(
                                                              context,
                                                            ).success,
                                                            fontWeight:
                                                                FontWeight.bold,
                                                          ),
                                                        ),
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
                    ],
                  ),
                ),
              ),
        ),
      ),
    );
  }

  Widget _buildResultsTable(List<QuizResultModel> results) {
    if (results.isEmpty) {
      return const Card(
        child: Padding(
          padding: EdgeInsets.all(12),
          child: Text('لا توجد نتائج مسجلة لهذا الاختبار بعد.'),
        ),
      );
    }

    return Card(
      clipBehavior: Clip.antiAlias,
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: DataTable(
          columns: const [
            DataColumn(label: Text('#')),
            DataColumn(label: Text('الطالب')),
            DataColumn(label: Text('النتيجة')),
            DataColumn(label: Text('تاريخ التقديم')),
          ],
          rows: [
            for (var index = 0; index < results.length; index++)
              DataRow(
                cells: [
                  DataCell(Text('${index + 1}')),
                  DataCell(Text(results[index].displayName)),
                  DataCell(
                    Text('${results[index].score} / ${results[index].total}'),
                  ),
                  DataCell(
                    Text(_formatSubmittedAt(results[index].submittedAt)),
                  ),
                ],
              ),
          ],
        ),
      ),
    );
  }

  String _formatSubmittedAt(String value) {
    final date = DateTime.tryParse(value)?.toLocal();
    if (date == null) return '—';
    String twoDigits(int number) => number.toString().padLeft(2, '0');
    return '${date.year}/${twoDigits(date.month)}/${twoDigits(date.day)} ${twoDigits(date.hour)}:${twoDigits(date.minute)}';
  }
}
