import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:job_board/app/app_shell.dart';
import 'package:job_board/app/routes.dart';
import 'package:job_board/features/job_listings/domain/repositories/job_repository.dart';
import 'package:job_board/features/job_listings/presentation/cubit/job_listings_cubit.dart';
import 'package:job_board/features/job_listings/presentation/pages/job_listings_page.dart';
import 'package:job_board/features/saved_jobs/domain/entities/saved_job.dart';
import 'package:job_board/features/saved_jobs/domain/repositories/saved_job_repository.dart';
import 'package:job_board/features/saved_jobs/presentation/cubit/saved_jobs_cubit.dart';
import 'package:job_board/features/saved_jobs/presentation/pages/saved_jobs_page.dart';

/// Which page stands at which address. Here two features meet: neither knows
/// the other, so what a tap on "Save" does is handed to the page.
GoRouter createRouter() {
  return GoRouter(
    initialLocation: Routes.jobs,
    routes: [
      ShellRoute(
        builder: (context, state, child) =>
            AppShell(location: state.uri.path, child: child),
        routes: [
          GoRoute(
            path: Routes.jobs,
            builder: (context, state) => BlocProvider(
              create: (context) =>
                  JobListingsCubit(context.read<JobRepository>())..load(),
              child: JobListingsPage(
                onSave: (job) => context.read<SavedJobRepository>().save(
                  SavedJob.fromJob(job),
                ),
              ),
            ),
          ),
          GoRoute(
            path: Routes.saved,
            builder: (context, state) => BlocProvider(
              create: (context) =>
                  SavedJobsCubit(context.read<SavedJobRepository>())..load(),
              child: const SavedJobsPage(),
            ),
          ),
        ],
      ),
    ],
  );
}
