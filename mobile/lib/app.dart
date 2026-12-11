import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import 'features/auth/app_home_page.dart';
import 'features/auth/auth_page.dart';
import 'features/auth/auth_repository.dart';
import 'features/auth/auth_profile_store.dart';
import 'features/auth/auth_session_store.dart';
import 'features/auth/session_controller.dart';

const _definedApiBaseUrl = String.fromEnvironment(
  'API_BASE_URL',
  defaultValue: '',
);

// On web the API is served from the same origin as the app.
final _defaultApiBaseUrl = _definedApiBaseUrl.isNotEmpty
    ? _definedApiBaseUrl
    : (kIsWeb ? Uri.base.origin : '');

ThemeData buildLightTheme() {
  return _buildTheme(
    const ColorScheme(
      brightness: Brightness.light,
      primary: Color(0xFF0B7F4A),
      onPrimary: Color(0xFFFFFFFF),
      primaryContainer: Color(0xFFCDEFDC),
      onPrimaryContainer: Color(0xFF05341E),
      secondary: Color(0xFF4F5B55),
      onSecondary: Color(0xFFFFFFFF),
      secondaryContainer: Color(0xFFDDE5E0),
      onSecondaryContainer: Color(0xFF17201B),
      error: Color(0xFFB3261E),
      onError: Color(0xFFFFFFFF),
      errorContainer: Color(0xFFF9DEDC),
      onErrorContainer: Color(0xFF410E0B),
      surface: Color(0xFFF4F6F5),
      onSurface: Color(0xFF17201B),
      onSurfaceVariant: Color(0xFF56605A),
      surfaceContainerLowest: Color(0xFFFFFFFF),
      surfaceContainerLow: Color(0xFFFFFFFF),
      surfaceContainer: Color(0xFFFFFFFF),
      surfaceContainerHigh: Color(0xFFE6EBE8),
      surfaceContainerHighest: Color(0xFFDCE2DE),
      outline: Color(0xFF8A948F),
      outlineVariant: Color(0xFFD5DDD8),
      inverseSurface: Color(0xFF1A211D),
      onInverseSurface: Color(0xFFEEF2EF),
      inversePrimary: Color(0xFF34D58A),
    ),
  );
}

ThemeData buildDarkTheme() {
  return _buildTheme(
    const ColorScheme(
      brightness: Brightness.dark,
      primary: Color(0xFF34D58A),
      onPrimary: Color(0xFF08130D),
      primaryContainer: Color(0xFF1E4A33),
      onPrimaryContainer: Color(0xFFBDF5D6),
      secondary: Color(0xFFA3ADA7),
      onSecondary: Color(0xFF0F1412),
      secondaryContainer: Color(0xFF2E3833),
      onSecondaryContainer: Color(0xFFEEF2EF),
      error: Color(0xFFFFB4AB),
      onError: Color(0xFF690005),
      errorContainer: Color(0xFF93000A),
      onErrorContainer: Color(0xFFFFDAD6),
      surface: Color(0xFF0F1412),
      onSurface: Color(0xFFEEF2EF),
      onSurfaceVariant: Color(0xFFA3ADA7),
      surfaceContainerLowest: Color(0xFF0B0F0D),
      surfaceContainerLow: Color(0xFF141A17),
      surfaceContainer: Color(0xFF1A211D),
      surfaceContainerHigh: Color(0xFF2A332E),
      surfaceContainerHighest: Color(0xFF2E3833),
      outline: Color(0xFF5C6761),
      outlineVariant: Color(0xFF3A443F),
      inverseSurface: Color(0xFFEEF2EF),
      onInverseSurface: Color(0xFF17201B),
      inversePrimary: Color(0xFF0B7F4A),
    ),
  );
}

ThemeData _buildTheme(ColorScheme colorScheme) {
  final base = ThemeData(colorScheme: colorScheme, useMaterial3: true);
  final rounded = RoundedRectangleBorder(
    borderRadius: BorderRadius.circular(18),
  );

  return base.copyWith(
    scaffoldBackgroundColor: colorScheme.surface,
    appBarTheme: AppBarTheme(
      backgroundColor: colorScheme.surface,
      surfaceTintColor: Colors.transparent,
      scrolledUnderElevation: 0,
      titleTextStyle: base.textTheme.titleLarge?.copyWith(
        fontWeight: FontWeight.w700,
        color: colorScheme.onSurface,
      ),
    ),
    cardTheme: CardThemeData(
      color: colorScheme.surfaceContainer,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: const Size(64, 52),
        shape: rounded,
        textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: colorScheme.surfaceContainerHigh,
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(16),
        borderSide: BorderSide.none,
      ),
    ),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: colorScheme.surfaceContainer,
      surfaceTintColor: Colors.transparent,
      showDragHandle: true,
      dragHandleColor: colorScheme.outlineVariant,
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: colorScheme.surfaceContainer,
      surfaceTintColor: Colors.transparent,
    ),
    snackBarTheme: const SnackBarThemeData(behavior: SnackBarBehavior.floating),
  );
}

class ZakupyApp extends StatefulWidget {
  const ZakupyApp({super.key});

  @override
  State<ZakupyApp> createState() => _ZakupyAppState();
}

class _ZakupyAppState extends State<ZakupyApp> {
  ThemeMode _themeMode = ThemeMode.dark;

  void _setThemeMode(ThemeMode themeMode) {
    setState(() {
      _themeMode = themeMode;
    });
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Listek',
      debugShowCheckedModeBanner: false,
      theme: buildLightTheme(),
      darkTheme: buildDarkTheme(),
      themeMode: _themeMode,
      home: _AppBootstrapper(
        themeMode: _themeMode,
        onThemeModeChanged: _setThemeMode,
      ),
    );
  }
}

class _AppBootstrapper extends StatefulWidget {
  const _AppBootstrapper({
    required this.themeMode,
    required this.onThemeModeChanged,
  });

  final ThemeMode themeMode;
  final ValueChanged<ThemeMode> onThemeModeChanged;

  @override
  State<_AppBootstrapper> createState() => _AppBootstrapperState();
}

class _AppBootstrapperState extends State<_AppBootstrapper> {
  late final SessionController _sessionController;
  final AuthRepository _authRepository = const AuthRepository();
  final AuthProfileStore _authProfileStore = SecureAuthProfileStore();
  bool _bootstrapComplete = false;

  @override
  void initState() {
    super.initState();
    _sessionController = SessionController(
      sessionStore: SecureAuthSessionStore(),
      profileStore: _authProfileStore,
      authRepository: _authRepository,
    );
    _restoreSession();
  }

  @override
  void dispose() {
    _sessionController.dispose();
    super.dispose();
  }

  Future<void> _restoreSession() async {
    await _sessionController.bootstrap();

    if (!mounted) {
      return;
    }

    setState(() {
      _bootstrapComplete = true;
    });
  }

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<SessionState>(
      valueListenable: _sessionController,
      builder: (context, state, _) {
        if (!_bootstrapComplete) {
          return const _BootstrapLoadingPage();
        }

        if (state.status == SessionStatus.authenticated) {
          return AppHomePage(
            session: state.session!,
            authRepository: _authRepository,
            onUpdatePhoneNumber: _sessionController.updatePhoneNumber,
            onLogout: _sessionController.logout,
            onResetLocalData: _sessionController.resetLocalData,
            themeMode: widget.themeMode,
            onThemeModeChanged: widget.onThemeModeChanged,
            savedProfile: _sessionController.profile,
          );
        }

        return AuthPage(
          initialBaseUrl:
              _sessionController.profile?.baseUrl ?? _defaultApiBaseUrl,
          initialEmail: _sessionController.profile?.email ?? '',
          isSubmitting: state.status == SessionStatus.loading,
          errorMessage: state.errorMessage,
          themeMode: widget.themeMode,
          onThemeModeChanged: widget.onThemeModeChanged,
          onRequestCode: ({
            required String baseUrl,
            required String email,
            String? displayName,
          }) {
            return _sessionController.requestCode(
              baseUrl: baseUrl,
              email: email,
              displayName: displayName,
            );
          },
          onVerifyCode: ({
            required String baseUrl,
            required String email,
            required String code,
            String? displayName,
          }) {
            return _sessionController.verifyCode(
              baseUrl: baseUrl,
              email: email,
              code: code,
              displayName: displayName,
            );
          },
        );
      },
    );
  }
}

class _BootstrapLoadingPage extends StatelessWidget {
  const _BootstrapLoadingPage();

  @override
  Widget build(BuildContext context) {
    return const Scaffold(body: Center(child: CircularProgressIndicator()));
  }
}
