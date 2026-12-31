import 'package:job_board/core/theme/app_spacing.dart';
import 'package:job_board/features/job_listings/domain/entities/job.dart';
import 'package:material_ui/material_ui.dart';

class JobCard extends StatelessWidget {
  const JobCard({required this.job, required this.onSave, super.key});

  final Job job;
  final VoidCallback onSave;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final place = job.remote ? '${job.city}, remote' : job.city;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.md),
        child: Row(
          spacing: AppSpacing.sm,
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                spacing: AppSpacing.xs,
                children: [
                  Text(job.title, style: theme.textTheme.titleMedium),
                  Text(
                    '${job.company}, $place',
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
                  ),
                ],
              ),
            ),
            IconButton(
              onPressed: onSave,
              tooltip: 'Save ${job.title}',
              icon: const Icon(Icons.bookmark_add_outlined),
            ),
          ],
        ),
      ),
    );
  }
}
