import 'package:job_board/features/saved_jobs/domain/entities/saved_job.dart';

/// A [SavedJob] as the phone keeps it.
class SavedJobModel extends SavedJob {
  const SavedJobModel({
    required super.id,
    required super.title,
    required super.company,
  });

  factory SavedJobModel.fromJson(Object? json) {
    return switch (json) {
      {
        'id': final String id,
        'title': final String title,
        'company': final String company,
      } =>
        SavedJobModel(id: id, title: title, company: company),
      _ => throw const FormatException('This is not a saved job.'),
    };
  }

  static Map<String, Object?> toJson(SavedJob job) => {
    'id': job.id,
    'title': job.title,
    'company': job.company,
  };
}
