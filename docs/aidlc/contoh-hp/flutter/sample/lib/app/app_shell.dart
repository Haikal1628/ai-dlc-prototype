import 'package:go_router/go_router.dart';
import 'package:job_board/app/routes.dart';
import 'package:material_ui/material_ui.dart';

/// The frame around every page: the navigation at the bottom.
class AppShell extends StatelessWidget {
  const AppShell({required this.location, required this.child, super.key});

  final String location;
  final Widget child;

  static const _places = [Routes.jobs, Routes.saved];

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: child,
      bottomNavigationBar: NavigationBar(
        selectedIndex: location == Routes.saved ? 1 : 0,
        onDestinationSelected: (index) => context.go(_places[index]),
        destinations: const [
          NavigationDestination(icon: Icon(Icons.work_outline), label: 'Jobs'),
          NavigationDestination(
            icon: Icon(Icons.bookmark_outline),
            label: 'Saved',
          ),
        ],
      ),
    );
  }
}
