import 'package:material_ui/material_ui.dart';

import '../theme/app_theme.dart';
import 'saint_card.dart';

class FathersSection extends StatelessWidget {
  const FathersSection({super.key});

  static const _prayerText =
      'بصلوات قداسة البابا المعظم الأنبا تواضروس الثاني وشريكه في الخدمة الرسولية نيافة الحبر الجليل الأنبا أبوللو أسقف سيناء الجنوبية ورئيس دير موسى النبي';

  @override
  Widget build(BuildContext context) => Column(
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
      const SizedBox(height: 10),
      LayoutBuilder(
        builder: (context, constraints) {
          final gridWidth = constraints.maxWidth > 520
              ? 520.0
              : constraints.maxWidth;
          final singleColumn =
              constraints.maxWidth < 360 ||
              MediaQuery.textScalerOf(context).scale(1) > 1.3;
          final cardWidth = singleColumn ? gridWidth : (gridWidth - 12) / 2;
          return Center(
            child: SizedBox(
              width: gridWidth,
              child: Wrap(
                spacing: 12,
                runSpacing: 12,
                children: [
                  ConstrainedBox(
                    constraints: BoxConstraints(
                      minWidth: cardWidth,
                      maxWidth: cardWidth,
                      minHeight: 340,
                    ),
                    child: const SaintCard(
                      name: 'قداسة البابا تواضروس الثاني',
                      subtitle: 'بابا الإسكندرية وبطريرك الكرازة المرقسية',
                      assetPath: 'resources/images/saints/tawadros.jpeg',
                      imageFit: BoxFit.contain,
                    ),
                  ),
                  ConstrainedBox(
                    constraints: BoxConstraints(
                      minWidth: cardWidth,
                      maxWidth: cardWidth,
                      minHeight: 340,
                    ),
                    child: const SaintCard(
                      name: 'الأنبا أبوللو',
                      subtitle: 'أسقف إيبارشية طور سيناء',
                      assetPath: 'resources/images/saints/apollo.jpeg',
                      imageFit: BoxFit.cover,
                    ),
                  ),
                  ConstrainedBox(
                    constraints: BoxConstraints(
                      minWidth: gridWidth,
                      maxWidth: gridWidth,
                      minHeight: 340,
                    ),
                    child: const SaintCard(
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
          );
        },
      ),
    ],
  );
}
