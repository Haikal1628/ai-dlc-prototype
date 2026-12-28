import { lstat, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { git, gitRun, names } from "./git";

/**
 * What git does not show the gate: files the project's .gitignore leaves out (`dist/`, `.env`, a package folder). Left in a
 * run's folder they take part in its checks and are in no change, so a check could be green on something main never gets.
 */

/** Folders a package manager fills. They stay between the steps: installing again costs minutes. */
const PACKAGES = ["node_modules", ".venv", "venv", "vendor"];
const isPackages = (entry: string) => PACKAGES.includes(path.posix.basename(entry));

/** What git ignores in `dir`: single files, and a folder with nothing else in it as one name that ends in a slash. */
export const ignoredIn = (dir: string): Promise<string[]> => names(dir, "ls-files", "--others", "--ignored", "--exclude-standard", "--directory");

/** Throws away every ignored file of a run's own folder but installed packages. One a program still holds open stays until the next step. */
export async function cleanIgnored(dir: string): Promise<void> {
  await gitRun(["clean", "-q", "-ffdx", ...PACKAGES.flatMap((p) => ["-e", p])], dir);
}

/**
 * Now, by the clock files are stamped with: the system's timer tick, which runs some milliseconds behind `Date.now()`, so a
 * file written right after `Date.now()` can look older than it.
 */
export async function fileClock(): Promise<number> {
  const probe = await mkdtemp(path.join(tmpdir(), "aidlc-clock-"));
  try { return (await lstat(probe)).mtimeMs; } finally { await rm(probe, { recursive: true, force: true }); }
}

/** Whether a file under `dir` was written at `since` or later. A link is not followed: what it leads to is listed where it lies. */
async function writtenSince(dir: string, since: number): Promise<boolean> {
  const inside = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const found = await Promise.all(inside.map(async (e) => {
    const at = path.join(dir, e.name);
    if (e.isDirectory()) return writtenSince(at, since);
    return e.isFile() && ((await lstat(at).catch(() => null))?.mtimeMs ?? 0) >= since;
  }));
  return found.includes(true);
}

/**
 * Throws away what an agent wrote where git does not look, and names it. `had`: what was ignored there before its step, which
 * began at `since` (`fileClock`). In a run's own folder (`own`) installed packages an agent wrote in go whole, for the project's checks to
 * install again; in a person's working copy only files that were not there before go.
 */
export async function dropIgnored(dir: string, had: readonly string[], since: number, own: boolean): Promise<string[]> {
  const now = await ignoredIn(dir), fresh = now.filter((f) => !had.includes(f));
  if (own) for (const f of now) if (had.includes(f) && f.endsWith("/") && isPackages(f) && (await writtenSince(path.join(dir, f), since))) fresh.push(f);
  for (const f of fresh) await rm(path.join(dir, f), { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  return fresh.filter((f) => !fresh.some((x) => x !== f && x.startsWith(f)));
}

/** A package manager's record of the exact versions, and the file it is made from. */
const LOCKS: Record<string, string> = {
  "bun.lock": "package.json", "bun.lockb": "package.json", "package-lock.json": "package.json", "npm-shrinkwrap.json": "package.json", "yarn.lock": "package.json",
  "pnpm-lock.yaml": "package.json", "composer.lock": "composer.json", "poetry.lock": "pyproject.toml", "uv.lock": "pyproject.toml", "Pipfile.lock": "Pipfile",
  "Gemfile.lock": "Gemfile", "Cargo.lock": "Cargo.toml", "go.sum": "go.mod",
};

/**
 * Puts a run's folder back to `head` after the project's checks ran in it: what they left (reports, snapshots, reformatted
 * code) is no agent's change and passed no gate. One kind stays when they were green: the lock file beside a package list
 * this run changed since `base`. No agent can write it, and without it main would name packages it holds no versions of.
 */
export async function afterChecks(dir: string, base: string, head: string, green: boolean): Promise<void> {
  const changed = green ? await names(dir, "diff", "--name-only", `${base}..${head}`) : [];
  await git(dir, "add", "-A");
  const keep = (await names(dir, "diff", "--cached", "--name-only", "--no-renames", "--diff-filter=AM", head)).filter((f) => {
    const from = LOCKS[path.posix.basename(f)];
    return from !== undefined && changed.includes(path.posix.join(path.posix.dirname(f), from));
  });
  const stays = keep.map((f) => `:(literal)${f}`);
  // Set aside as git objects, not by name: the reset would take them.
  const tree = stays.length ? (await git(dir, "write-tree")).out.trim() : null;
  await git(dir, "reset", "-q", "--hard", head);
  await git(dir, "clean", "-q", "-fd");
  if (tree) await git(dir, "checkout", tree, "--", ...stays);
}
