import 'package:flutter_test/flutter_test.dart';
import 'package:job_board/app/app.dart';

import '../fakes/fake_job_repository.dart';
import '../fakes/fake_saved_job_repository.dart';

void main() {
  testWidgets('a saved job is on the page of saved jobs', (tester) async {
    await tester.pumpWidget(
      App(jobs: FakeJobRepository(), savedJobs: FakeSavedJobRepository()),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.byTooltip('Save Support engineer'));
    await tester.pumpAndSettle();
    expect(find.text('Support engineer is saved.'), findsOneWidget);

    await tester.tap(find.text('Saved'));
    await tester.pumpAndSettle();
    expect(find.text('Saved jobs'), findsOneWidget);
    expect(find.text('Support engineer'), findsOneWidget);
    expect(find.text('Warehouse planner'), findsNothing);
  });
}
