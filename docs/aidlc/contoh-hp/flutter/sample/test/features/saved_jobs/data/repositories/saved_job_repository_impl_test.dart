import 'package:flutter_test/flutter_test.dart';
import 'package:job_board/core/error/app_exception.dart';
import 'package:job_board/features/saved_jobs/data/repositories/saved_job_repository_impl.dart';
import 'package:job_board/features/saved_jobs/domain/entities/saved_job.dart';
import 'package:shared_preferences/shared_preferences.dart';

class FakePreferences extends Fake implements SharedPreferencesAsync {
  final Map<String, String> values = {};

  @override
  Future<String?> getString(String key) async => values[key];

  @override
  Future<void> setString(String key, String value) async => values[key] = value;
}

void main() {
  const first = SavedJob(id: '1', title: 'Planner', company: 'Northwind');
  const second = SavedJob(id: '2', title: 'Support', company: 'Bluebird');

  Future<List<String>> ids(SavedJobRepositoryImpl repository) async => [
    for (final job in await repository.getSavedJobs()) job.id,
  ];

  test('two quick saves both stay, the newest first', () async {
    final preferences = FakePreferences();
    final repository = SavedJobRepositoryImpl(preferences);
    await Future.wait([repository.save(first), repository.save(second)]);

    expect(await ids(repository), ['2', '1']);
    // Read again as after a new start of the app.
    expect(await ids(SavedJobRepositoryImpl(preferences)), ['2', '1']);
  });

  test('a removed job is gone', () async {
    final repository = SavedJobRepositoryImpl(FakePreferences());
    await repository.save(first);
    await repository.remove('1');

    expect(await repository.getSavedJobs(), isEmpty);
  });

  test('a damaged store is an answer for people, not a crash', () async {
    final preferences = FakePreferences()..values['saved_jobs'] = '{';

    await expectLater(
      SavedJobRepositoryImpl(preferences).getSavedJobs(),
      throwsA(isA<AppException>()),
    );
  });
}
