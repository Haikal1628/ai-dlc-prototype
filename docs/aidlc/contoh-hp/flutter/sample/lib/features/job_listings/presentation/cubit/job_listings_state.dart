import 'package:equatable/equatable.dart';
import 'package:job_board/features/job_listings/domain/entities/job.dart';

sealed class JobListingsState extends Equatable {
  const JobListingsState();

  @override
  List<Object?> get props => [];
}

final class JobListingsLoading extends JobListingsState {
  const JobListingsLoading();
}

final class JobListingsFailed extends JobListingsState {
  const JobListingsFailed(this.message);

  final String message;

  @override
  List<Object?> get props => [message];
}

/// The jobs that match; an empty list when none does.
final class JobListingsLoaded extends JobListingsState {
  const JobListingsLoaded({required this.jobs, required this.remoteOnly});

  final List<Job> jobs;
  final bool remoteOnly;

  @override
  List<Object?> get props => [jobs, remoteOnly];
}
