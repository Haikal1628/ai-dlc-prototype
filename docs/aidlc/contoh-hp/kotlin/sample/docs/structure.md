# Code structure

Where everything of this project lies. A new file follows it; a change of it is asked for and approved like any other change.

An app for Android phones in Kotlin with Jetpack Compose: one Gradle module, features first, and in each feature the three layers most
Android apps have: `data`, `domain` and `presentation`. Settings of the tools lie at the root.

| Where | What belongs there |
| --- | --- |
| `app/src/main/java/<com>/<owner>/<app>/MainActivity.kt`, `app/src/main/java/<com>/<owner>/<app>/<App>Application.kt` | Where Android starts the app: the one activity shows the navigation in the theme, the application carries `@HiltAndroidApp`. Nothing else |
| `app/src/main/java/<com>/<owner>/<app>/navigation/` | `Routes.kt` (one `@Serializable` route for each screen) and `AppNavigation.kt` (which screen a route shows, and the bar with the tabs) |
| `app/src/main/java/<com>/<owner>/<app>/feature/<name>/domain/` | One thing people do or manage, such as `joblistings`, without a phone: `model/` (what it is, and decisions as plain functions), `repository/` (interfaces: what can be read and saved), `usecase/` (one task each, `AddNoteUseCase.kt`) |
| `app/src/main/java/<com>/<owner>/<app>/feature/<name>/data/` | Where it comes from: `repository/` (`NoteRepositoryImpl.kt`), `remote/` (the Retrofit interface and what the API sends, `QuoteApi.kt`, `QuoteDto.kt`), `mapper/` (from a row or an answer to a model) |
| `app/src/main/java/<com>/<owner>/<app>/feature/<name>/presentation/` | `NotesScreen.kt`, `NotesViewModel.kt`, `NotesUiState.kt`; parts of a screen in `components/` |
| `app/src/main/java/<com>/<owner>/<app>/core/domain/` | Models and interfaces two or more features need, with the same folders as a feature's `domain/` |
| `app/src/main/java/<com>/<owner>/<app>/core/data/` | What fulfils the interfaces of `core/domain/` |
| `app/src/main/java/<com>/<owner>/<app>/core/database/` | Room: `AppDatabase.kt`, and an entity and a DAO for each table |
| `app/src/main/java/<com>/<owner>/<app>/core/network/` | What every call to an API shares: errors, sign-in |
| `app/src/main/java/<com>/<owner>/<app>/di/` | Hilt modules: `DatabaseModule.kt`, `NetworkModule.kt`, `RepositoryModule.kt` |
| `app/src/main/java/<com>/<owner>/<app>/ui/theme/` | `Color.kt`, `Type.kt`, `Spacing.kt`, `Theme.kt`: the one place for colours, type and spacing, light and dark |
| `app/src/main/java/<com>/<owner>/<app>/ui/components/` | Small parts with no knowledge of the business: a button, a message, a dialog |
| `app/src/main/res/` | Texts (`values/strings.xml`), pictures and the icon, as XML. No layouts |
| `app/src/test/java/<com>/<owner>/<app>/` | Tests, in the same packages as what they test, and `ArchitectureTest.kt` |
| `app/src/test/resources/` | `robolectric.properties` |
| `app/build.gradle.kts` | How the app is built, and the packages it uses |
| `test/acceptance/` | Locked tests, run with the app's own unit tests |
| `gradle/` | `libs.versions.toml`, the one place for versions, and `wrapper/gradle-wrapper.properties` |
| `docs/` | `structure.md`, `product/` when the project has a product plan, and `decisions/`: a short file for a technical choice that is hard to undo. Only when there is one |

- File and folder names: `Kotlin`
- A file is named after the class or the screen in it (`NotesScreen.kt`), a package is one word in lower-case letters (`joblistings`).
  Only the folders a feature needs: one without an API has no `remote/`.
- The package of the code, and with it `namespace`, has three parts (`com.acme.jobs`). A name with more, such as `id.co.acme.jobs`, is only the
  `applicationId`: that is the one the phone and the store know.

Who may use whom goes one way: screen, ViewModel, use case, repository, database or API. This table says it exactly, and
`ArchitectureTest.kt` reads it and refuses the rest, whether a name is imported or written out in full.

| File in | May import | Never imports |
| --- | --- | --- |
| every file | `kotlin`, `kotlinx.coroutines`, `java.io.IOException`, `java.math`, `java.text`, `java.time`, `java.util`, `javax.inject` | |
| `feature.<name>.domain` | `feature.<name>.domain`, `core.domain` | `*` |
| `feature.<name>.data` | `feature.<name>.data`, `feature.<name>.domain`, `core`, `R` | `androidx.compose`, `androidx.activity`, `androidx.lifecycle`, `androidx.navigation3` |
| `feature.<name>.presentation.<other>ViewModel`, `feature.<name>.presentation.<other>.<other>ViewModel` | `feature.<name>.presentation`, `feature.<name>.domain`, `core.domain` | `androidx.compose`, `androidx.room`, `androidx.sqlite`, `androidx.datastore`, `android.database`, `android.content.SharedPreferences`, `retrofit2`, `okhttp3`, `io.ktor`, `com.google.firebase`, `java.io`, `java.net`, `java.nio`, `java.sql` |
| `feature.<name>.presentation` | `feature.<name>.presentation`, `feature.<name>.domain.model`, `core.domain.model`, `ui`, `R` | `androidx.room`, `androidx.sqlite`, `androidx.datastore`, `android.database`, `android.content.SharedPreferences`, `retrofit2`, `okhttp3`, `io.ktor`, `com.google.firebase`, `java.io`, `java.net`, `java.nio`, `java.sql` |
| `core.domain` | `core.domain` | `*` |
| `core.data` | `core`, `R` | `androidx.compose`, `androidx.activity`, `androidx.lifecycle`, `androidx.navigation3` |
| `core.database` | `core.database` | `androidx.compose`, `androidx.activity`, `androidx.lifecycle`, `androidx.navigation3`, `retrofit2`, `okhttp3` |
| `core.network` | `core.network`, `BuildConfig` | `androidx.compose`, `androidx.activity`, `androidx.lifecycle`, `androidx.navigation3`, `androidx.room`, `androidx.sqlite`, `android.database` |
| `ui` | `ui`, `R` | `androidx.lifecycle`, `androidx.room`, `androidx.sqlite`, `androidx.datastore`, `android.database`, `android.content.SharedPreferences`, `retrofit2`, `okhttp3`, `io.ktor`, `com.google.firebase`, `java.io`, `java.net`, `java.nio`, `java.sql` |
| `navigation` | `navigation`, `feature.<other>.presentation`, `ui`, `R` | `androidx.room`, `androidx.sqlite`, `androidx.datastore`, `android.database`, `android.content.SharedPreferences`, `retrofit2`, `okhttp3`, `io.ktor`, `com.google.firebase`, `java.io`, `java.net`, `java.nio`, `java.sql` |
| `di` | `di`, `feature.<other>.data`, `feature.<other>.domain`, `core`, `BuildConfig` | `androidx.compose`, `androidx.activity`, `androidx.lifecycle`, `androidx.navigation3` |
| `MainActivity` | `navigation`, `ui`, `R` | `androidx.room`, `androidx.sqlite`, `androidx.datastore`, `android.database`, `android.content.SharedPreferences`, `retrofit2`, `okhttp3`, `io.ktor`, `com.google.firebase`, `java.io`, `java.net`, `java.nio`, `java.sql` |
| `<other>Application` | `R`, `BuildConfig` | `androidx.compose`, `androidx.room`, `androidx.sqlite`, `androidx.datastore`, `android.database`, `retrofit2`, `okhttp3`, `io.ktor` |

A name stands for itself and all below it; this app's own packages are written without `com.example.app` in front. `<name>` is the feature the
file itself lies in, `<other>` any one name. The first row that fits the file's package and name holds, together with `every file`. A package of
this app that the row does not list is refused; a library only when the last column names it, where `*` is each one the two rows do not allow.

- A feature never reaches into another feature. What both need moves to `core/domain/`, `core/data/` or `ui/components/`.
- A use case is there when it decides something or joins two repositories. One that would only pass a call on is left out: the ViewModel
  calls the repository interface itself.
- A ViewModel has one `uiState: StateFlow` and functions the screen calls. `NotesScreen` takes it with `hiltViewModel()` and reads it with
  `collectAsStateWithLifecycle()`; `NotesContent` beside it takes only the state and functions, so a test and a preview can show it.
- What fails in `data/`, a call or a save, comes back as a result the ViewModel puts in the state, and the screen says it: nothing thrown there
  may close the app. What a person typed is cleared once it is saved, never before.
- A screen without a lazy list scrolls (`verticalScroll`), so nothing is out of reach on a small phone or with large type. A control says what it
  acts on ("Delete Milk", not "Delete"), and the title of a screen or a part is a heading (`semantics { heading() }`).
- The address of the API is a `buildConfigField` in `app/build.gradle.kts`, read as `BuildConfig.API_URL` in `di/` or `core/network/`. Whoever has the
  app can read it: never a secret, there or in the code.
- Hilt puts the parts together: `@Inject constructor` on a class, `@Binds` from an interface to its `Impl`, `@Provides` for Room and Retrofit.
- `@Database` has `exportSchema = false`. A table changes with a higher `version` and a migration, never with `fallbackToDestructiveMigration`. A text on a screen is in `strings.xml`.
- `ArchitectureTest.kt` is this file, word for word but for its first line, and reads the table from `docs/structure.md`; a project may add to
  it, never take out:

```kotlin
package com.example.pocket

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** Reads the table "File in, May import, Never imports" in docs/structure.md and refuses every source file that goes another way. */
class ArchitectureTest {
    private class Row(val from: List<String>, val uses: List<String>, val never: List<String>)

    private val app = ArchitectureTest::class.java.name.substringBeforeLast(".")
    private val rows = File("../docs/structure.md").readLines()
        .dropWhile { !it.startsWith("| File in |") }.drop(2).takeWhile { it.startsWith("|") }
        .map { line -> line.split("|").map { cell -> Regex("`([^`]+)`").findAll(cell).map { it.groupValues[1] }.toList() } }
        .map { Row(it[1], it[2], it[3]) }
    private val every = rows.single { it.from.isEmpty() }

    private val notCode = Regex(""""{3}[\s\S]*?"{3}|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])+'|/\*[\s\S]*?\*/|//[^\n]*""")
    private val packageLine = Regex("""^\s*package\s+([\w.]+).*""", RegexOption.MULTILINE)
    private val importLine = Regex("""(?:^|;)\s*import\s+(?:static\s+)?(\w+\.[\w.]*\w)""", RegexOption.MULTILINE)

    // A value may be called org or com (`org.name`), so behind those a class has to follow.
    private val fullName = Regex(
        """(?<![\w.])(?:(?:${Regex.escape(app)}|androidx?|dagger|kotlinx|okhttp3|retrofit2)\.[\w.]*\w|""" +
            """(?:com|dev|io|java|me|net|org)\.(?:[a-z]\w*\.)+[A-Z][\w.]*)""",
    )
    private val ownLook = Regex(
        """\bColor\(\s*(?:red\b|\d)|\d\.(?:sp|em)\b|""" +
            """\bColor\.(?:Black|DarkGray|Gray|LightGray|White|Red|Green|Blue|Yellow|Cyan|Magenta|hsl|hsv)\b""",
    )

    /** Whether a name is one of these or lies below it: `<name>` is the file's own feature, `<other>` any one name, `*` everything. */
    private fun List<String>.hold(name: String, feature: String = "[a-z0-9]+") = any {
        val place = it.replace(".", "\\.").replace("*", ".*").replace("<name>", feature).replace("<other>", "[A-Za-z0-9]+")
        Regex("$place(\\..*)?").matches(name)
    }

    private fun problems(path: String, text: String): List<String> {
        val code = text.replace(notCode, " ").replace("`", "")
        val place = packageLine.find(code)?.groupValues?.get(1).orEmpty()
        val name = path.substringAfterLast("/")
        val file = "$place.${name.substringBefore(".")}".removePrefix("$app.")
        val feature = Regex("""feature\.([a-z0-9]+)\..*""").matchEntire(file)?.groupValues?.get(1).orEmpty()
        val row = rows.firstOrNull { it.from.hold(file) } ?: return listOf("$path lies in no package of the table")
        val body = code.replace(packageLine, "")
        val used = importLine.findAll(body).map { it.groupValues[1] } + fullName.findAll(body).map { it.value }
        val wrong = used.distinct().filterNot {
            if (it.startsWith("$app.")) {
                row.uses.hold(it.removePrefix("$app."), feature)
            } else {
                !every.never.hold(it) && ((every.uses + row.uses).hold(it) || !row.never.hold(it))
            }
        }
        val problems = wrong.map { "$path may not use $it" }.toMutableList()
        if (!path.endsWith("/${place.replace(".", "/")}/$name")) problems += "$path is not in the folder of its package"
        if (!file.startsWith("ui.theme.") && ownLook.containsMatchIn(body)) problems += "$path has a colour or a text size of its own"
        return problems
    }

    @Test
    fun everyFileUsesOnlyWhatItMay() {
        val files = File("src").walk().filter { it.extension == "kt" || it.extension == "java" }
            .map { it.invariantSeparatorsPath to it.readText() }
            .filterNot { (path, _) -> path.startsWith("src/test") || path.startsWith("src/androidTest") }.toList()
        assertTrue("No source file below ${File("src").absolutePath}", files.isNotEmpty())
        assertEquals("", files.flatMap { (path, text) -> problems(path, text) }.joinToString("\n"))
    }
}
```

- `app/build.gradle.kts` has these parts beside its `plugins`, `spotless` and `dependencies`, with the project's own name for `com.example.pocket`:

```kotlin
android {
    namespace = "com.example.pocket"
    compileSdk = 37

    defaultConfig {
        applicationId = "com.example.pocket"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "1.0"
        buildConfigField("String", "API_URL", "\"https://api.example.com/\"")
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    testOptions.unitTests.isIncludeAndroidResources = true

    // The locked tests lie at the root of the project and run with the app's own unit tests.
    sourceSets.named("test") { kotlin.directories += "../test/acceptance" }
}

// The Android that the tests run on. Gradle fetches it like any library, so that Robolectric fetches nothing while the tests run.
val robolectricSdk = configurations.create("robolectricSdk") {
    isTransitive = false
    isCanBeConsumed = false
}

class RobolectricJar(@get:Classpath val jar: FileCollection) : CommandLineArgumentProvider {
    override fun asArguments() = listOf("-Drobolectric.dependency.dir=${jar.singleFile.parent}")
}

tasks.withType<Test>().configureEach {
    maxHeapSize = "1536m"
    jvmArgumentProviders += RobolectricJar(robolectricSdk)
    // ArchitectureTest reads these files as text, so a change of them has to run the tests again.
    inputs.files("../docs/structure.md", "src").withPathSensitivity(PathSensitivity.RELATIVE)
    // What Robolectric asks for on Java 17: https://robolectric.org/getting-started/
    jvmArgs(
        listOf("java.lang", "java.util", "java.io", "java.net", "java.security", "java.text", "jdk.internal.access")
            .map { "--add-opens=java.base/$it=ALL-UNNAMED" } +
            listOf(
                "--add-opens=java.desktop/java.awt.font=ALL-UNNAMED",
                "--add-opens=jdk.compiler/com.sun.tools.javac.api=ALL-UNNAMED",
            ),
    )
}
```

- `dependencies` names what the last line of this list names. Hilt's and Room's compiler go in `ksp(...)`, `ui-tooling` and `ui-test-manifest`
  in `debugImplementation(...)`, what tests use in `testImplementation(...)`, and the Android for the tests in
  `"robolectricSdk"(libs.robolectric.sdk35)`. The Compose BOM is a `platform(...)`, for the app and once more for the tests.
- `robolectric.properties` has `sdk=35` (the newest that runs on Java 17), `graphicsMode=NATIVE` and `qualifiers=w390dp-h844dp-xhdpi`.
  `gradle.properties` has `android.useAndroidX=true`, `roborazzi.test.record=true`, `org.gradle.jvmargs=-Xmx1536m -XX:MaxMetaspaceSize=768m`,
  `org.gradle.workers.max=2`, `kotlin.compiler.execution.strategy=in-process` and `android.builder.sdkDownload=false`.
- `AndroidManifest.xml` lies in `app/src/main/`. The icon is `res/mipmap-anydpi/ic_launcher.xml`, an `<adaptive-icon>` of two vector drawables;
  from `minSdk` 26 on no picture file is needed.
- Gradle comes from the computer (`gradle`, not `./gradlew`); its version is written in `gradle-wrapper.properties`, which Android Studio reads.
  `gradle spotlessApply` formats, `gradle spotlessCheck` checks that, `gradle lintDebug` is Android's own check, `gradle testDebugUnitTest` runs
  every test, `gradle assembleDebug` makes `app/build/outputs/apk/debug/app-debug.apk`. `.gitignore` names `build/`, `.gradle/`, `.kotlin/`,
  `.idea/` and `local.properties`.
- There is no preview in a browser: plan none, and leave `deploy` in `.aidlc/project.json` as it is. The pictures the tests make stand in its place.
- Every test runs on the computer, without a phone. A test of a screen uses `createComposeRule()` of `androidx.compose.ui.test.junit4.v2`, and
  `onRoot().captureRoboImage("build/outputs/roborazzi/notes-light.png")` leaves a picture in `app/build/outputs/roborazzi/`: one in light and one
  in dark for each screen, for whoever looks at the app. A locked test starts the whole app with `createAndroidComposeRule<MainActivity>()`.
- These versions are chosen to work together: Gradle 9.7.0, Java 17, compileSdk 37, targetSdk 36, minSdk 26. Plugins: com.android.application 9.3.3
  (it brings Kotlin: no `org.jetbrains.kotlin.android`), org.jetbrains.kotlin.plugin.compose and org.jetbrains.kotlin.plugin.serialization 2.4.21,
  com.google.devtools.ksp 2.3.16, com.google.dagger.hilt.android 2.61, io.github.takahirom.roborazzi 1.85.0, com.diffplug.spotless 8.12.0 with
  ktlint 1.8.0. Packages: androidx.compose:compose-bom 2026.09.00 (it gives material3, ui, ui-tooling, ui-tooling-preview, ui-test-junit4 and
  ui-test-manifest their version), androidx.activity:activity-compose 1.13.1, androidx.lifecycle:lifecycle-runtime-compose and
  lifecycle-viewmodel-navigation3 2.11.1, androidx.navigation3:navigation3-runtime and navigation3-ui 1.2.2,
  androidx.hilt:hilt-lifecycle-viewmodel-compose 1.4.0, com.google.dagger:hilt-android and hilt-compiler 2.61, androidx.room:room-runtime,
  room-ktx and room-compiler 2.8.5, com.squareup.retrofit2:retrofit and converter-kotlinx-serialization 3.0.0,
  org.jetbrains.kotlinx:kotlinx-coroutines-android, kotlinx-coroutines-test and kotlinx-serialization-json 1.11.0; for tests junit:junit 4.13.2,
  androidx.test.ext:junit 1.3.0, org.robolectric:robolectric 4.18.1 with org.robolectric:android-all-instrumented 15-robolectric-14663667-2-i7
  (`libs.robolectric.sdk35`), io.github.takahirom.roborazzi:roborazzi 1.85.0. A newer Compose needs compileSdk 37.1.

## Names

- Names of files, folders and code are English, and short: `jobseekers`, not a piece of a sentence. What people read on a screen is in the
  project's language.
- A name says what is inside: `FormatMoney.kt`, not `Utils.kt`, `Helpers2.kt` or `NewScreen.kt`.
- A composable is written `JobCard` in `JobCard.kt`; any other function starts with a verb.

## When a file is split

- Longest file: `400` lines
- One file has one concern. Split it when it holds two that change for different reasons, when a part of it is needed elsewhere, or when it
  nears the longest length. A file that is only long because it holds a list may stay whole below that length.
- Do not split ahead of need: no folder with a single re-export, no layer that only passes a call on.

## One place for colours and styles

- Every colour, type size, radius and shadow stands in the files of `ui/theme/`. A composable uses them, never a value of its own.
- The look of a part lies in that part, not in one file for the whole app.

## Before you add something

- Look for what is there first: a component, a helper, a token, a query. Use it, or widen it where both uses stay simple.
- The same rule is written once. Two places that must agree call the same function.
