import 'package:job_board/core/error/app_exception.dart';
import 'package:job_board/core/network/api_client.dart';
import 'package:job_board/features/job_listings/data/models/job_model.dart';
import 'package:job_board/features/job_listings/domain/entities/job.dart';
import 'package:job_board/features/job_listings/domain/repositories/job_repository.dart';

class JobRepositoryImpl implements JobRepository {
  const JobRepositoryImpl(this._api);

  final ApiClient _api;

  @override
  Future<List<Job>> getJobs() async {
    final answer = await _api.get('jobs');
    try {
      return switch (answer) {
        final List<Object?> items => items.map(JobModel.fromJson).toList(),
        _ => throw const FormatException('This is not a list.'),
      };
    } on FormatException {
      throw const AppException('The list of jobs cannot be read.');
    }
  }
}
