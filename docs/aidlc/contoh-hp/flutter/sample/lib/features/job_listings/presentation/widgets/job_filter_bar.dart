import 'package:job_board/core/theme/app_spacing.dart';
import 'package:material_ui/material_ui.dart';

class JobFilterBar extends StatelessWidget {
  const JobFilterBar({
    required this.remoteOnly,
    required this.onText,
    required this.onRemoteOnly,
    super.key,
  });

  final bool remoteOnly;
  final ValueChanged<String> onText;
  final ValueChanged<bool> onRemoteOnly;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md),
      child: Row(
        spacing: AppSpacing.sm,
        children: [
          Expanded(
            child: TextField(
              onChanged: onText,
              decoration: const InputDecoration(
                labelText: 'Search jobs',
                border: OutlineInputBorder(),
              ),
            ),
          ),
          FilterChip(
            label: const Text('Remote only'),
            selected: remoteOnly,
            onSelected: onRemoteOnly,
          ),
        ],
      ),
    );
  }
}
