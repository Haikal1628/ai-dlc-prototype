import 'package:equatable/equatable.dart';
import 'package:job_board/features/saved_jobs/domain/entities/saved_job.dart';

sealed class SavedJobsState extends Equatable {
  const SavedJobsState();

  @override
  List<Object?> get props => [];
}

final class SavedJobsLoading extends SavedJobsState {
  const SavedJobsLoading();
}

final class SavedJobsFailed extends SavedJobsState {
  const SavedJobsFailed(this.message);

  final String message;

  @override
  List<Object?> get props => [message];
}

final class SavedJobsLoaded extends SavedJobsState {
  const SavedJobsLoaded(this.jobs);

  final List<SavedJob> jobs;

  @override
  List<Object?> get props => [jobs];
}
