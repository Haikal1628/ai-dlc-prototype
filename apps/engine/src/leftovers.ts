import { lstat, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { git, gitRun, names, ORCHESTRATOR } from "./git";
import { scrubbedEnv } from "./proc";

/**
 * What git does not show the gate: files the project's .gitignore leaves out (`dist/`, `.env`, a package folder). Left in a
 * run's folder they take part in its checks and are in no change, so a check could be green on something main never gets.
 */

/** Folders a package manager fills. They stay between the steps: installing again costs minutes. */
const PACKAGES = ["node_modules", ".venv", "venv", "vendor"];
export const isPackages = (entry: string) => PACKAGES.includes(path.posix.basename(entry));

/** What git ignores in `dir`: single files, and a folder with nothing else in it as one name that ends in a slash. */
export const ignoredIn = (dir: string): Promise<string[]> => names(dir, "ls-files", "--others", "--ignored", "--exclude-standard", "--directory");

/** Throws away every ignored file of a run's own folder but installed packages. One a program still holds open stays until the next step. */
export async function cleanIgnored(dir: string): Promise<void> {
  await gitRun(["clean", "-q", "-ffdx", ...PACKAGES.flatMap((p) => ["-e", p])], dir);
}

/**
 * Puts what a run keeps in git even where the project's .gitignore leaves it out (`.*`, or a test folder): the run's own
 * documents, and the acceptance tests. Else a plan would be approved whose tests nobody holds and no check runs.
 */
export async function holdIgnored(dir: string, lockedPaths: readonly string[] = []): Promise<void> {
  const left = (await names(dir, "ls-files", "--others", "--ignored", "--exclude-standard", "--", ".aidlc/runs", ...lockedPaths))
    .filter((f) => f.startsWith(".aidlc/runs/") || /[._](?:test|spec)\.[cm]?[jt]sx?$|_test\.dart$|Test\.kt$/.test(f));
  for (let i = 0; i < left.length; i += 100) await git(dir, "add", "-f", "--", ...left.slice(i, i + 100).map((f) => `:(literal)${f}`));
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
  "Gemfile.lock": "Gemfile", "Cargo.lock": "Cargo.toml", "pubspec.lock": "pubspec.yaml", "go.sum": "go.mod",
};

/** Of `files`, the lock files of a package list this run changed since `base`: one beside it, or above it, where several packages of one repository share it. */
async function ownLocks(dir: string, base: string, head: string, files: readonly string[]): Promise<string[]> {
  const changed = await names(dir, "diff", "--name-only", `${base}..${head}`);
  return files.filter((f) => {
    const from = LOCKS[path.posix.basename(f)], dir = path.posix.dirname(f), lists = path.posix.basename(f) === "pnpm-lock.yaml" ? [from, "pnpm-workspace.yaml"] : [from];
    return from !== undefined && changed.some((c) => lists.includes(path.posix.basename(c)) && (dir === "." || c.startsWith(`${dir}/`)));
  });
}

/**
 * The version to start the app from in the checks that need it running: `head` with the lock files the install just wrote. They
 * reach the branch only once every check is green, and a start command that installs exactly what the lock file says (`bun install
 * --frozen-lockfile`) refuses a package list that is ahead of it: no agent could ever repair that. A commit on no branch; `head`
 * itself when there is nothing to add. `more`: files the Orchestrator put in the project's format, which go to the branch too.
 */
export async function withLocks(dir: string, base: string, head: string, more: readonly string[] = []): Promise<string> {
  const locks = [...await ownLocks(dir, base, head, await names(dir, "ls-files", "--others", "--modified", "--deduplicate", "--exclude-standard")), ...more];
  const there = (await Promise.all(locks.map(async (f) => ((await lstat(path.join(dir, f)).catch(() => null))?.isFile() ? f : null)))).filter((f) => f !== null);
  if (!there.length) return head;
  // An index of its own: the folder's is left as it is.
  const tmp = await mkdtemp(path.join(tmpdir(), "aidlc-index-")), env = { ...scrubbedEnv(), GIT_INDEX_FILE: path.join(tmp, "index") };
  const run = async (...args: string[]) => {
    const r = await gitRun(args, dir, 120_000, env);
    if (r.exit !== 0) throw new Error(`git ${args[0]} failed (${r.exit}): ${r.out.trim()}`);
    return (r.stdout ?? r.out).trim();
  };
  try {
    await run("read-tree", head);
    await run("add", "--", ...there.map((f) => `:(literal)${f}`));
    const tree = await run("write-tree");
    if (tree === (await git(dir, "rev-parse", `${head}^{tree}`)).out.trim()) return head;
    return await run(...ORCHESTRATOR, "commit-tree", tree, "-p", head, "-m", "What the checks add to the change");
  } finally {
    await rm(tmp, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  }
}

/**
 * Puts a run's folder back to `head` after the project's checks ran in it: what they left (reports, snapshots, reformatted
 * code) is no agent's change and passed no gate. One kind stays when they were green: the lock file beside a package list
 * this run changed since `base`. No agent can write it, and without it main would name packages it holds no versions of.
 */
export async function afterChecks(dir: string, base: string, head: string, green: boolean): Promise<void> {
  // Packages the project's .gitignore forgot: tens of thousands of files git would read first, to throw them away after.
  for (const f of await names(dir, "ls-files", "--others", "--exclude-standard", "--directory")) {
    if (f.endsWith("/") && path.posix.basename(f) === "node_modules") await rm(path.join(dir, f), { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  }
  await git(dir, "add", "-A");
  const keep = green ? await ownLocks(dir, base, head, await names(dir, "diff", "--cached", "--name-only", "--no-renames", "--diff-filter=AM", head)) : [];
  const stays = keep.map((f) => `:(literal)${f}`);
  // Set aside as git objects, not by name: the reset would take them.
  const tree = stays.length ? (await git(dir, "write-tree")).out.trim() : null;
  await git(dir, "reset", "-q", "--hard", head);
  await git(dir, "clean", "-q", "-fd");
  if (tree) await git(dir, "checkout", tree, "--", ...stays);
}
