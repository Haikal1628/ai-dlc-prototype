import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:job_board/core/error/app_exception.dart';
import 'package:job_board/core/theme/app_spacing.dart';
import 'package:job_board/core/widgets/message_view.dart';
import 'package:job_board/features/job_listings/domain/entities/job.dart';
import 'package:job_board/features/job_listings/presentation/cubit/job_listings_cubit.dart';
import 'package:job_board/features/job_listings/presentation/cubit/job_listings_state.dart';
import 'package:job_board/features/job_listings/presentation/widgets/job_card.dart';
import 'package:job_board/features/job_listings/presentation/widgets/job_filter_bar.dart';
import 'package:material_ui/material_ui.dart';

class JobListingsPage extends StatelessWidget {
  const JobListingsPage({required this.onSave, super.key});

  final Future<void> Function(Job job) onSave;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Jobs')),
      body: BlocBuilder<JobListingsCubit, JobListingsState>(
        builder: (context, state) => switch (state) {
          JobListingsLoading() => const Center(
            child: CircularProgressIndicator(semanticsLabel: 'Loading'),
          ),
          JobListingsFailed(:final message) => MessageView(
            text: message,
            onRetry: context.read<JobListingsCubit>().load,
          ),
          final JobListingsLoaded loaded => _content(context, loaded),
        },
      ),
    );
  }

  Widget _content(BuildContext context, JobListingsLoaded state) {
    final cubit = context.read<JobListingsCubit>();
    return Column(
      children: [
        JobFilterBar(
          remoteOnly: state.remoteOnly,
          onText: cubit.search,
          onRemoteOnly: cubit.showRemoteOnly,
        ),
        Expanded(
          child: state.jobs.isEmpty
              ? const MessageView(text: 'No job matches this search.')
              : ListView.separated(
                  padding: const EdgeInsets.all(AppSpacing.md),
                  itemCount: state.jobs.length,
                  separatorBuilder: (context, index) =>
                      const SizedBox(height: AppSpacing.sm),
                  itemBuilder: (context, index) => JobCard(
                    job: state.jobs[index],
                    onSave: () => _save(context, state.jobs[index]),
                  ),
                ),
        ),
      ],
    );
  }

  Future<void> _save(BuildContext context, Job job) async {
    final messenger = ScaffoldMessenger.of(context);
    var text = '${job.title} is saved.';
    try {
      await onSave(job);
    } on AppException catch (e) {
      text = e.message;
    }
    messenger.showSnackBar(SnackBar(content: Text(text)));
  }
}
