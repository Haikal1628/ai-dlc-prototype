import { existsSync, readFileSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { sh, type Ran } from "./proc";

/** git in `dir`; throws with the command and its output when git fails. */
export async function git(dir: string, ...args: string[]): Promise<Ran> {
  const r = await sh(["git", ...args], dir);
  if (r.exit !== 0) throw new Error(`git ${args.join(" ")} failed (${r.exit}): ${r.out.trim()}`);
  return r;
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
  await sh(["git", "worktree", "unlock", dir], repo);
  await sh(["git", "worktree", "prune"], repo);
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
