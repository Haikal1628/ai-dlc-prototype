import 'package:job_board/features/saved_jobs/domain/entities/saved_job.dart';
import 'package:job_board/features/saved_jobs/domain/repositories/saved_job_repository.dart';

class FakeSavedJobRepository implements SavedJobRepository {
  final List<SavedJob> jobs = [];

  @override
  Future<List<SavedJob>> getSavedJobs() async => [...jobs];

  @override
  Future<void> save(SavedJob job) async => jobs.insert(0, job);

  @override
  Future<void> remove(String id) async =>
      jobs.removeWhere((job) => job.id == id);
}
