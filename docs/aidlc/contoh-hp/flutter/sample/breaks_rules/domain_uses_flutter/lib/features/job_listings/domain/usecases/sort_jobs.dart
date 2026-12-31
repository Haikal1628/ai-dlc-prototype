import 'package:flutter/foundation.dart';
import 'package:job_board/features/job_listings/domain/entities/job.dart';

/// Breaks: a decision knows no Flutter, so that a test needs only the values.
class SortJobs {
  const SortJobs();

  List<Job> call(List<Job> jobs) {
    debugPrint('Sorting ${jobs.length} jobs');
    return [...jobs]..sort((a, b) => a.title.compareTo(b.title));
  }
}
