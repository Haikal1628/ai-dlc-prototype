import 'package:material_ui/material_ui.dart';

/// Breaks: every colour and type size lies in `lib/core/theme/`.
class NewLabel extends StatelessWidget {
  const NewLabel({super.key});

  @override
  Widget build(BuildContext context) =>
      const Text('New', style: TextStyle(color: Color(0xFFE11D48)));
}
