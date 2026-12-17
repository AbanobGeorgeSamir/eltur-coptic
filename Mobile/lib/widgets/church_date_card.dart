import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../services/synaxarium_service.dart';
import '../theme/app_theme.dart';

class ChurchDateCard extends StatefulWidget {
  const ChurchDateCard({super.key});

  @override
  State<ChurchDateCard> createState() => _ChurchDateCardState();
}

class _ChurchDateCardState extends State<ChurchDateCard> {
  static const _weekdays = [
    'الاثنين',
    'الثلاثاء',
    'الأربعاء',
    'الخميس',
    'الجمعة',
    'السبت',
    'الأحد',
  ];
  static const _gregorianMonths = [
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
  static const _arabicDigits = '٠١٢٣٤٥٦٧٨٩';

  late DateTime _today;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _today = DateTime.now();
    _timer = Timer.periodic(const Duration(minutes: 1), (_) {
      final now = DateTime.now();
      if (mounted &&
          (now.day != _today.day ||
              now.month != _today.month ||
              now.year != _today.year)) {
        setState(() => _today = now);
      }
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  String _digits(int value) => value.toString().replaceAllMapped(
    RegExp(r'\d'),
    (match) => _arabicDigits[int.parse(match.group(0)!)],
  );

  String get _gregorianDate =>
      '${_weekdays[_today.weekday - 1]}، ${_digits(_today.day)} ${_gregorianMonths[_today.month - 1]} ${_digits(_today.year)}';

  String get _copticDate {
    final coptic = SynaxariumService.copticDate(_today);
    return '${_digits(coptic.day)} ${SynaxariumService.copticMonths[coptic.month - 1]} ${_digits(coptic.year)}';
  }

  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    final gregorian = _gregorianDate;
    final coptic = _copticDate;
    return Semantics(
      label: 'التاريخ الميلادي $gregorian، والتاريخ القبطي $coptic',
      excludeSemantics: true,
      child: Card(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(
                Icons.calendar_month_rounded,
                color: colorScheme.primary,
                size: 24,
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'تاريخ اليوم',
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        color: colorScheme.onSurface,
                      ),
                    ),
                    const SizedBox(height: 5),
                    Text.rich(
                      TextSpan(
                        children: [
                          const TextSpan(
                            text: 'ميلادي: ',
                            style: TextStyle(fontWeight: FontWeight.bold),
                          ),
                          TextSpan(text: gregorian),
                        ],
                      ),
                      textDirection: TextDirection.rtl,
                      style: TextStyle(
                        color: colorScheme.onSurface,
                        height: 1.55,
                      ),
                    ),
                    Text.rich(
                      TextSpan(
                        children: [
                          const TextSpan(
                            text: 'قبطي: ',
                            style: TextStyle(fontWeight: FontWeight.bold),
                          ),
                          TextSpan(text: coptic),
                        ],
                      ),
                      textDirection: TextDirection.rtl,
                      style: TextStyle(
                        color: AppTheme.textSecondary(context),
                        height: 1.55,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
