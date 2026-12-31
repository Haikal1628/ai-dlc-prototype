import 'package:bloc/bloc.dart';
import 'package:job_board/features/job_listings/presentation/cubit/job_listings_cubit.dart';

/// Breaks: of another feature only `domain/entities/` may be used.
class SavedCountCubit extends Cubit<int> {
  SavedCountCubit(this._jobs) : super(0);

  final JobListingsCubit _jobs;

  void count() => emit(_jobs.state.props.length);
}
