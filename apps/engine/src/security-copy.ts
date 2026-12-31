import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { CheckException, CheckFailure } from "@starterkit/shared/aidlc/security-check";
import { gitRun } from "./git";
import { scrubbedEnv } from "./proc";

/**
 * The copy a security check reads (PRD 19.9, K-9 and K-10): the repository's history as a bare clone, and its files at one
 * commit in a folder of their own. The source is only read (`--no-hardlinks`: not even a file of its history is shared with the
 * copy, so removing the copy can't touch it), and nothing of the repository runs: no hook, no filter, no
 * submodule, and a symbolic link comes out as a small text file, so nothing in the copy leads out of it.
 */
export interface RepoSource {
  kind: "folder" | "github";
  from: string;
  /** The branch to read; left out: the repository's own default, whatever it is called. */
  branch?: string;
  /** GitHub only: this computer's own sign-in may answer. */
  signIn?: boolean;
}
export interface RepoCopy {
  /** The bare clone, which still holds every secret of the history, and the files, in a folder of their own the agent works in. */
  git: string;
  code: string;
  branch: string;
  commit: string;
  files: string[];
  /** Files of the commit that this computer could not write (a name it does not allow). */
  missing: number;
  /** Folders whose code lives in another repository. */
  submodules: string[];
  exceptions: CheckException[];
}
/** The agent works in `REVIEW`, where the files lie under `CODE`: the clone beside it is out of its reach. */
export const REVIEW = "review", CODE = "code";
export const COPY_MAX_FILES = 50_000;
const CLONE_MS = 10 * 60_000;
/** Files that tell a scanner what to leave out, and comments that do. */
export const IGNORE_FILES: readonly string[] = [".semgrepignore", ".gitleaksignore", ".gitleaks.toml"];
const IGNORE_WORDS = ["nosemgrep", "gitleaks:allow"];

/** git without the person's own settings, for everything after the clone. */
const plainEnv = () => ({ ...scrubbedEnv(), GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0" });
export const inBare = (bare: string, args: string[], cwd = bare, signal?: AbortSignal) => gitRun([`--git-dir=${bare}`, "-c", "core.bare=false", "-c", "core.longpaths=true", "-c", "core.symlinks=false", "-c", "core.autocrlf=false", ...args], cwd, 5 * 60_000, plainEnv(), { signal });
const list = (out: string | undefined) => (out ?? "").split("\0").filter(Boolean);

/** Writes files of a commit under `to`: all of them, or only the ones named. */
export async function writeTree(bare: string, commit: string, to: string, only?: readonly string[], signal?: AbortSignal): Promise<string[]> {
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  const index = `${to}.index`, env = { ...plainEnv(), GIT_INDEX_FILE: index };
  const g = (args: string[], input?: string) => gitRun([`--git-dir=${bare}`, `--work-tree=${to}`, "-c", "core.bare=false", "-c", "core.longpaths=true", "-c", "core.symlinks=false", "-c", "core.autocrlf=false", ...args], to, 10 * 60_000, env, { signal, input });
  try {
    if ((await g(["read-tree", commit])).exit !== 0) return [];
    // One name this system can't write must not stop the others, so git's own exit code says nothing here.
    if (only) await g(["checkout-index", "-f", "-q", "-z", "--stdin"], only.map((f) => `${f}\0`).join(""));
    else await g(["checkout-index", "-a", "-f", "-q"]);
    return (only ?? list((await g(["ls-files", "-z"])).stdout)).filter((f) => existsSync(path.join(to, f)));
  } finally { rmSync(index, { force: true }); }
}

export async function copyRepo(s: RepoSource, dir: string, signal?: AbortSignal): Promise<RepoCopy | { failure: CheckFailure }> {
  const bare = path.join(dir, "repo.git"), code = path.join(dir, REVIEW, CODE);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const env = { ...scrubbedEnv(), GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never", GIT_ALLOW_PROTOCOL: s.kind === "folder" ? "file" : "https" };
  const got = await gitRun([
    ...(s.kind === "github" && s.signIn ? [] : ["-c", "credential.helper="]), "-c", "core.askPass=",
    "clone", "-q", "--bare", "--no-hardlinks", "--single-branch", "--no-tags", "--template=", ...(s.branch ? ["--branch", s.branch] : []), "--", s.from, bare,
  ], dir, CLONE_MS, env, { signal });
  if (got.exit !== 0) return { failure: "copy" };
  const at = await inBare(bare, ["rev-parse", "--verify", "--quiet", "HEAD^{commit}"]);
  if (at.exit !== 0) return { failure: "empty" };
  const commit = at.stdout!.trim(), branch = (await inBare(bare, ["symbolic-ref", "--short", "HEAD"])).stdout!.trim();
  const entries = list((await inBare(bare, ["ls-tree", "-r", "-z", commit], bare, signal)).stdout).map((l) => { const [meta, f] = l.split("\t") as [string, string]; return { mode: meta.split(" ")[0]!, f }; });
  if (!entries.length) return { failure: "empty" };
  if (entries.length > COPY_MAX_FILES) return { failure: "tooLarge" };
  const submodules = entries.filter((e) => e.mode === "160000").map((e) => e.f), named = entries.length - submodules.length;
  const files = await writeTree(bare, commit, code, undefined, signal);
  const words = await inBare(bare, ["grep", "-I", "-l", "-z", "-F", ...IGNORE_WORDS.flatMap((w) => ["-e", w]), commit], bare, signal);
  const exceptions: CheckException[] = [
    ...files.filter((f) => IGNORE_FILES.includes(path.posix.basename(f))).map((f) => ({ file: f, what: path.posix.basename(f) })),
    ...list(words.stdout).map((f) => ({ file: f.slice(commit.length + 1), what: IGNORE_WORDS.join(", ") })).filter((e) => !IGNORE_FILES.includes(path.posix.basename(e.file))),
  ];
  for (const f of files) if (IGNORE_FILES.includes(path.posix.basename(f))) rmSync(path.join(code, f), { force: true });
  return { git: bare, code, branch, commit, files: files.filter((f) => !IGNORE_FILES.includes(path.posix.basename(f))), missing: named - files.length, submodules, exceptions };
}

/** One file as a commit has it; null: it can't be read. */
export async function fileAt(bare: string, commit: string, file: string, signal?: AbortSignal): Promise<string | null> {
  const r = await inBare(bare, ["show", `${commit}:${file}`], bare, signal);
  return r.exit === 0 ? r.stdout ?? null : null;
}

/** Where a secret stands in a file, as the scanner says it. */
export interface SecretSpot { file: string; line: number; endLine: number; column: number; endColumn: number }
/** The scanner's columns are one too high after a file's first line, so a little more than it names is blanked. */
const SLACK = 2;
/** A secret's own characters, a few short at its ends since the columns are not exact: only to look for it elsewhere, never to be kept or shown. */
export function heartOf(text: string, s: SecretSpot): string {
  const lines = text.split("\n").slice(s.line - 1, s.endLine), last = lines.length - 1;
  return lines.map((l, i) => l.slice(i ? 0 : s.column - 1, i === last ? Math.max(0, s.endColumn - SLACK) : undefined).replace(/\r$/, "")).join("\n");
}
/**
 * Blanks secrets in the copy, so no scanner message, prompt or report can hold one. The line breaks and quotes stay, so the
 * file still reads as code. On the same lines every long unbroken word goes too: a second secret beside the first may not be named.
 */
export function blankSecrets(code: string, spots: readonly SecretSpot[]): void {
  for (const file of new Set(spots.map((s) => s.file))) {
    const at = path.join(code, file);
    if (!existsSync(at)) continue;
    const lines = readFileSync(at, "utf8").split("\n");
    for (const s of spots) if (s.file === file) for (let n = s.line; n <= Math.min(s.endLine, lines.length); n++) {
      const l = lines[n - 1]!, from = n === s.line ? s.column - 1 : 0, to = n === s.endLine ? s.endColumn : l.length, before = Math.max(0, from - SLACK);
      // Around it only letters and digits go: the sign that ends the statement is no part of the secret.
      const around = (t: string) => t.replace(/[A-Za-z0-9]/g, "x");
      lines[n - 1] = (l.slice(0, before) + around(l.slice(before, from)) + l.slice(from, to).replace(/[^\s"'`]/g, "x") + around(l.slice(to, to + SLACK)) + l.slice(to + SLACK)).replace(/[A-Za-z0-9+/_=-]{20,}/g, (w) => "x".repeat(w.length));
    }
    writeFileSync(at, lines.join("\n"));
  }
}

const ENV_FILE = /(^|\/)\.env(\.[^/]+)?$/i, ENV_SAMPLE = /\.(example|sample|template|dist|defaults?)$/i;
/** Environment files in the repository that hold values, blanked too: a password in one is often too short for the scanner. */
export function blankEnvFiles(code: string, files: readonly string[]): { file: string; line: number }[] {
  const out: { file: string; line: number }[] = [];
  for (const file of files) {
    if (!ENV_FILE.test(file) || ENV_SAMPLE.test(file)) continue;
    const lines = readFileSync(path.join(code, file), "utf8").split("\n"), set = /^(\s*(?:export\s+)?[\w.]+\s*[=:]\s*)(\S.*)$/;
    const first = lines.findIndex((l) => set.test(l));
    // Whatever is no setting may be the rest of a value over several lines.
    writeFileSync(path.join(code, file), lines.map((l) => (/^\s*(#|$)/.test(l) ? l.replace(/[^\s#]/g, "x") : set.test(l) ? l.replace(set, "$1x") : "x")).join("\n"));
    if (first >= 0) out.push({ file, line: first + 1 });
  }
  return out;
}
