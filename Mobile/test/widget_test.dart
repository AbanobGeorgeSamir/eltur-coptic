import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:project/main.dart';
import 'package:project/models/user_model.dart';
import 'package:project/theme/app_theme.dart';

void main() {
  setUp(() {
    GoogleFonts.config.allowRuntimeFetching = false;
  });

  testWidgets('Eltor Coptic app renders with Arabic RTL locale', (
    WidgetTester tester,
  ) async {
    await tester.pumpWidget(const EltorCopticApp());
    expect(find.byType(EltorCopticApp), findsOneWidget);
    final materialApp = tester.widget<MaterialApp>(find.byType(MaterialApp));
    expect(materialApp.locale?.languageCode, 'ar');
  });

  test('AppTheme caches light and dark themes with accessible error & muted colors', () {
    expect(identical(AppTheme.lightTheme, AppTheme.lightTheme), isTrue);
    expect(identical(AppTheme.darkTheme, AppTheme.darkTheme), isTrue);
    expect(AppTheme.lightTheme.colorScheme.error, AppTheme.dangerRed);
    expect(AppTheme.darkTheme.colorScheme.error, AppTheme.darkDangerRed);
    expect(AppTheme.textMuted, const Color(0xFF5C5347));
    expect(AppTheme.accentGoldText, const Color(0xFF8C5E00));
  });

  test('UserModel handles missing/non-string JSON fields and reflexive equality', () {
    final userA = UserModel.fromJson({
      '_id': 123,
      'name': null,
      'role': 'student',
      'isDeacon': true,
    });
    final userB = UserModel.fromJson({
      '_id': '123',
      'name': 'Test',
      'role': 'student',
    });
    final emptyIdUser = UserModel.fromJson({'name': 'Guest'});
    expect(userA == userB, isTrue);
    expect(userA.hashCode, userB.hashCode);
    expect(emptyIdUser == emptyIdUser, isTrue);
  });

  test('Relaxed email validation accepts non-.com domains', () {
    final regex = RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]{2,}$', caseSensitive: false);
    expect(regex.hasMatch('member@church.org'), isTrue);
    expect(regex.hasMatch('student@cu.edu.eg'), isTrue);
    expect(regex.hasMatch('invalid-email'), isFalse);
  });
}
