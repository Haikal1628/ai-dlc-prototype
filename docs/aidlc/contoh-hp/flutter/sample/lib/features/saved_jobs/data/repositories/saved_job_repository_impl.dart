import 'dart:convert';

import 'package:job_board/core/error/app_exception.dart';
import 'package:job_board/features/saved_jobs/data/models/saved_job_model.dart';
import 'package:job_board/features/saved_jobs/domain/entities/saved_job.dart';
import 'package:job_board/features/saved_jobs/domain/repositories/saved_job_repository.dart';
import 'package:shared_preferences/shared_preferences.dart';

class SavedJobRepositoryImpl implements SavedJobRepository {
  SavedJobRepositoryImpl(this._preferences);

  static const _key = 'saved_jobs';

  final SharedPreferencesAsync _preferences;

  /// Changes wait for each other: two quick taps would otherwise both start
  /// from the same list, and one of the two jobs would be lost.
  Future<void> _last = Future.value();

  @override
  Future<List<SavedJob>> getSavedJobs() async {
    try {
      final text = await _preferences.getString(_key);
      if (text == null) return const [];
      return switch (jsonDecode(text)) {
        final List<Object?> items => items.map(SavedJobModel.fromJson).toList(),
        _ => throw const FormatException('This is not a list.'),
      };
    } on Object {
      throw const AppException('The saved jobs cannot be read.');
    }
  }

  @override
  Future<void> save(SavedJob job) =>
      _change((jobs) => [job, ...jobs.where((other) => other.id != job.id)]);

  @override
  Future<void> remove(String id) =>
      _change((jobs) => jobs.where((job) => job.id != id));

  Future<void> _change(
    Iterable<SavedJob> Function(List<SavedJob> jobs) change,
  ) {
    final done = _last.then((_) async {
      final jobs = change(await getSavedJobs());
      final json = jobs.map(SavedJobModel.toJson).toList();
      try {
        await _preferences.setString(_key, jsonEncode(json));
      } on Object {
        throw const AppException('The phone could not keep this change.');
      }
    });
    _last = done.then((_) {}, onError: (Object _) {});
    return done;
  }
}
