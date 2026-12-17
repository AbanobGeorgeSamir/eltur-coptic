import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_pdfview/flutter_pdfview.dart';
import 'package:material_ui/material_ui.dart';
import 'package:path_provider/path_provider.dart';

class AssetPdfViewer extends StatefulWidget {
  final String assetPath;
  final int initialPageNumber;

  const AssetPdfViewer({
    super.key,
    required this.assetPath,
    this.initialPageNumber = 1,
  });

  @override
  State<AssetPdfViewer> createState() => _AssetPdfViewerState();
}

class _AssetPdfViewerState extends State<AssetPdfViewer> {
  late Future<({String? filePath, Uint8List? bytes})> _pdfSource;
  String? _viewerError;
  PDFViewController? _controller;
  int _currentPage = 0;
  int _totalPages = 0;

  @override
  void initState() {
    super.initState();
    _pdfSource = _loadPdf();
  }

  @override
  void didUpdateWidget(covariant AssetPdfViewer oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.assetPath != widget.assetPath) {
      setState(() {
        _viewerError = null;
        _controller = null;
        _currentPage = 0;
        _totalPages = 0;
        _pdfSource = _loadPdf();
      });
    }
  }

  Future<({String? filePath, Uint8List? bytes})> _loadPdf() async {
    if (!kIsWeb) {
      try {
        final dir = await getTemporaryDirectory();
        final safeName = widget.assetPath.replaceAll(
          RegExp(r'[^a-zA-Z0-9._-]'),
          '_',
        );
        final file = File('${dir.path}/$safeName');
        final data = await rootBundle.load(widget.assetPath);
        if (!file.existsSync() || file.lengthSync() != data.lengthInBytes) {
          final bytes = data.buffer.asUint8List(
            data.offsetInBytes,
            data.lengthInBytes,
          );
          await file.writeAsBytes(bytes, flush: true);
        }
        return (filePath: file.path, bytes: null);
      } catch (error) {
        if (kDebugMode) {
          debugPrint('AssetPdfViewer temp file fallback: $error');
        }
      }
    }
    final data = await rootBundle.load(widget.assetPath);
    return (
      filePath: null,
      bytes: data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes),
    );
  }

  void _retry() {
    setState(() {
      _viewerError = null;
      _pdfSource = _loadPdf();
    });
  }

  @override
  Widget build(BuildContext context) =>
      FutureBuilder<({String? filePath, Uint8List? bytes})>(
        future: _pdfSource,
        builder: (context, snapshot) {
          if (snapshot.connectionState != ConnectionState.done) {
            return const Center(child: CircularProgressIndicator());
          }

          if (_viewerError != null || snapshot.hasError || !snapshot.hasData) {
            if (kDebugMode && (snapshot.hasError || _viewerError != null)) {
              debugPrint(
                'AssetPdfViewer error: ${_viewerError ?? snapshot.error}',
              );
            }
            return Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(Icons.picture_as_pdf_outlined, size: 40),
                    const SizedBox(height: 12),
                    const Text(
                      'تعذر فتح ملف PDF. يرجى المحاولة مرة أخرى.',
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 14),
                    FilledButton.icon(
                      onPressed: _retry,
                      icon: const Icon(Icons.refresh_rounded),
                      label: const Text('إعادة المحاولة'),
                    ),
                  ],
                ),
              ),
            );
          }

          final source = snapshot.requireData;
          return Column(
            children: [
              Expanded(
                child: PDFView(
                  key: ValueKey(widget.assetPath),
                  filePath: source.filePath,
                  pdfData: source.filePath == null ? source.bytes : null,
                  defaultPage: widget.initialPageNumber > 0
                      ? widget.initialPageNumber - 1
                      : 0,
                  enableSwipe: true,
                  swipeHorizontal: false,
                  autoSpacing: true,
                  pageFling: false,
                  fitPolicy: FitPolicy.WIDTH,
                  onViewCreated: (controller) {
                    _controller = controller;
                  },
                  onRender: (pages) {
                    if (mounted && pages != null) {
                      setState(() => _totalPages = pages);
                    }
                  },
                  onPageChanged: (page, total) {
                    if (mounted) {
                      setState(() {
                        if (page != null) _currentPage = page;
                        if (total != null) _totalPages = total;
                      });
                    }
                  },
                  onError: (error) {
                    if (kDebugMode) {
                      debugPrint('PDFView runtime error: $error');
                    }
                    if (mounted) {
                      setState(() => _viewerError = 'تعذر عرض ملف PDF.');
                    }
                  },
                ),
              ),
              if (_totalPages > 1)
                Material(
                  color: Theme.of(context).colorScheme.surface,
                  elevation: 2,
                  child: SafeArea(
                    top: false,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 4,
                      ),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          IconButton(
                            tooltip: 'الصفحة السابقة',
                            onPressed: _currentPage > 0
                                ? () => unawaited(
                                    _controller?.setPage(_currentPage - 1),
                                  )
                                : null,
                            icon: const Icon(Icons.chevron_right_rounded),
                          ),
                          Semantics(
                            liveRegion: true,
                            label:
                                'صفحة ${_currentPage + 1} من $_totalPages',
                            child: Text(
                              'صفحة ${_currentPage + 1} / $_totalPages',
                              style: const TextStyle(
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                          ),
                          IconButton(
                            tooltip: 'الصفحة التالية',
                            onPressed: _currentPage + 1 < _totalPages
                                ? () => unawaited(
                                    _controller?.setPage(_currentPage + 1),
                                  )
                                : null,
                            icon: const Icon(Icons.chevron_left_rounded),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
            ],
          );
        },
      );
}
