import 'package:job_board/core/error/app_exception.dart';
import 'package:job_board/features/job_listings/domain/entities/job.dart';
import 'package:job_board/features/job_listings/domain/repositories/job_repository.dart';

const planner = Job(
  id: '1',
  title: 'Warehouse planner',
  company: 'Northwind Foods',
  city: 'Bandung',
  remote: false,
);
const support = Job(
  id: '2',
  title: 'Support engineer',
  company: 'Bluebird Software',
  city: 'Jakarta',
  remote: true,
);

class FakeJobRepository implements JobRepository {
  /// When this is set, reading fails with it.
  String? failure;

  @override
  Future<List<Job>> getJobs() async {
    final message = failure;
    if (message != null) throw AppException(message);
    return const [planner, support];
  }
}
