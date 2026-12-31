import 'package:job_board/features/job_listings/data/repositories/job_repository_impl.dart';
import 'package:material_ui/material_ui.dart';

/// Breaks: a page asks its cubit and never reads the data itself.
class RawJobsPage extends StatelessWidget {
  const RawJobsPage({required this.repository, super.key});

  final JobRepositoryImpl repository;

  @override
  Widget build(BuildContext context) {
    return FutureBuilder(
      future: repository.getJobs(),
      builder: (context, jobs) => Text('${jobs.data?.length}'),
    );
  }
}
