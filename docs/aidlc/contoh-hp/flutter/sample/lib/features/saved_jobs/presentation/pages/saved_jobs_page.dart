import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:job_board/core/theme/app_spacing.dart';
import 'package:job_board/core/widgets/message_view.dart';
import 'package:job_board/features/saved_jobs/presentation/cubit/saved_jobs_cubit.dart';
import 'package:job_board/features/saved_jobs/presentation/cubit/saved_jobs_state.dart';
import 'package:job_board/features/saved_jobs/presentation/widgets/saved_job_tile.dart';
import 'package:material_ui/material_ui.dart';

class SavedJobsPage extends StatelessWidget {
  const SavedJobsPage({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Saved jobs')),
      body: BlocBuilder<SavedJobsCubit, SavedJobsState>(
        builder: (context, state) => switch (state) {
          SavedJobsLoading() => const Center(
            child: CircularProgressIndicator(semanticsLabel: 'Loading'),
          ),
          SavedJobsFailed(:final message) => MessageView(
            text: message,
            onRetry: context.read<SavedJobsCubit>().load,
          ),
          SavedJobsLoaded(jobs: []) => const MessageView(
            text: 'Nothing saved yet. Save a job and it stays here.',
          ),
          SavedJobsLoaded(:final jobs) => ListView.separated(
            padding: const EdgeInsets.all(AppSpacing.md),
            itemCount: jobs.length,
            separatorBuilder: (context, index) =>
                const SizedBox(height: AppSpacing.sm),
            itemBuilder: (context, index) => SavedJobTile(
              job: jobs[index],
              onRemove: () =>
                  context.read<SavedJobsCubit>().remove(jobs[index].id),
            ),
          ),
        },
      ),
    );
  }
}
