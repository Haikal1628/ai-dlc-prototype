import 'package:job_board/features/saved_jobs/domain/entities/saved_job.dart';
import 'package:material_ui/material_ui.dart';

class SavedJobTile extends StatelessWidget {
  const SavedJobTile({required this.job, required this.onRemove, super.key});

  final SavedJob job;
  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: ListTile(
        title: Text(job.title),
        subtitle: Text(job.company),
        trailing: IconButton(
          onPressed: onRemove,
          tooltip: 'Remove ${job.title}',
          icon: const Icon(Icons.delete_outline),
        ),
      ),
    );
  }
}
