import 'package:job_board/core/theme/app_colors.dart';
import 'package:job_board/core/theme/app_spacing.dart';
import 'package:material_ui/material_ui.dart';

/// Colours, type and shapes together, as Material parts read them.
abstract final class AppTheme {
  static final light = _of(AppColors.light);
  static final dark = _of(AppColors.dark);

  static ThemeData _of(ColorScheme colors) {
    return ThemeData(
      colorScheme: colors,
      scaffoldBackgroundColor: colors.surface,
      textTheme: const TextTheme(
        headlineSmall: TextStyle(fontSize: 24, fontWeight: FontWeight.w600),
        titleMedium: TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
        bodyMedium: TextStyle(fontSize: 14, height: 1.45),
      ),
      cardTheme: CardThemeData(
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          side: BorderSide(color: colors.outlineVariant),
          borderRadius: BorderRadius.circular(AppSpacing.corner),
        ),
      ),
    );
  }
}
