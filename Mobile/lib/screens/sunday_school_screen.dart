import 'package:material_ui/material_ui.dart';
import '../widgets/ministry_feed.dart';
import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../utils/roles.dart';
import '../models/ministry_post_model.dart';
import 'post_creator_screen.dart';

class SundaySchoolScreen extends StatefulWidget {
  const SundaySchoolScreen({super.key});

  @override
  State<SundaySchoolScreen> createState() => _SundaySchoolScreenState();
}

class _SundaySchoolScreenState extends State<SundaySchoolScreen> {
  int _refreshKey = 0;

  Future<void> _deleteLesson(MinistryPostModel post) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        scrollable: true,
        title: const Text('حذف الدرس'),
        content: Text('هل أنت متأكد من حذف درس "${post.title}" نهائياً؟'),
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
      await ApiService.deletePost(post.id);
      if (!mounted) return;
      setState(() => _refreshKey++);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('تم حذف الدرس بنجاح.')),
      );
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

  Future<void> _openEditor([MinistryPostModel? post]) async {
    final saved = await Navigator.of(context).push<bool>(
      MaterialPageRoute<bool>(
        builder: (_) => PostCreatorScreen(
          initialType: post == null ? 'sunday_lesson' : null,
          postToEdit: post,
        ),
      ),
    );
    if (saved == true && mounted) {
      setState(() => _refreshKey++);
    }
  }

  @override
  Widget build(BuildContext context) {
    final isAdmin = isAdminRole(AuthService.currentUser?.role);
    return MinistryFeed(
      title: 'دروس مدارس الأحد',
      types: const ['sunday_lesson'],
      refreshKey: _refreshKey,
      floatingActionButton: isAdmin
          ? FloatingActionButton.extended(
              onPressed: () => _openEditor(),
              icon: const Icon(Icons.add),
              label: const Text('إضافة درس'),
            )
          : null,
      onEditPost: isAdmin ? _openEditor : null,
      onDeletePost: isAdmin ? _deleteLesson : null,
    );
  }
}
