import 'package:material_ui/material_ui.dart';

import '../theme/app_theme.dart';

class SaintCard extends StatelessWidget {
  const SaintCard({
    super.key,
    required this.name,
    required this.assetPath,
    this.subtitle,
    this.wide = false,
    this.imageFit,
  });

  final String name;
  final String assetPath;
  final String? subtitle;
  final bool wide;
  final BoxFit? imageFit;

  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    return Card(
      margin: EdgeInsets.zero,
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: AppTheme.accentGold.withValues(alpha: 0.45)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          AspectRatio(
            aspectRatio: wide ? 2.4 : 0.8,
            child: ColoredBox(
              color: colorScheme.surfaceContainerHighest,
              child: Image.asset(
                assetPath,
                fit: imageFit ?? BoxFit.cover,
                alignment: wide
                    ? const Alignment(0, -0.4)
                    : Alignment.topCenter,
                excludeFromSemantics: true,
              ),
            ),
          ),
          Container(
            constraints: BoxConstraints(minHeight: wide ? 64 : 96),
            alignment: Alignment.center,
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 10),
            color: colorScheme.surface,
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  name,
                  textAlign: TextAlign.center,
                  maxLines: 3,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 14,
                    height: 1.25,
                    fontWeight: FontWeight.bold,
                    color: colorScheme.primary,
                  ),
                ),
                if (subtitle != null && subtitle!.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(
                    subtitle!,
                    textAlign: TextAlign.center,
                    maxLines: 3,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 12,
                      height: 1.3,
                      color: AppTheme.textSecondary(context),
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
}
