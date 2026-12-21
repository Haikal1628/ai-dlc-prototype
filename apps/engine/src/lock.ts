import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { git } from "./git";

/**
 * One merge at a time per repository (kontrak-agent-0.79 section 2, pesanan B1). The lock is a folder in the repository's
 * common git folder, so every engine on the repository shares it, its worktrees included; `mkdir` either makes it or fails,
 * never both. The holder writes its PID in it. A lock nobody holds any more is taken over; nothing is ever stopped by name.
 */
export async function lockPath(dir: string): Promise<string> {
  const common = (await git(dir, "rev-parse", "--git-common-dir")).out.trim();
  return path.join(path.resolve(dir, common), "aidlc-merge.lock");
}

/** Longer than any merge holds the lock (a merge and a push of at most 5 minutes): past it the holder is gone, whatever its PID. */
export const LOCK_MAX_AGE_MS = 10 * 60_000;

const alive = (pid: number): boolean => {
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === "EPERM"; }
};
/**
 * A lock nobody holds any more: older than LOCK_MAX_AGE_MS (its PID may have been given to another process since), its PID
 * gone (a process that died while merging), or no PID after a minute (a crash right after mkdir).
 */
function stale(p: string): boolean {
  let age: number;
  try { age = Date.now() - statSync(p).mtimeMs; } catch { return false; }
  if (age > LOCK_MAX_AGE_MS) return true;
  try {
    const pid = Number(readFileSync(path.join(p, "pid"), "utf8"));
    return Number.isSafeInteger(pid) && pid > 0 ? !alive(pid) : age > 60_000;
  } catch {
    return age > 60_000;
  }
}
/**
 * Takes a stale lock out of the way by renaming it first: only one waiter's rename succeeds, so two waiters that both saw
 * it stale never both go on to take the lock, and the one that lost never deletes the winner's fresh lock.
 */
function clear(p: string): boolean {
  const aside = `${p}.stale-${process.pid}-${Date.now()}`;
  try { renameSync(p, aside); } catch { return false; }
  rmSync(aside, { recursive: true, force: true });
  return true;
}

export interface LockOptions { pollMs?: number; waitMs?: number }

export async function withMergeLock<T>(dir: string, f: () => Promise<T>, o: LockOptions = {}): Promise<T> {
  const p = await lockPath(dir), poll = o.pollMs ?? 200, until = Date.now() + (o.waitMs ?? 30 * 60_000);
  for (;;) {
    try {
      mkdirSync(p);
      break;
    } catch (e) {
      // EPERM: Windows refuses a folder that is still being deleted; wait like for one that exists.
      const code = (e as NodeJS.ErrnoException).code;
      if (code !== "EEXIST" && code !== "EPERM") throw e;
      // A takeover that failed (Windows keeps a folder another program has open) waits for the next poll like any wait,
      // so the loop never spins and the deadline still holds.
      if (code === "EEXIST" && stale(p) && clear(p)) continue;
      if (Date.now() > until) throw new Error("Another merge on this repository did not finish in time.");
      await new Promise((r) => setTimeout(r, poll));
    }
  }
  try {
    writeFileSync(path.join(p, "pid"), String(process.pid));
    return await f();
  } finally {
    rmSync(p, { recursive: true, force: true });
  }
}
