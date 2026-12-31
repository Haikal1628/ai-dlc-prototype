import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

import 'architecture_test.dart' show brokenRules;

/// Only in this sample: shows that the check does find what it looks for.
/// Each folder of breaks_rules/ is named by the rule that its file breaks.
void main() {
  const listings = 'lib/features/job_listings';
  const expected = {
    'core_knows_a_feature':
        'lib/core/widgets/job_badge.dart may not use '
        'package:job_board/features/job_listings/domain/entities/job.dart',
    'domain_uses_flutter':
        '$listings/domain/usecases/sort_jobs.dart may not use '
        'package:flutter/foundation.dart',
    'feature_reaches_into_feature':
        'lib/features/saved_jobs/presentation/cubit/saved_count_cubit.dart '
        'may not use package:job_board/features/job_listings/presentation/'
        'cubit/job_listings_cubit.dart',
    'page_reads_data_itself':
        '$listings/presentation/pages/raw_jobs_page.dart '
        'may not use package:job_board/features/job_listings/data/'
        'repositories/job_repository_impl.dart',
    'widget_has_its_own_colour':
        '$listings/presentation/widgets/new_label.dart '
        'has a colour or a type size of its own',
  };
  final structure = File('docs/structure.md').readAsStringSync();

  for (final MapEntry(key: rule, value: line) in expected.entries) {
    test('finds: $rule', () {
      final broken = brokenRules(
        Directory('breaks_rules/$rule'),
        package: 'job_board',
        structure: structure,
      );
      expect(broken, [line]);
    });
  }
}
