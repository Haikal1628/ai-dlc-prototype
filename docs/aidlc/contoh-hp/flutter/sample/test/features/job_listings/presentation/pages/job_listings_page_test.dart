import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:job_board/features/job_listings/domain/entities/job.dart';
import 'package:job_board/features/job_listings/presentation/cubit/job_listings_cubit.dart';
import 'package:job_board/features/job_listings/presentation/pages/job_listings_page.dart';
import 'package:material_ui/material_ui.dart';

import '../../../../fakes/fake_job_repository.dart';

void main() {
  final repository = FakeJobRepository();

  Future<void> open(
    WidgetTester tester, {
    Future<void> Function(Job job)? onSave,
  }) async {
    await tester.pumpWidget(
      MaterialApp(
        home: BlocProvider(
          create: (context) => JobListingsCubit(repository)..load(),
          child: JobListingsPage(onSave: onSave ?? (job) async {}),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  setUp(() => repository.failure = null);

  testWidgets('a search without a match says so', (tester) async {
    await open(tester);
    expect(find.text('Warehouse planner'), findsOneWidget);

    await tester.enterText(find.byType(TextField), 'pilot');
    await tester.pump();

    expect(find.text('Warehouse planner'), findsNothing);
    expect(find.text('No job matches this search.'), findsOneWidget);
  });

  testWidgets('a failure can be tried again', (tester) async {
    repository.failure = 'No connection.';
    await open(tester);
    expect(find.text('No connection.'), findsOneWidget);

    repository.failure = null;
    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();
    expect(find.text('Support engineer'), findsOneWidget);
  });

  testWidgets('saving hands over the job that was tapped', (tester) async {
    final saved = <Job>[];
    await open(tester, onSave: (job) async => saved.add(job));

    await tester.tap(find.byTooltip('Save Support engineer'));
    await tester.pumpAndSettle();
    expect(saved, [support]);
  });
}
