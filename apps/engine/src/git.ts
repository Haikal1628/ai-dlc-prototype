import { createHash } from "node:crypto";
import { existsSync, readFileSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { scrubbedEnv, sh, type Ran, type ShOptions } from "./proc";

/**
 * What every git call of the engine sets, over the project's own config and the person's. No hook runs: one that refuses (a
 * linter before a commit) would stop every request, and one that changes files would change what was checked; a project's
 * checks are its `ci` commands. No signing, which may ask a person for a password. And a patch names its files with a/ and
 * b/, as the engine reads it, an accented name as people write it.
 */
const OWN = ["core.quotePath=false", "core.hooksPath=/dev/null", "core.fsmonitor=false", "commit.gpgSign=false", "tag.gpgSign=false", "diff.noprefix=false", "diff.mnemonicPrefix=false"]
  .flatMap((x) => ["-c", x]);
/** A patch as git itself writes it, whatever program the person set to show or convert one. */
export const PLAIN = ["--no-color", "--no-ext-diff", "--no-textconv"];

/** git in `dir`, whatever its answer; the one way the engine starts it. */
export const gitRun = (args: string[], dir: string, timeoutMs = 120_000, env: Record<string, string> = scrubbedEnv(), o: ShOptions = {}): Promise<Ran> =>
  sh(["git", ...OWN, ...args], dir, timeoutMs, env, o);
/** git in `dir`; throws with the command and its output when git fails. */
export async function git(dir: string, ...args: string[]): Promise<Ran> {
  const r = await gitRun(args, dir);
  if (r.exit !== 0) throw new Error(`git ${args.join(" ")} failed (${r.exit}): ${r.out.trim()}`);
  return r;
}
/**
 * The file names a git command lists (`command` and its own options), each as it is on disk: git's ordinary output quotes a
 * name with an accent, another script or a quote in it, and a list read from that names files that are not there.
 */
export const names = async (dir: string, command: "diff" | "ls-files" | "ls-tree", ...args: string[]): Promise<string[]> =>
  ((await git(dir, command, "-z", ...args)).stdout ?? "").split("\0").filter(Boolean);
/**
 * Before a git command that shows or counts a change: which files are text is read from `.gitattributes` as it was at `rev`,
 * never as the change has it. One line there (`*.ts -diff`) would hide all of its code from whoever judges it.
 */
export const attrsAt = (rev: string): string => `--attr-source=${rev}`;
/** Lines added and removed per file of a diff from `base` (`args`: to what, when that is not the working copy); 0 for a binary file. */
export async function lineCounts(dir: string, base: string, ...args: string[]): Promise<{ path: string; added: number; removed: number }[]> {
  return ((await git(dir, attrsAt(base), "diff", "--numstat", "--no-renames", "-z", base, ...args)).stdout ?? "").split("\0").filter(Boolean).map((row) => {
    const [added, removed, ...file] = row.split("\t") as [string, string, ...string[]];
    return { path: file.join("\t"), added: Number(added) || 0, removed: Number(removed) || 0 };
  });
}
/**
 * The sha256 of a file as git holds it (`at`: "HEAD:file", or ":file" for what is staged), byte for byte; null when it holds
 * none. Never of the file on disk: git may write that one with other line ends.
 */
export async function blobHash(dir: string, at: string): Promise<string | null> {
  const p = Bun.spawn(["git", ...OWN, "cat-file", "blob", at], { cwd: dir, windowsHide: true, env: scrubbedEnv(), stdin: "ignore", stdout: "pipe", stderr: "ignore", timeout: 120_000 });
  const [bytes, exit] = await Promise.all([new Response(p.stdout).bytes(), p.exited]);
  return exit === 0 ? createHash("sha256").update(bytes).digest("hex") : null;
}
export const head = async (dir: string) => (await git(dir, "rev-parse", "HEAD")).out.trim();
/** The Orchestrator's own identity: every commit on a run branch is made by it, never by an agent. */
export const ORCHESTRATOR = ["-c", "user.name=aidlc-orchestrator", "-c", "user.email=orchestrator@aidlc.local"];

/** Where git keeps a worktree's own state (`.git/worktrees/<name>`); null for a repository's own folder, or none. */
export function stateDir(dir: string): string | null {
  const link = path.join(dir, ".git");
  if (!statSync(link, { throwIfNoEntry: false })?.isFile()) return null;
  const to = /^gitdir: (.+?)\s*$/m.exec(readFileSync(link, "utf8"))?.[1];
  return to ? path.resolve(dir, to) : null;
}
/** A worktree whose making was cut off (the computer went off): git keeps it locked until every file is there. */
export function halfMade(dir: string): boolean {
  const state = stateDir(dir);
  return state !== null && existsSync(path.join(state, "locked"));
}
/** Takes a worktree whose folder is gone off git's list, also one whose making was cut off, which a prune alone keeps. */
export async function forgetWorktree(repo: string, dir: string): Promise<void> {
  await gitRun(["worktree", "unlock", dir], repo);
  await gitRun(["worktree", "prune"], repo);
}
/** Older than this, a lock was left behind: no git command of the engine's holds one so long. */
const LEFT_BEHIND_MS = 60_000;
/**
 * A git process that was cut off (the computer went off, its time ran out) leaves its lock files, and every later git
 * command there fails until someone deletes them by hand. In a worktree only the engine works in they go here, with the
 * locks of its branch and of main. A younger one is given its minute first: a git may still be ending after its parent did.
 */
export async function freeLocks(dir: string, branch: string, leftMs = LEFT_BEHIND_MS): Promise<void> {
  const state = stateDir(dir);
  if (!state) return;
  const until = Date.now() + leftMs, heads = path.join(state, "..", "..", "refs", "heads");
  for (const lock of [path.join(state, "index.lock"), path.join(state, "HEAD.lock"), path.join(heads, `${branch}.lock`), path.join(heads, "main.lock")]) {
    for (let at; (at = statSync(lock, { throwIfNoEntry: false })?.mtimeMs) !== undefined; await Bun.sleep(200)) {
      if (Date.now() >= Math.min(at + leftMs, until)) { rmSync(lock, { force: true }); break; }
    }
  }
}
/** The files that were moved or renamed between two commits, by their new name: a move is no new code. */
export async function movedFiles(dir: string, from: string, to: string): Promise<Map<string, string>> {
  const r = await gitRun(["diff", "-M", "--diff-filter=R", "--name-status", "-z", `${from}..${to}`], dir), parts = (r.stdout ?? "").split("\0"), out = new Map<string, string>();
  if (r.exit === 0) for (let i = 0; i + 2 < parts.length; i += 3) out.set(parts[i + 2]!, parts[i + 1]!);
  return out;
}
