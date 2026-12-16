import 'package:material_ui/material_ui.dart';

import '../theme/app_theme.dart';
import 'editorial_motion.dart';
import 'saint_card.dart';

class FathersSection extends StatelessWidget {
  const FathersSection({super.key});

  static const _prayerText =
      'بصلوات قداسة البابا المعظم الأنبا تواضروس الثاني وشريكه في الخدمة الرسولية نيافة الحبر الجليل الأنبا أبوللو أسقف سيناء الجنوبية ورئيس دير موسى النبي';

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      EditorialEntrance(
        index: 0,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'آباؤنا الأحباء',
              style: TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.bold,
                color: Theme.of(context).colorScheme.onSurface,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              _prayerText,
              style: TextStyle(
                fontSize: 13,
                color: AppTheme.textSecondary(context),
                height: 1.5,
              ),
            ),
          ],
        ),
      ),
      const SizedBox(height: 12),
      Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 680),
          child: const Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              EditorialEntrance(
                index: 1,
                child: IntrinsicHeight(
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Expanded(
                        child: SaintCard(
                          name: 'قداسة البابا تواضروس الثاني',
                          subtitle: 'بابا الإسكندرية وبطريرك الكرازة المرقسية',
                          assetPath: 'resources/images/saints/tawadros.jpeg',
                          imageFit: BoxFit.cover,
                        ),
                      ),
                      SizedBox(width: 12),
                      Expanded(
                        child: SaintCard(
                          name: 'الأنبا أبوللو',
                          subtitle: 'أسقف إيبارشية طور سيناء',
                          assetPath: 'resources/images/saints/apollo.jpeg',
                          imageFit: BoxFit.cover,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              SizedBox(height: 12),
              EditorialEntrance(
                index: 2,
                child: SaintCard(
                  name: 'تحت رعاية أبائنا الموقرين',
                  subtitle: 'القمص مينا سعد والقس أرسانيوس وجيه',
                  assetPath: 'resources/images/mina_and_arsanius.jpg',
                  imageFit: BoxFit.cover,
                  wide: true,
                ),
              ),
            ],
          ),
        ),
      ),
    ],
  );
}
