import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/semantics.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_web_plugins/url_strategy.dart';
import 'package:http/http.dart' as http;
import 'package:job_board/app/app.dart';
import 'package:job_board/app/example_data.dart';
import 'package:job_board/core/network/api_client.dart';
import 'package:job_board/features/job_listings/data/repositories/job_repository_impl.dart';
import 'package:job_board/features/saved_jobs/data/repositories/saved_job_repository_impl.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Where the API lives, such as `https://api.example.com/`, and whether the
/// app shows invented jobs instead: both are given when the app is built.
const apiUrl = String.fromEnvironment('API_URL');
const showExampleData = bool.fromEnvironment('EXAMPLE_DATA');

void main() {
  usePathUrlStrategy();
  final client = showExampleData ? exampleClient() : http.Client();
  final base = Uri.parse(showExampleData ? exampleUrl : apiUrl);
  runApp(
    App(
      jobs: JobRepositoryImpl(ApiClient(client, base)),
      savedJobs: SavedJobRepositoryImpl(SharedPreferencesAsync()),
    ),
  );
  // The web version draws on a canvas. This writes its texts and buttons into
  // the page too, where a screen reader and a browser test find them.
  if (kIsWeb) SemanticsBinding.instance.ensureSemantics();
}
