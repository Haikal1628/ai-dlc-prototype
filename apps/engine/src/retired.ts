import { lstatSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { RetiredTest } from "@starterkit/shared/aidlc/plan-summary";
import { underAny } from "@starterkit/shared/aidlc/writable";
import { wordsOf } from "./ci";
import { git, gitRun, names } from "./git";
import { opensTo, scriptsOf } from "./packages";

/**
 * Old acceptance tests a request makes untrue (PRD 19.3 M-1). The plan lists each with the criterion that replaces it and why, a
 * person approves that list with the plan, and then the engine, never an agent, takes them out of the checks: one test is marked
 * as skipped where it stands, so the others in its file still run; a whole file is removed. Git keeps both.
 */

interface Word { from: number; to: number; /** What a string says; null for one with a value in it (`${x}`). */ says: string | null }
/**
 * The code of a file with every comment, string and regular expression blanked out, at the same places, and its strings apart:
 * so a name in a comment is no test, and a bracket in a string closes nothing.
 */
function read(text: string): { code: string; words: Word[] } {
  const code = text.split(""), words: Word[] = [];
  const blank = (from: number, to: number) => { for (let i = from; i < to; i++) if (code[i] !== "\n") code[i] = " "; };
  const plain = (raw: string) => raw.replace(/\\(u\{[\da-f]+\}|u[\da-f]{4}|x[\da-f]{2}|\r?\n|[^])/gi, (_, c: string) => (/^[ux]/i.test(c) && c.length > 1 ? String.fromCodePoint(parseInt(c.replace(/[^\da-f]/gi, ""), 16)) : /^\r?\n$/.test(c) ? "" : { n: "\n", t: "\t", r: "\r" }[c] ?? c));
  /** From `i` to the bracket that ends this piece of code (a template's `${`), or the end of the file. */
  const walk = (i: number, inTemplate: boolean): number => {
    let depth = 0;
    for (; i < text.length; i++) {
      const c = text[i]!;
      if (c === "/" && (text[i + 1] === "/" || text[i + 1] === "*")) {
        const end = text[i + 1] === "/" ? text.indexOf("\n", i) : text.indexOf("*/", i + 2) + 2, to = end < 2 ? text.length : end;
        blank(i, to); i = to - 1;
      } else if (c === "'" || c === '"') {
        let j = i + 1;
        while (j < text.length && text[j] !== c && text[j] !== "\n") j += text[j] === "\\" ? 2 : 1;
        words.push({ from: i, to: j + 1, says: plain(text.slice(i + 1, j)) }); blank(i + 1, j); i = j;
      } else if (c === "`") {
        let j = i + 1, values = false, last = j;
        while (j < text.length && text[j] !== "`") {
          if (text[j] === "\\") { j += 2; continue; }
          if (text[j] === "$" && text[j + 1] === "{") { values = true; blank(last, j); j = last = walk(j + 2, true) + 1; continue; }
          j++;
        }
        blank(last, j); words.push({ from: i, to: j + 1, says: values ? null : plain(text.slice(i + 1, j)) }); i = j;
      } else if (c === "/" && /(?:^|[(,=:[!&|?{};+*%~^<>-]|\b(?:return|typeof|case|of|in))\s*$/.test(code.slice(Math.max(0, i - 40), i).join(""))) {
        const m = /^\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\//.exec(text.slice(i, i + 2000));
        if (m) { blank(i + 1, i + m[0].length - 1); i += m[0].length - 1; }
      } else if (inTemplate && c === "{") depth++;
      else if (inTemplate && c === "}" && depth-- === 0) return i;
    }
    return i;
  };
  walk(0, false);
  return { code: code.join(""), words };
}
const PAIR: Record<string, string> = { ")": "(", ">": "<", "(": ")" };
/** The place of the bracket that goes with the one at `i`, back or on; -1 without one. */
function other(code: string, i: number, step: 1 | -1): number {
  const own = code[i]!, end = PAIR[own]!;
  for (let depth = 0; i >= 0 && i < code.length; i += step) if (code[i] === own && !(own === ">" && code[i - 1] === "=")) depth++; else if (code[i] === end && --depth === 0) return i;
  return -1;
}
interface Call { root: string; from: number; /** The call with the name in it: from its bracket to the end. */ open: number; close: number; how: string[]; each: string; says: string }
/** Every `test("…")`, `it("…")` and `describe("…")` whose name stands there as it is, however it is called. */
function calls(text: string): Call[] {
  const { code, words } = read(text), out: Call[] = [];
  for (const w of words) {
    const open = code.slice(0, w.from).trimEnd().length - 1;
    if (w.says === null || code[open] !== "(" || !/^\s*[,)]/.test(code.slice(w.to))) continue;
    const how: string[] = [];
    let i = open - 1, args = open, each = "";
    for (;;) {
      while (i >= 0 && /\s/.test(code[i]!)) i--;
      if (code[i] === ")" || code[i] === ">") { i = other(code, i, -1) - 1; if (i < 0) break; continue; }
      const name = /[\w$]+$/.exec(code.slice(Math.max(0, i - 60), i + 1))?.[0];
      if (!name) break;
      const from = i - name.length + 1, before = code.slice(0, from).trimEnd();
      if (before.endsWith(".")) { how.push(name); if (name === "each") each = text.slice(i + 1, args); args = from; i = before.length - 2; continue; }
      if (["test", "it", "describe"].includes(name)) out.push({ root: name, from, open, close: other(code, open, 1), how, each, says: w.says });
      break;
    }
  }
  return out;
}
interface Named extends Call { /** With the groups it stands in: `keranjang > menghitung total`. */ full: string }
function tests(text: string): Named[] {
  const all = calls(text), groups = all.filter((c) => c.root === "describe");
  return all.filter((c) => c.root !== "describe").map((c) => ({ ...c, full: [...groups.filter((g) => g.open < c.from && c.from < g.close).map((g) => g.says), c.says].join(" > ") }));
}
const out = (c: Call) => c.how.some((h) => h === "skip" || h === "todo");
/** How many tests a file has whose name cannot be read from it (one made of values). */
const nameless = (text: string): number => Math.max(0, [...read(text).code.matchAll(/(?<![\w$.])(?:test|it)(?!\s*\.\s*(?:skip|todo)\b)\s*[.(<]/g)].length - testNames(text).length);
/** The tests a file runs, by name. */
export const testNames = (text: string): string[] => tests(text).filter((c) => !out(c)).map((c) => c.full);
const named = (text: string, name: string) => tests(text).filter((c) => c.full === name || c.full.endsWith(` > ${name}`));
/** What the one test of that name says, to see whether it is still the same; null when it is not there once. */
export function testText(text: string, name: string): string | null {
  const [one, more] = named(text, name);
  return one && !more ? text.slice(one.open, one.close + 1).replaceAll("\r\n", "\n") : null;
}
type Skipped = { text: string } | { found: number };
/**
 * `text` with the one test of that name skipped, else how many it has by that name. One that is skipped already stays as it is.
 * The name alone, or with its groups when two have the same one.
 */
export function skipTest(text: string, name: string): Skipped {
  const found = named(text, name), [one] = found;
  if (found.length !== 1 || !one) return { found: found.length };
  // Only a table of cases stays: when, how or beside what a test ran says nothing any more once it is out.
  return { text: out(one) ? text : `${text.slice(0, one.from)}${one.root}.skip${one.how.includes("each") ? `.each${one.each}` : ""}${text.slice(one.open)}` };
}

async function textAt(dir: string, rev: string, file: string): Promise<string | null> {
  const r = await gitRun(["show", `${rev}:${file}`], dir);
  return r.exit === 0 ? r.stdout ?? r.out : null;
}
const TESTS = /[._](?:test|spec)\.[cm]?[jt]sx?$|_test\.dart$|Test\.kt$/;
const there = (dir: string, file: string) => lstatSync(path.join(dir, file), { throwIfNoEntry: false })?.isFile() ?? false;

/** Why the plan's list cannot be carried out, before a person reads it; null when it can. `base`: main, whose tests are the old ones. */
export async function retiredProblem(dir: string, base: string, list: readonly RetiredTest[], lockedPaths: readonly string[], ci: readonly string[][] = []): Promise<string | null> {
  const whole = list.filter((r) => r.test === undefined).map((r) => r.file), its = opensTo(ci, scriptsOf(dir)).filter((s) => !s.away && s.words[0] === "bun" && s.words[1] === "test").map((s) => wordsOf(s.words).files.map((f) => f.replace(/^\.\//, "")));
  // `bun test` fails when none of the files it names is there, and no agent may change the project's checks.
  const only = its.find((files) => files.length && files.every((f) => whole.includes(f)));
  if (only) return `The plan retires the whole file ${only[0]}, which the project's own check names with nothing left beside it, so that check would fail for good. Retire its tests one by one instead.`;
  for (const r of list) {
    // Read from main: an earlier plan of this run may have taken it out of the folder already.
    const was = underAny(r.file, lockedPaths) ? await textAt(dir, base, r.file) : null;
    if (was === null) return `The plan retires ${r.file}, which is no locked test this project already had.`;
    // Only a test may leave: without its snapshot, or a helper of its own, another test would pass on anything.
    if (r.test === undefined && !TESTS.test(r.file)) return `The plan retires ${r.file}, which is no locked test this project already had.`;
    if (r.test === undefined) continue;
    const s = skipTest(was, r.test);
    if (!("text" in s)) return s.found > 1 ? `The plan retires a test that ${r.file} has ${s.found} times: ${r.test}.` : `The plan retires a test that could not be found in ${r.file}: ${r.test}.`;
  }
  return null;
}

/**
 * Puts the locked tests main already had as the approved plan wants them, and no other way: every one as at `base`, then the
 * listed ones out. So doing it twice, or after an earlier plan that retired more, ends the same. Returns the files that differ
 * from `base` now. One that main itself no longer has, or has no longer in this form, needs nothing here.
 */
export async function retire(dir: string, base: string, list: readonly RetiredTest[], lockedPaths: readonly string[]): Promise<string[]> {
  if (!lockedPaths.length) return [];
  const changed = () => names(dir, "diff", "--name-only", "--no-renames", "--diff-filter=a", base, "--", ...lockedPaths);
  const before = await changed();
  if (before.length) await git(dir, "checkout", base, "--", ...before.map((f) => `:(literal)${f}`));
  for (const r of list) {
    const file = path.join(dir, r.file);
    if (!underAny(r.file, lockedPaths) || !there(dir, r.file) || (await gitRun(["cat-file", "-e", `${base}:${r.file}`], dir)).exit !== 0) continue;
    if (r.test === undefined) { rmSync(file); continue; }
    const s = skipTest(readFileSync(file, "utf8"), r.test);
    if ("text" in s) writeFileSync(file, s.text);
  }
  return changed();
}

/** Whether an old locked test is at `rev` exactly as main's own with the approved list taken out of it, so nothing else touched it. */
export async function asApproved(dir: string, base: string, rev: string, file: string, list: readonly RetiredTest[]): Promise<boolean> {
  const mine = list.filter((r) => r.file === file), now = await textAt(dir, rev, file);
  if (!mine.length) return false;
  if (mine.some((r) => r.test === undefined)) return now === null;
  let text = await textAt(dir, base, file);
  for (const r of mine) { const s = text === null ? null : skipTest(text, r.test!); if (s && "text" in s) text = s.text; }
  return now !== null && now === text;
}

/** Whether main changed since `was` what the list takes out, so nobody read what would go now. */
export async function changedSince(dir: string, was: string, now: string, list: readonly RetiredTest[]): Promise<boolean> {
  for (const r of list) {
    const [a, b] = [await textAt(dir, was, r.file), await textAt(dir, now, r.file)];
    if (b === null || a === b) continue;
    if (a === null || r.test === undefined || testText(a, r.test) !== testText(b, r.test)) return true;
  }
  return false;
}

const NAMES_MAX = 40;
/** The list with, for each whole file, the tests that leave with it, so the person who approves reads which. */
export const spelledOut = (dir: string, base: string, list: readonly RetiredTest[]): Promise<RetiredTest[]> => Promise.all(list.map(async (r) => {
  if (r.test !== undefined) return r;
  const text = (await textAt(dir, base, r.file)) ?? "", all = testNames(text), more = Math.max(0, all.length - NAMES_MAX) + nameless(text);
  return all.length || more ? { ...r, tests: all.slice(0, NAMES_MAX), ...(more ? { more } : {}) } : r;
}));

/** The list as a person and an agent read it. */
export const retiredLines = (list: readonly RetiredTest[]): string[] => list.map((r) => `${r.test === undefined ? `the whole file ${r.file}` : `"${r.test}" in ${r.file}`} (AC-${r.criterion}): ${r.reason}`);
/** The test files in the locked folders of a working copy, for the prompt. */
export function oldTests(dir: string, lockedPaths: readonly string[]): string[] {
  return lockedPaths.flatMap((l) => {
    try { return readdirSync(path.join(dir, l), { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && TESTS.test(e.name)).map((e) => path.relative(dir, path.join(e.parentPath, e.name)).replaceAll("\\", "/")); } catch { return []; }
  }).sort();
}
