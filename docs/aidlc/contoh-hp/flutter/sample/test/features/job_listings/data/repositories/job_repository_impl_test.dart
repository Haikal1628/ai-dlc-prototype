import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:job_board/core/error/app_exception.dart';
import 'package:job_board/core/network/api_client.dart';
import 'package:job_board/features/job_listings/data/repositories/job_repository_impl.dart';

void main() {
  JobRepositoryImpl answering(String body, {int status = 200}) {
    final client = MockClient((request) async {
      expect(request.url.toString(), 'https://api.test/jobs');
      return http.Response(body, status);
    });
    return JobRepositoryImpl(ApiClient(client, Uri.parse('https://api.test/')));
  }

  test('reads the jobs of the API', () async {
    final jobs = await answering(
      '[{"id":"1","title":"Planner","company":"Northwind",'
      '"city":"Bandung","remote":false}]',
    ).getJobs();

    expect(jobs.single.props, ['1', 'Planner', 'Northwind', 'Bandung', false]);
  });

  test('a failure becomes a sentence for people', () async {
    for (final repository in [
      answering('{}'),
      answering('[{"id":1}]'),
      answering('<html>'),
      answering('[]', status: 500),
    ]) {
      await expectLater(repository.getJobs(), throwsA(isA<AppException>()));
    }
  });
}
