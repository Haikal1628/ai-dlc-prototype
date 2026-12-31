import 'package:flutter_test/flutter_test.dart';
import 'package:job_board/features/job_listings/presentation/cubit/job_listings_cubit.dart';
import 'package:job_board/features/job_listings/presentation/cubit/job_listings_state.dart';

import '../../../../fakes/fake_job_repository.dart';

void main() {
  test('a failure is shown, and trying again brings the jobs', () async {
    final repository = FakeJobRepository()..failure = 'No connection.';
    final cubit = JobListingsCubit(repository);
    addTearDown(cubit.close);

    await cubit.load();
    expect(cubit.state, const JobListingsFailed('No connection.'));

    repository.failure = null;
    await cubit.load();
    expect(
      cubit.state,
      const JobListingsLoaded(jobs: [planner, support], remoteOnly: false),
    );
  });

  test('text and choice work together', () async {
    final cubit = JobListingsCubit(FakeJobRepository());
    addTearDown(cubit.close);
    await cubit.load();

    cubit
      ..search('planner')
      ..showRemoteOnly(true);

    expect(cubit.state, const JobListingsLoaded(jobs: [], remoteOnly: true));
  });
}
