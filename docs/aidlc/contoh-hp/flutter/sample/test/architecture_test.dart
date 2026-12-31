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
