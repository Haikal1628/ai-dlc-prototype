import 'package:job_board/features/job_listings/domain/entities/job.dart';

/// A [Job] as the API writes it.
class JobModel extends Job {
  const JobModel({
    required super.id,
    required super.title,
    required super.company,
    required super.city,
    required super.remote,
  });

  factory JobModel.fromJson(Object? json) {
    return switch (json) {
      {
        'id': final String id,
        'title': final String title,
        'company': final String company,
        'city': final String city,
        'remote': final bool remote,
      } =>
        JobModel(
          id: id,
          title: title,
          company: company,
          city: city,
          remote: remote,
        ),
      _ => throw const FormatException('This is not a job.'),
    };
  }
}
