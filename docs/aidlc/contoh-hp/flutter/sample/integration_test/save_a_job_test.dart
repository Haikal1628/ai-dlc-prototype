import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:job_board/main.dart' as app;

/// Needs a phone or an emulator, and an app built with EXAMPLE_DATA=true.
void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('a job can be saved and found again', (tester) async {
    app.main();
    await tester.pumpAndSettle();

    await tester.tap(find.byTooltip('Save Junior bookkeeper'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Saved'));
    await tester.pumpAndSettle();

    expect(find.text('Junior bookkeeper'), findsOneWidget);
  });
}
