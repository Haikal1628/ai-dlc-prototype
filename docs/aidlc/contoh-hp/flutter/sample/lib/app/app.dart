import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:job_board/app/router.dart';
import 'package:job_board/core/theme/app_theme.dart';
import 'package:job_board/features/job_listings/domain/repositories/job_repository.dart';
import 'package:job_board/features/saved_jobs/domain/repositories/saved_job_repository.dart';
import 'package:material_ui/material_ui.dart';

class App extends StatefulWidget {
  const App({required this.jobs, required this.savedJobs, super.key});

  final JobRepository jobs;
  final SavedJobRepository savedJobs;

  @override
  State<App> createState() => _AppState();
}

class _AppState extends State<App> {
  // Made once: a router made again in build() forgets where the person was.
  final _router = createRouter();

  @override
  void dispose() {
    _router.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MultiRepositoryProvider(
      providers: [
        RepositoryProvider<JobRepository>.value(value: widget.jobs),
        RepositoryProvider<SavedJobRepository>.value(value: widget.savedJobs),
      ],
      child: MaterialApp.router(
        title: 'Job board',
        debugShowCheckedModeBanner: false,
        theme: AppTheme.light,
        darkTheme: AppTheme.dark,
        routerConfig: _router,
      ),
    );
  }
}
