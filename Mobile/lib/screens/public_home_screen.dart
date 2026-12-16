import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../services/api_service.dart';
import '../theme/app_theme.dart';
import '../widgets/editorial_motion.dart';
import '../widgets/fathers_section.dart';
import '../widgets/theme_toggle_button.dart';
import '../widgets/upcoming_synaxarium_card.dart';
import 'login_screen.dart';
import 'privacy_policy_screen.dart';
import 'register_screen.dart';

class PublicHomeScreen extends StatefulWidget {
  const PublicHomeScreen({super.key});

  @override
  State<PublicHomeScreen> createState() => _PublicHomeScreenState();
}

class _PublicHomeScreenState extends State<PublicHomeScreen> {
  static const Set<String> _allowedWhatsAppHosts = {
    'wa.me',
    'api.whatsapp.com',
    'www.whatsapp.com',
  };

  bool _launchingWhatsApp = false;

  void _open(BuildContext context, Widget page) {
    unawaited(
      Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => page)),
    );
  }

  Future<void> _openWhatsApp(BuildContext context) async {
    if (_launchingWhatsApp) return;
    setState(() => _launchingWhatsApp = true);
    try {
      final contact = await ApiService.getContact();
      final value = contact['whatsappUrl']?.toString() ?? '';
      final baseUri = Uri.tryParse(value);
      final host = baseUri?.host.toLowerCase() ?? '';
      if (baseUri == null ||
          baseUri.scheme != 'https' ||
          !_allowedWhatsAppHosts.contains(host)) {
        throw Exception('رقم واتساب الكنيسة غير متاح حالياً.');
      }
      final queryParameters = Map<String, String>.from(baseUri.queryParameters)
        ..remove('text');
      final uri = baseUri.replace(queryParameters: queryParameters);
      if (!await launchUrl(uri, mode: LaunchMode.externalApplication)) {
        throw Exception('تعذر فتح واتساب على هذا الجهاز.');
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(this.context).showSnackBar(
          SnackBar(
            content: Text(error.toString().replaceFirst('Exception: ', '')),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _launchingWhatsApp = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        appBar: AppBar(
          toolbarHeight: 72,
          actions: const [ThemeToggleButton(), SizedBox(width: 8)],
          title: Row(
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(12),
                child: Image.asset(
                  'resources/images/kenesa-icon.png',
                  width: 38,
                  height: 38,
                  fit: BoxFit.cover,
                  semanticLabel: 'شعار الكنيسة',
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Semantics(
                  label: 'كنيسة موسى النبي ومارمرقس الرسول - طور سيناء',
                  child: const Text(
                    'كنيسة موسى النبي ومارمرقس الرسول - طور سيناء',
                    maxLines: 3,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 14, height: 1.15),
                  ),
                ),
              ),
            ],
          ),
        ),
        body: SafeArea(
          top: false,
          child: SingleChildScrollView(
            physics: const BouncingScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 1000),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Card(
                    color: AppTheme.deepNavy,
                    child: Padding(
                      padding: const EdgeInsets.all(22),
                      child: Column(
                        children: [
                          ClipRRect(
                            borderRadius: BorderRadius.circular(22),
                            child: Image.asset(
                              'resources/images/kenesa.jpeg',
                              width: 92,
                              height: 92,
                              fit: BoxFit.cover,
                              semanticLabel: 'صورة الكنيسة',
                            ),
                          ),
                          const SizedBox(height: 16),
                          const Text(
                            'حياة الكنيسة، أقرب إليك.',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              color: Colors.white,
                              fontSize: 26,
                              fontWeight: FontWeight.w900,
                            ),
                          ),
                          const SizedBox(height: 8),
                          const Text(
                            'مساحة تجمع صلواتك وقراءاتك وخدمة مدارس الأحد، وتساعد الأسر والخدام على متابعة حياة الخدمة اليومية.',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              color: Colors.white70,
                              height: 1.7,
                            ),
                          ),
                          const SizedBox(height: 18),
                          Center(
                            child: ConstrainedBox(
                              constraints: const BoxConstraints(maxWidth: 480),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  FilledButton.icon(
                                    onPressed: () =>
                                        _open(context, const LoginScreen()),
                                    icon: const Icon(Icons.login_rounded),
                                    label: const Text('تسجيل الدخول'),
                                    style: FilledButton.styleFrom(
                                      backgroundColor: AppTheme.accentGold,
                                      foregroundColor: AppTheme.deepNavy,
                                    ),
                                  ),
                                  const SizedBox(height: 8),
                                  OutlinedButton.icon(
                                    onPressed: () =>
                                        _open(context, const RegisterScreen()),
                                    icon: const Icon(Icons.person_add_alt_1),
                                    label: const Text('إنشاء حساب'),
                                    style: OutlinedButton.styleFrom(
                                      foregroundColor: Colors.white,
                                      side: const BorderSide(
                                        color: Colors.white54,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(height: 8),
                                  OutlinedButton.icon(
                                    onPressed: _launchingWhatsApp
                                        ? null
                                        : () => unawaited(_openWhatsApp(context)),
                                    icon: const Icon(Icons.chat_rounded),
                                    label: const Text('تواصل معنا عبر واتساب'),
                                    style: OutlinedButton.styleFrom(
                                      foregroundColor: Colors.white,
                                      side: const BorderSide(
                                        color: Colors.white54,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  const EditorialEntrance(index: 1, child: UpcomingSynaxariumCard()),
                  const SizedBox(height: 24),
                  const EditorialEntrance(
                    index: 2,
                    child: _SectionHeading(
                      eyebrow: 'كل ما يهمك في مكان واحد',
                      title: 'مساحة مصممة لحياة الخدمة',
                    ),
                  ),
                  const SizedBox(height: 12),
                  LayoutBuilder(
                    builder: (context, constraints) {
                      final columns = constraints.maxWidth >= 680 ? 4 : 2;
                      final cardWidth =
                          (constraints.maxWidth - (columns - 1) * 10) / columns;
                      const features = [
                        (
                          Icons.menu_book_rounded,
                          'الأجبية والإنجيل',
                          'صلوات وقراءات يومية، مع وصول سريع إلى السفر والإصحاح والآية.',
                        ),
                        (
                          Icons.check_box_rounded,
                          'مسيرتك الروحية',
                          'تابع صلواتك ومهامك الأسبوعية من مكان واحد.',
                        ),
                        (
                          Icons.calendar_month_rounded,
                          'الحياة الكنسية',
                          'اعرف مواعيد القداسات والأنشطة والدروس القادمة.',
                        ),
                        (
                          Icons.groups_rounded,
                          'خدمة مترابطة',
                          'مساحة للطلاب والأسر والخدام لمتابعة الخدمة.',
                        ),
                      ];
                      return Wrap(
                        spacing: 10,
                        runSpacing: 10,
                        children: [
                          for (var i = 0; i < features.length; i++)
                            EditorialEntrance(
                              index: i,
                              child: TactilePress(
                                child: SizedBox(
                                  width: cardWidth,
                                  child: Card(
                                child: Padding(
                                  padding: const EdgeInsets.all(14),
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Icon(
                                        features[i].$1,
                                        color: Theme.of(
                                          context,
                                        ).colorScheme.primary,
                                        size: 26,
                                      ),
                                      const SizedBox(height: 10),
                                      Text(
                                        features[i].$2,
                                        style: const TextStyle(
                                          fontWeight: FontWeight.bold,
                                        ),
                                      ),
                                      const SizedBox(height: 5),
                                      Text(
                                        features[i].$3,
                                        style: TextStyle(
                                          color: AppTheme.textSecondary(context),
                                          height: 1.5,
                                          fontSize: 12,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ),
                              ),
                            ),
                        ],
                      );
                    },
                  ),
                  const SizedBox(height: 24),
                  const FathersSection(),
                  const SizedBox(height: 22),
                  Card(
                    color: Theme.of(context).brightness == Brightness.dark
                        ? AppTheme.accentGold.withValues(alpha: 0.14)
                        : AppTheme.lightGold,
                    child: Padding(
                      padding: const EdgeInsets.all(18),
                      child: Column(
                        children: [
                          Text(
                            'أهلاً بك في بيتك.',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              color: Theme.of(context).colorScheme.primary,
                              fontSize: 20,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                          const SizedBox(height: 6),
                          const Text(
                            'سجّل الدخول لمتابعة خدمتك، أو أنشئ حساباً جديداً للانضمام.',
                            textAlign: TextAlign.center,
                          ),
                          const SizedBox(height: 10),
                          TextButton.icon(
                            onPressed: () =>
                                _open(context, const PrivacyPolicyScreen()),
                            icon: const Icon(Icons.privacy_tip_outlined),
                            label: const Text('سياسة الخصوصية'),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                ],
              ),
            ),
          ),
          ),
        ),
      ),
    );
  }
}

class _SectionHeading extends StatelessWidget {
  const _SectionHeading({required this.eyebrow, required this.title});

  final String eyebrow;
  final String title;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text(
        eyebrow,
        style: TextStyle(
          color: Theme.of(context).colorScheme.primary,
          fontSize: 12,
          fontWeight: FontWeight.bold,
        ),
      ),
      const SizedBox(height: 3),
      Text(
        title,
        style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
      ),
    ],
  );
}
