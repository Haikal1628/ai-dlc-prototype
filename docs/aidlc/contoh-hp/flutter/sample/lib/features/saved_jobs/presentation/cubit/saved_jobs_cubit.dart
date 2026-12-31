import 'package:bloc/bloc.dart';
import 'package:job_board/core/error/app_exception.dart';
import 'package:job_board/features/saved_jobs/domain/repositories/saved_job_repository.dart';
import 'package:job_board/features/saved_jobs/presentation/cubit/saved_jobs_state.dart';

class SavedJobsCubit extends Cubit<SavedJobsState> {
  SavedJobsCubit(this._repository) : super(const SavedJobsLoading());

  final SavedJobRepository _repository;

  Future<void> load() => _showAfter(() async {});

  Future<void> remove(String id) => _showAfter(() => _repository.remove(id));

  Future<void> _showAfter(Future<void> Function() change) async {
    try {
      await change();
      final jobs = await _repository.getSavedJobs();
      if (!isClosed) emit(SavedJobsLoaded(jobs));
    } on AppException catch (e) {
      if (!isClosed) emit(SavedJobsFailed(e.message));
    }
  }
}
