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
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: AppTheme.accentGold.withValues(alpha: 0.6)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          SizedBox(
            height: wide ? 240 : 210,
            child: ColoredBox(
              color: colorScheme.surfaceContainerHighest,
              child: Padding(
                padding: EdgeInsets.all(wide ? 0 : 8),
                child: Image.asset(
                  assetPath,
                  fit: imageFit ?? BoxFit.cover,
                  alignment: imageFit == BoxFit.contain
                      ? Alignment.center
                      : wide
                      ? const Alignment(0, -0.4)
                      : Alignment.topCenter,
                  semanticLabel: name,
                ),
              ),
            ),
          ),
          Container(
            constraints: BoxConstraints(minHeight: wide ? 54 : 112),
            alignment: Alignment.center,
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            color: colorScheme.surface,
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  name,
                  textAlign: TextAlign.center,
                  maxLines: 4,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 14,
                    height: 1.2,
                    fontWeight: FontWeight.bold,
                    color: colorScheme.onSurface,
                  ),
                ),
                if (subtitle != null && subtitle!.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(
                    subtitle!,
                    textAlign: TextAlign.center,
                    maxLines: 4,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 11.5,
                      height: 1.25,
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
