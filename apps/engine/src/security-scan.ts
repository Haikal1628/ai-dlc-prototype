import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Severity } from "@starterkit/shared/aidlc/run";
import type { CheckLibrary, CheckPlace, CheckScan, FindingKind, PersonNeed, UncheckedPart } from "@starterkit/shared/aidlc/security-check";
import { scrubbedEnv, sh, type Ran, type ShOptions } from "./proc";
import { blankEnvFiles, blankSecrets, fileAt, heartOf, type SecretSpot } from "./security-copy";

/**
 * The scanners of a security check (PRD 19.9, K-2 and K-7): programs, not AI, with the engine's own settings
 * (`rules/semgrep.yml`, `rules/gitleaks.toml`); what the repository tells them to skip is read all the same. A scanner that
 * is not installed, fails or runs out of time says so in `unchecked`; it never reads as "nothing found". Nothing is installed here.
 */
export interface Raw {
  keys: string[];
  kind: FindingKind;
  rule: string;
  level: Severity;
  /** The scanner's own words, in English, never a line of the code. */
  message: string;
  fix: string;
  places: CheckPlace[];
  tool: string;
  refs: string[];
  exempted: boolean;
  library: CheckLibrary | null;
  needs: PersonNeed | null;
}
export interface ScanOut { raw: Raw[]; unchecked: UncheckedPart[]; scan: CheckScan }
/** How a scanner is started; a test gives answers of its own. `which` null: not installed. */
export interface Scanners { which: (name: "semgrep" | "gitleaks") => string | null; run: (cmd: string[], cwd: string, timeoutMs: number, env: Record<string, string>, o: ShOptions) => Promise<Ran> }
export const realScanners: Scanners = { which: (name) => Bun.which(name), run: sh };

const RULES = path.resolve(import.meta.dir, "../rules");
/** How many files of the history are read to tell an earlier secret from the one still there. */
const HISTORY_READS = 500;
const CODE_MS = 20 * 60_000, SECRETS_MS = 10 * 60_000, VERSION_MS = 60_000;
export const keyOf = (...parts: string[]): string => createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 32);
const slash = (f: string) => f.replaceAll("\\", "/").replace(/^\.\//, "");
const json = (s: string | undefined): unknown => { try { return JSON.parse((s ?? "").trim()); } catch { return null; } };
const text = (x: unknown): string => (typeof x === "string" ? x : "");
const texts = (x: unknown): string[] => (Array.isArray(x) ? x : x === undefined ? [] : [x]).filter((y): y is string => typeof y === "string");
async function versionOf(s: Scanners, bin: string, arg: string, signal?: AbortSignal): Promise<string | null> {
  // Semgrep asks the internet for a newer version of itself first, and without one it waits for minutes.
  const r = await s.run([bin, arg], RULES, VERSION_MS, { ...scrubbedEnv(), SEMGREP_ENABLE_VERSION_CHECK: "0" }, { signal });
  return /\d+\.\d+\.\d+/.exec(r.stdout ?? "")?.[0] ?? null;
}
const missing = (step: CheckScan["step"], tool: string): ScanOut => ({ raw: [], unchecked: [{ step, why: "notInstalled", what: tool, files: null }], scan: { step, state: "unchecked", tool: null, version: null, ms: 0 } });
const stateOf = (unchecked: readonly UncheckedPart[], ran: boolean): CheckScan["state"] => (!ran ? "unchecked" : unchecked.length ? "partly" : "done");

// ---------------------------------------------------------------- secrets

interface Leak { rule: string; about: string; spot: SecretSpot; commit: string }
function leaksOf(r: Ran, cwd: string): Leak[] | null {
  const list = r.exit === 0 ? json(r.stdout) : null;
  if (!Array.isArray(list)) return null;
  return (list as Record<string, unknown>[]).map((x) => ({
    rule: text(x.RuleID), about: text(x.Description), commit: text(x.Commit),
    spot: { file: slash(path.isAbsolute(text(x.File)) ? path.relative(cwd, text(x.File)) : text(x.File)), line: Number(x.StartLine) || 1, endLine: Number(x.EndLine) || Number(x.StartLine) || 1, column: Number(x.StartColumn) || 1, endColumn: Number(x.EndColumn) || 1 },
  }));
}
/** Always redacted: the value never leaves the scanner's own process. */
const leakArgs = (bin: string, what: "dir" | "git", target: string, more: string[] = []) =>
  [bin, what, "--no-banner", "--no-color", "--log-level", "error", "--redact=100", "--config", path.join(RULES, "gitleaks.toml"), "--ignore-gitleaks-allow", "--report-format", "json", "--report-path", "-", "--exit-code", "0", ...more, target];

/** `blanked`: every secret the scanner knows is out of the copy, checked by running it once more; only then may an agent read the copy. */
export interface SecretsOut extends ScanOut { blanked: boolean }

/** A rule the scanner guesses with, instead of a form only one kind of key has. */
const GUESSED = /generic|curl-auth|high-entropy/;
/**
 * Secrets in the files and in the history (`git` null: not in it; `log`: the commits to read, all without it). It then blanks them in the copy, so
 * this runs before anything else reads it.
 */
export async function scanSecrets(s: Scanners, c: { git: string | null; code: string; files: readonly string[]; log?: string }, signal?: AbortSignal): Promise<SecretsOut> {
  const bin = s.which("gitleaks"), t0 = performance.now(), TOOL = "Gitleaks";
  if (!bin) return { ...missing("secrets", TOOL), blanked: false };
  const o = { signal }, env = scrubbedEnv(), unchecked: UncheckedPart[] = [];
  // Its own folder: the scanner also looks for an ignore file where it is started.
  const at = `${c.code}.scan`;
  mkdirSync(at, { recursive: true });
  try {
    const [version, here, past] = await Promise.all([versionOf(s, bin, "version", signal), s.run(leakArgs(bin, "dir", c.code), at, SECRETS_MS, env, o), c.git === null ? null : s.run(leakArgs(bin, "git", c.git, c.log ? ["--log-opts", c.log] : []), at, SECRETS_MS, env, o)]);
    signal?.throwIfAborted();
    const now = leaksOf(here, c.code), then = past && c.git ? leaksOf(past, c.git) : [];
    if (!now) return { raw: [], blanked: false, unchecked: [{ step: "secrets", why: here.stopped ? "timeout" : "failed", what: TOOL, files: null }], scan: { step: "secrets", state: "unchecked", tool: TOOL, version, ms: Math.round(performance.now() - t0) } };
    if (!then) unchecked.push({ step: "secrets", why: past!.stopped ? "timeout" : "failed", what: "git history", files: null });
    const found = new Map<string, Raw>(), allowed = (l: Leak) => /gitleaks:allow/.test(readFileSync(path.join(c.code, l.spot.file), "utf8").split("\n")[l.spot.line - 1] ?? "");
    const add = (l: Leak, place: CheckPlace, exempted: boolean, key = keyOf("secret", l.rule, l.spot.file)) => {
      const was = found.get(key);
      if (was) { was.exempted &&= exempted; if (!was.places.some((p) => p.line === place.line && p.commit === place.commit)) was.places.push(place); return; }
      found.set(key, { keys: [key], kind: "secret", rule: l.rule, level: GUESSED.test(l.rule) ? "Medium" : "High", message: l.about, fix: "", places: [place], tool: TOOL, refs: ["CWE-798"], exempted, library: null, needs: "rotateSecret" });
    };
    for (const l of now) if (existsSync(path.join(c.code, l.spot.file))) add(l, { file: l.spot.file, line: l.spot.line, commit: null }, allowed(l));
    const inCode = new Set(found.keys());
    // Gone from the files: whoever has the repository can still read it. A file that holds one now may have held another before it, a
    // finding of its own; the one it holds now is in the history too and says nothing new. One request's change (`log`) is
    // compared with what was there before it, so there the file's own finding is enough.
    const hearts = new Map<string, string[]>(), read = new Map<string, string | null>();
    if (then && !c.log) for (const l of now) if (existsSync(path.join(c.code, l.spot.file))) hearts.set(l.spot.file, [...(hearts.get(l.spot.file) ?? []), heartOf(readFileSync(path.join(c.code, l.spot.file), "utf8"), l.spot)]);
    for (const l of then ?? []) {
      const place = { file: l.spot.file, line: l.spot.line, commit: l.commit.slice(0, 12) };
      if (!inCode.has(keyOf("secret", l.rule, l.spot.file))) { add(l, place, false); continue; }
      if (c.log) continue;
      const at = `${l.commit}:${l.spot.file}`;
      if (!read.has(at)) read.set(at, read.size < HISTORY_READS ? await fileAt(c.git!, l.commit, l.spot.file, signal) : null);
      const lines = read.get(at)?.split("\n").slice(l.spot.line - 1, l.spot.endLine).map((x) => x.replace(/\r$/, "")).join("\n");
      // What could not be read is told, not taken for the one still there.
      if (lines === undefined || !hearts.get(l.spot.file)?.some((h) => h && lines.includes(h))) add(l, place, false, keyOf("secret", l.rule, l.spot.file, "history"));
    }
    blankSecrets(c.code, now.map((l) => l.spot));
    for (const e of blankEnvFiles(c.code, c.files)) {
      if ([...found.values()].some((r) => r.places.some((p) => p.file === e.file && p.commit === null))) continue;
      const key = keyOf("secret", "env-file", e.file);
      found.set(key, { keys: [key], kind: "secret", rule: "env-file", level: "Medium", message: "A settings file with values is in the repository, where keys and passwords do not belong.", fix: "", places: [{ file: e.file, line: e.line, commit: null }], tool: TOOL, refs: ["CWE-538"], exempted: false, library: null, needs: "rotateSecret" });
    }
    const again = leaksOf(await s.run(leakArgs(bin, "dir", c.code), at, SECRETS_MS, env, o), c.code);
    return { raw: [...found.values()], unchecked, blanked: again?.length === 0, scan: { step: "secrets", state: stateOf(unchecked, true), tool: TOOL, version, ms: Math.round(performance.now() - t0) } };
  } finally { rmSync(at, { recursive: true, force: true }); }
}

// ---------------------------------------------------------------- code

/** Languages by file ending. `rules`: Semgrep's public list has a real set for it; the others are named as not checked. */
const LANGUAGES: Record<string, { ext: readonly string[]; rules: boolean }> = {
  "JavaScript": { ext: ["js", "jsx", "mjs", "cjs"], rules: true }, "TypeScript": { ext: ["ts", "tsx", "mts", "cts"], rules: true }, "Python": { ext: ["py"], rules: true },
  "Java": { ext: ["java"], rules: true }, "Go": { ext: ["go"], rules: true }, "PHP": { ext: ["php"], rules: true }, "Ruby": { ext: ["rb", "erb"], rules: true }, "C#": { ext: ["cs"], rules: true },
  "Kotlin": { ext: ["kt", "kts"], rules: true }, "Scala": { ext: ["scala"], rules: true }, "Terraform": { ext: ["tf"], rules: true }, "Solidity": { ext: ["sol"], rules: true },
  "C": { ext: ["c", "h"], rules: false }, "C++": { ext: ["cpp", "cc", "cxx", "hpp", "hh"], rules: false }, "Rust": { ext: ["rs"], rules: false }, "Swift": { ext: ["swift"], rules: false }, "Dart": { ext: ["dart"], rules: false },
  "Objective-C": { ext: ["m", "mm"], rules: false }, "Elixir": { ext: ["ex", "exs"], rules: false }, "Clojure": { ext: ["clj", "cljs"], rules: false }, "Lua": { ext: ["lua"], rules: false }, "Perl": { ext: ["pl", "pm"], rules: false },
  "R": { ext: ["r"], rules: false }, "Shell": { ext: ["sh", "bash", "ps1"], rules: false }, "SQL": { ext: ["sql"], rules: false }, "Haskell": { ext: ["hs"], rules: false }, "Erlang": { ext: ["erl"], rules: false }, "Vue": { ext: ["vue"], rules: false },
  "Svelte": { ext: ["svelte"], rules: false }, "Visual Basic": { ext: ["vb", "bas"], rules: false }, "Groovy": { ext: ["groovy"], rules: false }, "COBOL": { ext: ["cbl", "cob"], rules: false }, "Delphi": { ext: ["pas"], rules: false },
  "Zig": { ext: ["zig"], rules: false }, "Nim": { ext: ["nim"], rules: false }, "F#": { ext: ["fs", "fsx"], rules: false }, "OCaml": { ext: ["ml", "mli"], rules: false }, "Julia": { ext: ["jl"], rules: false },
  "Fortran": { ext: ["f", "for", "f77", "f90", "f95", "f03", "f08"], rules: false }, "Ada": { ext: ["adb", "ads"], rules: false }, "Assembly": { ext: ["asm", "s"], rules: false }, "Crystal": { ext: ["cr"], rules: false },
};
const LANGUAGE_OF = new Map(Object.entries(LANGUAGES).flatMap(([name, l]) => l.ext.map((e) => [e, { name, rules: l.rules }] as const)));
export const languageOf = (f: string) => LANGUAGE_OF.get(path.posix.extname(f).slice(1).toLowerCase());
/** Other people's code put into the repository: its weaknesses are a library's, not this app's. Named as not checked. */
const BUNDLED = /(^|\/)(node_modules|bower_components|vendor|third_party|Pods)\/|\.min\.(js|css)$/;
const MAX_BYTES = 1_000_000;

/** Its own words for how bad and how likely; a rule that says neither has only its severity. */
function levelOf(severity: string, m: Record<string, unknown>): Severity {
  const impact = text(m.impact).toUpperCase(), likely = text(m.likelihood).toUpperCase();
  if (impact === "HIGH") return likely === "LOW" ? "Medium" : "High";
  if (impact === "MEDIUM") return likely === "LOW" ? "Low" : "Medium";
  if (impact === "LOW") return "Low";
  return ({ CRITICAL: "Critical", HIGH: "High", ERROR: "High", MEDIUM: "Medium", WARNING: "Medium" } as Record<string, Severity>)[severity] ?? "Low";
}

/**
 * The code itself, with Semgrep's public security rules and the engine's own. Without the internet the public rules can't be
 * fetched: the engine's own still run, and the report says so. No usage data is sent. `files`: only these are read (K-7).
 */
export async function scanCode(s: Scanners, code: string, files: readonly string[], signal?: AbortSignal): Promise<ScanOut> {
  const TOOL = "Semgrep", bin = s.which("semgrep"), t0 = performance.now();
  if (!bin) return missing("code", TOOL);
  const unchecked: UncheckedPart[] = [], not = (why: UncheckedPart["why"], what: string, n: number | null) => unchecked.push({ step: "code", why, what, files: n });
  const bundled = files.filter((f) => BUNDLED.test(f)), own = files.filter((f) => !BUNDLED.test(f)), without = new Map<string, number>();
  for (const f of own) { const l = languageOf(f); if (l && !l.rules) without.set(l.name, (without.get(l.name) ?? 0) + 1); }
  for (const [name, n] of [...without].sort((a, b) => b[1] - a[1])) not("language", name, n);
  if (bundled.length) not("bundled", [...new Set(bundled.map((f) => BUNDLED.exec(f)![2] ?? `*.min.${BUNDLED.exec(f)![3]}`))].join(", "), bundled.length);
  const ignore = path.join(code, ".semgrepignore");
  // Its built-in list of what to skip holds test folders and more; this one replaces it.
  writeFileSync(ignore, "node_modules/\nbower_components/\nvendor/\nthird_party/\nPods/\n*.min.js\n*.min.css\n");
  const env = { ...scrubbedEnv(), PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8" };
  const scan = (packs: string[]) => s.run([
    bin, "scan", "--metrics=off", "--disable-version-check", "--json", "--quiet", "--disable-nosem", "--no-git-ignore", "--jobs", "2", "--max-memory", "2000", "--timeout", "10", "--max-target-bytes", String(MAX_BYTES),
    ...packs.flatMap((p) => ["--config", p]), ".",
  ], code, CODE_MS, env, { signal });
  const read = (r: Ran) => { const j = json(r.stdout) as { results?: unknown; errors?: unknown } | null; return (r.exit === 0 || r.exit === 1) && Array.isArray(j?.results) ? j as { results: Record<string, unknown>[]; errors: Record<string, unknown>[] } : null; };
  try {
    const mine = path.join(RULES, "semgrep.yml"), version = await versionOf(s, bin, "--version", signal);
    let r = await scan([mine, "p/default"]), got = read(r);
    if (!got && !r.stopped) { r = await scan([mine]); got = read(r); if (got) not("offline", "semgrep.dev", null); }
    signal?.throwIfAborted();
    if (!got) return { raw: [], unchecked: [{ step: "code", why: r.stopped ? "timeout" : "failed", what: TOOL, files: null }, ...unchecked], scan: { step: "code", state: "unchecked", tool: TOOL, version, ms: Math.round(performance.now() - t0) } };
    const broken = new Set((got.errors ?? []).flatMap((e) => { const f = slash(text(e.path)); return f && languageOf(f) ? [f] : []; }));
    for (const f of own) if (languageOf(f)?.rules && Bun.file(path.join(code, f)).size > MAX_BYTES) broken.add(f);
    for (const f of [...broken].slice(0, 20)) not("unreadable", f, 1);
    if (broken.size > 20) not("unreadable", TOOL, broken.size - 20);
    const texted = new Map<string, string[]>(), linesOf = (f: string) => { let l = texted.get(f); if (!l) texted.set(f, l = readFileSync(path.join(code, f), "utf8").split("\n")); return l; };
    const found = new Map<string, Raw>(), seen = new Set<string>();
    for (const x of got.results) {
      const extra = (x.extra ?? {}) as Record<string, unknown>, m = (extra.metadata ?? {}) as Record<string, unknown>, file = slash(text(x.path));
      if (text(m.category) !== "security") continue;
      const line = Number((x.start as { line?: unknown })?.line) || 1, end = Number((x.end as { line?: unknown })?.line) || line, rule = text(x.check_id).split(".").at(-1)!;
      const refs = texts(m.cwe).flatMap((c) => /^CWE-\d+/.exec(c)?.[0] ?? []), at = linesOf(file), here = at.slice(line - 1, end).map((l) => l.trim()).join("\n");
      // Two rules that say the same of the same line are one finding.
      const spot = `${file}:${line}:${refs[0] ?? rule}`;
      if (seen.has(spot)) continue;
      seen.add(spot);
      const same = keyOf("code", refs[0] ?? rule, file, here), exempted = /nosem/.test(`${/^\s*(\/\/|#|\/\*|<!--)/.test(at[line - 2] ?? "") ? at[line - 2] : ""}\n${here}`), was = found.get(same);
      if (was) { was.places.push({ file, line, commit: null }); was.exempted &&= exempted; continue; }
      found.set(same, { keys: [same], kind: "code", rule, level: levelOf(text(extra.severity), m), message: text(extra.message).replace(/\s+/g, " ").trim(), fix: "", places: [{ file, line, commit: null }], tool: TOOL, refs, exempted, library: null, needs: null });
    }
    return { raw: [...found.values()], unchecked, scan: { step: "code", state: stateOf(unchecked, true), tool: TOOL, version, ms: Math.round(performance.now() - t0) } };
  } finally { rmSync(ignore, { force: true }); }
}
