/**
 * How a project's code is laid out (PRD 19.4): its own `docs/structure.md`, read by the plan's check before G1 and by CI. People and
 * agents read the whole file; a machine reads three things of it: the folders in the first column of its tables, and the two lines
 * "File and folder names" and "Longest file". A file without such a table is a text for people, and nothing is checked by it.
 */

/** Where a project keeps it. */
export const STRUCTURE_FILE = "docs/structure.md";
/** The kinds of project the engine has a layout of its own for (apps/engine/rules/structure.md). */
export const STRUCTURE_KINDS = ["web", "page", "service", "mobile", "flutter", "kotlin"] as const;
export type StructureKind = (typeof STRUCTURE_KINDS)[number];
/** The kinds that are an app for phones: React Native with Expo, Flutter, and Kotlin for Android (Haikal, 31 Dec 2026). */
export const PHONE_KINDS = ["mobile", "flutter", "kotlin"] as const;
export type PhoneKind = (typeof PHONE_KINDS)[number];

/** How files and folders are named: words with dashes, Dart's words with underscores, or Kotlin's way. */
export type Naming = "kebab" | "snake" | "kotlin";
/** Each as a structure file writes it, and as a person is told of it. */
export const NAMINGS: Readonly<Record<Naming, { written: string; means: string }>> = {
  kebab: { written: "kebab-case", means: "kebab-case (lower-case words with dashes, such as job-list)" },
  snake: { written: "snake_case", means: "snake_case (lower-case words with underscores, such as job_list.dart)" },
  kotlin: { written: "Kotlin", means: "Kotlin's way (a file such as JobList.kt, in package folders of lower-case letters)" },
};

/** `places`: folders (ending in "/") and files, `<name>` in one stands for any one name. `names`: null when it says nothing a machine can hold. */
export interface Structure { places: string[]; names: Naming | null; longest: number | null }

/** Files that are code or its styles: pictures, data, settings and documents lie where a tool or a person wants them. */
export const CODE_FILE = /\.(?:[cm]?[jt]sx?|vue|svelte|astro|css|s[ac]ss|less|html?|py|rb|go|rs|java|kts?|swift|php|cs|dart|sql)$/i;
const TEST = /(?:^|\/)(?:tests?|__tests__|e2e|integration_test)\/|(?:^|\/)src\/(?:androidTest|test[A-Z])\w*\/|[._](?:test|spec)\.[cm]?[jt]sx?$|_test\.dart$/;
const PLACE = /^(?:[^\\/:*?"|{}$]+\/)*(?:[^\\/:*?"|{}$]+)?$/;
/** A path in a table as this file reads it: `{name}`, `$id` and `*` stand for any name, like `<name>`. Null: not a path of the project. */
function placeOf(span: string): string | null {
  const p = span.trim().replace(/^\.\//, "").replace(/\/\*\*(?:\/\*(?:\.\w+)?)?$/, "/").replace(/\{[^{}/]+\}|\$\w+|(?<!\*)\*(?!\*)/g, "<name>");
  return PLACE.test(p) && !p.split("/").includes("..") ? p : null;
}

/** The paths in the code spans of a table's first column, and with `unread` the ones no machine can read. An address (`/jobs`, `GET /jobs`) is neither. */
function placesIn(text: string, unread = false): string[] {
  const out: string[] = [];
  let fenced = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*(?:```|~~~)/.test(line)) fenced = !fenced;
    if (fenced || !line.trimStart().startsWith("|")) continue;
    const first = line.trimStart().slice(1).split("|")[0]!;
    for (const m of first.matchAll(/`([^`]+)`/g)) {
      const said = m[1]!.trim(), p = placeOf(said);
      if (!said.includes("/") || /^(?:[A-Z]+ +)?\/|:\/\//.test(said)) continue;
      const one = unread ? (p === null ? said : null) : p;
      if (one !== null && !out.includes(one)) out.push(one);
    }
  }
  return out;
}

export const unreadPlaces = (text: string): string[] => placesIn(text, true);
/** What a structure file says to a machine; null when it names no folder. */
export function readStructure(text: string): Structure | null {
  const places = placesIn(text);
  if (!places.length) return null;
  const longest = /^\W*Longest file\W+(\d{2,6})\b/im.exec(text)?.[1];
  const said = /^\W*File and folder names\W+(kebab-case|snake_case|Kotlin)\W*$/im.exec(text)?.[1]?.toLowerCase();
  return { places, names: (Object.keys(NAMINGS) as Naming[]).find((n) => NAMINGS[n].written.toLowerCase() === said) ?? null, longest: longest ? Number(longest) : null };
}

const one = (part: string) => new RegExp(`^${part.split(/(<[^<>]*>)/).map((x) => (/^<.*>$/.test(x) ? "[^/]+" : x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("")}$`);
/** Whether a file lies in one of the places. */
function placed(file: string, places: readonly string[]): boolean {
  const at = file.split("/");
  return places.some((p) => {
    const folder = p.endsWith("/"), parts = p.replace(/\/$/, "").split("/");
    return (folder ? at.length > parts.length : at.length === parts.length) && parts.every((x, i) => one(x).test(at[i]!));
  });
}

const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/, LOCALE = /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|\d{3}))?$/;
/**
 * Whether a name is lower-case words with dashes, as a framework or a tool may dress it: `(shop)`, `(..)photo`, `@modal`, `_components`,
 * `+html`, `.well-known`, `sitemap.xml`. What stands in square brackets is a name in the code (`[jobId]`), and a language has its own
 * form (`en-US`).
 */
function plain(name: string): boolean {
  const bare = name.replace(/^(?:\(\.{1,3}\))+/, "");
  if (/^\[.*\]$/.test(bare)) return true;
  const group = /^\((.*)\)$/.exec(bare)?.[1];
  if (group !== undefined) return group.split(",").every((x) => KEBAB.test(x));
  const core = bare.replace(/^(?:[@+.]|_{1,2})/, "").replace(/_{1,2}$/, "");
  return LOCALE.test(core) || core.split(".").every((x) => KEBAB.test(x));
}
/** The first folder or file name of a path that is not named so. SQL files are named by the tool that numbers them. */
function oddName(file: string): string | null {
  const parts = file.split("/"), last = parts.pop()!;
  const bad = parts.find((x) => !plain(x));
  if (bad !== undefined) return bad;
  // `list.test.ts` and `globals.d.ts` are named by their first word; `[id].tsx` has its dots outside the brackets.
  return /\.sql$/i.test(last) || /^\[.*?\]{1,2}[.+]/.test(last) || plain(last.replace(/^[.+]/, "").split(/[.+]/)[0]!) ? null : last;
}
/** The same for Dart, whose tools make `job.g.dart` beside `job.dart`. What Flutter itself lays down (`android/`, `web/`) is in other languages. */
function oddDart(file: string): string | null {
  if (!file.endsWith(".dart")) return null;
  return file.split("/").find((x) => !x.split(".").every((w) => /^_?[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/.test(w))) ?? null;
}
/** And for Kotlin: the file, and the folders of its package; a module (`feature-login/`) and a source set (`src/androidTest/`) are named by Gradle. */
function oddKotlin(file: string): string | null {
  if (!file.endsWith(".kt")) return null;
  const last = file.split("/").at(-1)!, packages = /(?:^|\/)src\/\w+\/(?:kotlin|java)\/(.*)\/[^/]+$/.exec(file)?.[1]?.split("/") ?? [];
  return packages.find((x) => !/^[a-z][a-z0-9]*$/.test(x)) ?? (/^[A-Z][A-Za-z0-9]*(?:\.[a-z]\w*)?\.kt$/.test(last) ? null : last);
}
const ODD: Readonly<Record<Naming, (file: string) => string | null>> = { kebab: oddName, snake: oddDart, kotlin: oddKotlin };

const under = (f: string, dirs: readonly string[]) => dirs.some((d) => f === d || f.startsWith(d.endsWith("/") ? d : `${d}/`));
/**
 * Whether the structure speaks of this file at all: code, below a folder. What lies at the root, in a folder that starts with a dot or
 * under docs/ is a tool's or a person's place, and `free` holds the locked tests, which have a folder of their own.
 */
export const judged = (file: string, free: readonly string[]): boolean => CODE_FILE.test(file) && file.includes("/") && !file.startsWith(".") && !file.startsWith("docs/") && !under(file, free);

/** A new file that the structure has no place for, or with `odd` the part of its path that is not named as the structure asks. */
export interface Misplaced { file: string; odd: string | null }
export function misplaced(files: readonly string[], s: Structure, free: readonly string[] = []): Misplaced[] {
  return files.filter((f) => judged(f, free)).flatMap((file): Misplaced[] => {
    if (!placed(file, s.places)) return [{ file, odd: null }];
    const odd = s.names ? ODD[s.names](file) : null;
    return odd === null ? [] : [{ file, odd }];
  });
}

/** The standard without its code samples, for whoever only has to choose a kind: the project gets the whole text of the one that is approved. */
export const standardInShort = (rules: string): string => rules.replace(/\r\n/g, "\n").replace(/\n*^```[^\n]*\n[\s\S]*?^```$/gm, "").replace(/\n{3,}/g, "\n\n");
/** Dart that a tool wrote (`job.g.dart`, the texts of `flutter gen-l10n`): nobody splits it. */
const MADE_DART = /\.(?:g|freezed|gr|config|mocks)\.dart$|(?:^|\/)l10n\/(?:\w+\/)*app_localizations\w*\.dart$/;
/** Whether a file is longer than the structure allows; a test may be as long as it needs, and a page of plain HTML cannot be split. */
export const tooLong = (file: string, lines: number, s: Structure, free: readonly string[] = []): boolean =>
  s.longest !== null && lines > s.longest && judged(file, free) && !TEST.test(file) && !MADE_DART.test(file) && !/\.(?:sql|html?)$/i.test(file);

/** The lint settings that hold who may use whom in TypeScript, where a structure file asks for them. */
export const LINT_FILE = "eslint.config.mjs";
/** Its words in order, without comments: how a formatter breaks lines or sets quotes says nothing. */
const wordsOf = (code: string): string[] => code.replace(/^\s*(?:\/\/[^\n]*|\/\*[\s\S]*?\*\/)/gm, "").match(/\w+/g) ?? [];
/**
 * What is wrong with a project's lint settings against the ones its structure holds word for word: not there, a part taken out, or a rule
 * turned off. Null when they are whole, whatever the project added, or when the structure asks for none.
 */
export function lintProblem(structure: string, lint: string | null): string | null {
  const asked = /`eslint\.config\.mjs` is this file[\s\S]*?\n```js\n([\s\S]*?)\n```/.exec(structure.replace(/\r\n/g, "\n"))?.[1];
  if (asked === undefined) return null;
  if (lint === null) return `${LINT_FILE} is not there, so nothing holds who may use whom. Write it as ${STRUCTURE_FILE} has it.`;
  const has = wordsOf(lint.replace(/\r\n/g, "\n"));
  let at = 0;
  for (const w of wordsOf(asked)) {
    const next = has.indexOf(w, at);
    if (next < 0) return `${LINT_FILE} lacks a part of what ${STRUCTURE_FILE} has for it, from "${w}" on. A project may add to it, never take out.`;
    at = next + 1;
  }
  const off = /["'](?:[\w-]+\/)?(no-restricted-\w+)["']\s*:\s*(?:\[\s*)?(?:["'](?:off|warn)["']|[01]\b)/.exec(lint)?.[1];
  return off ? `${LINT_FILE} turns ${off} off. That rule holds who may use whom.` : null;
}

/** "Standard: web" as the System Analyst writes it for a new project; null when the file is a layout of its own. */
export function standardAsked(text: string): StructureKind | null {
  const m = /^\s*(?:#[^\n]*\n\s*)?\W*Standard\W+([a-z]+)\W*$/i.exec(text.trim());
  return STRUCTURE_KINDS.find((k) => k === m?.[1]?.toLowerCase()) ?? null;
}
/** A part's name and the kind it is written for: "Names (flutter)" stands in place of "Names" in a project of that kind. */
const headOf = (part: string) => { const m = /^## (.+?)(?: \((\w+)\))?\n/.exec(part); return { name: m?.[1] ?? "", only: m?.[2] }; };
/** The `docs/structure.md` of a project of this kind, from the engine's standard: its own part, then what holds for every kind. */
export function standardFor(kind: StructureKind, rules: string): string {
  const parts = rules.replace(/\r\n/g, "\n").split(/^(?=## )/m), of = parts.find((p) => p.startsWith(`## Kind: ${kind}\n`));
  if (!of) throw new Error(`The standard has no part for a project of the kind ${kind}.`);
  const common = parts.slice(1).filter((p) => !p.startsWith("## Kind: "));
  const its = common.filter((p) => { const { name, only } = headOf(p); return only ? only === kind : !common.some((x) => { const h = headOf(x); return h.name === name && h.only === kind; }); });
  return `# Code structure\n\nWhere everything of this project lies. A new file follows it; a change of it is asked for and approved like any other change.\n\n${[of.slice(of.indexOf("\n") + 1).trim(), ...its.map((p) => p.trim().replace(/^(## .+?) \(\w+\)\n/, "$1\n"))].join("\n\n")}\n`;
}
