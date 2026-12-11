import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'screens/login_screen.dart';
import 'screens/splash_screen.dart';
import 'services/api_service.dart';
import 'services/push_notification_service.dart';
import 'theme/app_theme.dart';

bool _handlingUnauthorized = false;

Future<void> _handleUnauthorizedSession() async {
  if (_handlingUnauthorized) return;
  _handlingUnauthorized = true;
  try {
    try {
      await ApiService.logout();
    } catch (_) {
      // Continue to the sign-in screen even if local cleanup encounters an error.
    }
    final navigator = appNavigatorKey.currentState;
    if (navigator != null) {
      navigator.pushAndRemoveUntil<void>(
        MaterialPageRoute<void>(builder: (_) => const LoginScreen()),
        (route) => false,
      );
    }
  } finally {
    _handlingUnauthorized = false;
  }
}

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await ThemeController.initialize();
  ApiService.onUnauthorized = _handleUnauthorizedSession;
  runApp(const EltorCopticApp());
  WidgetsBinding.instance.addPostFrameCallback((_) {
    unawaited(
      PushNotificationService.initialize().catchError((
        Object error,
        StackTrace stack,
      ) {
            if (kDebugMode) {
              debugPrint('Push notification init failed: $error');
            }
          }),
    );
  });
}

class EltorCopticApp extends StatelessWidget {
  const EltorCopticApp({super.key});

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<ThemeMode>(
      valueListenable: ThemeController.themeMode,
      builder: (context, currentMode, _) {
        return MaterialApp(
          navigatorKey: appNavigatorKey,
          title: 'Eltur Coptic',
          debugShowCheckedModeBanner: false,
          builder: (context, child) => AnnotatedRegion<SystemUiOverlayStyle>(
            value: AppTheme.overlayStyleFor(Theme.of(context).brightness),
            child: ScrollConfiguration(
              behavior: const ScrollBehavior().copyWith(
                physics: const BouncingScrollPhysics(
                  parent: AlwaysScrollableScrollPhysics(),
                ),
                scrollbars: true,
              ),
              child: child ?? const SizedBox.shrink(),
            ),
          ),
          locale: const Locale('ar', 'EG'),
          supportedLocales: const [Locale('ar', 'EG'), Locale('en', 'US')],
          localizationsDelegates: const [
            ...GlobalMaterialLocalizations.delegates,
            GlobalCupertinoLocalizations.delegate,
          ],
          theme: AppTheme.lightTheme,
          darkTheme: AppTheme.darkTheme,
          themeMode: currentMode,
          home: const SplashScreen(),
        );
      },
    );
  }
}
