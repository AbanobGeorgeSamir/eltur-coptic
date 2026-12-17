import 'dart:async';
import 'dart:io';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter_pdfview/flutter_pdfview.dart';
import 'package:material_ui/material_ui.dart';
import 'package:path_provider/path_provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../services/api_service.dart';

Future<void> showAuthenticatedMediaViewer(
  BuildContext context, {
  required String mediaUrl,
  String mediaKind = 'image',
  String title = '',
}) async {
  final uri = Uri.tryParse(mediaUrl);
  if (uri == null || !['http', 'https'].contains(uri.scheme)) {
    if (context.mounted) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('رابط المرفق غير صالح.')));
    }
    return;
  }

  final normalizedKind = mediaKind.toLowerCase();
  final lowerPath = uri.path.toLowerCase();
  final isPdf = normalizedKind == 'pdf' || lowerPath.endsWith('.pdf');
  final isImage =
      !isPdf &&
      (normalizedKind == 'image' ||
          RegExp(r'\.(jpe?g|png|webp|gif)$').hasMatch(lowerPath));

  if (isImage) {
    await showDialog<void>(
      context: context,
      barrierColor: Colors.black.withValues(alpha: 0.92),
      builder: (dialogContext) => _FullScreenImageDialog(
        mediaUrl: mediaUrl,
        title: title,
      ),
    );
    return;
  }

  if (isPdf && ApiService.isProtectedMediaUrl(mediaUrl)) {
    await _openProtectedPdf(context, mediaUrl: mediaUrl, title: title);
    return;
  }

  try {
    final opened = await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!opened && context.mounted) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('تعذر فتح المرفق.')));
    }
  } catch (_) {
    if (context.mounted) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('تعذر فتح المرفق.')));
    }
  }
}

Future<void> downloadAuthenticatedMediaFile(
  BuildContext context, {
  required String mediaUrl,
  String title = '',
}) async {
  final parsed = Uri.tryParse(mediaUrl);
  if (parsed == null || !['http', 'https'].contains(parsed.scheme)) {
    if (context.mounted) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('رابط المرفق غير صالح.')));
    }
    return;
  }

  if (!ApiService.isProtectedMediaUrl(mediaUrl)) {
    try {
      final opened = await launchUrl(
        parsed,
        mode: LaunchMode.externalApplication,
      );
      if (!opened && context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('تعذر فتح الصورة للتنزيل.')),
        );
      }
    } catch (_) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('تعذر فتح الصورة للتنزيل.')),
        );
      }
    }
    return;
  }

  try {
    final media = await ApiService.downloadProtectedMedia(
      mediaUrl,
      download: true,
    );
    final dir = await getApplicationDocumentsDirectory();
    final safeName = _safeFilename(
      media.filename.isNotEmpty ? media.filename : title,
      media.contentType,
    );
    final target = File('${dir.path}/$safeName');
    await target.writeAsBytes(media.bytes, flush: true);
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('تم حفظ الملف بنجاح: $safeName')),
      );
    }
  } catch (error) {
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            error.toString().replaceFirst('Exception: ', '').isEmpty
                ? 'تعذر تنزيل المرفق.'
                : error.toString().replaceFirst('Exception: ', ''),
          ),
        ),
      );
    }
  }
}

Future<void> _openProtectedPdf(
  BuildContext context, {
  required String mediaUrl,
  required String title,
}) async {
  if (context.mounted) {
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(const SnackBar(content: Text('جارٍ تحميل ملف PDF...')));
  }
  try {
    final media = await ApiService.downloadProtectedMedia(mediaUrl);
    final dir = await getTemporaryDirectory();
    final safeName = _safeFilename(
      media.filename.isNotEmpty ? media.filename : 'attachment',
      'application/pdf',
    );
    final file = File('${dir.path}/$safeName');
    await file.writeAsBytes(media.bytes, flush: true);
    if (!context.mounted) return;
    ScaffoldMessenger.of(context).hideCurrentSnackBar();
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => _ProtectedPdfScreen(
          filePath: file.path,
          title: title.isNotEmpty ? title : safeName,
        ),
      ),
    );
  } catch (error) {
    if (context.mounted) {
      ScaffoldMessenger.of(context).hideCurrentSnackBar();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            error.toString().replaceFirst('Exception: ', '').isEmpty
                ? 'تعذر فتح ملف PDF.'
                : error.toString().replaceFirst('Exception: ', ''),
          ),
        ),
      );
    }
  }
}

String _safeFilename(String raw, String contentType) {
  final ext = switch (contentType.toLowerCase()) {
    'image/png' => 'png',
    'image/webp' => 'webp',
    'image/gif' => 'gif',
    'application/pdf' => 'pdf',
    _ => 'jpg',
  };
  final cleaned = raw
      .trim()
      .replaceAll(RegExp(r'[^\w\u0600-\u06FF.-]+'), '_')
      .replaceAll(RegExp(r'^_+|_+$'), '');
  final base = cleaned.isEmpty ? 'church_media' : cleaned;
  if (RegExp(r'\.[a-zA-Z0-9]{1,8}$').hasMatch(base)) return base;
  return '$base.$ext';
}

class _FullScreenImageDialog extends StatelessWidget {
  final String mediaUrl;
  final String title;

  const _FullScreenImageDialog({
    required this.mediaUrl,
    required this.title,
  });

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Dialog.fullscreen(
        backgroundColor: Colors.black,
        child: SafeArea(
          child: Column(
            children: [
              Row(
                children: [
                  IconButton(
                    tooltip: 'إغلاق',
                    color: Colors.white,
                    icon: const Icon(Icons.close),
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                  Expanded(
                    child: Text(
                      title.isNotEmpty ? title : 'عرض الصورة',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.bold,
                        fontSize: 16,
                      ),
                    ),
                  ),
                  IconButton(
                    tooltip: 'تنزيل الصورة',
                    color: Colors.white,
                    icon: const Icon(Icons.download_rounded),
                    onPressed: () => unawaited(
                      downloadAuthenticatedMediaFile(
                        context,
                        mediaUrl: mediaUrl,
                        title: title,
                      ),
                    ),
                  ),
                ],
              ),
              Expanded(
                child: InteractiveViewer(
                  minScale: 0.8,
                  maxScale: 4.0,
                  child: Center(
                    child: CachedNetworkImage(
                      imageUrl: mediaUrl,
                      httpHeaders: ApiService.mediaAuthHeaders(mediaUrl),
                      fit: BoxFit.contain,
                      placeholder: (_, _) => const Center(
                        child: CircularProgressIndicator(color: Colors.white),
                      ),
                      errorWidget: (_, _, _) => const Padding(
                        padding: EdgeInsets.all(24),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(
                              Icons.broken_image_outlined,
                              color: Colors.white70,
                              size: 48,
                            ),
                            SizedBox(height: 12),
                            Text(
                              'تعذر تحميل الصورة. تحقق من اتصال الإنترنت وحاول مجدداً.',
                              textAlign: TextAlign.center,
                              style: TextStyle(color: Colors.white70),
                            ),
                          ],
                        ),
                      ),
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

class _ProtectedPdfScreen extends StatefulWidget {
  final String filePath;
  final String title;

  const _ProtectedPdfScreen({
    required this.filePath,
    required this.title,
  });

  @override
  State<_ProtectedPdfScreen> createState() => _ProtectedPdfScreenState();
}

class _ProtectedPdfScreenState extends State<_ProtectedPdfScreen> {
  @override
  void dispose() {
    final tempFile = File(widget.filePath);
    unawaited(tempFile.delete().catchError((_) => tempFile));
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        appBar: AppBar(title: Text(widget.title)),
        body: PDFView(
          filePath: widget.filePath,
          enableSwipe: true,
          swipeHorizontal: false,
          autoSpacing: true,
          pageFling: true,
        ),
      ),
    );
  }
}
