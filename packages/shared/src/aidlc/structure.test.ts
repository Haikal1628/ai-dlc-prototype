import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lintProblem, misplaced, readStructure, standardAsked, standardFor, standardInShort, STRUCTURE_KINDS, tooLong, unreadPlaces } from "./structure";

const RULES = readFileSync(new URL("../../../../apps/engine/rules/structure.md", import.meta.url), "utf8");
const of = (kind: (typeof STRUCTURE_KINDS)[number]) => readStructure(standardFor(kind, RULES))!;
const names = (files: string[], kind: (typeof STRUCTURE_KINDS)[number] = "web", free: string[] = ["test/acceptance/"]) => misplaced(files, of(kind), free).map((x) => x.file);

describe("New Order's standard (PRD 19.4 S-1)", () => {
  it("each kind is a whole structure file: folders, names and the longest file", () => {
    for (const k of STRUCTURE_KINDS) {
      const text = standardFor(k, RULES);
      expect(readStructure(text), k).toMatchObject({ names: k === "flutter" ? "snake" : k === "kotlin" ? "kotlin" : "kebab", longest: 400 });
      expect(text).not.toContain("Kind:");
      expect(text, k).not.toMatch(/^## .*\((?:web|page|service|mobile|flutter|kotlin)\)$/m);
      expect(unreadPlaces(text), k).toEqual([]);
      expect(text.match(/^## .+/gm), k).toEqual(["## Names", "## When a file is split", "## One place for colours and styles", "## Before you add something"]);
      if (k !== "flutter" && k !== "kotlin") expect(of(k).places, k).toContain("src/features/<name>/");
    }
  });
  it("the System Analyst asks for one with a line of its own; anything else is a layout", () => {
    expect(["Standard: web", "# Code structure\n\nStandard: `page`\n", "- **Standard:** service.", "Standard: mobile", "Standard: flutter", "Standard: Kotlin"].map(standardAsked)).toEqual(["web", "page", "service", "mobile", "flutter", "kotlin"]);
    expect(["Standard: desktop", "", "Standard: web\n\n| `src/` | x |", "The web standard"].map(standardAsked)).toEqual([null, null, null, null]);
  });
});

describe("the standard for whoever only chooses", () => {
  it("holds every kind and no code sample", () => {
    const short = standardInShort(RULES);
    for (const k of STRUCTURE_KINDS) expect(short).toContain(`## Kind: ${k}\n`);
    expect([short.includes("```"), short.length < RULES.length]).toEqual([false, true]);
  });
});

describe("where a new file lies", () => {
  it("in an app for phones", () => {
    expect(names(["src/app/_layout.tsx", "src/app/(tabs)/index.tsx", "src/app/jobs/[id].tsx", "src/app/+not-found.tsx", "src/features/job-listings/components/job-card.tsx", "src/styles/tokens.ts", "scripts/preview.ts", "test/unit/rules.test.ts"], "mobile")).toEqual([]);
    expect(names(["app/index.tsx", "src/screens/home.tsx", "components/job-card.tsx"], "mobile")).toEqual(["app/index.tsx", "src/screens/home.tsx", "components/job-card.tsx"]);
  });
  it("in a folder the structure names, with the names a framework needs", () => {
    expect(names(["src/app/(shop)/[id]/page.tsx", "src/app/[[...all]]/page.tsx", "src/app/@modal/(.)photo/page.tsx", "src/app/_parts/x.tsx", "src/features/job-listings/components/job-card.tsx", "src/features/job-listings/rules.test.ts",
      "src/styles/tokens.css", "src/lib/globals.d.ts", "src/components/ui/button.module.css", "test/unit/lib/money.test.ts", "src/db/migrations/0001_first_tables.sql"])).toEqual([]);
    // The files Next.js reads beside its pages, an identifier in the address, a language, a dotted address and a page before a page.
    expect(names(["src/proxy.ts", "src/instrumentation.ts", "src/app/jobs/[jobId]/page.tsx", "src/app/jobs/[jobId].tsx", "src/app/sitemap.xml/route.ts", "src/app/.well-known/security.txt/route.ts", "src/app/(..)(..)photo/page.tsx",
      "src/lib/i18n/en-US.ts", "src/app/zh-Hant/page.tsx", "src/app/+html.tsx", "src/app/(home,search)/index.tsx", "src/app/hello+api.ts"])).toEqual([]);
    expect(names(["src/app/[jobId]/JobPage.tsx", "src/app/(Shop)/page.tsx", "src/app/My.Page/page.tsx"])).toEqual(["src/app/[jobId]/JobPage.tsx", "src/app/(Shop)/page.tsx", "src/app/My.Page/page.tsx"]);
    expect(names(["src/index.html", "src/about.html"], "page")).toEqual([]);
    expect(names(["src/server.ts"], "service")).toEqual([]);
  });
  it("elsewhere, or named another way, it is told", () => {
    expect(names(["src/website-terdiri-3/index.ts", "app/page.tsx", "src/page.tsx", "src/features/loose.ts", "src/components/Button.tsx", "src/features/JobListings/rules.ts", "src/lib/format_money.ts", "src/pages/deep/x.html"]))
      .toEqual(["src/website-terdiri-3/index.ts", "app/page.tsx", "src/page.tsx", "src/features/loose.ts", "src/components/Button.tsx", "src/features/JobListings/rules.ts", "src/lib/format_money.ts", "src/pages/deep/x.html"]);
    expect(misplaced(["src/lib/formatMoney.ts"], of("web"))).toEqual([{ file: "src/lib/formatMoney.ts", odd: "formatMoney.ts" }]);
    expect(names(["src/sub/x.html"], "page")).toEqual(["src/sub/x.html"]);
  });
  it("says nothing of files that are no code, at the root, in dot folders, in docs or locked", () => {
    expect(names(["next.config.ts", ".github/x.ts", "docs/example.ts", "assets/logo.svg", "data/list.json", "test/acceptance/Run-1.accept.test.ts", "content/news.md"])).toEqual([]);
  });
});

describe("a project's own structure file", () => {
  it("another technology and its own names are read as written; a text without a table checks nothing", () => {
    const own = readStructure("# Layout\n| Folder | What |\n|---|---|\n| `app/Http/`, `app/Models/` | see `resources/x/` |\n| `resources/views/<name>.blade.php` | views |\n```\n| `no/` |\n```\n")!;
    expect(own).toEqual({ places: ["app/Http/", "app/Models/", "resources/views/<name>.blade.php"], names: null, longest: null });
    expect(misplaced(["app/Http/Controllers/JobController.php", "resources/views/home.blade.php", "src/x.php"], own).length).toBe(1);
    expect(readStructure("We keep code in `src/`.")).toBeNull();
    expect(readStructure("| `../outside/` | x |\n| plain | x |")).toBeNull();
  });
  it("a folder is read in the ways people write one; what cannot be read is told, an address is neither", () => {
    const text = "| `src/pages/*.tsx` | x |\n| `src/{name}/` | x |\n| `packages/*/src/` | x |\n| `Halaman Utama/` | x |\n| `app/$id/` | x |\n| `lib/**` | x |\n| `GET /jobs` and `/jobs/:id` | x |\n| `../up/` and `src/a|b/` | x |";
    expect(readStructure(text)!.places).toEqual(["src/pages/<name>.tsx", "src/<name>/", "packages/<name>/src/", "Halaman Utama/", "app/<name>/", "lib/"]);
    expect(unreadPlaces("| `../up/`, `src/{a/` | x |\n| `GET /jobs`, `/jobs`, `https://a.b/c` | x |")).toEqual(["../up/", "src/{a/"]);
    expect(misplaced(["src/pages/home.tsx", "packages/ui/src/a.ts", "Halaman Utama/x.js"], readStructure(text)!)).toEqual([]);
  });
  it("kebab-case with an exception behind it is no rule a machine can hold", () => {
    const say = (l: string) => readStructure(`| \`src/\` | x |\n\n${l}`)!.names;
    expect(["- File and folder names: `kebab-case`", "File and folder names: kebab-case.", "- File and folder names: `kebab-case`, but components are PascalCase"].map(say)).toEqual(["kebab", "kebab", null]);
    expect(["- File and folder names: `snake_case`", "File and folder names: `Kotlin`", "File and folder names: Kotlin, but some are not", "Nothing"].map(say)).toEqual(["snake", "kotlin", null, null]);
  });
  const odd = (naming: string, files: string[]) => misplaced(files, readStructure(`| \`lib/\`, \`app/\`, \`web/\`, \`android/\`, \`test/\`, \`feature-login/\`, \`scripts/\` | x |\n\nFile and folder names: \`${naming}\``)!).map((x) => x.odd);
  it("snake_case is Dart's own; what Flutter lays down beside it has no such name", () => {
    expect(odd("snake_case", ["lib/main.dart", "lib/features/job_listings/job_card.dart", "lib/job.g.dart", "lib/_parts/x.dart", "test/job_card_test.dart", "android/app/src/main/kotlin/MainActivity.kt", "web/index.html", "scripts/preview-app.ts"])).toEqual([]);
    expect(odd("snake_case", ["lib/JobCard.dart", "lib/job-card.dart", "lib/features/jobListings/rules.dart", "lib/job.G.dart"])).toEqual(["JobCard.dart", "job-card.dart", "jobListings", "job.G.dart"]);
  });
  it("Kotlin's files start with a capital, its packages are lower case; Gradle's folders and scripts are its own", () => {
    expect(odd("Kotlin", ["app/src/main/kotlin/com/acme/jobs/MainActivity.kt", "app/src/main/java/com/acme/jobs/ui/JobCard.kt", "app/src/androidTest/kotlin/com/acme/JobTest.kt", "feature-login/src/main/kotlin/Login.kt", "app/src/iosMain/kotlin/Platform.ios.kt", "app/build.gradle.kts"])).toEqual([]);
    expect(odd("Kotlin", ["app/src/main/kotlin/com/acme/jobCard.kt", "app/src/main/kotlin/com/acme/Job_Card.kt", "app/src/main/kotlin/com/acme/jobListings/Rules.kt", "app/src/main/kotlin/com/my_app/Rules.kt"])).toEqual(["jobCard.kt", "Job_Card.kt", "jobListings", "my_app"]);
  });
  it("a test may be as long as it needs, in Dart and Kotlin too", () => {
    const s = readStructure("| `lib/`, `app/` | x |\n\nLongest file: `100` lines")!, long = (f: string) => tooLong(f, 101, s);
    expect(["lib/job_test.dart", "integration_test/app.dart", "app/src/test/kotlin/JobTest.kt", "app/src/testDebug/kotlin/JobTest.kt", "app/src/androidTest/kotlin/JobTest.kt"].map(long)).toEqual([false, false, false, false, false]);
    expect(["lib/job.dart", "lib/latest.dart", "app/src/main/kotlin/Job.kt", "app/testUtils/job.ts"].map(long)).toEqual([true, true, true, true]);
  });
  it("Dart a tool wrote may be as long as that tool makes it", () => {
    const long = (f: string) => tooLong(f, 900, of("flutter"));
    expect(["lib/features/jobs/data/models/job_model.g.dart", "lib/features/jobs/data/models/job_model.freezed.dart", "lib/l10n/app_localizations.dart", "lib/l10n/app_localizations_id.dart", "lib/features/jobs/data/models/job_model.dart", "lib/core/utils/big.dart"].map(long)).toEqual([false, false, false, false, true, true]);
  });
  it("the longest file counts for code, not for tests or SQL", () => {
    const s = of("web");
    expect([tooLong("src/lib/a.ts", 401, s), tooLong("src/lib/a.ts", 400, s), tooLong("test/unit/a.test.ts", 900, s), tooLong("src/db/a.sql", 900, s), tooLong("src/styles/globals.css", 2424, s), tooLong("src/index.html", 900, of("page"))]).toEqual([true, false, false, false, true, false]);
  });
});

describe("the lint settings that hold who may use whom in TypeScript", () => {
  const asked = (kind: "web" | "mobile") => /```js\n([\s\S]*?)```/.exec(standardFor(kind, RULES))![1]!;
  it("whole, in another format, and with something added they are fine; Flutter, Kotlin and a layout of its own ask for none", () => {
    for (const kind of ["web", "mobile"] as const) {
      const text = standardFor(kind, RULES), own = asked(kind);
      for (const lint of [own, own.replace(/\n/g, "\r\n"), own.replace(/"/g, "'").replace(/, /g, ",\n    "), own.replace(/^\/\/.*$/gm, ""), own.replace("export default config;", 'config.push({ rules: { "no-console": "off" } });\nexport default config;')]) expect(lintProblem(text, lint)).toBeNull();
    }
    expect([standardFor("flutter", RULES), standardFor("kotlin", RULES), "| `src/` | code |"].map((t) => lintProblem(t, null))).toEqual([null, null, null]);
  });
  it("not there, a zone taken out or made a comment, and a rule turned off are told", () => {
    for (const kind of ["web", "mobile"] as const) {
      const text = standardFor(kind, RULES), own = asked(kind), zone = /^.*"A feature never uses .*$/m.exec(own)![0];
      expect(lintProblem(text, null)).toContain("is not there");
      expect(lintProblem(text, "export default [];")).toContain("lacks a part");
      expect(lintProblem(text, own.replace(zone, ""))).toContain("lacks a part");
      expect(lintProblem(text, own.replace(zone, `// ${zone}`))).toContain("lacks a part");
      expect(lintProblem(text, own.replace("export default config;", 'config.push({ rules: { "import/no-restricted-paths": "off" } });\nexport default config;'))).toBe("eslint.config.mjs turns no-restricted-paths off. That rule holds who may use whom.");
    }
  });
});
