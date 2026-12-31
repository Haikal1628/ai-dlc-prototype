import 'package:job_board/features/job_listings/domain/entities/job.dart';

/// Which jobs match what a person typed and chose.
class FilterJobs {
  const FilterJobs();

  List<Job> call(
    List<Job> jobs, {
    required String text,
    required bool remoteOnly,
  }) {
    final words = text.toLowerCase().split(' ').where((w) => w.isNotEmpty);
    return [
      for (final job in jobs)
        if ((!remoteOnly || job.remote) && words.every(_textOf(job).contains))
          job,
    ];
  }

  String _textOf(Job job) =>
      '${job.title} ${job.company} ${job.city}'.toLowerCase();
}
