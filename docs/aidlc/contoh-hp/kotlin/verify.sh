#!/usr/bin/env bash
# Proves the Kotlin layout for real. NOTHING OF THIS HAS BEEN RUN YET: it downloads, and the owner has to say yes to that first.
# It is also the handover: whoever does it reads this top part, then runs `bash verify.sh` in Git Bash, in the folder of this file.
#
# What has to be there already (looked up on the laptop on 31 Dec 2026, all present):
#   Java 17, and the Android SDK in %LOCALAPPDATA%\Android\Sdk with platforms/android-37.0, build-tools/36.0.0 and accepted licences.
#   No emulator and no phone is used.
#
# What to install by hand, once: Gradle 9.7.0 (about 143 MB).
#   https://services.gradle.org/distributions/gradle-9.7.0-bin.zip
#   SHA-256 84fbba45c7f4c64abc77460e1c00f541e9f960e3c7ed2538f1ede19eacd873ae
#   PowerShell: (Get-FileHash gradle-9.7.0-bin.zip -Algorithm SHA256).Hash
#   Unpack it, for example to C:\Gradle, and put C:\Gradle\gradle-9.7.0\bin in the PATH of your account.
#
# What the first run downloads by itself, into %USERPROFILE%\.gradle: ABOUT 1 TO 1.5 GB, an estimate.
#   Measured (size of each file as the servers give it, 31 Dec 2026): Android 15 for the tests 197 MB, Robolectric's native parts 157 MB,
#   KSP 77 MB, the Kotlin compiler 56 MB, lint's compiler 50 MB, intellij-core 32 MB, the Kotlin plugin 29 MB, the Android builder 17 MB,
#   the largest Compose and lint files 20 MB, aapt2 2 MB: about 640 MB. The rest is several hundred small files that were not measured.
#   From: https://dl.google.com/dl/android/maven2 , https://repo1.maven.org/maven2 and https://plugins.gradle.org/m2
#   Keep 5 GB free on the disk (a guess, with the unpacked copies Gradle makes).
#
# Memory: Gradle may take 1.5 GB and the tests another 1.5 GB. Close Android Studio, browsers and Docker first.
# After the last command Gradle ends by itself within two minutes.
set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd)
work="$here/verify-work"
export ANDROID_HOME="${ANDROID_HOME:-$(cygpath -m "$LOCALAPPDATA" 2>/dev/null)/Android/Sdk}"
failed=0
ok()  { echo "OK      $1"; }
bad() { echo "FAILED  $1"; failed=1; }
g()   { (cd "$work" && gradle --console=plain -Dorg.gradle.daemon.idletimeout=120000 "$@"); }

echo "== 1. What is on this computer"
command -v gradle >/dev/null || { echo "Gradle is not there: see the top of this file."; exit 1; }
[ -d "$ANDROID_HOME/platforms/android-37.0" ] || { echo "No platform android-37.0 in $ANDROID_HOME"; exit 1; }
gradle --version | grep -E "^Gradle|JVM"
gradle --version | grep -q "^Gradle 9.7.0" && ok "Gradle 9.7.0" || bad "another Gradle than 9.7.0"

echo "== 2. A copy, so that the sample stays as it is"
[ -e "$work" ] && { echo "$work is left from an earlier run: delete it first."; exit 1; }
cp -r "$here/sample" "$work"

echo "== 3. Format"
# The sample was formatted by hand. A failure here is about spaces and line breaks: look at the difference, then take it over into the sample.
if g spotlessCheck; then ok "spotlessCheck"; else
  bad "spotlessCheck: the differences follow"
  g spotlessApply && diff -r "$here/sample/app/src" "$work/app/src"
fi

echo "== 4. Tests, Android's own check, and the app"
g testDebugUnitTest && ok "testDebugUnitTest" || bad "testDebugUnitTest: see $work/app/build/reports/tests/testDebugUnitTest/index.html"
g lintDebug && ok "lintDebug" || bad "lintDebug: see $work/app/build/reports/lint-results-debug.html"
g assembleDebug && ok "assembleDebug" || bad "assembleDebug"

echo "== 5. What has to be there now"
results="$work/app/build/test-results/testDebugUnitTest"
for c in com.example.pocket.ArchitectureTest acceptance.Run7AcceptTest com.example.pocket.feature.notes.presentation.NotesScreenTest; do
  f="$results/TEST-$c.xml"
  if [ -f "$f" ] && grep -q 'failures="0" errors="0"' "$f"; then ok "$c"; else bad "$c: no green $f"; fi
done
for p in notes-light notes-dark quote-dark quote-failed-light; do
  [ -s "$work/app/build/outputs/roborazzi/$p.png" ] && ok "picture $p.png (look at it)" || bad "no picture $p.png"
done
[ -s "$work/app/build/outputs/apk/debug/app-debug.apk" ] && ok "app-debug.apk" || bad "no apk"

echo "== 6. Every file that breaks a rule has to be refused"
for f in "$here"/broken/*.kt; do
  name=$(basename "$f" .kt)
  to="$work/app/src/main/java/$(sed -n 's/^package //p' "$f" | tr -d '\r' | tr . /)"
  mkdir -p "$to" && cp "$f" "$to/"
  g testDebugUnitTest --tests '*ArchitectureTest' > "$work/$name.log" 2>&1 && bad "$name was let through"
  # The build must have come as far as the test: a file that does not compile proves nothing.
  if grep -q "$name.kt" "$results/TEST-com.example.pocket.ArchitectureTest.xml" 2>/dev/null; then ok "$name is refused"
  else bad "$name: the test did not name it, see $work/$name.log"; fi
  rm "$to/$name.kt"
done

echo "== 7. Without the network, nothing may be fetched"
g --offline testDebugUnitTest --rerun && ok "tests run offline" || bad "tests need the network"
[ -d "$HOME/.m2/repository/org/robolectric" ] && bad "Robolectric fetched its own Android into ~/.m2" || ok "Robolectric fetched nothing by itself"
echo "Downloaded in all: $(du -sh "${GRADLE_USER_HOME:-$HOME/.gradle}" | cut -f1)"

echo
[ $failed = 0 ] && echo "Everything held." || echo "Something failed, see above."
echo "By hand: open $work in Android Studio once, and look at the pictures in light and dark."
echo "If Hilt says it cannot read the metadata of Kotlin 2.4: add ksp(\"org.jetbrains.kotlin:kotlin-metadata-jvm:2.4.21\") to dependencies."
exit $failed
