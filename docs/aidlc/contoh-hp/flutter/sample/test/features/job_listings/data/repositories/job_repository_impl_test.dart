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

  test('so does one that no one has thought of', () async {
    final client = MockClient(
      (request) async => throw StateError('the certificate is refused'),
    );
    final base = Uri.parse('https://api.test/');

    await expectLater(
      JobRepositoryImpl(ApiClient(client, base)).getJobs(),
      throwsA(isA<AppException>()),
    );
  });

  test('an address without a slash at its end keeps its last part', () async {
    final asked = <String>[];
    final client = MockClient((request) async {
      asked.add(request.url.toString());
      return http.Response('[]', 200);
    });
    final base = Uri.parse('https://api.test/v1');
    await JobRepositoryImpl(ApiClient(client, base)).getJobs();

    expect(asked, ['https://api.test/v1/jobs']);
  });
}
