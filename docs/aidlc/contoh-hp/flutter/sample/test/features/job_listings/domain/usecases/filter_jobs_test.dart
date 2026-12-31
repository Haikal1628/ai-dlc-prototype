import 'package:flutter_test/flutter_test.dart';
import 'package:job_board/features/job_listings/domain/usecases/filter_jobs.dart';

import '../../../../fakes/fake_job_repository.dart';

void main() {
  const filter = FilterJobs();
  const jobs = [planner, support];

  test('every word has to match, in any order and any case', () {
    expect(filter(jobs, text: 'BANDUNG ware', remoteOnly: false), [planner]);
    expect(filter(jobs, text: 'bandung engineer', remoteOnly: false), isEmpty);
  });

  test('without a text only the choice of remote counts', () {
    expect(filter(jobs, text: '  ', remoteOnly: false), jobs);
    expect(filter(jobs, text: '', remoteOnly: true), [support]);
  });
}
