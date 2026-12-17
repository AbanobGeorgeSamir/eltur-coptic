import 'package:cupertino_ui/cupertino_ui.dart' show CupertinoPageTransitionsBuilder;
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:google_fonts/google_fonts.dart';
import '../widgets/editorial_motion.dart';
export 'theme_controller.dart';

class AppTheme {
  static const Color primaryBurgundy = Color(0xFF101A2C);
  static const Color darkBurgundy = Color(0xFF091221);
  static const Color accentGold = Color(0xFFE0B45C);
  static const Color accentGoldText = Color(0xFF8C5E00);
  static const Color lightGold = Color(0xFFFFF5D8);
  static const Color deepNavy = Color(0xFF101A2C);
  static const Color warmBackground = Color(0xFFF7F2E8);
  static const Color cardSurface = Color(0xFFFFFDF8);
  static const Color textDark = Color(0xFF191714);
  static const Color textMuted = Color(0xFF5C5347);
  static const Color borderColor = Color(0xFFE6DEC8);
  static const Color successGreen = Color(0xFF047857);
  static const Color dangerRed = Color(0xFFC62828);
  static const Color warningAmber = Color(0xFFB45309);
  static const Color infoBlue = Color(0xFF1D4ED8);

  static const Color darkBackground = Color(0xFF090D16);
  static const Color darkCardSurface = Color(0xFF111726);
  static const Color darkBorderColor = Color(0xFF263046);
  static const Color darkTextLight = Color(0xFFF1F5F9);
  static const Color darkTextMuted = Color(0xFF94A3B8);
  static const Color darkDangerRed = Color(0xFFF87171);

  static const LinearGradient heroGradient = LinearGradient(
    colors: [Color(0xFF0F1A2E), Color(0xFF1A2B47), Color(0xFF26395A)],
    begin: AlignmentDirectional.topStart,
    end: AlignmentDirectional.bottomEnd,
  );

  static List<BoxShadow> get softShadow => [
    BoxShadow(
      color: primaryBurgundy.withValues(alpha: 0.05),
      blurRadius: 16,
      offset: const Offset(0, 5),
    ),
  ];

  static const SystemUiOverlayStyle systemUiOverlayStyle = SystemUiOverlayStyle(
    statusBarColor: Colors.transparent,
    statusBarIconBrightness: Brightness.dark,
    statusBarBrightness: Brightness.light,
    systemNavigationBarColor: warmBackground,
    systemNavigationBarIconBrightness: Brightness.dark,
  );

  static const SystemUiOverlayStyle darkSystemUiOverlayStyle = SystemUiOverlayStyle(
    statusBarColor: Colors.transparent,
    statusBarIconBrightness: Brightness.light,
    statusBarBrightness: Brightness.dark,
    systemNavigationBarColor: darkBurgundy,
    systemNavigationBarIconBrightness: Brightness.light,
  );

  static SystemUiOverlayStyle overlayStyleFor(Brightness brightness) {
    return brightness == Brightness.dark
        ? darkSystemUiOverlayStyle
        : systemUiOverlayStyle;
  }

  static Color textPrimary(BuildContext context) {
    return Theme.of(context).brightness == Brightness.dark
        ? darkTextLight
        : primaryBurgundy;
  }

  static Color textSecondary(BuildContext context) {
    return Theme.of(context).brightness == Brightness.dark
        ? darkTextMuted
        : textMuted;
  }

  static Color surfaceBackground(BuildContext context) {
    return Theme.of(context).brightness == Brightness.dark
        ? darkCardSurface
        : cardSurface;
  }

  static final ThemeData lightTheme = _buildLightTheme();

  static ThemeData _buildLightTheme() {
    final base = ThemeData(brightness: Brightness.light);
    final scheme = ColorScheme.fromSeed(
      seedColor: primaryBurgundy,
      brightness: Brightness.light,
      primary: primaryBurgundy,
      secondary: accentGold,
      surface: cardSurface,
      onPrimary: Colors.white,
      onSecondary: textDark,
      onSurface: textDark,
      onSurfaceVariant: textMuted,
      error: dangerRed,
    );
    final cairoFont = GoogleFonts.cairo().fontFamily;
    final textTheme = GoogleFonts.cairoTextTheme(base.textTheme).apply(
      bodyColor: textDark,
      displayColor: textDark,
    );
    final fieldBorder = OutlineInputBorder(
      borderRadius: BorderRadius.circular(14),
      borderSide: const BorderSide(color: Color(0xFF8C8270)),
    );

    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      scaffoldBackgroundColor: warmBackground,
      visualDensity: VisualDensity.adaptivePlatformDensity,
      textTheme: textTheme,

      pageTransitionsTheme: const PageTransitionsTheme(
        builders: {
          TargetPlatform.android: EditorialPageTransitionsBuilder(),
          TargetPlatform.windows: EditorialPageTransitionsBuilder(),
          TargetPlatform.linux: EditorialPageTransitionsBuilder(),
          TargetPlatform.macOS: EditorialPageTransitionsBuilder(),
          TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
        },
      ),

      scrollbarTheme: ScrollbarThemeData(
        thumbColor: WidgetStateProperty.all(
          primaryBurgundy.withValues(alpha: 0.3),
        ),
        radius: const Radius.circular(10),
        thickness: WidgetStateProperty.all(4.0),
        thumbVisibility: WidgetStateProperty.all(false),
        interactive: true,
      ),

      textSelectionTheme: TextSelectionThemeData(
        cursorColor: primaryBurgundy,
        selectionColor: accentGold.withValues(alpha: 0.35),
        selectionHandleColor: primaryBurgundy,
      ),

      splashFactory: InkSparkle.splashFactory,
      splashColor: primaryBurgundy.withValues(alpha: 0.08),
      highlightColor: primaryBurgundy.withValues(alpha: 0.04),
      appBarTheme: AppBarTheme(
        backgroundColor: primaryBurgundy,
        foregroundColor: Colors.white,
        systemOverlayStyle: SystemUiOverlayStyle.light,
        surfaceTintColor: Colors.transparent,
        centerTitle: false,
        elevation: 0,
        scrolledUnderElevation: 0,
        iconTheme: const IconThemeData(color: Colors.white),
        titleTextStyle: TextStyle(
          fontFamily: cairoFont,
          color: Colors.white,
          fontSize: 18,
          fontWeight: FontWeight.bold,
        ),
      ),
      floatingActionButtonTheme: const FloatingActionButtonThemeData(
        backgroundColor: primaryBurgundy,
        foregroundColor: Colors.white,
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: primaryBurgundy,
          foregroundColor: Colors.white,
          disabledBackgroundColor: const Color(0xFFD7DCE4),
          disabledForegroundColor: const Color(0xFF7B8493),
          elevation: 0,
          shadowColor: primaryBurgundy.withValues(alpha: 0.12),
          minimumSize: const Size(48, 48),
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 13),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
          textStyle: TextStyle(
            fontFamily: cairoFont,
            fontSize: 14,
            fontWeight: FontWeight.bold,
          ),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: primaryBurgundy,
          foregroundColor: Colors.white,
          disabledBackgroundColor: const Color(0xFFD7DCE4),
          disabledForegroundColor: const Color(0xFF7B8493),
          minimumSize: const Size(48, 48),
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 13),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
          textStyle: TextStyle(
            fontFamily: cairoFont,
            fontSize: 14,
            fontWeight: FontWeight.bold,
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: primaryBurgundy,
          minimumSize: const Size(48, 48),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          side: const BorderSide(color: borderColor),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: primaryBurgundy,
          minimumSize: const Size(48, 48),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
          ),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: Colors.white,
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 15,
          vertical: 14,
        ),
        hintStyle: TextStyle(
          fontFamily: cairoFont,
          color: textMuted,
          fontSize: 13,
        ),
        labelStyle: TextStyle(
          fontFamily: cairoFont,
          color: textMuted,
          fontSize: 13,
        ),
        floatingLabelStyle: TextStyle(
          fontFamily: cairoFont,
          color: primaryBurgundy,
          fontWeight: FontWeight.w700,
        ),
        border: fieldBorder,
        enabledBorder: fieldBorder,
        focusedBorder: fieldBorder.copyWith(
          borderSide: const BorderSide(color: primaryBurgundy, width: 1.5),
        ),
        errorBorder: fieldBorder.copyWith(
          borderSide: const BorderSide(color: dangerRed),
        ),
        focusedErrorBorder: fieldBorder.copyWith(
          borderSide: const BorderSide(color: dangerRed, width: 1.5),
        ),
      ),
      cardTheme: CardThemeData(
        color: cardSurface,
        elevation: 0,
        shadowColor: primaryBurgundy.withValues(alpha: 0.06),
        surfaceTintColor: Colors.transparent,
        margin: const EdgeInsets.symmetric(vertical: 4),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(20),
          side: const BorderSide(color: borderColor),
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: Colors.white,
        surfaceTintColor: Colors.transparent,
        indicatorColor: accentGold.withValues(alpha: 0.2),
        height: 70,
        elevation: 0,
        shadowColor: Colors.transparent,
        labelTextStyle: WidgetStateProperty.resolveWith((states) {
          final selected = states.contains(WidgetState.selected);
          return TextStyle(
            fontFamily: cairoFont,
            color: selected ? primaryBurgundy : textMuted,
            fontSize: 12,
            fontWeight: selected ? FontWeight.bold : FontWeight.w500,
          );
        }),
        iconTheme: WidgetStateProperty.resolveWith((states) {
          final selected = states.contains(WidgetState.selected);
          return IconThemeData(
            color: selected ? primaryBurgundy : textMuted,
          );
        }),
      ),
      snackBarTheme: SnackBarThemeData(
        backgroundColor: const Color(0xFF202B3D),
        contentTextStyle: TextStyle(
          fontFamily: cairoFont,
          color: Colors.white,
          fontSize: 13,
        ),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: Colors.white,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
      ),
      bottomSheetTheme: const BottomSheetThemeData(
        backgroundColor: Colors.white,
        surfaceTintColor: Colors.transparent,
        showDragHandle: true,
        elevation: 0,
        shadowColor: Colors.transparent,
      ),
      dividerTheme: const DividerThemeData(
        color: borderColor,
        thickness: 1,
        space: 20,
      ),
      checkboxTheme: CheckboxThemeData(
        fillColor: WidgetStateProperty.resolveWith(
          (states) =>
              states.contains(WidgetState.selected) ? primaryBurgundy : null,
        ),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(5)),
      ),
      chipTheme: ChipThemeData(
        backgroundColor: warmBackground,
        selectedColor: accentGold.withValues(alpha: 0.22),
        side: const BorderSide(color: borderColor),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
        labelStyle: TextStyle(
          fontFamily: cairoFont,
          color: textDark,
          fontWeight: FontWeight.w600,
        ),
      ),
      progressIndicatorTheme: const ProgressIndicatorThemeData(
        color: primaryBurgundy,
        linearTrackColor: borderColor,
      ),
      extensions: const <ThemeExtension<dynamic>>[
        SemanticColors.light,
        LiturgicalThemeExtension.light,
      ],
    );
  }

  static final ThemeData darkTheme = _buildDarkTheme();

  static ThemeData _buildDarkTheme() {
    final base = ThemeData(brightness: Brightness.dark);
    final scheme = ColorScheme.fromSeed(
      seedColor: accentGold,
      brightness: Brightness.dark,
      primary: accentGold,
      secondary: accentGold,
      surface: darkCardSurface,
      onPrimary: darkBurgundy,
      onSecondary: darkBurgundy,
      onSurface: darkTextLight,
      onSurfaceVariant: darkTextMuted,
      error: darkDangerRed,
      onError: darkBackground,
    );
    final cairoFont = GoogleFonts.cairo().fontFamily;
    final textTheme = GoogleFonts.cairoTextTheme(base.textTheme).apply(
      bodyColor: darkTextLight,
      displayColor: darkTextLight,
    );
    final fieldBorder = OutlineInputBorder(
      borderRadius: BorderRadius.circular(14),
      borderSide: const BorderSide(color: darkBorderColor),
    );

    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.dark,
      colorScheme: scheme,
      scaffoldBackgroundColor: darkBackground,
      visualDensity: VisualDensity.adaptivePlatformDensity,
      textTheme: textTheme,
      pageTransitionsTheme: const PageTransitionsTheme(
        builders: {
          TargetPlatform.android: EditorialPageTransitionsBuilder(),
          TargetPlatform.windows: EditorialPageTransitionsBuilder(),
          TargetPlatform.linux: EditorialPageTransitionsBuilder(),
          TargetPlatform.macOS: EditorialPageTransitionsBuilder(),
          TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
        },
      ),
      scrollbarTheme: ScrollbarThemeData(
        thumbColor: WidgetStateProperty.all(
          accentGold.withValues(alpha: 0.3),
        ),
        radius: const Radius.circular(10),
        thickness: WidgetStateProperty.all(4.0),
        thumbVisibility: WidgetStateProperty.all(false),
        interactive: true,
      ),
      textSelectionTheme: TextSelectionThemeData(
        cursorColor: accentGold,
        selectionColor: accentGold.withValues(alpha: 0.35),
        selectionHandleColor: accentGold,
      ),
      splashFactory: InkSparkle.splashFactory,
      splashColor: accentGold.withValues(alpha: 0.08),
      highlightColor: accentGold.withValues(alpha: 0.04),
      appBarTheme: AppBarTheme(
        backgroundColor: darkBurgundy,
        foregroundColor: Colors.white,
        systemOverlayStyle: darkSystemUiOverlayStyle,
        surfaceTintColor: Colors.transparent,
        centerTitle: false,
        elevation: 0,
        scrolledUnderElevation: 0,
        iconTheme: const IconThemeData(color: Colors.white),
        titleTextStyle: TextStyle(
          fontFamily: cairoFont,
          color: Colors.white,
          fontSize: 18,
          fontWeight: FontWeight.bold,
        ),
      ),
      floatingActionButtonTheme: const FloatingActionButtonThemeData(
        backgroundColor: accentGold,
        foregroundColor: darkBurgundy,
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: accentGold,
          foregroundColor: darkBurgundy,
          disabledBackgroundColor: const Color(0xFF27354D),
          disabledForegroundColor: const Color(0xFF64748B),
          elevation: 0,
          shadowColor: Colors.black.withValues(alpha: 0.3),
          minimumSize: const Size(48, 48),
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 13),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
          textStyle: TextStyle(
            fontFamily: cairoFont,
            fontSize: 14,
            fontWeight: FontWeight.bold,
          ),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: accentGold,
          foregroundColor: darkBurgundy,
          disabledBackgroundColor: const Color(0xFF27354D),
          disabledForegroundColor: const Color(0xFF64748B),
          minimumSize: const Size(48, 48),
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 13),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
          textStyle: TextStyle(
            fontFamily: cairoFont,
            fontSize: 14,
            fontWeight: FontWeight.bold,
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: accentGold,
          minimumSize: const Size(48, 48),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          side: const BorderSide(color: darkBorderColor),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14),
          ),
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: accentGold,
          minimumSize: const Size(48, 48),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
          ),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: darkCardSurface,
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 15,
          vertical: 14,
        ),
        hintStyle: TextStyle(
          fontFamily: cairoFont,
          color: darkTextMuted,
          fontSize: 13,
        ),
        labelStyle: TextStyle(
          fontFamily: cairoFont,
          color: darkTextMuted,
          fontSize: 13,
        ),
        floatingLabelStyle: TextStyle(
          fontFamily: cairoFont,
          color: accentGold,
          fontWeight: FontWeight.w700,
        ),
        border: fieldBorder,
        enabledBorder: fieldBorder,
        focusedBorder: fieldBorder.copyWith(
          borderSide: const BorderSide(color: accentGold, width: 1.5),
        ),
        errorBorder: fieldBorder.copyWith(
          borderSide: const BorderSide(color: darkDangerRed),
        ),
        focusedErrorBorder: fieldBorder.copyWith(
          borderSide: const BorderSide(color: darkDangerRed, width: 1.5),
        ),
      ),
      cardTheme: CardThemeData(
        color: darkCardSurface,
        elevation: 0,
        shadowColor: Colors.black.withValues(alpha: 0.2),
        surfaceTintColor: Colors.transparent,
        margin: const EdgeInsets.symmetric(vertical: 4),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(20),
          side: const BorderSide(color: darkBorderColor),
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: darkBurgundy,
        surfaceTintColor: Colors.transparent,
        indicatorColor: accentGold.withValues(alpha: 0.2),
        height: 70,
        elevation: 0,
        shadowColor: Colors.transparent,
        labelTextStyle: WidgetStateProperty.resolveWith((states) {
          final selected = states.contains(WidgetState.selected);
          return TextStyle(
            fontFamily: cairoFont,
            color: selected ? accentGold : darkTextMuted,
            fontSize: 12,
            fontWeight: selected ? FontWeight.bold : FontWeight.w500,
          );
        }),
        iconTheme: WidgetStateProperty.resolveWith((states) {
          final selected = states.contains(WidgetState.selected);
          return IconThemeData(
            color: selected ? accentGold : darkTextMuted,
          );
        }),
      ),
      snackBarTheme: SnackBarThemeData(
        backgroundColor: const Color(0xFF1E293B),
        contentTextStyle: TextStyle(
          fontFamily: cairoFont,
          color: Colors.white,
          fontSize: 13,
        ),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: darkCardSurface,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
      ),
      bottomSheetTheme: const BottomSheetThemeData(
        backgroundColor: darkCardSurface,
        surfaceTintColor: Colors.transparent,
        showDragHandle: true,
        elevation: 0,
        shadowColor: Colors.transparent,
      ),
      dividerTheme: const DividerThemeData(
        color: darkBorderColor,
        thickness: 1,
        space: 20,
      ),
      checkboxTheme: CheckboxThemeData(
        fillColor: WidgetStateProperty.resolveWith(
          (states) =>
              states.contains(WidgetState.selected) ? accentGold : null,
        ),
        checkColor: WidgetStateProperty.all(darkBurgundy),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(5)),
      ),
      chipTheme: ChipThemeData(
        backgroundColor: darkCardSurface,
        selectedColor: accentGold.withValues(alpha: 0.22),
        side: const BorderSide(color: darkBorderColor),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
        labelStyle: TextStyle(
          fontFamily: cairoFont,
          color: darkTextLight,
          fontWeight: FontWeight.w600,
        ),
      ),
      progressIndicatorTheme: const ProgressIndicatorThemeData(
        color: accentGold,
        linearTrackColor: darkBorderColor,
      ),
      extensions: const <ThemeExtension<dynamic>>[
        SemanticColors.dark,
        LiturgicalThemeExtension.dark,
      ],
    );
  }
}

@immutable
class SemanticColors extends ThemeExtension<SemanticColors> {
  const SemanticColors({
    required this.success,
    required this.warning,
    required this.danger,
    required this.info,
    required this.goldSurface,
    required this.onGoldSurface,
  });

  final Color success;
  final Color warning;
  final Color danger;
  final Color info;
  final Color goldSurface;
  final Color onGoldSurface;

  static const SemanticColors light = SemanticColors(
    success: AppTheme.successGreen,
    warning: AppTheme.warningAmber,
    danger: AppTheme.dangerRed,
    info: AppTheme.infoBlue,
    goldSurface: AppTheme.lightGold,
    onGoldSurface: AppTheme.accentGoldText,
  );

  static const SemanticColors dark = SemanticColors(
    success: Color(0xFF34D399),
    warning: Color(0xFFFBBF24),
    danger: AppTheme.darkDangerRed,
    info: Color(0xFF60A5FA),
    goldSurface: Color(0xFF232B3A),
    onGoldSurface: AppTheme.accentGold,
  );

  static SemanticColors of(BuildContext context) {
    return Theme.of(context).extension<SemanticColors>() ??
        (Theme.of(context).brightness == Brightness.dark ? dark : light);
  }

  @override
  SemanticColors copyWith({
    Color? success,
    Color? warning,
    Color? danger,
    Color? info,
    Color? goldSurface,
    Color? onGoldSurface,
  }) {
    return SemanticColors(
      success: success ?? this.success,
      warning: warning ?? this.warning,
      danger: danger ?? this.danger,
      info: info ?? this.info,
      goldSurface: goldSurface ?? this.goldSurface,
      onGoldSurface: onGoldSurface ?? this.onGoldSurface,
    );
  }

  @override
  SemanticColors lerp(ThemeExtension<SemanticColors>? other, double t) {
    if (other is! SemanticColors) return this;
    return SemanticColors(
      success: Color.lerp(success, other.success, t)!,
      warning: Color.lerp(warning, other.warning, t)!,
      danger: Color.lerp(danger, other.danger, t)!,
      info: Color.lerp(info, other.info, t)!,
      goldSurface: Color.lerp(goldSurface, other.goldSurface, t)!,
      onGoldSurface: Color.lerp(onGoldSurface, other.onGoldSurface, t)!,
    );
  }
}

@immutable
class LiturgicalThemeExtension extends ThemeExtension<LiturgicalThemeExtension> {
  const LiturgicalThemeExtension({
    required this.paper,
    required this.ink,
    required this.burgundy,
    required this.goldBorder,
  });

  final Color paper;
  final Color ink;
  final Color burgundy;
  final Color goldBorder;

  static const LiturgicalThemeExtension light = LiturgicalThemeExtension(
    paper: Color(0xFFFFFCF5),
    ink: AppTheme.textDark,
    burgundy: Color(0xFF7A1C2E),
    goldBorder: Color(0xFFD4A039),
  );

  static const LiturgicalThemeExtension dark = LiturgicalThemeExtension(
    paper: Color(0xFF141B29),
    ink: AppTheme.darkTextLight,
    burgundy: Color(0xFFE07A8E),
    goldBorder: Color(0xFF8C6B24),
  );

  static LiturgicalThemeExtension of(BuildContext context) {
    return Theme.of(context).extension<LiturgicalThemeExtension>() ??
        (Theme.of(context).brightness == Brightness.dark ? dark : light);
  }

  @override
  LiturgicalThemeExtension copyWith({
    Color? paper,
    Color? ink,
    Color? burgundy,
    Color? goldBorder,
  }) {
    return LiturgicalThemeExtension(
      paper: paper ?? this.paper,
      ink: ink ?? this.ink,
      burgundy: burgundy ?? this.burgundy,
      goldBorder: goldBorder ?? this.goldBorder,
    );
  }

  @override
  LiturgicalThemeExtension lerp(
    ThemeExtension<LiturgicalThemeExtension>? other,
    double t,
  ) {
    if (other is! LiturgicalThemeExtension) return this;
    return LiturgicalThemeExtension(
      paper: Color.lerp(paper, other.paper, t)!,
      ink: Color.lerp(ink, other.ink, t)!,
      burgundy: Color.lerp(burgundy, other.burgundy, t)!,
      goldBorder: Color.lerp(goldBorder, other.goldBorder, t)!,
    );
  }
}
