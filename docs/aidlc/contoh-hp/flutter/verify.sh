#!/usr/bin/env bash
# Proves the Flutter kind: run it once Flutter is installed. Until then nothing in this folder has been run by Dart.
#
# For whoever sets this up. Needed on the PATH, in this order:
#   1. Flutter 3.50.4, stable (brings Dart 3.14.4): https://docs.flutter.dev/install   -> `flutter --version`
#   2. for the APK only: JDK 17 and the Android SDK, licences accepted                 -> `flutter doctor -v`
#   3. for the preview only: Bun (this laptop has it)                                  -> `bun --version`
# The first run downloads: `flutter` its own engine files, `pub get` the packages, the APK build Gradle and its parts.
#
# Run in Git Bash:   bash verify.sh            everything
#                    bash verify.sh no-apk     without the Android build
# It works in a copy, <this folder>/work, and leaves the sample as it is. Every step goes on when one fails; the end says which did.
set -u
here="$(cd "$(dirname "$0")" && pwd)"
work="$here/work"
failed=()
step() { local name="$1"; shift; printf '\n=== %s\n' "$name"; if "$@"; then echo "OK      $name"; else echo "FAILED  $name"; failed+=("$name"); fi; }

command -v flutter >/dev/null || { echo "flutter is not on the PATH"; exit 1; }
flutter --version
flutter --version | grep -q 'Flutter 3\.50\.' || echo "NOTE: the text was written for Flutter 3.50.4"

[ -e "$work" ] && { echo "$work is still there from the last run: remove it first"; exit 1; }
cp -R "$here/sample" "$work" && cd "$work" || exit 1

step "flutter create adds android/ and web/" flutter create --empty --platforms=android,web --org com.example --project-name job_board .
kept() { for f in pubspec.yaml analysis_options.yaml .gitignore lib/main.dart; do cmp "$here/sample/$f" "$f" || return 1; done; }
step "and changed no file of the sample" kept
echo "Made by flutter create:"; ls -A . android web
manifest=android/app/src/main/AndroidManifest.xml
sed -i '0,/<application/s//<uses-permission android:name="android.permission.INTERNET"\/>\n    <application/' "$manifest"
step "the app may use the internet" grep -q 'android.permission.INTERNET' "$manifest"

step "packages fit together" flutter pub get
flutter pub outdated || true
grep -E -A6 '^  (bloc|equatable|flutter_bloc|go_router|http|material_ui|shared_preferences|flutter_lints):' pubspec.lock | grep -E '^  \w|version'

# The sample was formatted by hand: a file listed here differs from what `dart format` writes. Take over its version.
step "the sample is formatted" dart format --output=none --set-exit-if-changed lib test integration_test breaks_rules
dart format lib test integration_test breaks_rules
step "analyze finds nothing" flutter analyze
step "all tests, the five broken rules among them" flutter test
flutter test --machine > "$here/flutter-test-machine.jsonl"; echo "A real output of --machine is in $here/flutter-test-machine.jsonl"

step "web build with its own renderer and font" flutter build web --release --no-web-resources-cdn --dart-define=EXAMPLE_DATA=true
own() {
  ls build/web/canvaskit/canvaskit.wasm build/web/assets/fonts/fallback/Roboto-Regular.ttf && grep -q Roboto build/web/assets/FontManifest.json &&
    grep -q '"useLocalCanvasKit":true' build/web/flutter_bootstrap.js; }
step "renderer and font lie in the build" own

if command -v bun >/dev/null; then
  PORT=39471 HOST=127.0.0.1 AIDLC_RUN_ID=verify bun tool/preview.ts & preview=$!
  up() { for _ in $(seq 1 300); do curl -fs http://127.0.0.1:39471/health >/dev/null && return 0; kill -0 "$preview" 2>/dev/null || return 1; sleep 2; done; return 1; }
  step "the preview starts" up
  step "and answers an address of the app" curl -fs -o /dev/null http://127.0.0.1:39471/saved
  cat <<'T'
LOOK YOURSELF now, internet off: open http://127.0.0.1:39471/ in Chrome.
  - the three example jobs can be read, in a frame as large as a phone; light and dark both work
  - in the console:  document.querySelector("iframe").contentDocument.body.innerText   shows the same texts
  - the network tab asks for nothing but 127.0.0.1
T
  if [ -t 0 ]; then read -r -p "Enter when you have looked. " _; fi
  kill "$preview" 2>/dev/null
fi

if [ "${1:-}" != "no-apk" ]; then
  step "APK" flutter build apk --release --dart-define=EXAMPLE_DATA=true
  ls -l build/app/outputs/flutter-apk/ 2>/dev/null
  echo "With a phone or an emulator: flutter test integration_test --dart-define=EXAMPLE_DATA=true"
fi

printf '\n'
if [ ${#failed[@]} -eq 0 ]; then echo "Everything passed."; else printf 'FAILED: %s\n' "${failed[@]}"; exit 1; fi
