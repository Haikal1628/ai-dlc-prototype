import 'package:bloc/bloc.dart';
import 'package:job_board/core/error/app_exception.dart';
import 'package:job_board/features/job_listings/domain/entities/job.dart';
import 'package:job_board/features/job_listings/domain/repositories/job_repository.dart';
import 'package:job_board/features/job_listings/domain/usecases/filter_jobs.dart';
import 'package:job_board/features/job_listings/presentation/cubit/job_listings_state.dart';

class JobListingsCubit extends Cubit<JobListingsState> {
  JobListingsCubit(this._repository) : super(const JobListingsLoading());

  final JobRepository _repository;
  final _filter = const FilterJobs();

  List<Job> _jobs = const [];
  String _text = '';
  bool _remoteOnly = false;

  Future<void> load() async {
    emit(const JobListingsLoading());
    try {
      _jobs = await _repository.getJobs();
      // The person may have left the page while the answer was on its way.
      if (!isClosed) _show();
    } on AppException catch (e) {
      if (!isClosed) emit(JobListingsFailed(e.message));
    }
  }

  void search(String text) {
    _text = text;
    _show();
  }

  void showRemoteOnly(bool remoteOnly) {
    _remoteOnly = remoteOnly;
    _show();
  }

  void _show() {
    emit(
      JobListingsLoaded(
        jobs: _filter(_jobs, text: _text, remoteOnly: _remoteOnly),
        remoteOnly: _remoteOnly,
      ),
    );
  }
}
