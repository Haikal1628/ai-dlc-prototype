import 'package:equatable/equatable.dart';
import 'package:job_board/features/job_listings/domain/entities/job.dart';

/// What the phone keeps of a job, so that it can be read without internet.
class SavedJob extends Equatable {
  const SavedJob({
    required this.id,
    required this.title,
    required this.company,
  });

  SavedJob.fromJob(Job job)
    : this(id: job.id, title: job.title, company: job.company);

  final String id;
  final String title;
  final String company;

  @override
  List<Object?> get props => [id, title, company];
}
