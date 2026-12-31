import 'package:material_ui/material_ui.dart';

/// Every colour of the app, light and dark.
abstract final class AppColors {
  static const light = ColorScheme(
    brightness: Brightness.light,
    primary: Color(0xFF4338CA),
    onPrimary: Color(0xFFFFFFFF),
    secondary: Color(0xFF0F766E),
    onSecondary: Color(0xFFFFFFFF),
    secondaryContainer: Color(0xFFE0E7FF),
    onSecondaryContainer: Color(0xFF312E81),
    error: Color(0xFFB3261E),
    onError: Color(0xFFFFFFFF),
    surface: Color(0xFFF7F8FC),
    onSurface: Color(0xFF16202E),
    onSurfaceVariant: Color(0xFF4A5568),
    surfaceContainerLow: Color(0xFFFFFFFF),
    surfaceContainer: Color(0xFFFFFFFF),
    outline: Color(0xFF6B7588),
    outlineVariant: Color(0xFFD5DBE6),
  );

  static const dark = ColorScheme(
    brightness: Brightness.dark,
    primary: Color(0xFFA5B4FC),
    onPrimary: Color(0xFF1E1B4B),
    secondary: Color(0xFF5EEAD4),
    onSecondary: Color(0xFF042F2E),
    secondaryContainer: Color(0xFF312E81),
    onSecondaryContainer: Color(0xFFE0E7FF),
    error: Color(0xFFFFB4AB),
    onError: Color(0xFF690005),
    surface: Color(0xFF0F1420),
    onSurface: Color(0xFFE6EAF2),
    onSurfaceVariant: Color(0xFFAAB4C5),
    surfaceContainerLow: Color(0xFF1A2130),
    surfaceContainer: Color(0xFF1A2130),
    outline: Color(0xFF8A94A8),
    outlineVariant: Color(0xFF2E3748),
  );
}
