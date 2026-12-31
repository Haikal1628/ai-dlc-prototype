import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { brokenImports, heldByImports, readImportRules } from "./import-rules";
import { misplaced, readStructure, standardFor, unreadPlaces } from "./structure";

const STANDARD = readFileSync(new URL("../../../../apps/engine/rules/structure.md", import.meta.url), "utf8");
/** Two whole sample apps, held by the engine's standard as it is now, and files that break one rule each, as text in one file: `=== good <path>`, then the file. */
const app = (name: "flutter" | "kotlin") => {
  const parts = readFileSync(new URL(`./fixtures/${name}-app.txt`, import.meta.url), "utf8").replace(/\r\n/g, "\n").split(/^=== /m).slice(1)
    .map((p) => { const [, tag, file, text] = /^(\w+) (\S+)\n([\s\S]*)$/.exec(p)!; return { tag: tag!, file: file!, text: text! }; });
  const of = (tag: string) => parts.filter((p) => p.tag === tag), structure = standardFor(name, STANDARD);
  return { structure, rules: readImportRules(structure)!, good: of("good"), bad: of("bad") };
};
const flutter = app("flutter"), kotlin = app("kotlin"), JOBS = "job_board";
const uses = (said: string[]) => said.map((x) => / may not use (\S+):/.exec(x)?.[1] ?? x.replace(/^\S+ /, ""));

describe("who may use whom, held without Flutter and without Gradle", () => {
  it("both tables are read; a structure without one holds nothing", () => {
    expect([flutter.rules.rows.length, flutter.rules.depth, kotlin.rules.rows.length, kotlin.rules.depth]).toEqual([10, 0, 13, 3]);
    expect([flutter, kotlin].map((a) => [a.rules.every.uses.length > 0, unreadPlaces(a.structure)])).toEqual([[true, []], [true, []]]);
    expect(readImportRules("| Where | What |\n| --- | --- |\n| `src/` | code |")).toBeNull();
  });
  it("every file of the two sample apps passes, and lies where the structure says", () => {
    for (const a of [flutter, kotlin]) {
      expect(a.good.length).toBeGreaterThan(20);
      expect(a.good.every((f) => heldByImports(f.file))).toBe(true);
      expect(a.good.flatMap((f) => brokenImports(f.file, f.text, a.rules, JOBS))).toEqual([]);
      expect(misplaced(a.good.map((f) => f.file), readStructure(a.structure)!)).toEqual([]);
    }
  });
  it("Flutter: each file that breaks a rule is refused, for that rule and no other", () => {
    const found = Object.fromEntries(flutter.bad.map((f) => [f.file.split("/").at(-1), uses(brokenImports(f.file, f.text, flutter.rules, JOBS))]));
    expect(found).toEqual({
      "job_badge.dart": ["package:job_board/features/job_listings/domain/entities/job.dart"],
      "sort_jobs.dart": ["package:flutter/foundation.dart"],
      "saved_count_cubit.dart": ["package:job_board/features/job_listings/presentation/cubit/job_listings_cubit.dart"],
      "raw_jobs_page.dart": ["package:job_board/features/job_listings/data/repositories/job_repository_impl.dart"],
      "new_label.dart": ["has a colour or a text size of its own. Those lie in the theme."],
    });
  });
  it("Kotlin: the same, also for a name written out in full or given another name", () => {
    const found = Object.fromEntries(kotlin.bad.map((f) => [f.file.split("/").at(-1), uses(brokenImports(f.file, f.text, kotlin.rules, null))]));
    expect(found).toEqual({
      "CoreDomainUsesAndroidx.kt": ["androidx.compose.runtime.Immutable"],
      "CoreKnowsFeature.kt": ["com.example.pocket.feature.notes.domain.model.Note"],
      "DomainUsesAndroid.kt": ["android.content.Context", "androidx.room.Room", "androidx.room.RoomDatabase"],
      "FeatureUsesOtherFeature.kt": ["com.example.pocket.feature.notes.domain.model.Note"],
      "FeatureUsesOtherFeaturesData.kt": ["com.example.pocket.feature.notes.data.mapper.toNote"],
      "FullNameWithoutImport.kt": ["retrofit2.Retrofit.Builder"],
      "ImportWithAnotherName.kt": ["com.example.pocket.feature.notes.data.repository.NoteRepositoryImpl"],
      "ScreenHasNamedColour.kt": ["has a colour or a text size of its own. Those lie in the theme."],
      "ScreenHasOwnColour.kt": ["has a colour or a text size of its own. Those lie in the theme."],
      "ScreenReadsDatabase.kt": ["com.example.pocket.core.database.NoteDao"],
      "ScreenUsesRepository.kt": ["com.example.pocket.feature.notes.domain.repository.NoteRepository"],
    });
  });
});

describe("the Android folder Flutter lays down", () => {
  it("is Kotlin the table does not speak of, in an app in Flutter; an app in Kotlin has no Dart to hold", () => {
    const main = "android/app/src/main/kotlin/com/example/jobs/MainActivity.kt";
    expect([heldByImports(main, flutter.rules), brokenImports(main, "package com.example.jobs\n", flutter.rules, JOBS)]).toEqual([false, []]);
    expect([heldByImports("lib/main.dart", kotlin.rules), heldByImports("lib/main.dart", flutter.rules), heldByImports("app/src/main/java/com/acme/jobs/X.kt", kotlin.rules)]).toEqual([false, true, true]);
  });
});

describe("ways around it, and what only looks like one", () => {
  const dart = (text: string, file = "lib/features/jobs/domain/usecases/x.dart") => uses(brokenImports(file, text, flutter.rules, JOBS));
  const kt = (text: string, at = "feature/notes/domain/usecase") => uses(brokenImports(`app/src/main/java/com/acme/jobs/${at}/X.kt`, `package com.acme.jobs.${at.replace(/\//g, ".")}\n${text}\n`, kotlin.rules, null));
  it("Dart: a relative path, two strings beside each other, a second address behind a condition, an export, a part", () => {
    expect(dart("import '../../data/job_model.dart';")).toEqual(["../../data/job_model.dart"]);
    expect(dart("import 'package:job_board/features/jobs/' /* x */ \"data/a.dart\" as a show B;")).toEqual(["package:job_board/features/jobs/data/a.dart"]);
    expect(dart("import '../entities/job.dart' if (dart.library.io == 'true') 'dart:io';")).toEqual(["dart:io"]);
    expect(dart("export 'package:flutter/widgets.dart';\npart '../../data/a.g.dart';\nimport 'file:///c:/x.dart';")).toEqual(["package:flutter/widgets.dart", "../../data/a.g.dart", "file:///c:/x.dart"]);
    expect(dart("import 'package:job_board/features/j\\u006fbs/data/a.dart';\nimport dart/io;")).toHaveLength(2);
    expect(brokenImports("lib/main.dart", "", flutter.rules, null)).toHaveLength(1);
  });
  it("Dart: a comment, a string, and a worked-out string are not imports", () => {
    expect(dart("// import 'dart:io';\n/* /* import 'dart:io'; */ import 'dart:io'; */\nimport '../entities/job.dart';\nfinal a = \"import 'dart:io';\", b = '${m['http://x']} import', c = r'\\';\nfinal d = '''\nimport 'dart:io';\n''';")).toEqual([]);
    expect(dart("import 'dart:convert';\nfinal a = '// ${n}';\nimport 'dart:io';")).toEqual(["dart:io"]);
  });
  it("Kotlin: a name over two lines, in backticks, with a comment in it, a star, and inside a worked-out string", () => {
    expect(kt("import android\n  .content.Context")).toEqual(["android.content.Context"]);
    expect(kt("import com.acme.jobs.feature.`notes`.data.A\nimport com.acme./* x */jobs.feature.notes.data.*")).toEqual(["com.acme.jobs.feature.notes.data.A", "com.acme.jobs.feature.notes.data"]);
    expect(kt('val a = "at ${com.acme.jobs.core.database.Db.NAME}"')).toEqual(["com.acme.jobs.core.database.Db.NAME"]);
    expect(kt("import com.acme.jobs.*; import org.json.JSONObject")).toEqual(["com.acme.jobs", "org.json.JSONObject"]);
  });
  it("Kotlin: comments, strings, the app's own allowed names and a value called org are none", () => {
    expect(kt("import java.util.UUID\nimport kotlinx.coroutines.flow.Flow\nimport com.acme.jobs.core.domain.Money\n// import android.content.Context\nval a = \"android.content.Context\"; val b = '\"'; val c = \"\"\"\nimport android.x\n\"\"\"\nfun f(org: Org) = org.name + org.address.city")).toEqual([]);
    expect(kt("import javax.sql.DataSource")).toEqual(["javax.sql.DataSource"]);
  });
  it("Kotlin: a package that is not the folder, and a package the table does not know", () => {
    expect(brokenImports("app/src/main/java/com/acme/jobs/feature/notes/domain/X.kt", "package com.acme.jobs.ui\n", kotlin.rules, null)).toEqual([expect.stringContaining('its package is "com.acme.jobs.ui"')]);
    expect(kt("", "helpers")).toEqual([expect.stringContaining("has no row for it")]);
  });
  it("Kotlin: BuildConfig where the parts are put together, R where data reads a raw file, a ViewModel in a folder of its own", () => {
    const at = (where: string, file: string, name: string) => uses(brokenImports(`app/src/main/java/com/acme/jobs/${where}/${file}.kt`, `package com.acme.jobs.${where.replace(/\//g, ".")}\nimport ${name}\n`, kotlin.rules, null));
    const repository = "com.acme.jobs.feature.notes.domain.repository.NoteRepository";
    expect([at("di", "NetworkModule", "com.acme.jobs.BuildConfig"), at("core/network", "Api", "com.acme.jobs.BuildConfig"), at("feature/notes/data", "Raw", "com.acme.jobs.R"), at("feature/notes/presentation/list", "ListViewModel", repository)]).toEqual([[], [], [], []]);
    expect([at("feature/notes/domain", "X", "com.acme.jobs.R"), at("feature/notes/presentation/list", "ListScreen", repository)]).toEqual([["com.acme.jobs.R"], [repository]]);
  });
  it("Kotlin: no storage and no network past the repository, by whatever package", () => {
    const ways = ["java.net.URL", "java.io.File", "java.nio.file.Files", "android.content.SharedPreferences", "androidx.datastore.core.DataStore", "io.ktor.client.HttpClient", "com.google.firebase.firestore.FirebaseFirestore"], all = ways.map((w) => `import ${w}`).join("\n");
    for (const at of ["feature/notes/domain", "feature/notes/presentation"]) expect(kt(all, at)).toEqual(ways);
    expect(kt(all, "feature/notes/data")).toEqual([]);
    expect(kt("import java.io.IOException\nimport java.time.LocalDate\nfun f(l: List<Int>) { for (import in l) println(import) }")).toEqual([]);
    expect(kt('val a = java.io.File("x")')).toEqual(["java.io.File"]);
  });
  it("Flutter: the same for a cubit, a page and a widget", () => {
    const ways = ["dio/dio.dart", "flutter_secure_storage/flutter_secure_storage.dart", "hive_flutter/hive_flutter.dart", "cloud_firestore/cloud_firestore.dart", "web/web.dart"].map((p) => `package:${p}`), all = ways.map((w) => `import '${w}';`).join("\n");
    for (const at of ["cubit/a_cubit", "pages/a_page", "widgets/a"]) expect(dart(all, `lib/features/jobs/presentation/${at}.dart`)).toEqual(ways);
    expect(dart("import 'package:flutter_secure_storage/flutter_secure_storage.dart';", "lib/features/jobs/data/repositories/a.dart")).toEqual([]);
    expect(dart("import 'dart:async';\nimport 'package:bloc/bloc.dart';\nimport 'package:equatable/equatable.dart';", "lib/features/jobs/presentation/cubit/a_cubit.dart")).toEqual([]);
  });
  it("Kotlin: a colour by its name, by its parts and a size in em are looks of their own", () => {
    for (const own of ["Color.Red", "Color(red = 1f, green = 0f, blue = 0f)", "Color(0xFF00FF00)", "2.em", "14.sp"]) expect(kt(`val a = ${own}`, "feature/notes/presentation")).toEqual(["has a colour or a text size of its own. Those lie in the theme."]);
    expect(kt("val a = Color.Transparent\nval b = 8.dp", "feature/notes/presentation")).toEqual([]);
  });
  it("tests, scripts of Gradle and other languages are not held", () => {
    expect(["app/src/test/java/a/B.kt", "app/src/testDebug/java/a/B.kt", "app/src/androidTest/kotlin/a/B.kt", "app/build.gradle.kts", "test/a_test.dart", "lib/a.ts", "tool/preview.ts"].map((f) => heldByImports(f))).toEqual(Array(7).fill(false));
    expect(["app/src/debug/java/a/B.kt", "lib/main.dart", "app/src/main/kotlin/a/B.java"].map((f) => heldByImports(f))).toEqual([true, true, true]);
  });
});
