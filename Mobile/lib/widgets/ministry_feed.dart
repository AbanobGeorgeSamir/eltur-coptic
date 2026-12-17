import 'dart:async';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:material_ui/material_ui.dart';
import 'authenticated_media.dart';
import '../models/ministry_post_model.dart';
import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../utils/roles.dart';
import '../utils/liturgy_schedule.dart';
import '../theme/app_theme.dart';
import 'editorial_motion.dart';
import 'skeleton_loader.dart';

class MinistryFeed extends StatefulWidget {
  final String title;
  final List<String> types;
  final bool gallery;
  final Widget? header;
  final Widget? floatingActionButton;
  final Object? refreshKey;
  final Future<void> Function(MinistryPostModel post)? onEditPost;
  final Future<void> Function(MinistryPostModel post)? onDeletePost;

  const MinistryFeed({
    super.key,
    required this.title,
    required this.types,
    this.gallery = false,
    this.header,
    this.floatingActionButton,
    this.refreshKey,
    this.onEditPost,
    this.onDeletePost,
  });

  @override
  State<MinistryFeed> createState() => _MinistryFeedState();
}

class _MinistryFeedState extends State<MinistryFeed> {
  List<MinistryPostModel> _posts = [];
  String? _error;
  bool _loading = true;

  bool get _isSchedule => widget.types.contains('liturgy');
  bool get _includeUnpublished =>
      _isSchedule && isAdminRole(AuthService.currentUser?.role);

  bool _isPermanent(MinistryPostModel post) => isPermanentLiturgy(
    liturgyType: post.liturgyType,
    eventAt: post.eventAt,
    startTime: post.startTime,
    endTime: post.endTime,
  );

  DateTime? _scheduleStart(MinistryPostModel post) => DateTime.tryParse(
    post.startAt.isNotEmpty ? post.startAt : post.eventAt,
  )?.toLocal();

  DateTime? _scheduleEnd(MinistryPostModel post) => DateTime.tryParse(
    post.endAt.isNotEmpty ? post.endAt : post.autoDeleteAt,
  )?.toLocal();

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  @override
  void didUpdateWidget(covariant MinistryFeed oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.refreshKey != widget.refreshKey) unawaited(_load());
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final groups = await Future.wait(
        widget.types.map(
          (type) => ApiService.getPosts(
            type: type,
            includeUnpublished: type == 'liturgy' && _includeUnpublished,
          ),
        ),
      );
      final posts = groups.expand((items) => items).toList();
      if (_isSchedule) {
        final now = DateTime.now();
        posts.sort((a, b) {
          if (_isPermanent(a) != _isPermanent(b)) {
            return _isPermanent(a) ? -1 : 1;
          }
          if (_isPermanent(a)) {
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
          final aDate = _scheduleStart(a);
          final bDate = _scheduleStart(b);
          final aUpcoming = aDate != null && aDate.isAfter(now);
          final bUpcoming = bDate != null && bDate.isAfter(now);
          if (aUpcoming != bUpcoming) return aUpcoming ? -1 : 1;
          if (aDate == null) return bDate == null ? 0 : 1;
          if (bDate == null) return -1;
          return aUpcoming ? aDate.compareTo(bDate) : bDate.compareTo(aDate);
        });
      } else if (widget.types.contains('trip')) {
        posts.sort((a, b) => b.eventAt.compareTo(a.eventAt));
      } else {
        posts.sort((a, b) => b.createdAt.compareTo(a.createdAt));
      }
      if (mounted) {
        setState(() {
          _posts = posts;
          _error = null;
          _loading = false;
        });
      }
    } catch (error) {
      if (mounted) {
        setState(() {
          _error = error.toString().replaceFirst('Exception: ', '');
          _loading = false;
        });
      }
    }
  }

  static const List<String> _weekdays = [
    'الاثنين',
    'الثلاثاء',
    'الأربعاء',
    'الخميس',
    'الجمعة',
    'السبت',
    'الأحد',
  ];

  static const List<String> _months = [
    'يناير',
    'فبراير',
    'مارس',
    'أبريل',
    'مايو',
    'يونيو',
    'يوليو',
    'أغسطس',
    'سبتمبر',
    'أكتوبر',
    'نوفمبر',
    'ديسمبر',
  ];

  String _eventLabel(String value) {
    final date = DateTime.tryParse(value);
    if (date == null) return 'التاريخ غير محدد';
    final local = date.toLocal();
    final dayLabel =
        '${_weekdays[local.weekday - 1]}، ${local.day} ${_months[local.month - 1]} ${local.year}';
    if (!value.contains('T')) return dayLabel;
    final hour = local.hour % 12 == 0 ? 12 : local.hour % 12;
    final minute = local.minute.toString().padLeft(2, '0');
    final period = local.hour < 12 ? 'ص' : 'م';
    return '$dayLabel · $hour:$minute $period';
  }

  String _timeLabel(String value) {
    final clock = RegExp(r'^(\d{1,2}):(\d{2})$').firstMatch(value);
    final date = clock == null ? DateTime.tryParse(value)?.toLocal() : null;
    final hour = clock == null ? date?.hour : int.tryParse(clock.group(1)!);
    final minute = clock == null ? date?.minute : int.tryParse(clock.group(2)!);
    if (hour == null || minute == null) return 'الوقت غير محدد';
    final hour12 = hour % 12 == 0 ? 12 : hour % 12;
    return '$hour12:${minute.toString().padLeft(2, '0')} ${hour < 12 ? 'ص' : 'م'}';
  }

  String _weekdayLabel(String value) {
    const labels = {
      'sunday': 'الأحد',
      'monday': 'الإثنين',
      'tuesday': 'الثلاثاء',
      'wednesday': 'الأربعاء',
      'thursday': 'الخميس',
      'friday': 'الجمعة',
      'saturday': 'السبت',
    };
    return labels[value] ?? 'الجمعة';
  }

  String _scheduleDateLabel(DateTime date) {
    return '${_weekdays[date.weekday - 1]}، ${date.day} ${_months[date.month - 1]} ${date.year}';
  }

  Future<void> _downloadImage(String value, {String title = ''}) async {
    await downloadAuthenticatedMediaFile(
      context,
      mediaUrl: value,
      title: title,
    );
  }

  Future<void> _openAttachment(
    String value, {
    String mediaKind = 'image',
    String title = '',
  }) async {
    await showAuthenticatedMediaViewer(
      context,
      mediaUrl: value,
      mediaKind: mediaKind,
      title: title,
    );
  }

  Widget _mediaAttachment(MinistryPostModel post) {
    final isImage = widget.gallery || post.mediaKind.toLowerCase() == 'image';
    if (isImage) {
      final imageHeight = widget.gallery ? 180.0 : 220.0;
      return Semantics(
        label: post.title.isNotEmpty ? post.title : 'صورة المنشور',
        image: true,
        child: InkWell(
          onTap: () => unawaited(
            _openAttachment(
              post.mediaUrl,
              mediaKind: 'image',
              title: post.title,
            ),
          ),
          child: CachedNetworkImage(
            imageUrl: post.mediaUrl,
            httpHeaders: ApiService.mediaAuthHeaders(post.mediaUrl),
            height: imageHeight,
            width: double.infinity,
            fit: BoxFit.cover,
            placeholder: (_, _) => SizedBox(
              height: imageHeight,
              child: const Center(child: CircularProgressIndicator()),
            ),
            errorWidget: (_, _, _) => SizedBox(
              height: imageHeight,
              child: Center(
                child: OutlinedButton.icon(
                  onPressed: () => unawaited(
                    _openAttachment(
                      post.mediaUrl,
                      mediaKind: 'image',
                      title: post.title,
                    ),
                  ),
                  icon: const Icon(Icons.open_in_new),
                  label: const Text('فتح الصورة'),
                ),
              ),
            ),
          ),
        ),
      );
    }

    final isPdf = post.mediaKind.toLowerCase() == 'pdf';
    return Padding(
      padding: const EdgeInsetsDirectional.fromSTEB(16, 16, 16, 0),
      child: OutlinedButton.icon(
        onPressed: () => unawaited(_openAttachment(post.mediaUrl, mediaKind: post.mediaKind, title: post.title)),
        icon: Icon(isPdf ? Icons.picture_as_pdf_outlined : Icons.link),
        label: Text(isPdf ? 'فتح ملف PDF' : 'فتح المرفق'),
        style: OutlinedButton.styleFrom(
          alignment: AlignmentDirectional.centerStart,
          padding: const EdgeInsets.all(14),
        ),
      ),
    );
  }

  Widget _postCard(MinistryPostModel post) {
    return Card(
      margin: EdgeInsets.only(bottom: _isSchedule ? 8 : 4),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (post.mediaUrl.isNotEmpty) _mediaAttachment(post),
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (!_isSchedule)
                  Text(
                    post.typeInArabic,
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.primary,
                      fontWeight: FontWeight.bold,
                      fontSize: 12,
                    ),
                  ),
                if (_isSchedule) ...[
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: Theme.of(context).colorScheme.secondaryContainer.withValues(alpha: 0.45),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Icon(
                          Icons.calendar_month_rounded,
                          color: Theme.of(context).colorScheme.primary,
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                _isPermanent(post)
                                    ? 'قداس دائم'
                                    : 'موعد القداس',
                                style: TextStyle(
                                  color: Theme.of(context).colorScheme.primary,
                                  fontSize: 12,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                              const SizedBox(height: 3),
                              Text(
                                _isPermanent(post)
                                    ? '${_weekdayLabel(post.dayOfWeek)} · وقت البدء: ${post.startTime.isEmpty ? 'غير محدد' : _timeLabel(post.startTime)}'
                                    : _scheduleStart(post) == null
                                    ? 'التاريخ غير محدد'
                                    : '${_scheduleDateLabel(_scheduleStart(post)!)} · ${_timeLabel(post.startAt.isNotEmpty ? post.startAt : post.eventAt)}${_scheduleEnd(post) == null ? '' : ' – ${_timeLabel(post.endAt.isNotEmpty ? post.endAt : post.autoDeleteAt)}'}',
                                style: TextStyle(
                                  color: Theme.of(context).colorScheme.onSurface,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              if (_isPermanent(post) && post.endTime.isNotEmpty)
                                Text(
                                  'وقت الانتهاء: ${_timeLabel(post.endTime)}',
                                  style: TextStyle(
                                    color: Theme.of(context).colorScheme.onSurface,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              if (_includeUnpublished && !post.published)
                                Text(
                                  'مخفي عن المستخدمين',
                                  style: TextStyle(
                                    color: Theme.of(context).colorScheme.error,
                                    fontSize: 12,
                                  ),
                                ),
                              if (_includeUnpublished &&
                                  _scheduleEnd(post) != null &&
                                  !_scheduleEnd(post)!.isAfter(DateTime.now()))
                                Text(
                                  'انتهى موعد القداس',
                                  style: TextStyle(
                                    color: Theme.of(context).colorScheme.error,
                                    fontSize: 12,
                                  ),
                                ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),
                ],
                const SizedBox(height: 6),
                Text(
                  post.title,
                  style: TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.bold,
                    color: Theme.of(context).colorScheme.onSurface,
                  ),
                ),
                if (post.body.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Text(post.body, style: const TextStyle(height: 1.6)),
                ],
                if (!_isSchedule && post.eventAt.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Text(
                    'الموعد: ${_eventLabel(post.eventAt)}',
                    style: TextStyle(
                      color: AppTheme.textSecondary(context),
                      fontSize: 12,
                    ),
                  ),
                ],
                if (widget.gallery && post.mediaUrl.isNotEmpty) ...[
                  const SizedBox(height: 10),
                  Align(
                    alignment: AlignmentDirectional.centerStart,
                    child: OutlinedButton.icon(
                      onPressed: () => unawaited(_downloadImage(post.mediaUrl, title: post.title)),
                      icon: const Icon(Icons.download_outlined, size: 18),
                      label: const Text('تنزيل الصورة'),
                    ),
                  ),
                ],
                if (widget.onEditPost != null ||
                    widget.onDeletePost != null) ...[
                  const SizedBox(height: 10),
                  Container(
                    decoration: BoxDecoration(
                      border: Border.all(color: Theme.of(context).colorScheme.outlineVariant),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        if (widget.onEditPost != null)
                          IconButton(
                            tooltip: 'تعديل',
                            onPressed: () =>
                                unawaited(widget.onEditPost!(post)),
                            icon: const Icon(Icons.edit_outlined),
                          ),
                        if (widget.onEditPost != null &&
                            widget.onDeletePost != null)
                          Container(
                            width: 1,
                            height: 28,
                            color: Theme.of(context).colorScheme.outlineVariant,
                          ),
                        if (widget.onDeletePost != null)
                          IconButton(
                            tooltip: 'حذف',
                            onPressed: () =>
                                unawaited(widget.onDeletePost!(post)),
                            color: Theme.of(context).colorScheme.error,
                            icon: const Icon(Icons.delete_outline),
                          ),
                      ],
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final permanentSchedules = _posts.where(_isPermanent).toList();
    final datedSchedules = _posts
        .where((post) => !_isPermanent(post) && _scheduleStart(post) != null)
        .toList();
    final upcomingSchedules = datedSchedules
        .where((post) => _scheduleStart(post)!.isAfter(now))
        .toList();
    final previousSchedules = datedSchedules
        .where((post) => !_scheduleStart(post)!.isAfter(now))
        .toList();
    final undatedSchedules = _posts
        .where((post) => !_isPermanent(post) && _scheduleStart(post) == null)
        .toList();

    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        appBar: AppBar(title: Text(widget.title)),
        floatingActionButton: widget.floatingActionButton,
        body: SafeArea(
          top: false,
          child: _loading
            ? (widget.header != null
                ? ListView(
                    padding: const EdgeInsets.all(16),
                    children: [
                      widget.header!,
                      const SizedBox(height: 12),
                      const SkeletonCardList(
                        count: 3,
                        shrinkWrap: true,
                        physics: NeverScrollableScrollPhysics(),
                        padding: EdgeInsets.zero,
                      ),
                    ],
                  )
                : const SkeletonCardList(count: 4))
            : _error != null
            ? (widget.header != null
                ? RefreshIndicator(
                    onRefresh: _load,
                    child: ListView(
                      physics: const AlwaysScrollableScrollPhysics(),
                      padding: const EdgeInsets.all(16),
                      children: [
                        widget.header!,
                        const SizedBox(height: 16),
                        Card(
                          child: Padding(
                            padding: const EdgeInsets.all(20),
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                const Icon(Icons.cloud_off_outlined, size: 32),
                                const SizedBox(height: 10),
                                Text(_error!, textAlign: TextAlign.center),
                                const SizedBox(height: 12),
                                FilledButton.icon(
                                  onPressed: _load,
                                  icon: const Icon(Icons.refresh_rounded),
                                  label: const Text('إعادة المحاولة'),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ],
                    ),
                  )
                : Center(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Icon(Icons.cloud_off_outlined, size: 36),
                          const SizedBox(height: 10),
                          Text(_error!, textAlign: TextAlign.center),
                          const SizedBox(height: 12),
                          FilledButton.icon(
                            onPressed: _load,
                            icon: const Icon(Icons.refresh_rounded),
                            label: const Text('إعادة المحاولة'),
                          ),
                        ],
                      ),
                    ),
                  ))
            : RefreshIndicator(
                onRefresh: _load,
                child: _isSchedule
                    ? ListView(
                        physics: const AlwaysScrollableScrollPhysics(),
                        padding: const EdgeInsets.all(16),
                        children: [
                          if (widget.header != null) widget.header!,
                          Container(
                            width: double.infinity,
                            padding: const EdgeInsets.all(16),
                            decoration: BoxDecoration(
                              color: Theme.of(context).colorScheme.primary
                                  .withValues(alpha: 0.08),
                              border: Border.all(
                                color: Theme.of(context).colorScheme.primary
                                    .withValues(alpha: 0.2),
                              ),
                              borderRadius: BorderRadius.circular(16),
                            ),
                            child: Row(
                              children: [
                                Icon(
                                  Icons.info_outline,
                                  color: Theme.of(context).colorScheme.primary,
                                ),
                                const SizedBox(width: 10),
                                const Expanded(
                                  child: Text(
                                    'المواعيد القادمة تظهر أولاً. اسحب الصفحة للأسفل لتحديث القائمة.',
                                    style: TextStyle(height: 1.5),
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 16),
                          if (permanentSchedules.isNotEmpty) ...[
                            Text(
                              'القداسات الدائمة (${permanentSchedules.length})',
                              style: TextStyle(
                                fontSize: 18,
                                fontWeight: FontWeight.bold,
                                color: Theme.of(context).colorScheme.primary,
                              ),
                            ),
                            const SizedBox(height: 8),
                            ...permanentSchedules.map(_postCard),
                            const SizedBox(height: 12),
                          ],
                          Text(
                            'المواعيد القادمة',
                            style: TextStyle(
                              fontSize: 18,
                              fontWeight: FontWeight.bold,
                              color: Theme.of(context).colorScheme.primary,
                            ),
                          ),
                          const SizedBox(height: 8),
                          if (upcomingSchedules.isEmpty)
                            const Card(
                              child: Padding(
                                padding: EdgeInsets.all(16),
                                child: Text('لا توجد مواعيد قادمة حالياً.'),
                              ),
                            ),
                          ...upcomingSchedules.map(_postCard),
                          if (previousSchedules.isNotEmpty)
                            ExpansionTile(
                              tilePadding: const EdgeInsets.symmetric(
                                horizontal: 16,
                              ),
                              childrenPadding: const EdgeInsets.only(bottom: 8),
                              title: Text(
                                'المواعيد السابقة (${previousSchedules.length})',
                              ),
                              children: previousSchedules.map(_postCard).toList(),
                            ),
                          if (undatedSchedules.isNotEmpty) ...[
                            const SizedBox(height: 12),
                            Text(
                              'مواعيد تحتاج إلى تحديد التاريخ (${undatedSchedules.length})',
                              style: TextStyle(
                                fontWeight: FontWeight.bold,
                                color: AppTheme.textSecondary(context),
                              ),
                            ),
                            ...undatedSchedules.map(_postCard),
                          ],
                        ],
                      )
                    : ListView.builder(
                        physics: const AlwaysScrollableScrollPhysics(),
                        padding: const EdgeInsets.all(16),
                        itemCount:
                            (widget.header != null ? 1 : 0) +
                            (_posts.isEmpty ? 1 : _posts.length),
                        itemBuilder: (context, index) {
                          final headerOffset = widget.header != null ? 1 : 0;
                          if (widget.header != null && index == 0) {
                            return widget.header!;
                          }
                          if (_posts.isEmpty) {
                            return const Padding(
                              padding: EdgeInsets.symmetric(vertical: 40),
                              child: Center(
                                child: Text('لا يوجد محتوى منشور حالياً.'),
                              ),
                            );
                          }
                          final postIndex = index - headerOffset;
                          return EditorialEntrance(
                            index: postIndex,
                            child: _postCard(_posts[postIndex]),
                          );
                        },
                      ),
              ),
        ),
      ),
    );
  }
}
