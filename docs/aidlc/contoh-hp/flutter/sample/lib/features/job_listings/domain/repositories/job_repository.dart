import 'package:job_board/features/job_listings/domain/entities/job.dart';

abstract interface class JobRepository {
  /// Throws an `AppException` when the jobs cannot be read.
  Future<List<Job>> getJobs();
}
