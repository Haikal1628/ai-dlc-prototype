import 'package:job_board/features/job_listings/domain/entities/job.dart';
import 'package:material_ui/material_ui.dart';

/// Breaks: shared code knows no feature. This belongs in the feature.
class JobBadge extends StatelessWidget {
  const JobBadge({required this.job, super.key});

  final Job job;

  @override
  Widget build(BuildContext context) => Chip(label: Text(job.city));
}
