import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:cached_network_image/cached_network_image.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';
import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../services/push_notification_service.dart';
import '../models/user_model.dart';
import '../models/confession_model.dart';
import '../models/attendance_model.dart';
import '../models/ministry_post_model.dart';
import '../models/task_model.dart';
import '../theme/app_theme.dart';
import '../utils/roles.dart';
import '../utils/liturgy_schedule.dart';
import '../utils/daily_reading_title.dart';
import '../widgets/fathers_section.dart';
import '../widgets/theme_toggle_button.dart';
import '../widgets/church_name_title.dart';
import '../widgets/upcoming_synaxarium_card.dart';
import 'agpeya_screen.dart';
import 'bible_screen.dart';
import 'prayer_checklist_screen.dart';
import 'sunday_school_screen.dart';
import 'liturgy_screen.dart';
import 'newsletters_screen.dart';
import 'gallery_screen.dart';
import 'quiz_screen.dart';
import 'tasks_screen.dart';
import 'attendance_screen.dart';
import 'confession_screen.dart';
import 'trips_screen.dart';
import 'profile_screen.dart';
import 'public_home_screen.dart';
import 'featured_verse_screen.dart';
import 'daily_reading_screen.dart';
import 'student_management_screen.dart';
import 'parent_dashboard_screen.dart';
import 'admin_access_screen.dart';
import 'notifications_screen.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  ConfessionModel? _lastConfession;
  List<AttendanceModel> _attendanceHistory = [];
  UserModel? _childStudent;
  List<UserModel> _children = [];
  Map<String, dynamic> _attendanceSummary = {};
  List<MinistryPostModel> _dailyReadings = [];
  List<MinistryPostModel> _newsPosts = [];
  List<MinistryPostModel> _upcomingLiturgies = [];
  int _openTaskCount = 0;
  Map<String, dynamic>? _featuredVerse;
  Map<String, dynamic>? _dailyReading;
  bool _isLoading = true;
  bool _refreshingLiturgies = false;
  bool _notificationPopupShown = false;
  bool _launchingWhatsApp = false;
  String? _liturgyError;
  String? _dashboardError;

  @override
  void initState() {
    super.initState();
    unawaited(_loadDashboardData());
    unawaited(PushNotificationService.syncIfPermissionGranted());
  }

  Future<void> _loadDashboardData() async {
    final currentUser = AuthService.currentUser;
    var partialFailure = false;
    try {
      final initialResults = await Future.wait([
        ApiService.getPosts(type: 'bible').catchError((_) {
          partialFailure = true;
          return <MinistryPostModel>[];
        }),
        ApiService.getPosts(type: 'psalm').catchError((_) {
          partialFailure = true;
          return <MinistryPostModel>[];
        }),
        ApiService.getPosts(type: 'newsletter').catchError((_) {
          partialFailure = true;
          return <MinistryPostModel>[];
        }),
        ApiService.getPosts(type: 'liturgy').catchError((_) {
          partialFailure = true;
          return <MinistryPostModel>[];
        }),
        ApiService.getStudentTasks(currentUser?.id ?? '').catchError((_) {
          partialFailure = true;
          return <TaskModel>[];
        }),
        ApiService.getAttendanceSummary().catchError((_) {
          partialFailure = true;
          return <String, dynamic>{};
        }),
        ApiService.getFeaturedVerse().catchError((_) {
          partialFailure = true;
          return null;
        }),
        ApiService.getDailyReading().catchError((_) {
          partialFailure = true;
          return null;
        }),
      ]);
      final readings = [
        ...(initialResults[0] as List<MinistryPostModel>),
        ...(initialResults[1] as List<MinistryPostModel>),
      ];
      final newsPosts = initialResults[2] as List<MinistryPostModel>;
      final liturgies = initialResults[3] as List<MinistryPostModel>;
      final tasks = initialResults[4] as List<TaskModel>;
      final attendanceSummary = initialResults[5] as Map<String, dynamic>;
      final featuredVerse = initialResults[6] as Map<String, dynamic>?;
      final dailyReading = initialResults[7] as Map<String, dynamic>?;
      ConfessionModel? confession;
      List<AttendanceModel> attendances = [];
      UserModel? child;
      List<UserModel> children = [];
      if (currentUser?.role == 'student') {
        final personalResults = await Future.wait<dynamic>([
          ApiService.getLastConfession(currentUser!.id).catchError((_) {
            partialFailure = true;
            return null;
          }),
          ApiService.getStudentAttendance(currentUser.id).catchError((_) {
            partialFailure = true;
            return <AttendanceModel>[];
          }),
        ]);
        confession = personalResults[0] as ConfessionModel?;
        attendances = personalResults[1] as List<AttendanceModel>;
      } else if (currentUser?.role == 'parent') {
        final parentRecords = await ApiService.getParentDashboard().catchError((
          _,
        ) {
          partialFailure = true;
          return <Map<String, dynamic>>[];
        });
        final validParentRecords = parentRecords
            .where((record) => record['student'] is Map<String, dynamic>)
            .toList();
        children = validParentRecords
            .map(
              (record) => UserModel.fromJson(
                Map<String, dynamic>.from(record['student'] as Map<String, dynamic>),
              ),
            )
            .toList();
        if (children.isNotEmpty) {
          child = children.first;
          final childRecord = validParentRecords.first;
          final latestConfession = childRecord['latestConfession'];
          if (latestConfession is Map<String, dynamic>) {
            confession = ConfessionModel.fromJson(
              Map<String, dynamic>.from(latestConfession),
            );
          }
          final attendance = childRecord['attendance'];
          if (attendance is List) {
            attendances = attendance
                .whereType<Map<String, dynamic>>()
                .map(
                  (record) => AttendanceModel.fromJson(
                    Map<String, dynamic>.from(record),
                  ),
                )
                .toList();
          }
        }
      }
      if (mounted) {
        setState(() {
          _dailyReadings = readings;
          _newsPosts = newsPosts.take(3).toList();
          _upcomingLiturgies = _sortUpcomingLiturgies(
            liturgies,
          ).take(2).toList();
          _openTaskCount = tasks.where((task) => !task.isCompleted).length;
          _lastConfession = confession;
          _attendanceHistory = attendances;
          _childStudent = child;
          _children = children;
          _attendanceSummary = attendanceSummary;
          _featuredVerse = featuredVerse;
          _dailyReading = dailyReading;
          _dashboardError = partialFailure
              ? 'تعذر تحديث بعض البيانات. اسحب الشاشة للأسفل لإعادة المحاولة.'
              : null;
          _isLoading = false;
        });
        unawaited(_showNotificationPopup());
      }
    } catch (error) {
      if (mounted) {
        setState(() {
          _dashboardError = error.toString().replaceFirst('Exception: ', '');
          _isLoading = false;
        });
      }
    }
  }

  Future<void> _showNotificationPopup() async {
    if (_notificationPopupShown) return;
    _notificationPopupShown = true;
    try {
      final notifications = await ApiService.getNotifications();
      if (!mounted || notifications.isEmpty) return;
      final latest = notifications.first;
      final latestId =
          (latest['_id'] ??
                  latest['id'] ??
                  latest['createdAt'] ??
                  latest['title'] ??
                  '')
              .toString()
              .trim();
      final prefs = await SharedPreferences.getInstance();
      if (!mounted) return;
      if (latestId.isNotEmpty) {
        final lastSeenId = prefs.getString('last_seen_notification_id');
        if (lastSeenId == latestId) return;
        await prefs.setString('last_seen_notification_id', latestId);
        if (!mounted) return;
      }
      final title = latest['title']?.toString().trim();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            title?.isNotEmpty == true
                ? 'تحديث جديد: $title'
                : 'لديك تحديث جديد للآية للجميع.',
          ),
          duration: const Duration(seconds: 6),
          action: SnackBarAction(
            label: 'عرض',
            onPressed: () {
              if (!mounted) return;
              unawaited(
                Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => const NotificationsScreen(),
                  ),
                ),
              );
            },
          ),
        ),
      );
    } catch (_) {
      // A missing popup must not block the dashboard from loading.
    }
  }

  List<MinistryPostModel> _sortUpcomingLiturgies(
    List<MinistryPostModel> liturgies,
  ) {
    final now = DateTime.now();
    bool isPermanent(MinistryPostModel post) => isPermanentLiturgy(
      liturgyType: post.liturgyType,
      eventAt: post.eventAt,
      startTime: post.startTime,
      endTime: post.endTime,
    );

    final upcoming = liturgies.where((post) {
      if (isPermanent(post)) return true;
      final date = DateTime.tryParse(
        post.startAt.isNotEmpty ? post.startAt : post.eventAt,
      )?.toLocal();
      return date == null || !date.isBefore(now);
    }).toList();
    upcoming.sort((a, b) {
      final aPermanent = isPermanent(a);
      final bPermanent = isPermanent(b);
      if (aPermanent != bPermanent) return aPermanent ? -1 : 1;
      if (aPermanent) {
        return comparePermanentLiturgies(
          a.dayOfWeek,
          a.startTime,
          a.endTime,
          b.dayOfWeek,
          b.startTime,
          b.endTime,
          now,
        );
      }
      final aDate = DateTime.tryParse(
        a.startAt.isNotEmpty ? a.startAt : a.eventAt,
      );
      final bDate = DateTime.tryParse(
        b.startAt.isNotEmpty ? b.startAt : b.eventAt,
      );
      if (aDate == null) return bDate == null ? 0 : 1;
      if (bDate == null) return -1;
      return aDate.compareTo(bDate);
    });
    return upcoming;
  }

  Future<void> _refreshLiturgies() async {
    setState(() {
      _refreshingLiturgies = true;
      _liturgyError = null;
    });
    try {
      final liturgies = await ApiService.getPosts(type: 'liturgy');
      if (mounted) {
        setState(() {
          _upcomingLiturgies = _sortUpcomingLiturgies(
            liturgies,
          ).take(2).toList();
        });
      }
    } catch (error) {
      if (mounted) {
        setState(() {
          _liturgyError = error.toString().replaceFirst('Exception: ', '');
        });
      }
    } finally {
      if (mounted) setState(() => _refreshingLiturgies = false);
    }
  }

  String _formatLiturgyDate(String value) {
    final date = DateTime.tryParse(value);
    if (date == null) return 'التاريخ غير محدد';
    final local = date.toLocal();
    final day = local.day.toString().padLeft(2, '0');
    final month = local.month.toString().padLeft(2, '0');
    final time = value.contains('T')
        ? ' · ${local.hour.toString().padLeft(2, '0')}:${local.minute.toString().padLeft(2, '0')}'
        : '';
    return '$day/$month/${local.year}$time';
  }

  String _formatLiturgyTime(String value) {
    final clock = RegExp(r'^(\d{1,2}):(\d{2})$').firstMatch(value);
    final date = clock == null ? DateTime.tryParse(value)?.toLocal() : null;
    final hour = clock == null ? date?.hour : int.tryParse(clock.group(1)!);
    final minute = clock == null ? date?.minute : int.tryParse(clock.group(2)!);
    if (hour == null || minute == null) return 'الوقت غير محدد';
    return '${hour.toString().padLeft(2, '0')}:${minute.toString().padLeft(2, '0')}';
  }

  Future<void> _openMedia(MinistryPostModel post) async {
    final uri = Uri.tryParse(post.mediaUrl);
    if (uri == null || !['http', 'https'].contains(uri.scheme)) return;
    try {
      final opened = await launchUrl(uri, mode: LaunchMode.externalApplication);
      if (!opened && mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(const SnackBar(content: Text('تعذر فتح المرفق.')));
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(const SnackBar(content: Text('تعذر فتح المرفق.')));
      }
    }
  }

  Widget _buildPostMedia(MinistryPostModel post) {
    if (post.mediaUrl.isEmpty) return const SizedBox.shrink();
    if (post.mediaKind.toLowerCase() == 'image') {
      return Padding(
        padding: const EdgeInsets.only(top: 10),
        child: CachedNetworkImage(
          imageUrl: post.mediaUrl,
          height: 190,
          width: double.infinity,
          fit: BoxFit.contain,
          placeholder: (_, _) => const SizedBox(
            height: 190,
            child: Center(child: CircularProgressIndicator()),
          ),
          errorWidget: (_, _, _) => TextButton.icon(
            onPressed: () => unawaited(_openMedia(post)),
            icon: const Icon(Icons.open_in_new),
            label: const Text('فتح الصورة'),
          ),
        ),
      );
    }
    final isPdf = post.mediaKind.toLowerCase() == 'pdf';
    return Align(
      alignment: AlignmentDirectional.centerStart,
      child: TextButton.icon(
        onPressed: () => unawaited(_openMedia(post)),
        icon: Icon(isPdf ? Icons.picture_as_pdf_outlined : Icons.link),
        label: Text(isPdf ? 'فتح ملف PDF' : 'فتح الرابط'),
      ),
    );
  }

  Widget _buildTaskSummary(BuildContext context) {
    return Card(
      child: ListTile(
        leading: const CircleAvatar(child: Icon(Icons.checklist_rounded)),
        title: const Text('المهام غير المكتملة'),
        subtitle: Text('$_openTaskCount'),
        trailing: const Icon(Icons.arrow_back_ios_new_rounded, size: 16),
        onTap: () => unawaited(
          Navigator.of(
            context,
          ).push(MaterialPageRoute<void>(builder: (_) => const TasksScreen())),
        ),
      ),
    );
  }

  Widget _buildLiturgyHighlights() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            const Expanded(
              child: Text(
                'مواعيد القداسات',
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
              ),
            ),
            IconButton(
              tooltip: 'تحديث المواعيد',
              onPressed: _refreshingLiturgies ? null : _refreshLiturgies,
              icon: _refreshingLiturgies
                  ? const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.refresh_rounded),
            ),
            TextButton(
              onPressed: () => unawaited(
                Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => const LiturgyScreen(),
                  ),
                ),
              ),
              child: const Text('عرض الكل'),
            ),
          ],
        ),
        if (_liturgyError != null)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Text(
              _liturgyError!,
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
          ),
        if (_upcomingLiturgies.isEmpty)
          const Card(
            child: Padding(
              padding: EdgeInsets.all(16),
              child: Text('لا توجد مواعيد قادمة منشورة حالياً.'),
            ),
          )
        else
          ..._upcomingLiturgies.map((post) {
            final permanent = isPermanentLiturgy(
              liturgyType: post.liturgyType,
              eventAt: post.eventAt,
              startTime: post.startTime,
              endTime: post.endTime,
            );
            final startValue = post.startAt.isNotEmpty
                ? post.startAt
                : post.eventAt;
            final endValue = post.endAt.isNotEmpty
                ? post.endAt
                : post.autoDeleteAt;
            final scheduleLabel = permanent
                ? 'قداس دائم · البدء ${post.startTime.isEmpty ? 'غير محدد' : _formatLiturgyTime(post.startTime)} · الانتهاء ${post.endTime.isEmpty ? 'غير محدد' : _formatLiturgyTime(post.endTime)}'
                : '${_formatLiturgyDate(startValue)}${startValue.contains('T') ? ' · ${_formatLiturgyTime(startValue)}' : ''}${endValue.isEmpty ? '' : ' – ${_formatLiturgyTime(endValue)}'}';
            return Card(
              child: ListTile(
                leading: Icon(
                  Icons.calendar_month_rounded,
                  color: Theme.of(context).colorScheme.primary,
                ),
                title: Text(post.title),
                subtitle: Text(
                  '$scheduleLabel${post.body.isEmpty ? '' : '\n${post.body}'}',
                ),
                isThreeLine: post.body.isNotEmpty,
              ),
            );
          }),
      ],
    );
  }

  Widget _buildNewsHighlights() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            const Expanded(
              child: Text(
                'آخر الإعلانات',
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
              ),
            ),
            TextButton(
              onPressed: () => unawaited(
                Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => const NewslettersScreen(),
                  ),
                ),
              ),
              child: const Text('عرض الكل'),
            ),
          ],
        ),
        if (_newsPosts.isEmpty)
          const Card(
            child: Padding(
              padding: EdgeInsets.all(16),
              child: Text('لا توجد إعلانات منشورة حالياً.'),
            ),
          )
        else
          ..._newsPosts.map(
            (post) => Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (post.createdAt.isNotEmpty)
                      Text(
                        _formatLiturgyDate(post.createdAt),
                        style: TextStyle(
                          color: AppTheme.textSecondary(context),
                          fontSize: 12,
                        ),
                      ),
                    const SizedBox(height: 4),
                    Text(
                      post.title,
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        color: Theme.of(context).colorScheme.onSurface,
                      ),
                    ),
                    if (post.body.isNotEmpty) ...[
                      const SizedBox(height: 6),
                      Text(post.body, style: const TextStyle(height: 1.5)),
                    ],
                    _buildPostMedia(post),
                  ],
                ),
              ),
            ),
          ),
      ],
    );
  }

  Map<String, dynamic>? _studentAttendanceSummary(String? studentId) {
    if (studentId == null) return null;
    final entries = _attendanceSummary['students'];
    if (entries is! List) return null;
    for (final entry in entries) {
      if (entry is Map<String, dynamic> && entry['studentId']?.toString() == studentId) {
        return Map<String, dynamic>.from(entry);
      }
    }
    return null;
  }

  String _attendancePercentage(Object? rawValue) {
    if (rawValue is! num) return '—';
    final value = rawValue.toDouble();
    return '${value == value.roundToDouble() ? value.toStringAsFixed(0) : value.toStringAsFixed(1)}%';
  }

  Widget _buildAttendanceOverview(UserModel? user) {
    final rawOverall = _attendanceSummary['overall'];
    final overall = rawOverall is Map<String, dynamic>
        ? Map<String, dynamic>.from(rawOverall)
        : null;
    final roleLabel = user?.role == 'student'
        ? 'نسبة حضورك'
        : user?.role == 'parent'
        ? 'متوسط حضور الأبناء'
        : 'متوسط حضور المجموعة';
    final attended = overall?['attended'] ?? 0;
    final total = overall?['total'] ?? 0;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 20,
          runSpacing: 12,
          children: [
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  roleLabel,
                  style: TextStyle(
                    fontWeight: FontWeight.bold,
                    color: Theme.of(context).colorScheme.onSurface,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  _attendancePercentage(overall?['percentage']),
                  style: TextStyle(
                    fontSize: 28,
                    fontWeight: FontWeight.bold,
                    color: Theme.of(context).colorScheme.primary,
                  ),
                ),
              ],
            ),
            Text(
              '$attended من $total سجلاً محتسباً',
              style: TextStyle(color: AppTheme.textSecondary(context)),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildLoadingSkeleton() {
    final colorScheme = Theme.of(context).colorScheme;
    final cardBg = colorScheme.surface;
    final borderClr = colorScheme.outlineVariant;
    final shimmerBg = colorScheme.surfaceContainerHighest;
    return SingleChildScrollView(
      physics: const NeverScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 1120),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Container(
                height: 100,
                decoration: BoxDecoration(
                  color: AppTheme.primaryBurgundy.withValues(alpha: 0.85),
                  borderRadius: BorderRadius.circular(20),
                ),
                padding: const EdgeInsets.all(16),
                child: Row(
                  children: [
                    Container(
                      width: 52,
                      height: 52,
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.15),
                        shape: BoxShape.circle,
                      ),
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Container(
                            height: 18,
                            width: 140,
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.25),
                              borderRadius: BorderRadius.circular(6),
                            ),
                          ),
                          const SizedBox(height: 8),
                          Container(
                            height: 13,
                            width: 80,
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.15),
                              borderRadius: BorderRadius.circular(4),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 14),
              Container(
                height: 80,
                decoration: BoxDecoration(
                  color: cardBg,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: borderClr),
                ),
                padding: const EdgeInsets.all(16),
                child: Row(
                  children: [
                    Container(
                      width: 44,
                      height: 44,
                      decoration: BoxDecoration(
                        color: shimmerBg,
                        borderRadius: BorderRadius.circular(12),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Container(
                            height: 14,
                            width: 180,
                            decoration: BoxDecoration(
                              color: borderClr,
                              borderRadius: BorderRadius.circular(4),
                            ),
                          ),
                          const SizedBox(height: 6),
                          Container(
                            height: 11,
                            width: 110,
                            decoration: BoxDecoration(
                              color: shimmerBg,
                              borderRadius: BorderRadius.circular(4),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 14),
              Container(
                height: 120,
                decoration: BoxDecoration(
                  color: cardBg,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: borderClr),
                ),
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      height: 16,
                      width: 120,
                      decoration: BoxDecoration(
                        color: borderClr,
                        borderRadius: BorderRadius.circular(4),
                      ),
                    ),
                    const SizedBox(height: 12),
                    Container(
                      height: 12,
                      width: double.infinity,
                      decoration: BoxDecoration(
                        color: shimmerBg,
                        borderRadius: BorderRadius.circular(4),
                      ),
                    ),
                    const SizedBox(height: 8),
                    Container(
                      height: 12,
                      width: 200,
                      decoration: BoxDecoration(
                        color: shimmerBg,
                        borderRadius: BorderRadius.circular(4),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 20),
              const Center(
                child: SizedBox(
                  width: 22,
                  height: 22,
                  child: CircularProgressIndicator(strokeWidth: 2),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _launchWhatsApp() async {
    if (_launchingWhatsApp) return;
    _launchingWhatsApp = true;
    try {
      final contact = await ApiService.getContact();
      final url = contact['whatsappUrl']?.toString();
      if (url == null || url.isEmpty) {
        throw Exception('رقم واتساب الكنيسة غير مهيأ في الخادم.');
      }
      final baseUri = Uri.tryParse(url);
      const allowedHosts = {'wa.me', 'api.whatsapp.com', 'www.whatsapp.com'};
      if (baseUri == null ||
          baseUri.scheme != 'https' ||
          !allowedHosts.contains(baseUri.host.toLowerCase())) {
        throw Exception('رابط واتساب غير صالح.');
      }
      final queryParameters = Map<String, String>.from(baseUri.queryParameters)
        ..remove('text');
      final uri = baseUri.replace(queryParameters: queryParameters);
      if (!await launchUrl(uri, mode: LaunchMode.externalApplication)) {
        throw Exception('تعذر فتح واتساب على هذا الجهاز.');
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
      _launchingWhatsApp = false;
    }
  }

  void _openPrimaryDestination(int index) {
    Widget? destination;
    switch (index) {
      case 1:
        destination = const BibleScreen();
        break;
      case 2:
        destination = const AgpeyaScreen();
        break;
      case 3:
        destination = const TasksScreen();
        break;
      case 4:
        _openMoreServices();
        return;
      default:
        return;
    }
    unawaited(
      Navigator.of(
        context,
      ).push(MaterialPageRoute<void>(builder: (_) => destination!)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final user = AuthService.currentUser;
    final isWideLayout = MediaQuery.sizeOf(context).width >= 840;

    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        appBar: AppBar(
          toolbarHeight: isWideLayout ? 64 : 88,
          title: Row(
            children: [
              ClipOval(
                child: Image.asset(
                  'resources/images/kenesa.jpeg',
                  width: 40,
                  height: 40,
                  fit: BoxFit.cover,
                  semanticLabel: 'شعار الكنيسة',
                ),
              ),
              const SizedBox(width: 8),
              const Expanded(child: ChurchNameTitle()),
            ],
          ),
          actions: [
            const ThemeToggleButton(),
            PopupMenuButton<String>(
              tooltip: 'خيارات الحساب',
              onSelected: (value) async {
                if (value == 'profile') {
                  await Navigator.of(context).push(
                    MaterialPageRoute<void>(builder: (_) => const ProfileScreen()),
                  );
                  if (mounted) setState(() {});
                } else if (value == 'logout') {
                  await ApiService.logout();
                  if (!context.mounted) return;
                  unawaited(
                    Navigator.of(context).pushAndRemoveUntil(
                      MaterialPageRoute<void>(
                        builder: (_) => const PublicHomeScreen(),
                      ),
                      (_) => false,
                    ),
                  );
                }
              },
              itemBuilder: (context) => const [
                PopupMenuItem(
                  value: 'profile',
                  child: ListTile(
                    leading: Icon(Icons.person_outline),
                    title: Text('الملف الشخصي'),
                    contentPadding: EdgeInsets.zero,
                  ),
                ),
                PopupMenuItem(
                  value: 'logout',
                  child: ListTile(
                    leading: Icon(Icons.logout),
                    title: Text('تسجيل الخروج'),
                    contentPadding: EdgeInsets.zero,
                  ),
                ),
              ],
            ),
          ],
        ),
        bottomNavigationBar: isWideLayout
            ? null
            : NavigationBar(
                selectedIndex: 0,
                onDestinationSelected: _openPrimaryDestination,
                destinations: const [
                  NavigationDestination(
                    icon: Icon(Icons.home_outlined),
                    selectedIcon: Icon(Icons.home_rounded),
                    label: 'الرئيسية',
                  ),
                  NavigationDestination(
                    icon: Icon(Icons.menu_book_outlined),
                    selectedIcon: Icon(Icons.menu_book_rounded),
                    label: 'الإنجيل',
                  ),
                  NavigationDestination(
                    icon: Icon(Icons.auto_stories_outlined),
                    selectedIcon: Icon(Icons.auto_stories_rounded),
                    label: 'الأجبية',
                  ),
                  NavigationDestination(
                    icon: Icon(Icons.checklist_rounded),
                    selectedIcon: Icon(Icons.checklist_rounded),
                    label: 'المهام',
                  ),
                  NavigationDestination(
                    icon: Icon(Icons.grid_view_rounded),
                    selectedIcon: Icon(Icons.grid_view_rounded),
                    label: 'المزيد',
                  ),
                ],
              ),
        body: SafeArea(
          top: false,
          child: LayoutBuilder(
            builder: (context, constraints) {
            final dashboard = _isLoading
                ? _buildLoadingSkeleton()
                : RefreshIndicator(
                    onRefresh: _loadDashboardData,
                    child: SingleChildScrollView(
                      physics: const AlwaysScrollableScrollPhysics(
                        parent: BouncingScrollPhysics(),
                      ),
                      padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
                      child: Center(
                        child: ConstrainedBox(
                          constraints: const BoxConstraints(maxWidth: 1120),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              if (_dashboardError != null)
                                Container(
                                  margin: const EdgeInsets.only(bottom: 12),
                                  padding: const EdgeInsets.all(14),
                                  decoration: BoxDecoration(
                                    color: Theme.of(context).brightness ==
                                            Brightness.dark
                                        ? AppTheme.accentGold.withValues(
                                            alpha: 0.14,
                                          )
                                        : AppTheme.lightGold,
                                    borderRadius: BorderRadius.circular(14),
                                    border: Border.all(
                                      color: AppTheme.accentGold.withValues(
                                        alpha: 0.6,
                                      ),
                                    ),
                                  ),
                                  child: Row(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Icon(
                                        Icons.sync_problem_outlined,
                                        color: Theme.of(
                                          context,
                                        ).colorScheme.primary,
                                      ),
                                      const SizedBox(width: 10),
                                      Expanded(
                                        child: Text(
                                          _dashboardError!,
                                          style: TextStyle(
                                            color: Theme.of(
                                              context,
                                            ).colorScheme.onSurface,
                                            height: 1.4,
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              // User Welcome Banner
                              Card(
                                color: AppTheme.primaryBurgundy,
                                child: Padding(
                                  padding: const EdgeInsets.all(16.0),
                                  child: Row(
                                    children: [
                                      CircleAvatar(
                                        radius: 28,
                                        backgroundColor: AppTheme.accentGold,
                                        foregroundImage:
                                            user?.picture.isNotEmpty == true
                                            ? CachedNetworkImageProvider(
                                                user!.picture,
                                              )
                                            : null,
                                        onForegroundImageError:
                                            user?.picture.isNotEmpty == true
                                            ? (_, _) {}
                                            : null,
                                        child: Text(
                                          user?.name.isNotEmpty == true
                                              ? user!.name[0]
                                              : 'C',
                                          style: const TextStyle(
                                            fontSize: 24,
                                            fontWeight: FontWeight.bold,
                                            color: AppTheme.darkBurgundy,
                                          ),
                                        ),
                                      ),
                                      const SizedBox(width: 12),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              'أهلاً بك: ${user?.fullNameArabic.isNotEmpty == true ? user!.fullNameArabic : (user?.name ?? '')}',
                                              maxLines: 2,
                                              overflow: TextOverflow.ellipsis,
                                              style: const TextStyle(
                                                fontSize: 18,
                                                fontWeight: FontWeight.bold,
                                                color: AppTheme.accentGold,
                                              ),
                                            ),
                                            const SizedBox(height: 4),
                                            Text(
                                              user?.roleInArabic ?? '',
                                              style: const TextStyle(
                                                fontSize: 13,
                                                color: Colors.white70,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                              if (user?.role == 'student' &&
                                  (user?.assignedAdmin == null ||
                                      user?.assignedAdmin?.isEmpty ==
                                          true)) ...[
                                const SizedBox(height: 12),
                                Container(
                                  padding: const EdgeInsets.all(18),
                                  decoration: BoxDecoration(
                                    color: Theme.of(context).brightness ==
                                            Brightness.dark
                                        ? AppTheme.accentGold.withValues(
                                            alpha: 0.14,
                                          )
                                        : Colors.amber.shade50,
                                    borderRadius: BorderRadius.circular(18),
                                    border: Border.all(
                                      color: Theme.of(context).brightness ==
                                              Brightness.dark
                                          ? AppTheme.accentGold.withValues(
                                              alpha: 0.45,
                                            )
                                          : Colors.amber.shade300,
                                      width: 1.5,
                                    ),
                                  ),
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        children: [
                                          Container(
                                            padding: const EdgeInsets.all(8),
                                            decoration: BoxDecoration(
                                              color: Theme.of(context)
                                                          .brightness ==
                                                      Brightness.dark
                                                  ? AppTheme.accentGold
                                                      .withValues(alpha: 0.22)
                                                  : Colors.amber.shade100,
                                              shape: BoxShape.circle,
                                            ),
                                            child: Icon(
                                              Icons.hourglass_empty_rounded,
                                              color: Theme.of(context)
                                                          .brightness ==
                                                      Brightness.dark
                                                  ? AppTheme.accentGold
                                                  : Colors.amber.shade900,
                                              size: 22,
                                            ),
                                          ),
                                          const SizedBox(width: 12),
                                          Expanded(
                                            child: Text(
                                              'حسابك في انتظار التسكين بالمجموعة',
                                              style: TextStyle(
                                                fontSize: 16,
                                                fontWeight: FontWeight.bold,
                                                color: Theme.of(context)
                                                            .brightness ==
                                                        Brightness.dark
                                                    ? AppTheme.accentGold
                                                    : Colors.amber.shade900,
                                              ),
                                            ),
                                          ),
                                        ],
                                      ),
                                      const SizedBox(height: 10),
                                      Text(
                                        'تم تسجيل حسابك بنجاح! سيقوم أمين مرحلتك أو المسؤول العام بإضافتك إلى مجموعتك الدراسية قريباً.\nفور التسكين، ستظهر لك جميع الدروس والقداسات والمهام وسجلات الحضور بشكل طبيعي.',
                                        style: TextStyle(
                                          fontSize: 13,
                                          height: 1.6,
                                          color: Theme.of(context).brightness ==
                                                  Brightness.dark
                                              ? AppTheme.darkTextLight
                                              : Colors.brown.shade800,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                              const SizedBox(height: 12),
                              const UpcomingSynaxariumCard(),
                              const SizedBox(height: 12),
                              _buildAttendanceOverview(user),
                              const SizedBox(height: 16),
                              _buildTaskSummary(context),
                              const SizedBox(height: 16),

                              const FathersSection(),
                              const SizedBox(height: 16),

                              Card(
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(16),
                                  side: const BorderSide(
                                    color: AppTheme.accentGold,
                                    width: 2,
                                  ),
                                ),
                                child: Padding(
                                  padding: const EdgeInsets.all(16.0),
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        children: [
                                          Icon(
                                            Icons.menu_book,
                                            color: Theme.of(
                                              context,
                                            ).colorScheme.primary,
                                            size: 28,
                                          ),
                                          const SizedBox(width: 8),
                                          Expanded(
                                            child: Text(
                                              'القراءات اليومية (الإنجيل والمزمور)',
                                              style: TextStyle(
                                                fontSize: 18,
                                                fontWeight: FontWeight.bold,
                                                color: Theme.of(
                                                  context,
                                                ).colorScheme.onSurface,
                                              ),
                                            ),
                                          ),
                                          if (user?.role == 'admin')
                                            IconButton(
                                              tooltip: 'إدارة القراءة اليومية',
                                              onPressed:
                                                  _openDailyReadingEditor,
                                              icon: Icon(
                                                Icons.edit_outlined,
                                                color: Theme.of(
                                                  context,
                                                ).colorScheme.primary,
                                              ),
                                            ),
                                        ],
                                      ),
                                      const Divider(height: 20),
                                      Text(
                                        'قراءة اليوم',
                                        style: TextStyle(
                                          fontWeight: FontWeight.bold,
                                          color: Theme.of(
                                            context,
                                          ).colorScheme.primary,
                                        ),
                                      ),
                                      const SizedBox(height: 6),
                                      if (_dailyReading == null)
                                        Text(
                                          _isLoading
                                              ? 'جارٍ تحميل القراءة اليومية...'
                                              : 'لم تُنشر قراءة يومية بعد.',
                                          style: TextStyle(
                                            color: AppTheme.textSecondary(
                                              context,
                                            ),
                                          ),
                                        )
                                      else ...[
                                        Text(
                                          dailyReadingTitle(_dailyReading!),
                                          style: TextStyle(
                                            color: Theme.of(
                                              context,
                                            ).colorScheme.primary,
                                            fontWeight: FontWeight.bold,
                                          ),
                                        ),
                                        const SizedBox(height: 8),
                                        Text(
                                          _dailyReading!['text']?.toString() ??
                                              '',
                                          style: GoogleFonts.amiri(
                                            fontSize: 24,
                                            height: 1.8,
                                            color: Theme.of(
                                              context,
                                            ).colorScheme.onSurface,
                                          ),
                                        ),
                                      ],
                                      if (_dailyReadings.isNotEmpty) ...[
                                        const Divider(height: 20),
                                        ..._dailyReadings.map(
                                          (reading) => Padding(
                                            padding: const EdgeInsets.only(
                                              bottom: 12,
                                            ),
                                            child: Column(
                                              crossAxisAlignment:
                                                  CrossAxisAlignment.start,
                                              children: [
                                                Text(
                                                  reading.title,
                                                  style: TextStyle(
                                                    fontWeight: FontWeight.bold,
                                                    color: Theme.of(
                                                      context,
                                                    ).colorScheme.primary,
                                                  ),
                                                ),
                                                if (reading.body.isNotEmpty)
                                                  Padding(
                                                    padding:
                                                        const EdgeInsets.only(
                                                          top: 4,
                                                        ),
                                                    child: Text(
                                                      reading.body,
                                                      style: const TextStyle(
                                                        fontSize: 14,
                                                        height: 1.5,
                                                      ),
                                                    ),
                                                  ),
                                                _buildPostMedia(reading),
                                              ],
                                            ),
                                          ),
                                        ),
                                      ],
                                    ],
                                  ),
                                ),
                              ),
                              if (_featuredVerse?['text'] is String &&
                                  (_featuredVerse!['text'] as String)
                                      .isNotEmpty) ...[
                                const SizedBox(height: 12),
                                Card(
                                  color: AppTheme.deepNavy,
                                  shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(18),
                                    side: const BorderSide(
                                      color: AppTheme.accentGold,
                                    ),
                                  ),
                                  child: Padding(
                                    padding: const EdgeInsets.all(16),
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        const Text(
                                          'آية للجميع',
                                          style: TextStyle(
                                            color: AppTheme.accentGold,
                                            fontWeight: FontWeight.bold,
                                          ),
                                        ),
                                        const SizedBox(height: 8),
                                        Text(
                                          '«${_featuredVerse!['text']}»',
                                          style: const TextStyle(
                                            fontSize: 17,
                                            height: 1.8,
                                            color: Colors.white,
                                          ),
                                        ),
                                        const SizedBox(height: 6),
                                        Text(
                                          _featuredVerse!['reference']
                                                  ?.toString() ??
                                              '',
                                          style: const TextStyle(
                                            color: AppTheme.accentGold,
                                            fontWeight: FontWeight.w600,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              ],
                              const SizedBox(height: 16),
                              _buildLiturgyHighlights(),
                              const SizedBox(height: 16),
                              _buildNewsHighlights(),
                              const SizedBox(height: 20),

                              // Quick Access Services Grid
                              Text(
                                'خدمات وأقسام التطبيق الكنسي:',
                                style: TextStyle(
                                  fontSize: 18,
                                  fontWeight: FontWeight.bold,
                                  color: Theme.of(
                                    context,
                                  ).colorScheme.onSurface,
                                ),
                              ),
                              const SizedBox(height: 12),

                              LayoutBuilder(
                                builder: (context, constraints) {
                                  final columns = constraints.maxWidth >= 720
                                      ? 4
                                      : constraints.maxWidth >= 480
                                      ? 3
                                      : 2;
                                  return GridView.count(
                                    shrinkWrap: true,
                                    physics:
                                        const NeverScrollableScrollPhysics(),
                                    crossAxisCount: columns,
                                    crossAxisSpacing: 10,
                                    mainAxisSpacing: 10,
                                    childAspectRatio: constraints.maxWidth < 360
                                        ? 1.05
                                        : 1.15,
                                    children: [
                                      _buildServiceTile(
                                        icon: Icons.auto_stories,
                                        title: 'الأجبية',
                                        color: AppTheme.primaryBurgundy,
                                        onTap: () => Navigator.of(context).push(
                                          MaterialPageRoute<void>(
                                            builder: (_) =>
                                                const AgpeyaScreen(),
                                          ),
                                        ),
                                      ),
                                      _buildServiceTile(
                                        icon: Icons.menu_book,
                                        title: 'الإنجيل',
                                        color: AppTheme.darkBurgundy,
                                        onTap: () => Navigator.of(context).push(
                                          MaterialPageRoute<void>(
                                            builder: (_) => const BibleScreen(),
                                          ),
                                        ),
                                      ),
                                      _buildServiceTile(
                                        icon: Icons.checklist,
                                        title: 'صلوات اليوم',
                                        color: Colors.deepOrange.shade700,
                                        onTap: () => Navigator.of(context).push(
                                          MaterialPageRoute<void>(
                                            builder: (_) =>
                                                const PrayerChecklistScreen(),
                                          ),
                                        ),
                                      ),
                                      _buildServiceTile(
                                        icon: Icons.school,
                                        title: 'مدارس الأحد',
                                        color: Colors.blue.shade800,
                                        onTap: () => Navigator.of(context).push(
                                          MaterialPageRoute<void>(
                                            builder: (_) =>
                                                const SundaySchoolScreen(),
                                          ),
                                        ),
                                      ),
                                      _buildServiceTile(
                                        icon: Icons.church,
                                        title: 'القداس الإلهي',
                                        color: Colors.purple.shade800,
                                        onTap: () => Navigator.of(context).push(
                                          MaterialPageRoute<void>(
                                            builder: (_) =>
                                                const LiturgyScreen(),
                                          ),
                                        ),
                                      ),
                                      _buildServiceTile(
                                        icon: Icons.assignment_outlined,
                                        title: 'المهام',
                                        color: Colors.teal.shade800,
                                        onTap: () => Navigator.of(context).push(
                                          MaterialPageRoute<void>(
                                            builder: (_) => const TasksScreen(),
                                          ),
                                        ),
                                      ),
                                      if (user?.role == 'student' ||
                                          user?.role == 'parent' ||
                                          isAdminRole(user?.role))
                                        _buildServiceTile(
                                          icon: Icons.quiz,
                                          title: 'اختبارات MCQs',
                                          color: Colors.amber.shade900,
                                          onTap: () =>
                                              Navigator.of(context).push(
                                                MaterialPageRoute<void>(
                                                  builder: (_) =>
                                                      const QuizScreen(),
                                                ),
                                              ),
                                        ),
                                      _buildServiceTile(
                                        icon: Icons.directions_bus,
                                        title: 'الرحلات والإعلانات',
                                        color: Colors.indigo.shade800,
                                        onTap: () => Navigator.of(context).push(
                                          MaterialPageRoute<void>(
                                            builder: (_) =>
                                                const NewslettersScreen(),
                                          ),
                                        ),
                                      ),
                                      _buildServiceTile(
                                        icon: Icons.collections,
                                        title: 'معرض الصور',
                                        color: Colors.brown.shade700,
                                        onTap: () => Navigator.of(context).push(
                                          MaterialPageRoute<void>(
                                            builder: (_) =>
                                                const GalleryScreen(),
                                          ),
                                        ),
                                      ),
                                      _buildServiceTile(
                                        icon: Icons.chat,
                                        title: 'تواصل واتساب',
                                        color: Colors.green.shade700,
                                        onTap: _launchWhatsApp,
                                      ),
                                      _buildServiceTile(
                                        icon: Icons.badge,
                                        title: 'الملف الشخصي',
                                        color: AppTheme.darkBurgundy,
                                        onTap: () async {
                                          await Navigator.of(context).push(
                                            MaterialPageRoute<void>(
                                              builder: (_) =>
                                                  const ProfileScreen(),
                                            ),
                                          );
                                          if (mounted) setState(() {});
                                        },
                                      ),
                                      if (user?.role == 'admin')
                                        _buildServiceTile(
                                          icon: Icons.menu_book_rounded,
                                          title: 'إدارة القراءة اليومية',
                                          color: AppTheme.primaryBurgundy,
                                          onTap: _openDailyReadingEditor,
                                        ),
                                      if (user?.role == 'admin')
                                        _buildServiceTile(
                                          icon: Icons.format_quote,
                                          title: 'الآية للجميع',
                                          color: AppTheme.primaryBurgundy,
                                          onTap: () => Navigator.of(context).push(
                                            MaterialPageRoute<void>(
                                              builder: (_) =>
                                                  const FeaturedVerseScreen(),
                                            ),
                                          ),
                                        ),
                                    ],
                                  );
                                },
                              ),
                              const SizedBox(height: 24),

                              // DYNAMIC ROLE DASHBOARD
                              if (user?.role == 'parent') ...[
                                // Requirement 15: Parent Account Panel
                                _buildParentPanel(),
                              ] else if (user?.role == 'student') ...[
                                // Student Panel
                                _buildStudentPanel(),
                              ] else if (isAdminRole(user?.role)) ...[
                                // Servant / Admin Panel (Requirement 1 & 3)
                                _buildServantAdminPanel(),
                              ],
                            ],
                          ),
                        ),
                      ),
                    ),
                  );

            if (constraints.maxWidth < 840) return dashboard;
            return Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                NavigationRail(
                  selectedIndex: 0,
                  labelType: NavigationRailLabelType.all,
                  backgroundColor: Theme.of(context).colorScheme.surface,
                  onDestinationSelected: _openPrimaryDestination,
                  destinations: const [
                    NavigationRailDestination(
                      icon: Icon(Icons.home_outlined),
                      selectedIcon: Icon(Icons.home_rounded),
                      label: Text('الرئيسية'),
                    ),
                    NavigationRailDestination(
                      icon: Icon(Icons.menu_book_outlined),
                      selectedIcon: Icon(Icons.menu_book_rounded),
                      label: Text('الإنجيل'),
                    ),
                    NavigationRailDestination(
                      icon: Icon(Icons.auto_stories_outlined),
                      selectedIcon: Icon(Icons.auto_stories_rounded),
                      label: Text('الأجبية'),
                    ),
                    NavigationRailDestination(
                      icon: Icon(Icons.checklist_rounded),
                      selectedIcon: Icon(Icons.checklist_rounded),
                      label: Text('المهام'),
                    ),
                    NavigationRailDestination(
                      icon: Icon(Icons.grid_view_rounded),
                      selectedIcon: Icon(Icons.grid_view_rounded),
                      label: Text('المزيد'),
                    ),
                  ],
                ),
                const VerticalDivider(width: 1, thickness: 1),
                Expanded(child: dashboard),
              ],
            );
            },
          ),
        ),
      ),
    );
  }

  Future<void> _openDailyReadingEditor() async {
    await Navigator.of(
      context,
    ).push<void>(MaterialPageRoute<void>(builder: (_) => const DailyReadingScreen()));
    if (mounted) await _loadDashboardData();
  }

  void _openMoreServices() {
    final user = AuthService.currentUser;
    final isAdmin = isAdminRole(user?.role);
    final options =
        <({String title, IconData icon, Color color, VoidCallback onTap})>[];

    void addPage(
      String title,
      IconData icon,
      Color color,
      Widget page, {
      VoidCallback? onTap,
    }) {
      options.add((
        title: title,
        icon: icon,
        color: color,
        onTap:
            onTap ??
            () => unawaited(
              Navigator.of(
                context,
              ).push(MaterialPageRoute<void>(builder: (_) => page)),
            ),
      ));
    }

    addPage(
      'صلوات اليوم',
      Icons.checklist_rounded,
      Colors.deepOrange,
      const PrayerChecklistScreen(),
    );
    addPage(
      'مدارس الأحد',
      Icons.school_rounded,
      Colors.blue,
      const SundaySchoolScreen(),
    );
    addPage(
      'مواعيد القداسات',
      Icons.church_rounded,
      Colors.purple,
      const LiturgyScreen(),
    );
    addPage(
      'المعرض',
      Icons.photo_library_rounded,
      Colors.teal,
      const GalleryScreen(),
    );
    addPage(
      'الاعتراف',
      Icons.favorite_rounded,
      Colors.pink,
      const ConfessionScreen(),
    );
    addPage(
      'الرحلات والإعلانات',
      Icons.campaign_rounded,
      Colors.indigo,
      const NewslettersScreen(),
    );
    addPage(
      'الإشعارات',
      Icons.notifications_none_rounded,
      Colors.blueGrey,
      const NotificationsScreen(),
    );
    addPage(
      'الرحلات والتسجيل',
      Icons.directions_bus_rounded,
      Colors.deepPurple,
      const TripsScreen(),
    );
    if (user?.role == 'student' || user?.role == 'parent' || isAdmin) {
      addPage(
        'الاختبارات',
        Icons.quiz_rounded,
        Colors.amber.shade800,
        const QuizScreen(),
      );
    }
    if (user?.role == 'parent') {
      addPage(
        'متابعة الأبناء',
        Icons.family_restroom_rounded,
        AppTheme.primaryBurgundy,
        const ParentDashboardScreen(),
      );
    }
    if (isAdmin) {
      addPage(
        'إدارة المراحل والاجتماعات',
        Icons.admin_panel_settings_rounded,
        AppTheme.primaryBurgundy,
        const AdminAccessScreen(),
      );
      addPage(
        'إدارة الطلاب',
        Icons.groups_rounded,
        Colors.deepOrange,
        const StudentManagementScreen(),
      );
      addPage(
        'تسجيل الحضور',
        Icons.fact_check_rounded,
        Colors.blueGrey,
        const AttendanceScreen(),
      );
      if (user?.role == 'admin') {
        addPage(
          'إدارة القراءة اليومية',
          Icons.menu_book_rounded,
          AppTheme.primaryBurgundy,
          const DailyReadingScreen(),
          onTap: _openDailyReadingEditor,
        );
        addPage(
          'الآية للجميع',
          Icons.format_quote_rounded,
          AppTheme.primaryBurgundy,
          const FeaturedVerseScreen(),
        );
      }
    }
    final isDarkTheme = Theme.of(context).brightness == Brightness.dark;
    options.add((
      title: isDarkTheme ? 'الوضع النهاري' : 'الوضع الليلي',
      icon: isDarkTheme
          ? Icons.light_mode_rounded
          : Icons.dark_mode_rounded,
      color: Colors.amber.shade700,
      onTap: () {
        unawaited(ThemeController.toggleTheme());
      },
    ));
    options.add((
      title: 'تواصل واتساب',
      icon: Icons.chat_rounded,
      color: Colors.green.shade700,
      onTap: _launchWhatsApp,
    ));

    unawaited(
      showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (sheetContext) {
        final maxHeight = MediaQuery.sizeOf(sheetContext).height * 0.76;
        final width = MediaQuery.sizeOf(sheetContext).width;
        final columns = width >= 700 ? 4 : 2;
        return SafeArea(
          top: false,
          child: SizedBox(
            height: maxHeight.clamp(360.0, 640.0),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'كل خدماتك',
                            style: TextStyle(
                              fontSize: 20,
                              fontWeight: FontWeight.bold,
                              color: Theme.of(
                                sheetContext,
                              ).colorScheme.onSurface,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            'اختر القسم الذي تريد فتحه.',
                            style: TextStyle(
                              color: Theme.of(
                                sheetContext,
                              ).colorScheme.onSurfaceVariant,
                              fontSize: 13,
                            ),
                          ),
                        ],
                      ),
                      ValueListenableBuilder<ThemeMode>(
                        valueListenable: ThemeController.themeMode,
                        builder: (context, mode, _) {
                          final isDarkMode =
                              Theme.of(context).brightness == Brightness.dark;
                          return OutlinedButton.icon(
                            style: OutlinedButton.styleFrom(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 12,
                                vertical: 10,
                              ),
                              minimumSize: const Size(48, 48),
                            ),
                            icon: Icon(
                              isDarkMode
                                  ? Icons.light_mode_rounded
                                  : Icons.dark_mode_rounded,
                              size: 18,
                            ),
                            label: Text(
                              isDarkMode ? 'الوضع النهاري' : 'الوضع الليلي',
                              style: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                            onPressed: ThemeController.toggleTheme,
                          );
                        },
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Expanded(
                    child: GridView.builder(
                      itemCount: options.length,
                      gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                        crossAxisCount: columns,
                        crossAxisSpacing: 10,
                        mainAxisSpacing: 10,
                        mainAxisExtent:
                            112 *
                            MediaQuery.textScalerOf(
                              sheetContext,
                            ).scale(1.0).clamp(1.0, 1.6),
                      ),
                      itemBuilder: (context, index) {
                        final option = options[index];
                        return _buildServiceTile(
                          icon: option.icon,
                          title: option.title,
                          color: option.color,
                          onTap: () {
                            unawaited(
                              Navigator.of(sheetContext).maybePop().then((_) {
                                if (mounted) option.onTap();
                              }),
                            );
                          },
                        );
                      },
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
      ),
    );
  }

  Widget _buildServiceTile({
    required IconData icon,
    required String title,
    required Color color,
    required VoidCallback onTap,
  }) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final tileColor = isDark
        ? HSLColor.fromColor(color).withLightness(0.72).toColor()
        : color;
    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: tileColor.withValues(alpha: isDark ? 0.18 : 0.14),
                shape: BoxShape.circle,
              ),
              child: Icon(icon, color: tileColor, size: 28),
            ),
            const SizedBox(height: 6),
            Text(
              title,
              textAlign: TextAlign.center,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.bold,
                color: Theme.of(context).colorScheme.onSurface,
              ),
            ),
          ],
        ),
      ),
    );
  }

  // Parent Dashboard View (Requirement 15)
  Widget _buildParentPanel() {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final accentColor = Theme.of(context).colorScheme.primary;
    return Card(
      color: isDark
          ? AppTheme.accentGold.withValues(alpha: 0.12)
          : AppTheme.lightGold,
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(
                  Icons.family_restroom,
                  color: accentColor,
                  size: 28,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'متابعة الأبناء (${_children.length})',
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.bold,
                      color: accentColor,
                    ),
                  ),
                ),
              ],
            ),
            const Divider(),
            const SizedBox(height: 8),

            Text(
              'نسبة الحضور لكل ابن',
              style: TextStyle(
                fontWeight: FontWeight.bold,
                color: Theme.of(context).colorScheme.onSurface,
              ),
            ),
            const SizedBox(height: 8),
            if (_children.isEmpty)
              const Text('لا توجد حسابات أبناء مرتبطة بهذا الرقم حالياً.')
            else
              ..._children.map((child) {
                final summary = _studentAttendanceSummary(child.id);
                final name = child.fullNameArabic.isNotEmpty
                    ? child.fullNameArabic
                    : child.name;
                return Card(
                  margin: const EdgeInsets.only(bottom: 8),
                  child: ListTile(
                    title: Text(
                      name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    subtitle: Text(
                      '${summary?['attended'] ?? 0} من ${summary?['total'] ?? 0} سجلاً محتسباً',
                    ),
                    trailing: Text(
                      _attendancePercentage(summary?['percentage']),
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        color: Theme.of(context).colorScheme.primary,
                      ),
                    ),
                  ),
                );
              }),

            // Last Confession of the first child
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: Icon(
                Icons.bookmark_added,
                color: accentColor,
              ),
              title: Text(
                _childStudent == null
                    ? 'آخر تاريخ اعتراف:'
                    : 'آخر تاريخ اعتراف لـ ${_childStudent!.name}:',
              ),
              subtitle: Text(
                _lastConfession != null
                    ? '${_lastConfession!.date} مع ${_lastConfession!.adminName}'
                    : 'لم يتم تسجيل اعتراف مؤخراً',
                style: const TextStyle(fontWeight: FontWeight.bold),
              ),
            ),

            // Child Attendance Log
            const SizedBox(height: 8),
            Text(
              'آخر سجلات حضور ${_childStudent?.name ?? "المخدوم"}:',
              style: TextStyle(
                fontWeight: FontWeight.bold,
                color: Theme.of(context).colorScheme.onSurface,
              ),
            ),
            const SizedBox(height: 6),
            _attendanceHistory.isEmpty
                ? const Text('لا توجد سجلات حضور مسجلة بعد')
                : Column(
                    children: _attendanceHistory.map((att) {
                      final semantic = SemanticColors.of(context);
                      final statusColor = switch (att.status) {
                        'present' => semantic.success,
                        'late' => semantic.warning,
                        'excused' => AppTheme.textSecondary(context),
                        _ => semantic.danger,
                      };
                      return Padding(
                        padding: const EdgeInsets.symmetric(vertical: 4.0),
                        child: Wrap(
                          alignment: WrapAlignment.spaceBetween,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          spacing: 8,
                          runSpacing: 4,
                          children: [
                            Text('التاريخ: ${att.date}'),
                            Chip(
                              label: Text(
                                att.statusInArabic,
                                style: TextStyle(
                                  color: statusColor,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                              backgroundColor: statusColor.withValues(
                                alpha: isDark ? 0.25 : 0.14,
                              ),
                            ),
                          ],
                        ),
                      );
                    }).toList(),
                  ),
          ],
        ),
      ),
    );
  }

  // Student Dashboard View
  Widget _buildStudentPanel() {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'بيانات ومتابعة المخدوم:',
              style: TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.bold,
                color: Theme.of(context).colorScheme.onSurface,
              ),
            ),
            const Divider(),

            ListTile(
              onTap: () => unawaited(
                Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => const ConfessionScreen(),
                  ),
                ),
              ),
              trailing: const Icon(Icons.chevron_left),
              leading: Icon(
                Icons.history_edu,
                color: Theme.of(context).colorScheme.primary,
              ),
              title: const Text('آخر اعتراف مسجل لك:'),
              subtitle: Text(
                _lastConfession != null
                    ? _lastConfession!.date
                    : 'لا يوجد سجل سابق',
              ),
            ),
          ],
        ),
      ),
    );
  }

  // Servant / Admin Dashboard View (Requirement 1 & 3)
  Widget _buildServantAdminPanel() {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(
                  Icons.admin_panel_settings,
                  color: Theme.of(context).colorScheme.primary,
                  size: 28,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'لوحة تحكم ${AuthService.currentUser?.roleInArabic ?? 'المسؤول'}:',
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.bold,
                      color: Theme.of(context).colorScheme.onSurface,
                    ),
                  ),
                ),
              ],
            ),
            const Divider(),
            const SizedBox(height: 8),

            Wrap(
              spacing: 12,
              runSpacing: 12,
              children: [
                ElevatedButton.icon(
                  onPressed: () {
                    unawaited(
                      Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => const AttendanceScreen(),
                        ),
                      ),
                    );
                  },
                  icon: const Icon(Icons.check_circle_outline),
                  label: const Text('تسجيل الحضور والغياب'),
                ),
                ElevatedButton.icon(
                  onPressed: () {
                    unawaited(
                      Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => const ConfessionScreen(),
                        ),
                      ),
                    );
                  },
                  icon: const Icon(Icons.edit_note),
                  label: const Text('تسجيل متابعة الاعترافات'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
