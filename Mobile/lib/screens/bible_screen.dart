import 'dart:async';
import 'dart:convert';

import 'package:cached_network_image/cached_network_image.dart';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:google_fonts/google_fonts.dart';
import '../widgets/authenticated_media.dart';
import '../data/bible_books.dart';
import '../models/ministry_post_model.dart';
import '../services/api_service.dart';
import '../widgets/asset_pdf_viewer.dart';
import '../widgets/theme_toggle_button.dart';

import '../theme/app_theme.dart';
import '../utils/daily_reading_title.dart';

String _latinizeDigits(String value) => value.replaceAllMapped(
  RegExp(r'[٠-٩]'),
  (match) => '٠١٢٣٤٥٦٧٨٩'.indexOf(match.group(0)!).toString(),
);

String _arabicizeDigits(Object? value) => value.toString().replaceAllMapped(
  RegExp(r'\d'),
  (match) => '٠١٢٣٤٥٦٧٨٩'[int.parse(match.group(0)!)],
);

String _normalizeArabic(String value) => _latinizeDigits(value)
    .replaceAll(RegExp(r'[\u064B-\u065F\u0670\u06D6-\u06ED]'), '')
    .replaceAll(RegExp('[أإآ]'), 'ا')
    .replaceAll('ى', 'ي')
    .toLowerCase();

class BibleScreen extends StatefulWidget {
  const BibleScreen({super.key});

  @override
  State<BibleScreen> createState() => _BibleScreenState();
}

class _BibleScreenState extends State<BibleScreen> {
  final _searchController = TextEditingController();
  Timer? _searchDebounce;
  List<Map<String, dynamic>> _filteredVerses = const [];
  final Map<String, Map<String, dynamic>> _cache = {};
  String _bookId = 'Matt';
  String _testament = 'NT';
  String? _selectedVerse = 'all';
  int _chapterNumber = 1;
  Map<String, dynamic>? _bookData;
  bool _loading = true;
  bool _showControls = false;
  bool _showDailyReading = false;
  bool _dailyReadingLoading = false;
  bool _dailyReadingLoaded = false;
  Map<String, dynamic>? _dailyReading;
  List<MinistryPostModel> _dailyReadingPosts = [];
  String? _dailyReadingError;
  String? _error;

  List<dynamic> get _chapters =>
      _bookData?['chapters'] as List<dynamic>? ?? const [];

  List<({String id, String name, String testament})> get _testamentBooks =>
      bibleBooks.where((book) => book.testament == _testament).toList();

  void _selectTestament(String testament) {
    if (_testament == testament) return;
    final firstBook = bibleBooks.firstWhere(
      (book) => book.testament == testament,
    );
    setState(() => _testament = testament);
    unawaited(_loadBook(firstBook.id));
  }

  Map<String, dynamic>? get _currentChapter {
    for (final chapter in _chapters) {
      if (chapter is Map<String, dynamic> && chapter['chapter'] == _chapterNumber) {
        return Map<String, dynamic>.from(chapter);
      }
    }
    return null;
  }

  List<dynamic> get _currentVerses =>
      _currentChapter?['verses'] as List<dynamic>? ?? const [];

  @override
  void initState() {
    super.initState();
    unawaited(_loadBook(_bookId));
  }

  Future<void> _loadBook(String id) async {
    setState(() {
      _bookId = id;
      _bookData = _cache[id];
      _chapterNumber = 1;
      _selectedVerse = 'all';
      _searchController.clear();
      _loading = _bookData == null;
      _error = null;
    });
    if (_bookData != null) {
      _filteredVerses = _computeVisibleVerses();
      return;
    }
    try {
      final jsonText = await rootBundle.loadString('resources/bible/$id.json');
      final data = Map<String, dynamic>.from(jsonDecode(jsonText) as Map<String, dynamic>);
      _cache[id] = data;
      _preNormalizeBook(data);
      if (mounted && _bookId == id) {
        setState(() {
          _bookData = data;
          _loading = false;
          _filteredVerses = _computeVisibleVerses();
        });
      }
    } catch (error) {
      if (mounted && _bookId == id) {
        setState(() {
          _error = error.toString();
          _loading = false;
        });
      }
    }
  }

  Future<void> _toggleDailyReading() async {
    if (_showDailyReading) {
      setState(() => _showDailyReading = false);
      return;
    }

    setState(() => _showDailyReading = true);
    if (_dailyReadingLoaded || _dailyReadingLoading) return;
    await _loadDailyReading();
  }

  Future<void> _loadDailyReading() async {
    setState(() {
      _dailyReadingLoading = true;
      _dailyReadingError = null;
    });
    try {
      final results = await Future.wait<dynamic>([
        ApiService.getDailyReading(),
        ApiService.getPosts(type: 'bible'),
        ApiService.getPosts(type: 'psalm'),
      ]);
      if (!mounted) return;
      setState(() {
        _dailyReading = results[0] as Map<String, dynamic>?;
        _dailyReadingPosts = [
          ...(results[1] as List<MinistryPostModel>),
          ...(results[2] as List<MinistryPostModel>),
        ];
        _dailyReadingLoaded = true;
        _dailyReadingLoading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _dailyReadingError = error.toString().replaceFirst('Exception: ', '');
        _dailyReadingLoading = false;
      });
    }
  }

  Future<void> _openDailyReadingAttachment(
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

  void _preNormalizeBook(Map<String, dynamic> data) {
    final chapters = data['chapters'] as List<dynamic>? ?? const [];
    for (final rawChapter in chapters) {
      if (rawChapter is! Map<String, dynamic>) continue;
      final verses = rawChapter['verses'] as List<dynamic>? ?? const [];
      for (final rawVerse in verses) {
        if (rawVerse is Map<String, dynamic> && rawVerse['_normalized'] == null) {
          rawVerse['_normalized'] = _normalizeArabic(
            rawVerse['text']?.toString() ?? '',
          );
        }
      }
    }
  }

  void _onSearchChanged(String _) {
    _searchDebounce?.cancel();
    _searchDebounce = Timer(const Duration(milliseconds: 200), () {
      if (!mounted) return;
      setState(() {
        _filteredVerses = _computeVisibleVerses();
      });
    });
  }

  @override
  void dispose() {
    _searchDebounce?.cancel();
    _searchController.dispose();
    super.dispose();
  }

  List<Map<String, dynamic>> _computeVisibleVerses() {
    final query = _searchController.text.trim();
    if (query.isNotEmpty) {
      final normalized = _normalizeArabic(query);
      final reference = RegExp(
        r'^(\d+)\s*[:：.]\s*(\d+)$',
      ).firstMatch(normalized);
      final matches = <Map<String, dynamic>>[];
      for (final rawChapter in _chapters) {
        if (rawChapter is! Map<String, dynamic>) continue;
        final chapter = Map<String, dynamic>.from(rawChapter);
        final number = chapter['chapter'] as int? ?? 0;
        final verses = chapter['verses'] as List<dynamic>? ?? const [];
        for (final rawVerse in verses) {
          if (rawVerse is! Map<String, dynamic>) continue;
          final verse = Map<String, dynamic>.from(rawVerse);
          final verseNumber = verse['number'] as int? ?? 0;
          final text = verse['text']?.toString() ?? '';
          final matchesQuery = reference != null
              ? number == int.parse(reference.group(1)!) &&
                    verseNumber == int.parse(reference.group(2)!)
              : (verse['_normalized']?.toString() ?? _normalizeArabic(text)).contains(normalized);
          if (matchesQuery) matches.add({...verse, 'chapter': number});
        }
      }
      return matches;
    }

    return _currentVerses
        .whereType<Map<String, dynamic>>()
        .map((verse) => Map<String, dynamic>.from(verse))
        .where(
          (verse) =>
              _selectedVerse == 'all' ||
              verse['number'].toString() == _selectedVerse,
        )
        .toList();
  }

  @override
  Widget build(BuildContext context) {
    final book = bibleBooks.firstWhere((item) => item.id == _bookId);
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        backgroundColor: Theme.of(context).scaffoldBackgroundColor,
        appBar: AppBar(
          title: Text(
            '${book.name} · ${_arabicizeDigits(_chapterNumber)}',
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
          actions: [
            const ThemeToggleButton(),
            IconButton(
              tooltip: 'اختيار السفر والإصحاح والبحث',
              icon: Icon(_showControls ? Icons.close : Icons.tune),
              onPressed: () => setState(() => _showControls = !_showControls),
            ),
            IconButton(
              tooltip: _showDailyReading
                  ? 'إخفاء القراءات اليومية'
                  : 'القراءات اليومية',
              icon: Icon(
                _showDailyReading
                    ? Icons.menu_book_rounded
                    : Icons.article_outlined,
              ),
              onPressed: _toggleDailyReading,
            ),
          ],
        ),
        body: SafeArea(
          top: false,
          child: _loading
            ? const Center(child: CircularProgressIndicator())
            : _error != null
            ? Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(_error!, textAlign: TextAlign.center),
                      const SizedBox(height: 12),
                      FilledButton.icon(
                        onPressed: () => unawaited(_loadBook(_bookId)),
                        icon: const Icon(Icons.refresh),
                        label: const Text('إعادة المحاولة'),
                      ),
                    ],
                  ),
                ),
              )
            : CustomScrollView(
                slivers: [
                  SliverPadding(
                    padding: const EdgeInsets.fromLTRB(8, 8, 8, 0),
                    sliver: SliverToBoxAdapter(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                  if (_showControls)
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Text(
                              'ابحث عن آية',
                              style: TextStyle(
                                fontSize: 20,
                                fontWeight: FontWeight.bold,
                                color: Theme.of(context).colorScheme.onSurface,
                              ),
                            ),
                            const SizedBox(height: 4),
                            const Text(
                              'اختر العهد والسفر والإصحاح والعدد، أو ابحث بكلمة أو مرجع مثل 3:16.',
                            ),
                            const SizedBox(height: 12),
                            SegmentedButton<String>(
                              showSelectedIcon: false,
                              segments: const [
                                ButtonSegment(
                                  value: 'OT',
                                  label: Text('العهد القديم'),
                                ),
                                ButtonSegment(
                                  value: 'NT',
                                  label: Text('العهد الجديد'),
                                ),
                              ],
                              selected: {_testament},
                              onSelectionChanged: (selection) =>
                                  _selectTestament(selection.first),
                            ),
                            const SizedBox(height: 14),
                            DropdownButtonFormField<String>(
                              key: ValueKey('bible-book-$_testament-$_bookId'),
                              initialValue: _bookId,
                              isExpanded: true,
                              decoration: const InputDecoration(
                                labelText: 'السفر',
                              ),
                              items: _testamentBooks
                                  .map(
                                    (item) => DropdownMenuItem(
                                      value: item.id,
                                      child: Text(item.name),
                                    ),
                                  )
                                  .toList(),
                              onChanged: (value) {
                                if (value != null) {
                                  final selectedBook = bibleBooks.firstWhere(
                                    (item) => item.id == value,
                                  );
                                  setState(
                                    () => _testament = selectedBook.testament,
                                  );
                                  unawaited(_loadBook(value));
                                }
                              },
                            ),
                            const SizedBox(height: 10),
                            Row(
                              children: [
                                Expanded(
                                  child: Builder(
                                    builder: (context) {
                                      final chapterNumbers = _chapters
                                          .whereType<Map<String, dynamic>>()
                                          .map(
                                            (chapter) =>
                                                (chapter['chapter'] as num?)
                                                    ?.toInt(),
                                          )
                                          .whereType<int>()
                                          .toList();
                                      return DropdownButtonFormField<int>(
                                        key: ValueKey(
                                          'bible-chapter-$_bookId-$_chapterNumber',
                                        ),
                                        initialValue:
                                            chapterNumbers.contains(
                                              _chapterNumber,
                                            )
                                            ? _chapterNumber
                                            : null,
                                        isExpanded: true,
                                        decoration: const InputDecoration(
                                          labelText: 'الإصحاح',
                                        ),
                                        items: chapterNumbers
                                            .map(
                                              (number) => DropdownMenuItem(
                                                value: number,
                                                child: Text('$number'),
                                              ),
                                            )
                                            .toList(),
                                        onChanged: (value) => setState(() {
                                          _chapterNumber = value ?? 1;
                                          _selectedVerse = 'all';
                                          _searchController.clear();
                                          _filteredVerses =
                                              _computeVisibleVerses();
                                        }),
                                      );
                                    },
                                  ),
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: DropdownButtonFormField<String>(
                                    key: ValueKey(
                                      'bible-verse-$_bookId-$_chapterNumber-$_selectedVerse',
                                    ),
                                    initialValue: _selectedVerse,
                                    isExpanded: true,
                                    decoration: const InputDecoration(
                                      labelText: 'العدد',
                                    ),
                                    items: [
                                      const DropdownMenuItem(
                                        value: 'all',
                                        child: Text('الإصحاح كاملاً'),
                                      ),
                                      ..._currentVerses
                                          .whereType<Map<String, dynamic>>()
                                          .map(
                                            (verse) => (verse['number'] as num?)?.toInt(),
                                          )
                                          .whereType<int>()
                                          .map(
                                            (number) => DropdownMenuItem(
                                              value: '$number',
                                              child: Text('$number'),
                                            ),
                                          ),
                                    ],
                                    onChanged: (value) => setState(() {
                                      _selectedVerse = value ?? 'all';
                                      _searchController.clear();
                                      _filteredVerses = _computeVisibleVerses();
                                    }),
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 10),
                            TextField(
                              controller: _searchController,
                              onChanged: _onSearchChanged,
                              decoration: InputDecoration(
                                labelText: 'بحث داخل ${book.name}',
                                hintText: 'كلمة أو مرجع مثل 3:16',
                                prefixIcon: const Icon(Icons.search),
                                suffixIcon: _searchController.text.isEmpty
                                    ? null
                                    : IconButton(
                                        tooltip: 'مسح البحث',
                                        onPressed: () {
                                          _searchController.clear();
                                          setState(() {
                                            _filteredVerses = _computeVisibleVerses();
                                          });
                                        },
                                        icon: const Icon(Icons.close),
                                      ),
                              ),
                            ),
                            const SizedBox(height: 12),
                            OutlinedButton.icon(
                              onPressed: () => unawaited(
                                Navigator.of(context).push(
                                  MaterialPageRoute<void>(
                                    builder: (_) => const BiblePdfScreen(),
                                  ),
                                ),
                              ),
                              icon: const Icon(Icons.picture_as_pdf_outlined),
                              label: const Text('فتح ملف الكتاب PDF'),
                            ),
                          ],
                        ),
                      ),
                    ),
                  if (_showDailyReading)
                    Card(
                      color: LiturgicalThemeExtension.of(context).paper,
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Text(
                              'القراءات اليومية',
                              style: TextStyle(
                                fontSize: 18,
                                fontWeight: FontWeight.bold,
                                color: Theme.of(context).colorScheme.primary,
                              ),
                            ),
                            const Divider(height: 20),
                            if (_dailyReadingLoading)
                              const Center(
                                child: Padding(
                                  padding: EdgeInsets.all(12),
                                  child: CircularProgressIndicator(),
                                ),
                              )
                            else if (_dailyReadingError != null) ...[
                              Text(
                                _dailyReadingError!,
                                style: TextStyle(
                                  color: Theme.of(context).colorScheme.error,
                                ),
                              ),
                              const SizedBox(height: 8),
                              Align(
                                alignment: AlignmentDirectional.centerStart,
                                child: TextButton.icon(
                                  onPressed: _loadDailyReading,
                                  icon: const Icon(Icons.refresh),
                                  label: const Text('إعادة المحاولة'),
                                ),
                              ),
                            ] else if (_dailyReading == null &&
                                _dailyReadingPosts.isEmpty)
                              Text(
                                'لم تُنشر قراءة يومية بعد.',
                                style: TextStyle(color: AppTheme.textSecondary(context)),
                              )
                            else if (_dailyReading != null) ...[
                              Text(
                                dailyReadingTitle(_dailyReading!),
                                style: TextStyle(
                                  fontWeight: FontWeight.bold,
                                  color: Theme.of(context).colorScheme.primary,
                                ),
                              ),
                              const SizedBox(height: 8),
                              Text(
                                _dailyReading!['text']?.toString() ?? '',
                                style: GoogleFonts.amiri(
                                  fontSize: 24,
                                  height: 1.8,
                                  color: Theme.of(context).colorScheme.onSurface,
                                ),
                              ),
                            ],
                            if (_dailyReadingPosts.isNotEmpty) ...[
                              const Divider(height: 24),
                              ..._dailyReadingPosts.map(
                                (post) => Padding(
                                  padding: const EdgeInsets.only(bottom: 16),
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.stretch,
                                    children: [
                                      Text(
                                        post.title,
                                        style: TextStyle(
                                          fontWeight: FontWeight.bold,
                                          color: Theme.of(context).colorScheme.onSurface,
                                        ),
                                      ),
                                      if (post.body.isNotEmpty) ...[
                                        const SizedBox(height: 6),
                                        Text(
                                          post.body,
                                          style: const TextStyle(height: 1.6),
                                        ),
                                      ],
                                      if (post.mediaUrl.isNotEmpty) ...[
                                        const SizedBox(height: 8),
                                        if (post.mediaKind.toLowerCase() ==
                                            'image')
                                          InkWell(
                                            onTap: () => unawaited(
                                              _openDailyReadingAttachment(
                                                post.mediaUrl,
                                                mediaKind: 'image',
                                                title: post.title,
                                              ),
                                            ),
                                            child: ClipRRect(
                                              borderRadius: BorderRadius.circular(
                                                12,
                                              ),
                                              child: CachedNetworkImage(
                                                imageUrl: post.mediaUrl,
                                                httpHeaders:
                                                    ApiService.mediaAuthHeaders(
                                                      post.mediaUrl,
                                                    ),
                                              height: 200,
                                              width: double.infinity,
                                              fit: BoxFit.cover,
                                              placeholder: (_, _) => const SizedBox(
                                                height: 200,
                                                child: Center(
                                                  child: CircularProgressIndicator(),
                                                ),
                                              ),
                                              errorWidget: (_, _, _) =>
                                                  OutlinedButton.icon(
                                                    onPressed: () => unawaited(
                                                      _openDailyReadingAttachment(
                                                        post.mediaUrl,
                                                      ),
                                                    ),
                                                    icon: const Icon(
                                                      Icons.open_in_new,
                                                    ),
                                                    label: const Text(
                                                      'فتح الصورة',
                                                    ),
                                                  ),
                                              ),
                                            ),
                                          )
                                        else
                                          Align(
                                            alignment: AlignmentDirectional
                                                .centerStart,
                                            child: OutlinedButton.icon(
                                              onPressed: () => unawaited(
                                                _openDailyReadingAttachment(
                                                  post.mediaUrl,
                                                  mediaKind: post.mediaKind,
                                                  title: post.title,
                                                ),
                                              ),
                                              icon: Icon(
                                                post.mediaKind.toLowerCase() ==
                                                        'pdf'
                                                    ? Icons
                                                          .picture_as_pdf_outlined
                                                    : Icons.open_in_new,
                                              ),
                                              label: Text(
                                                post.mediaKind.toLowerCase() ==
                                                        'pdf'
                                                    ? 'فتح ملف PDF'
                                                    : 'فتح المرفق',
                                              ),
                                            ),
                                          ),
                                      ],
                                    ],
                                  ),
                                ),
                              ),
                            ],
                          ],
                        ),
                      ),
                    ),
                  if (_searchController.text.trim().isNotEmpty) ...[
                    Padding(
                      padding: const EdgeInsets.fromLTRB(8, 8, 8, 12),
                      child: Text(
                        'نتائج البحث: ${_filteredVerses.length}',
                        style: Theme.of(context).textTheme.labelMedium,
                      ),
                    ),
                  ],
                        ],
                      ),
                    ),
                  ),
                  if (_filteredVerses.isEmpty)
                    const SliverPadding(
                      padding: EdgeInsets.fromLTRB(8, 0, 8, 24),
                      sliver: SliverToBoxAdapter(
                        child: Padding(
                          padding: EdgeInsets.all(20),
                          child: Text('لا توجد آيات مطابقة.'),
                        ),
                      ),
                    )
                  else if (_searchController.text.trim().isNotEmpty)
                    SliverPadding(
                      padding: const EdgeInsets.fromLTRB(8, 0, 8, 24),
                      sliver: SliverList.builder(
                        itemCount: _filteredVerses.length,
                        itemBuilder: (context, index) {
                          final verse = _filteredVerses[index];
                          final chapter = verse['chapter'] ?? _chapterNumber;
                          final number = verse['number'] ?? '';
                          return Card(
                            child: Padding(
                              padding: const EdgeInsets.all(14),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    '${book.name} $chapter:$number',
                                    style: TextStyle(
                                      color: Theme.of(
                                        context,
                                      ).colorScheme.primary,
                                      fontWeight: FontWeight.bold,
                                    ),
                                  ),
                                  const SizedBox(height: 6),
                                  SelectableText(
                                    verse['text']?.toString() ?? '',
                                    textAlign: TextAlign.justify,
                                    scrollPhysics:
                                        const NeverScrollableScrollPhysics(),
                                    style: GoogleFonts.amiri(
                                      fontSize: 24,
                                      height: 1.8,
                                      color: Theme.of(
                                        context,
                                      ).colorScheme.onSurface,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          );
                        },
                      ),
                    )
                  else
                    SliverPadding(
                      padding: const EdgeInsets.fromLTRB(8, 0, 8, 24),
                      sliver: SliverToBoxAdapter(
                        child: Container(
                          padding: const EdgeInsets.fromLTRB(8, 8, 8, 20),
                          child: SelectableText.rich(
                            TextSpan(
                              style: GoogleFonts.amiri(
                                fontSize: 29,
                                height: 1.9,
                                color: Theme.of(context).colorScheme.onSurface,
                              ),
                              children: _filteredVerses.indexed.expand((entry) {
                                final (index, verse) = entry;
                                final number = verse['number'] ?? '';
                                return [
                                  TextSpan(
                                    text: '$number\u00a0',
                                    style: GoogleFonts.amiri(
                                      fontSize: 24,
                                      fontWeight: FontWeight.bold,
                                      color: Theme.of(
                                        context,
                                      ).colorScheme.primary,
                                    ),
                                  ),
                                  TextSpan(
                                    text:
                                        '${verse['text']?.toString() ?? ''}${index == _filteredVerses.length - 1 ? '' : '\n'}',
                                  ),
                                ];
                              }).toList(),
                            ),
                            textAlign: TextAlign.justify,
                            scrollPhysics: const NeverScrollableScrollPhysics(),
                          ),
                        ),
                      ),
                    ),
                ],
              ),
        ),
      ),
    );
  }
}

class BiblePdfScreen extends StatelessWidget {
  const BiblePdfScreen({super.key});

  @override
  Widget build(BuildContext context) => Directionality(
    textDirection: TextDirection.rtl,
    child: Scaffold(
      appBar: AppBar(title: const Text('الكتاب المقدس')),
      body: const SafeArea(
        top: false,
        child: AssetPdfViewer(assetPath: 'resources/books/gospel-book.pdf'),
      ),
    ),
  );
}
