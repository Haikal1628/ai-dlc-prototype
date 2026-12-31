import 'package:job_board/core/theme/app_spacing.dart';
import 'package:material_ui/material_ui.dart';

/// What a page shows when there is no list to show: nothing yet, or a failure.
class MessageView extends StatelessWidget {
  const MessageView({required this.text, this.onRetry, super.key});

  final String text;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.lg),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          spacing: AppSpacing.md,
          children: [
            Text(text, textAlign: TextAlign.center),
            if (onRetry != null)
              FilledButton(onPressed: onRetry, child: const Text('Try again')),
          ],
        ),
      ),
    );
  }
}
