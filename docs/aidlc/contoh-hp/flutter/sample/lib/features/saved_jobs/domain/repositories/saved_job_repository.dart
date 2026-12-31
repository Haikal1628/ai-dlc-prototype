import 'package:job_board/features/saved_jobs/domain/entities/saved_job.dart';

abstract interface class SavedJobRepository {
  /// The newest first. Throws an `AppException` when they cannot be read.
  Future<List<SavedJob>> getSavedJobs();

  /// Saving a job again moves it to the front.
  Future<void> save(SavedJob job);

  Future<void> remove(String id);
}
