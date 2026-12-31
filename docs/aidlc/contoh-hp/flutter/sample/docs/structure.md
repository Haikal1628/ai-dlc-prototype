# Code structure

Where everything of this project lies. A new file follows it; a change of it is asked for and approved like any other change.

An app for phones with Flutter and Dart, laid out as most Flutter apps with a clean architecture are: a folder for each feature, and in it
`data`, `domain` and `presentation`. Settings of the tools lie at the root.

| Where | What belongs there |
| --- | --- |
| `lib/main.dart` | Makes the repositories, gives them to the app and starts it. Nothing else |
| `lib/app/` | `app.dart` (theme and router), `routes.dart` (the addresses), `router.dart` (which page stands at which address, and which cubit it gets), `app_shell.dart` (the navigation around the pages), `example_data.dart` |
| `lib/features/<name>/domain/` | What the feature is about, without a screen, a phone or an API: `entities/` (`job.dart`), `repositories/` (`job_repository.dart`: what can be read and saved, as an `abstract interface class`), `usecases/` (`filter_jobs.dart`: one decision each) |
| `lib/features/<name>/data/` | `repositories/` (`job_repository_impl.dart`: reads and saves), `models/` (`job_model.dart`: an entity as the API or the phone writes it), `datasources/` only when one repository reads from two places |
| `lib/features/<name>/presentation/cubit/` | `job_listings_cubit.dart` and `job_listings_state.dart`: what the page shows now, and what a person can do |
| `lib/features/<name>/presentation/pages/` | `job_listings_page.dart`: one whole screen each. It shows the state of its cubit |
| `lib/features/<name>/presentation/widgets/` | The parts of those pages. They get values and functions, never a cubit |
| `lib/core/theme/` | `app_colors.dart`, `app_spacing.dart`, `app_theme.dart`: the one place for colours, type and spacing, light and dark |
| `lib/core/widgets/` | Small parts with no knowledge of the business: a button, a field, a message |
| `lib/core/network/`, `lib/core/error/`, `lib/core/utils/` | The one client of the API; the failure people can read; helpers two or more features use. Never a rule of one feature |
| `lib/l10n/` | The texts, only when the app speaks more than one language |
| `test/` | Tests, in the same folders as what they test below `lib/`, each named `<file>_test.dart`; `fakes/` holds the stand-ins for repositories |
| `integration_test/` | Tests that use the app on a phone or an emulator. Only when there is one |
| `assets/` | Pictures, fonts and icons |
| `tool/` | Programs a person or CI starts by hand, `preview.ts` among them |
| `android/`, `web/` | Made by `flutter create` |

- File and folder names: `snake_case`

Who may use whom goes one way: a page uses its cubit, the cubit uses the domain, the data does what the domain asks for. This table says it
exactly; `<name>` is the feature a file itself lies in, `<other>` any other one. `test/architecture_test.dart` reads it and refuses the rest.

| File in | May import | Never imports |
| --- | --- | --- |
| every file | `package:collection/`, `package:equatable/`, `package:intl/`, `package:meta/`, `dart:async`, `dart:collection`, `dart:convert`, `dart:core`, `dart:math`, `dart:typed_data` | `package:flutter/material.dart`, `package:flutter/cupertino.dart` |
| `lib/features/<name>/domain/` | `lib/features/<name>/domain/`, `lib/features/<other>/domain/entities/`, `lib/core/error/`, `lib/core/utils/` | `package:`, `dart:` |
| `lib/features/<name>/data/` | `lib/features/<name>/data/`, `lib/features/<name>/domain/`, `lib/features/<other>/domain/entities/`, `lib/core/network/`, `lib/core/error/`, `lib/core/utils/` | `package:flutter/widgets.dart`, `package:material_ui/`, `package:cupertino_ui/`, `dart:ui`, `package:bloc/`, `package:flutter_bloc/`, `package:go_router/`, `package:http/`, `package:dio/` |
| `lib/features/<name>/presentation/cubit/` | `lib/features/<name>/presentation/cubit/`, `lib/features/<name>/domain/`, `lib/features/<other>/domain/entities/`, `lib/core/error/`, `lib/core/utils/`, `package:bloc/`, `package:bloc_concurrency/`, `package:rxdart/` | `package:`, `dart:` |
| `lib/features/<name>/presentation/pages/` | `lib/features/<name>/presentation/`, `lib/features/<name>/domain/entities/`, `lib/features/<other>/domain/entities/`, `lib/core/error/`, `lib/core/theme/`, `lib/core/utils/`, `lib/core/widgets/`, `lib/l10n/` | `package:go_router/`, `dart:io`, `dart:html`, `dart:js_interop`, `package:web/`, `package:web_socket_channel/`, `package:http/`, `package:dio/`, `package:shared_preferences/`, `package:flutter_secure_storage/`, `package:path_provider/`, `package:sqflite`, `package:drift`, `package:hive`, `package:isar`, `package:firebase_`, `package:cloud_firestore/`, `package:supabase` |
| `lib/features/<name>/presentation/widgets/` | `lib/features/<name>/presentation/widgets/`, `lib/features/<name>/domain/entities/`, `lib/features/<other>/domain/entities/`, `lib/core/theme/`, `lib/core/utils/`, `lib/core/widgets/`, `lib/l10n/` | `package:bloc/`, `package:flutter_bloc/`, `package:go_router/`, `dart:io`, `dart:html`, `dart:js_interop`, `package:web/`, `package:web_socket_channel/`, `package:http/`, `package:dio/`, `package:shared_preferences/`, `package:flutter_secure_storage/`, `package:path_provider/`, `package:sqflite`, `package:drift`, `package:hive`, `package:isar`, `package:firebase_`, `package:cloud_firestore/`, `package:supabase` |
| `lib/core/theme/`, `lib/core/widgets/` | `lib/core/theme/`, `lib/core/widgets/`, `lib/core/utils/`, `lib/l10n/` | `package:bloc/`, `package:flutter_bloc/`, `package:go_router/`, `dart:io`, `dart:html`, `dart:js_interop`, `package:web/`, `package:web_socket_channel/`, `package:http/`, `package:dio/`, `package:shared_preferences/`, `package:flutter_secure_storage/`, `package:path_provider/`, `package:sqflite`, `package:drift`, `package:hive`, `package:isar`, `package:firebase_`, `package:cloud_firestore/`, `package:supabase` |
| `lib/core/network/` | `lib/core/network/`, `lib/core/error/`, `lib/core/utils/` | `package:flutter/widgets.dart`, `package:material_ui/`, `package:cupertino_ui/`, `dart:ui`, `package:bloc/`, `package:flutter_bloc/`, `package:go_router/`, `package:shared_preferences/`, `package:flutter_secure_storage/`, `package:sqflite`, `package:drift`, `package:hive`, `package:isar` |
| `lib/core/error/`, `lib/core/utils/` | `lib/core/error/`, `lib/core/utils/` | `package:flutter/`, `package:material_ui/`, `package:cupertino_ui/`, `dart:ui`, `dart:io`, `package:bloc/`, `package:flutter_bloc/`, `package:go_router/`, `dart:html`, `dart:js_interop`, `package:web/`, `package:web_socket_channel/`, `package:http/`, `package:dio/`, `package:shared_preferences/`, `package:flutter_secure_storage/`, `package:path_provider/`, `package:sqflite`, `package:drift`, `package:hive`, `package:isar`, `package:firebase_`, `package:cloud_firestore/`, `package:supabase` |
| `lib/l10n/` | `lib/l10n/` | |
| `lib/app/`, `lib/main.dart` | `lib/app/`, `lib/core/`, `lib/features/`, `lib/l10n/` | |

- A feature never reaches into another one but for its `domain/entities/`. Where two features meet, `router.dart` hands the page a function:
  `JobListingsPage(onSave: ...)`. So a page knows no address and no other feature. What both need moves to `lib/core/`.
- A use case is written when there is a decision to make. A cubit that only reads a list asks the repository; no class that only passes a call on.
- State is a `Cubit` of `flutter_bloc`, with one `sealed` state class: loading, failed, loaded. A page is one `switch` over it, so none can be
  forgotten. `BlocProvider` in `router.dart` makes the cubit and closes it; after an `await` a cubit asks `isClosed` before it emits.
- Whatever fails in `data/` leaves it as an `AppException` with a sentence for people: a call and a read or write of the store stand inside the
  `try`, and what no `on` names is caught too, or the page loads for ever. Only the API client uses `http`; only `data/` uses the phone's store. Small things are kept as JSON with `SharedPreferencesAsync`, never a password or a token. Many records that are searched need
  `sqflite`, which has no web version: the preview then gets another implementation of the repository, chosen in `main.dart`.
- Material comes from `package:material_ui/material_ui.dart`. `package:flutter/material.dart` is deprecated, and the parts of the two do not fit together.
- A widget reads colours and type from `Theme.of(context)` and distances from `AppSpacing`, never a value of its own. Pictures and fonts are files
  no agent can write: icons are `Icons`, the font is the phone's own, and a text holds no emoji (the preview would look for it on the internet).
- Before the first file the engine runs `flutter create --empty --platforms=android,web --org <org> --project-name <name> .`. From it come `android/`,
  `web/`, `.metadata`, `.gitignore`, `pubspec.yaml`, `analysis_options.yaml`, `lib/main.dart` and `README.md`. Of `android/` and `web/` only the app's name and what a
  request needs is changed; an app that uses an API needs `<uses-permission android:name="android.permission.INTERNET"/>` in
  `android/app/src/main/AndroidManifest.xml`. `pubspec.lock` is in git and is written by `flutter pub get`, never by hand.
- `pubspec.yaml` has `publish_to: none`, `sdk: ^3.14.0`, `flutter: ">=3.50.2"`, `uses-material-design: true` and `flutter_web_plugins` from the SDK.
  `analysis_options.yaml` includes `package:flutter_lints/flutter.yaml`, leaves out `android/**`, `build/**` and `web/**`, sets `strict-casts`,
  `strict-inference` and `strict-raw-types` to true under `analyzer: language:`, and adds the rules `always_use_package_imports` and
  `prefer_single_quotes`. `.gitignore` names `.dart_tool/`, `.flutter-plugins-dependencies`, `.idea/`, `*.iml`, `/build/`, `/coverage/`, `*.jks`,
  `*.keystore` and `/android/key.properties`.
- The commands are `dart format .`, `flutter analyze`, `flutter test`, `flutter build apk` and `flutter build web --no-web-resources-cdn`. Addresses and
  switches are given to a build with `--dart-define=API_URL=...` and read with `String.fromEnvironment`; the API client adds the `/` at the end
  of the address when it is missing, or `resolve` drops its last part. What is given that way can be read by anyone who
  has the app: never a secret.
- The preview is the web version, started by `tool/preview.ts`, and it comes with the first screen. The browser that checks it has no internet and sees only
  a canvas, so three things have to be there: `--no-web-resources-cdn` puts the renderer (CanvasKit) and the font Roboto into the build;
  `main.dart` calls `usePathUrlStrategy()` before `runApp`, so that `/saved` is an address; and right after `runApp` it says
  `if (kIsWeb) SemanticsBinding.instance.ensureSemantics();`, which writes the texts and buttons into the page.
  Every button without a text has a `tooltip`, and every field a `labelText`: that is how they are found. A part that only a phone has, such as the
  camera, gets a plain answer there instead of an error.
- The preview shows invented data. `tool/preview.ts` builds with `--dart-define=EXAMPLE_DATA=true`; `main.dart` reads that with
  `bool.fromEnvironment('EXAMPLE_DATA')` and then gives the API client the `MockClient` (`package:http/testing.dart`) that
  `lib/app/example_data.dart` makes. Without it the app uses the API, never invented data.
- A locked test lies in `test/acceptance/` and imports the app as `package:<name>/app/app.dart`; a new app gets its name from that import, so it is the same
  in every locked test. It starts the whole app, `await tester.pumpWidget(App(...))` and `pumpAndSettle()`, and gives `App` a stand-in for each
  repository, written in the test itself after the interface that spec.md names: no network and no store of a phone takes part. It finds
  things by the words a person reads.
- A use case, a repository and a cubit are tested with values and a fake, a page with `testWidgets`. No golden pictures: they are files no agent
  can write, and they differ from one computer to the next. What a page looks like is proven by the states of screens.json in the preview.
- `test/architecture_test.dart` is this file, word for word; a project may add to it, never take out:

```dart
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

final _span = RegExp('`([^`]+)`');
final _directive = RegExp(
  r'(?:^|;)\s*(?:import|export|part)\s[^;]*(?=;)',
  multiLine: true,
);
final _quoted = RegExp(r'''['"]([^'"]+)['"]''');
final _look = RegExp(r'\bColors\.|\bColor\(|\bColor\.from|\bfontSize:');

List<String> _spans(String cell) => [
  for (final match in _span.allMatches(cell)) match[1]!,
];

/// `<name>` is the feature the file itself lies in, `<other>` is any feature.
bool _under(String path, String place, {String feature = '[^/]+'}) {
  final pattern = place
      .replaceAll('<name>', feature)
      .replaceAll('<other>', '[^/]+');
  return RegExp('^$pattern').hasMatch(path);
}

/// Reads "Who may use whom" in docs/structure.md, the table with three columns,
/// and gives one line for each thing in the lib/ of [root] that breaks it.
List<String> brokenRules(
  Directory root, {
  required String package,
  required String structure,
}) {
  final rows = [
    for (final line in structure.split('\n'))
      if (line.split('|') case ['', final from, final uses, final never, _])
        (from: from.trim(), uses: _spans(uses), never: _spans(never)),
  ];
  final every = rows.where((row) => row.from == 'every file').single;
  final broken = <String>[];
  final files = Directory('${root.path}/lib').listSync(recursive: true);
  for (final file in files.whereType<File>()) {
    if (!file.path.endsWith('.dart')) continue;
    final path = file.path
        .substring(root.path.length + 1)
        .replaceAll(r'\', '/');
    final row = rows
        .where((row) => _spans(row.from).any((from) => _under(path, from)))
        .firstOrNull;
    if (row == null) {
      broken.add('$path lies in no folder of the table');
      continue;
    }
    final feature = RegExp('^lib/features/([^/]+)/').firstMatch(path)?[1] ?? '';
    final code = file
        .readAsLinesSync()
        .where((line) => !line.trimLeft().startsWith('//'))
        .join('\n');
    for (final directive in _directive.allMatches(code)) {
      for (final quoted in _quoted.allMatches(directive[0]!)) {
        final uri = quoted[1]!;
        final own = uri.startsWith('package:$package/')
            ? uri.replaceFirst('package:$package/', 'lib/')
            : uri.contains(':')
            ? null
            : Uri.parse(path).resolve(uri).path;
        final allowed = own != null
            ? row.uses.any((place) => _under(own, place, feature: feature))
            : !every.never.any(uri.startsWith) &&
                  (every.uses.any(uri.startsWith) ||
                      !row.never.any(uri.startsWith));
        if (!allowed) broken.add('$path may not use $uri');
      }
    }
    if (!path.startsWith('lib/core/theme/') && _look.hasMatch(code)) {
      broken.add('$path has a colour or a type size of its own');
    }
  }
  return broken;
}

void main() {
  test('every file of lib/ uses only what docs/structure.md allows', () {
    final pubspec = File('pubspec.yaml').readAsStringSync();
    final name = RegExp(r'^name:\s*(\w+)', multiLine: true).firstMatch(pubspec);
    final structure = File('docs/structure.md').readAsStringSync();
    expect(
      brokenRules(Directory('.'), package: name![1]!, structure: structure),
      isEmpty,
    );
  });
}
```

- These versions were the newest on 31 December 2026, and their own limits fit each other: Flutter 3.50.4 with Dart 3.14.4; bloc 9.2.3,
  equatable 3.0.0, flutter_bloc 9.1.4, go_router 18.2.1, http 1.7.0, material_ui 1.14.0, shared_preferences 2.5.6; for development
  flutter_lints 6.0.0. sqflite 2.4.8 only when needed. `android/` needs JDK 17 and Gradle 9.5.0, as `flutter create`
  writes it. The Android Gradle Plugin it writes is 9.3.1, whose lint stops on Java 17: `android/settings.gradle.kts` gets 9.3.3 instead.

## Names

- Names of files, folders and code are English, and short: `job_seekers`, not a piece of a sentence. What people read on a screen is in the
  project's language.
- A name says what is inside: `format_money.dart`, not `utils.dart`, `helpers2.dart` or `new_page.dart`.
- A widget is written `JobCard` in `job_card.dart`; a function starts with a verb.

## When a file is split

- Longest file: `400` lines
- One file has one concern. Split it when it holds two that change for different reasons, when a part of it is needed elsewhere, or when it
  nears the longest length. A file that is only long because it holds a list may stay whole below that length.
- Do not split ahead of need: no folder with a single re-export, no layer that only passes a call on.

## One place for colours and styles

- Every colour, type size, radius and shadow stands in the files of `lib/core/theme/`. A widget uses them, never a value of its own.
- The look of a part lies in that part, not in one file for the whole app.

## Before you add something

- Look for what is there first: a component, a helper, a token, a query. Use it, or widen it where both uses stay simple.
- The same rule is written once. Two places that must agree call the same function.
