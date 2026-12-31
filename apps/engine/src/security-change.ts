import { existsSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { replaceFile } from "./proc";
import type { RunState, Severity } from "@starterkit/shared/aidlc/run";
import { mayWriteCode, type WriteRules } from "@starterkit/shared/aidlc/writable";
import type { CheckPlace, FixFinding, SecurityFixes, UncheckedPart } from "@starterkit/shared/aidlc/security-check";
import type { CiCommand } from "./ci";
import { git, gitRun, names } from "./git";
import { IGNORE_FILES, writeTree } from "./security-copy";
import { isRunFile } from "./project";
import { compareVersions, isLibraryFile, scanLibraries, type Osv } from "./security-libraries";
import { cleanText } from "./security-review";
import type { Zap } from "./security-live";
import { scanCode, scanSecrets, type Raw, type Scanners, type SecretsOut } from "./security-scan";

/**
 * The scanners of the Security menu on one request's change (PRD 19.9, K-5 to K-7): after green CI, before QA, without AI.
 * Only what this change brought in counts: the same scanners read the same files as they were before it, and what they saw
 * there already is nobody's fault here. They read copies of the files; the working folder is not touched.
 */
export interface ChangeScanners { scanners: Scanners; osv: Osv; /** Looks at the running app too (`security-live.ts`); none: that is left out. */ zap?: Zap }
/** One weakness the change brought in, as the reviewers and the log get it: never a line of the code. */
export interface NewFinding { level: Severity; kind: Raw["kind"]; says: string; places: CheckPlace[]; refs: string[]; tool: string }
export interface ChangeFound {
  found: NewFinding[];
  /** A request that fixes a report's findings: the ones a scanner still sees, and the ones no scanner can tell, by their ids. */
  still: string[];
  untold: string[];
  /** Those of both that only a person can close, by their ids. */
  byHand?: string[];
}
export const SCAN_COMMAND = "security scan";
const LIST_MAX = 30, SAYS_MAX = 300;
/** Medium and up: what calls the Security Engineer. */
export const heavy = (f: { level: Severity }): boolean => f.level !== "Low";
const at = (p: CheckPlace | undefined) => (p ? `${p.file}${p.line ? `:${p.line}` : ""}` : "");

/** What tells a scanner to look away never reaches it. */
const skips = (f: string) => IGNORE_FILES.includes(path.posix.basename(f));

interface Tree { dir: string; commit: string; files: string[] }
/** Everything under `dir`, which is gone at the end. */
async function scan(repo: string, dir: string, s: ChangeScanners, o: { base: string; head: string; fixes?: readonly FixFinding[]; signal?: AbortSignal }) {
  const store = path.resolve(repo, (await git(repo, "rev-parse", "--git-common-dir")).out.trim());
  // A renamed file is read under its new name on both sides, so moving code brings nothing in.
  const rows = ((await git(repo, "diff", "-z", "-M", "--no-ext-diff", "--name-status", o.base, o.head)).stdout ?? "").split("\0"), was = new Map<string, string>(), gone: string[] = [];
  for (let n = 0; rows[n]; ) {
    const kind = rows[n++]![0]!, from = rows[n++]!, to = kind === "R" || kind === "C" ? rows[n++]! : from;
    if (kind === "D") gone.push(from); else if (!isRunFile(to)) was.set(to, from);
  }
  const there = new Set(await names(repo, "ls-tree", "-r", "--name-only", o.head)), before = new Set(await names(repo, "ls-tree", "-r", "--name-only", o.base));
  const asked = (o.fixes ?? []).filter((f) => !f.gone), places = asked.flatMap((f) => f.places.map((p) => p.file));
  const libraries = asked.some((f) => f.kind === "library") || [...was.keys(), ...gone].some(isLibraryFile);
  const only = [...new Set([...was.keys(), ...places, ...(libraries ? [...there].filter(isLibraryFile) : [])])].filter((f) => there.has(f) && !skips(f));
  const tree = async (name: string, commit: string, files: string[]): Promise<Tree> => ({ dir: path.join(dir, name), commit, files: await writeTree(store, commit, path.join(dir, name), files, o.signal) });
  const now = await tree("now", o.head, only);
  const secretsOf = (t: Tree) => scanSecrets(s.scanners, { git: t === now && o.base !== o.head ? store : null, code: t.dir, files: t.files, log: `${o.base}..${o.head}` }, o.signal);
  let old: Promise<{ t: Tree; secrets: SecretsOut }> | null = null;
  // Its secrets are blanked too before anything else reads it: a line is the same to the code scanner only when both sides are.
  const past = () => (old ??= (async () => {
    const from = new Map(only.map((f) => [f, was.get(f) ?? f] as const)), t = await tree("before", o.base, [...new Set([...from.values(), ...(libraries ? [...before].filter(isLibraryFile) : [])])].filter((f) => before.has(f) && !skips(f)));
    for (const [to, f] of from) if (to !== f && existsSync(path.join(t.dir, f)) && !existsSync(path.join(t.dir, to))) {
      mkdirSync(path.dirname(path.join(t.dir, to)), { recursive: true });
      replaceFile(path.join(t.dir, f), path.join(t.dir, to));
      t.files = t.files.map((x) => (x === f ? to : x));
    }
    return { t, secrets: await secretsOf(t) };
  })());
  const seen: Raw[] = [], found: Raw[] = [], unchecked: UncheckedPart[] = [], ran = new Set<string>(), leaked: Raw[] = [];
  let blanked = true, looked = 0, missed = 0;
  const code = (t: Tree) => scanCode(s.scanners, t.dir, t.files, o.signal), libs = (t: Tree) => scanLibraries(t.dir, t.files, s.osv, o.signal);
  const steps = [
    { step: "secrets", here: async () => { const x = await secretsOf(now); blanked = x.blanked; return x; }, then: async () => (await past()).secrets },
    { step: "code", here: () => code(now), then: async () => code((await past()).t) },
    { step: "libraries", here: () => libs(now), then: async () => libs((await past()).t) },
  ];
  for (const { step, here, then } of steps) {
    o.signal?.throwIfAborted();
    // Nothing of its kind changed: nothing new, and nothing to look for.
    if (!now.files.length || (step === "libraries" && !libraries)) { ran.add(step); continue; }
    const a = await here(), inFiles = a.raw.filter((x) => x.places.some((p) => !p.commit));
    // Only in a commit of this request, no longer in its files: no change can take it back.
    leaked.push(...a.raw.filter((x) => x.places.every((p) => p.commit)));
    unchecked.push(...a.unchecked);
    if (a.scan.state === "unchecked") { missed++; continue; }
    looked++;
    seen.push(...inFiles);
    ran.add(step);
    if (o.base === o.head || !inFiles.length) continue;
    const b = await then();
    if (b.scan.state === "unchecked") {
      // What was there before can't be told from what is new, so nothing is called new, and that is said.
      unchecked.push(...b.unchecked.filter((u) => !unchecked.some((v) => Bun.deepEquals(u, v))));
      continue;
    }
    const had = new Map<string, number>();
    for (const x of b.raw) for (const k of x.keys) had.set(k, x.places.length);
    found.push(...inFiles.filter((x) => x.keys.some((k) => (had.get(k) ?? 0) < (x.kind === "library" ? 1 : x.places.filter((p) => !p.commit).length))));
  }
  return { seen, found, unchecked, leaked, ran, blanked, looked, missed };
}

/** Whether a scanner still sees a finding that was to be fixed; null: no scanner can tell. */
function stillThere(f: FixFinding, seen: readonly Raw[], ran: ReadonlySet<string>): boolean | null {
  if (!f.keys.length || f.places.every((p) => p.commit)) return null;
  if (!ran.has({ secret: "secrets", code: "code", library: "libraries" }[f.kind])) return null;
  const same = seen.filter((x) => x.keys.some((k) => f.keys.includes(k)));
  // A version that holds every fix there is: what is left of it has no fixed version yet.
  if (f.library) return f.library.fixedIn === null ? null : same.some((x) => x.library?.name === f.library!.name && compareVersions(x.library.version ?? "0", f.library!.fixedIn!) < 0);
  return same.length > 0;
}

const shown = (x: Raw, blanked: boolean): NewFinding =>
  ({ level: x.level, kind: x.kind, says: cleanText((blanked || x.kind !== "code" ? x.message : x.rule).replace(/\s+/g, " "), SAYS_MAX), places: x.places.filter((p) => !p.commit).slice(0, 5), refs: x.refs.slice(0, 5), tool: x.tool });
/** One line per finding, for the reviewers and the log. */
export const findingLine = (f: NewFinding) => `${f.level}: ${f.says} (${[f.places.map(at).join(", "), f.refs.join(", "), f.tool].filter(Boolean).join("; ")})`;
/** Whether all of a finding is in files the gate lets no agent change; places the report only counted may be anywhere. */
export const onlyByHand = (f: Pick<FixFinding, "places" | "morePlaces">, may: WriteRules): boolean => {
  const files = f.places.filter((p) => !p.commit);
  return !f.morePlaces && files.length > 0 && files.every((p) => !mayWriteCode(p.file, may));
};
const WHY: Record<UncheckedPart["why"], string> = {
  notInstalled: "it is not installed on this computer", failed: "it failed", timeout: "it ran out of time", offline: "it could not be reached", language: "there are no rules for this language", noLockfile: "it does not say which versions are used",
  packageManager: "this check can't read it", unreadable: "it could not be read", tooMany: "there were too many", bundled: "other people's code, copied in", notChosen: "nobody asked for it", secretsOpen: "a secret could not be blanked", aiOff: "AI is switched off",
};
const notChecked = (u: readonly UncheckedPart[]) => [...new Set(u.map((x) => `NOTE Not checked for security: ${x.what ?? { secrets: "secrets", code: "the code", libraries: "the libraries", review: "the review" }[x.step]}, because ${WHY[x.why]}.`))].slice(0, 10);

export interface ScanOfChange { command: CiCommand; security: ChangeFound }
/**
 * `judge`: the Security Engineer is on this project's runs, so what may be a false alarm is that agent's to weigh. A secret or a
 * library that was to be fixed and is still there is no matter of judgement: the work goes back at once. One in a file no agent may
 * change (`may`) goes back to nobody: it is said to be open, and a person's to do.
 */
export async function scanChange(o: { repo: string; dir: string; base: string; head: string; use: ChangeScanners; fixes?: SecurityFixes; may: WriteRules; judge: boolean; signal?: AbortSignal }): Promise<ScanOfChange> {
  const t0 = performance.now();
  try {
    const x = await scan(o.repo, o.dir, o.use, { base: o.base, head: o.head, signal: o.signal, ...(o.fixes ? { fixes: o.fixes.findings } : {}) });
    const asked = (o.fixes?.findings ?? []).filter((f) => !f.gone), told = asked.map((f) => ({ f, is: stillThere(f, x.seen, x.ran) }));
    const still = told.filter((t) => t.is), untold = told.filter((t) => t.is === null), found = x.found.map((r) => shown(r, x.blanked)), bad = found.filter(heavy);
    // Where the scanners see it now decides, not where the report did: a key that is also in ordinary code goes back.
    const hand = told.filter((t) => { const now = x.seen.filter((r) => r.keys.some((k) => t.f.keys.includes(k))).flatMap((r) => r.places); return t.is !== false && onlyByHand(now.length ? { places: now, morePlaces: 0 } : t.f, o.may); });
    const back = still.filter((t) => !hand.includes(t) && (t.f.kind !== "code" || !o.judge)), fresh = o.fixes && !o.judge ? bad : [];
    const line = (f: FixFinding) => `${f.id} ${f.title} (${at(f.places[0])})`;
    const said = [
      ...(asked.length ? [`Of the ${asked.length} findings to fix, ${told.filter((t) => t.is === false).length} ${told.filter((t) => t.is === false).length === 1 ? "is" : "are"} gone on a second scan.`] : []),
      found.length ? `The change brings in ${found.length} new: ${found.slice(0, LIST_MAX).map(findingLine).join("\n")}` : !x.looked ? (x.missed ? "No scanner could run." : "This change has nothing for the scanners to read.") : `The scanners${x.missed ? " that ran" : ""} see nothing new in this change.`,
      ...notChecked(x.unchecked),
      ...untold.filter((t) => !hand.includes(t)).map((t) => `NOTE No scanner can tell whether ${line(t.f)} is fixed: read the code.`),
      ...still.filter((t) => !back.includes(t) && !hand.includes(t)).map((t) => `NOTE A scanner still sees ${line(t.f)}: the Security Engineer decides.`),
      ...x.leaked.slice(0, 5).map((r) => `NOTE A secret this request wrote in ${r.places[0]!.file} and took out again stays in its history: its owner has to replace it.`),
      ...hand.map((t) => `NOTE Still open, not fixed by this change: ${line(t.f)}. No agent may change that file. A person has to ${t.f.kind === "secret" ? "take it out of git and replace the keys in it" : "see to it"}.`),
      ...back.map((t) => `PROBLEM Still there: ${line(t.f)}. ${t.f.fix}`.trim()), ...fresh.map((f) => `PROBLEM New: ${findingLine(f)}`),
    ];
    return { command: { command: SCAN_COMMAND, exit: back.length || fresh.length ? 1 : 0, ms: Math.max(1, Math.round(performance.now() - t0)), tail: said.join("\n") }, security: { found, still: still.map((t) => t.f.id), untold: untold.map((t) => t.f.id), byHand: hand.map((t) => t.f.id) } };
  } catch (e) {
    if (o.signal?.aborted) throw e;
    // A scan that breaks says nothing about the change, and is said to be no clean one.
    return { command: { command: SCAN_COMMAND, exit: 0, ms: Math.max(1, Math.round(performance.now() - t0)), tail: "NOTE The security scan broke off, so nothing of this change was checked by it." }, security: { found: [], still: [], untold: (o.fixes?.findings ?? []).filter((f) => !f.gone).map((f) => f.id) } };
  } finally { rmSync(o.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
}

/**
 * The findings a request was made for, looked at once more where the code went on since the report (K-6): the ones a scanner no
 * longer sees are marked gone. Null: nothing could be told, so all of them stand.
 */
export async function lookAgain(o: { repo: string; dir: string; at: string; use: ChangeScanners; fixes: SecurityFixes; signal?: AbortSignal }): Promise<{ fixes: SecurityFixes; gone: FixFinding[]; untold: FixFinding[] } | null> {
  try {
    const known = (await gitRun(["cat-file", "-e", `${o.fixes.commit}^{commit}`], o.repo)).exit === 0;
    const x = await scan(o.repo, o.dir, o.use, { base: o.at, head: o.at, fixes: o.fixes.findings, signal: o.signal });
    // A file that moved is another place to the scanners: not seen there any more is then not the same as fixed.
    const moved = known ? new Set(await names(o.repo, "diff", "--name-only", "--diff-filter=D", "--no-renames", o.fixes.commit, o.at)) : null;
    const is = o.fixes.findings.map((f) => ({ f, still: moved && !f.places.some((p) => moved.has(p.file)) ? stillThere(f, x.seen, x.ran) : null }));
    return { fixes: { ...o.fixes, findings: is.map(({ f, still }) => (still === false ? { ...f, gone: true as const } : f)) }, gone: is.filter((y) => y.still === false).map((y) => y.f), untold: is.filter((y) => y.still === null).map((y) => y.f) };
  } catch (e) {
    if (o.signal?.aborted) throw e;
    return null;
  } finally { rmSync(o.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
}

const placesOf = (f: FixFinding) => `${f.places.slice(0, 5).map(at).join(", ")}${f.places.length + f.morePlaces > 5 ? ` and ${f.places.length + f.morePlaces - 5} more` : ""}`;
/** The findings a request fixes, for every agent's prompt. */
export function fixesText(r: Pick<RunState, "fixes">, seen?: ChangeFound): string[] {
  return (r.fixes?.findings ?? []).filter((f) => !f.gone).map((f) => [
    `- ${f.id} (${f.level}, ${f.kind}) ${f.title}`, `  Where: ${placesOf(f)}${f.refs.length ? `. Known as ${f.refs.join(", ")}` : ""}`, ...(f.effect ? [`  What somebody could do: ${f.effect}`] : []), ...(f.fix ? [`  Advice: ${f.fix}`] : []),
    ...(f.byHand ? ["  A person's to do: no agent may change that file. It stays open whatever this change does."] : []),
    ...(f.needs === "rotateSecret" ? ["  Taking it out of the code does not make it safe again: its owner has to replace it. Say so where people read it."] : f.needs === "majorUpgrade" ? ["  The fixed version is a new major version: read what changed in it."] : []),
    ...(seen ? [`  Second scan: ${seen.still.includes(f.id) ? "a scanner still sees it" : seen.untold.includes(f.id) ? "no scanner can tell" : "gone"}`] : []),
  ].join("\n"));
}
