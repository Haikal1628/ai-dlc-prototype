import { readStructure } from "./structure";

/**
 * Who may use whom in an app for phones (Haikal, 31 Dec 2026), read from docs/structure.md and held against Dart and Kotlin files as text: no
 * Flutter and no Gradle is needed, so the direction is held on a computer without them too. Pure: this file knows no folder and no git.
 *
 * The table has the columns "File in", "May import" and "Never imports". The first row that fits a file holds, together with "every file".
 * `<name>` is the feature the file itself lies in, `<other>` any one name. Of the project itself only what the row lists may be used; a library
 * may be used unless the last column names it, where `*` is each one the two rows do not allow.
 */
interface Row { from: string[]; uses: string[]; never: string[] }
export interface ImportRules { rows: Row[]; every: Row; /** How many folders of a Kotlin package are the app's own name: 3 in `com/acme/jobs/`. */ depth: number }

const spans = (cell: string) => [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1]!.trim());
/** The table of a structure file; null when it has none. */
export function readImportRules(text: string): ImportRules | null {
  const lines = text.split(/\r?\n/).map((l) => l.trim()), at = lines.findIndex((l) => /^\|\s*File in\s*\|\s*May import\s*\|\s*Never imports\s*\|$/i.test(l));
  if (at < 0) return null;
  const table = lines.slice(at + 2), end = table.findIndex((l) => !l.startsWith("|"));
  const all = (end < 0 ? table : table.slice(0, end)).map((l) => l.split("|")).map((c) => ({ said: c[1]!.trim().toLowerCase(), row: { from: spans(c[1]!), uses: spans(c[2] ?? ""), never: spans(c[3] ?? "") } }));
  const packages = (readStructure(text)?.places ?? []).flatMap((p) => /(?:^|\/)src\/main\/(?:java|kotlin)\/(.+)$/.exec(p)?.[1] ?? []).map((p) => p.split("/"));
  let depth = 0;
  while (packages.length > 1 && packages.every((p) => p[depth] && p[depth] === packages[0]![depth])) depth++;
  return { rows: all.filter((x) => x.row.from.length).map((x) => x.row), every: all.find((x) => x.said === "every file")?.row ?? { from: [], uses: [], never: [] }, depth };
}

/** Code without its comments, and each string as its number in quotes. What a string works out (`${...}`) stays code. */
function plain(text: string, dart: boolean): { code: string; strings: string[] } {
  const strings: string[] = [];
  let i = 0;
  const comment = (): boolean => {
    if (text.startsWith("//", i)) { while (i < text.length && text[i] !== "\n") i++; return true; }
    if (!text.startsWith("/*", i)) return false;
    let deep = 0;
    do {
      if (text.startsWith("/*", i)) { deep++; i += 2; } else if (text.startsWith("*/", i)) { deep--; i += 2; } else i++;
    } while (deep && i < text.length);
    return true;
  };
  const string = (raw: boolean): string => {
    const q = text[i]!, end = text.startsWith(q.repeat(3), i) ? q.repeat(3) : q, long = end.length === 3;
    let said = "", worked = "";
    i += end.length;
    while (i < text.length && !text.startsWith(end, i) && (long || text[i] !== "\n")) {
      if (text[i] === "\\" && !raw && !(long && !dart)) { said += text.slice(i, i + 2); i += 2; }
      else if (!raw && text.startsWith("${", i)) { i += 2; worked += ` ${code(true)} `; said += "${}"; }
      else said += text[i++];
    }
    if (text.startsWith(end, i)) i += end.length;
    return `'${strings.push(said) - 1}'${worked}`;
  };
  const code = (inside: boolean): string => {
    let out = "", deep = 0;
    while (i < text.length) {
      const c = text[i]!;
      if (comment()) { out += " "; continue; }
      if (inside && c === "{") deep++;
      if (inside && c === "}" && deep-- === 0) { i++; break; }
      if (c === '"' || (dart && c === "'")) out += string(dart && /(?:^|[^\w$])r$/.test(out));
      else if (c === "'") { const m = /^'(?:\\.[^'\n]*|[^'\\\n]+)'/.exec(text.slice(i, i + 12)); i += m ? m[0].length : 1; out += " "; }
      else { out += c; i++; }
    }
    return out;
  };
  return { code: code(false), strings };
}

const literal = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** One entry of the table as a pattern: a Dart entry is the start of a path, a Kotlin one a name and all below it. */
function fits(entry: string, dart: boolean, feature: string | null): RegExp {
  let named = false;
  const body = entry.split(/(<\w+>|\*)/).map((x) => {
    if (x === "*") return ".*";
    if (x === "<name>" && feature !== null) return literal(feature);
    if (x === "<name>") { if (named) return "\\k<name>"; named = true; return "(?<name>\\w+)"; }
    return /^<\w+>$/.test(x) ? "\\w+" : literal(x);
  }).join("");
  return new RegExp(`^${body}${dart ? "" : "(?:\\..*)?$"}`);
}

/** A name written out in full, without an import. The first ones are packages and nothing else; the others may be a value (`org.name`), so a class has to follow. */
const FULL = /(?<![\w.])(?:(?:androidx?|dagger|kotlinx|okhttp3|retrofit2)\.[\w.]+|(?:com|dev|io|java|me|net|org)\.(?:[a-z]\w*\.)+[A-Z][\w.]*)/g;

/** Whether the table speaks of a file: the app's own code, not its tests. With `rules` those of Dart hold Dart alone: the Kotlin beside it is what Flutter lays down for Android. */
export const heldByImports = (file: string, rules?: ImportRules): boolean => (!rules || file.endsWith(".dart") === rules.rows.some((r) => r.from.some((f) => f.startsWith("lib/")))) && isCode(file);
const isCode = (file: string): boolean => /^lib\/.+\.dart$/.test(file) || /(?:^|\/)src\/(?!test|androidTest)\w+\/(?:java|kotlin)\/.+\.(?:kt|java)$/.test(file);

/**
 * What a file uses that it may not, each in a sentence. `dartPackage`: the project's own name in pubspec.yaml, by which its files import each other.
 */
export function brokenImports(file: string, text: string, rules: ImportRules, dartPackage: string | null): string[] {
  if (!heldByImports(file, rules)) return [];
  const dart = file.endsWith(".dart"), { code: raw, strings } = plain(text, dart), out = new Set<string>();
  if (dart && dartPackage === null) return [`${file}: pubspec.yaml has no name, so nobody can tell which files it imports.`];
  // A name may be broken over lines, and in Kotlin stand in backticks. An import has a dot in it: `for (import in list)` is none.
  const code = dart ? raw : raw.replace(/`/g, "").replace(/\s*\.\s*/g, ".");
  const folders = dart ? [] : /(?:^|\/)src\/\w+\/(?:java|kotlin)\/(.*)$/.exec(file)![1]!.split("/").slice(0, -1);
  const app = folders.slice(0, rules.depth).join("."), said = dart ? "" : /(?:^|[\n;])\s*package\s+([\w.]+)/.exec(code)?.[1] ?? "";
  if (!dart && said !== folders.join(".")) out.add(`${file}: its package is "${said}", and its folder says "${folders.join(".")}". Make them the same.`);
  const own = (name: string) => (name === app ? "" : name.startsWith(`${app}.`) ? name.slice(app.length + 1) : null);
  const self = dart ? file : [...folders.slice(rules.depth), file.split("/").at(-1)!.split(".")[0]!].join(".");
  let row: Row | undefined, feature = "";
  for (const r of rules.rows) {
    const m = r.from.map((f) => fits(f, dart, null).exec(self)).find((x) => x);
    if (m) { row = r; feature = m.groups?.name ?? ""; break; }
  }
  if (!row) return [...out, `${file}: the table of who may use whom in docs/structure.md has no row for it. Move it to a folder that has one.`];
  const { uses, never } = row, hold = (list: string[], name: string) => list.some((e) => fits(e, dart, feature).test(name));
  const library = (name: string) => !hold(rules.every.never, name) && (hold([...rules.every.uses, ...uses], name) || !hold(never, name));
  const refuse = (name: string) => out.add(`${file} may not use ${name}: docs/structure.md says who may use whom.`);
  if (dart) {
    for (const m of code.matchAll(/(?<![\w$.])(?:import|export|part)\s+(?:of\s+)?(r?'\d+'[^;]*);/g)) {
      // Strings beside each other are one address; behind `if (...)` stands another one.
      for (const a of m[1]!.matchAll(/(?:r?'\d+'\s*)+/g)) {
        if (/==\s*$/.test(m[1]!.slice(0, a.index))) continue;
        const uri = [...a[0].matchAll(/'(\d+)'/g)].map((x) => strings[Number(x[1])]!).join("");
        const path = uri.startsWith(`package:${dartPackage}/`) ? `lib/${uri.slice(dartPackage!.length + 9)}` : uri;
        if (/[\\%$]/.test(uri)) { out.add(`${file} writes an import nobody can check: ${uri}. Write the plain path.`); continue; }
        if (/^(?:package|dart):/.test(path)) { if (!library(path)) refuse(uri); continue; }
        const to = path.startsWith("lib/") && path !== uri ? [] : file.split("/").slice(0, -1);
        for (const x of path.split("/")) if (x === "..") to.pop(); else if (x && x !== ".") to.push(x);
        if (/^\w+:|^\//.test(path) || !hold(uses, to.join("/"))) refuse(uri);
      }
    }
    for (const m of code.matchAll(/(?<![\w$.])import\s+(?!r?')([\w./]+)[^;()=]*;/g)) out.add(`${file} writes an import nobody can check: ${m[1]!}. Write it in quotes.`);
  } else {
    const body = code.replace(/(?:^|(?<=[\n;]))\s*package\s+[\w.]+/, " ");
    const full = app ? body.matchAll(new RegExp(`(?<![\\w.])${literal(app)}\\.[\\w.]+`, "g")) : [];
    const names = [...body.matchAll(/(?<![\w.])import\s+(?:static\s+)?(\w+\.[\w.]*)/g)].map((m) => m[1]!).concat([...body.matchAll(FULL), ...full].map((m) => m[0])).map((n) => n.replace(/\.+$/, ""));
    for (const n of new Set(names)) { const o = app ? own(n) : null; if (o === null ? !library(n) : !hold(uses, o)) refuse(n); }
  }
  if (!/(?:^|\/)theme\//.test(file) && (dart ? /\bColors\.|\bColor\s*\(|\bColor\.from|\bfontSize\s*:/ : /\bColor\(\s*(?:red\b|\d)|\bColor\.(?:Black|DarkGray|Gray|LightGray|White|Red|Green|Blue|Yellow|Cyan|Magenta|hsl|hsv)\b|\d\.(?:sp|em)\b/).test(code)) out.add(`${file} has a colour or a text size of its own. Those lie in the theme.`);
  return [...out];
}
