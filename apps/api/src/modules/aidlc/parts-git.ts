/**
 * Parts in the target repository (PRD 0.85; contract 0.79 §3.1): read `.aidlc/project.json` as `main` holds it and commit
 * a new `areas` list on `main` without touching the working copy, which may sit on a run branch. Git plumbing on a
 * private index, then `update-ref` with the old tip, so a `main` that moved meanwhile refuses instead of losing a commit.
 * Never this repository: the caller resolves the path inside the repositories root (`resolveRepo`).
 */
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { lastRunOf } from "@starterkit/shared/aidlc/events";
import { SAFE_GIT } from "./new-project-check";

const IDENTITY = ["-c", "user.name=aidlc-orchestrator", "-c", "user.email=orchestrator@aidlc.local"];
const FILE = ".aidlc/project.json";

async function git(dir: string, args: string[], o: { stdin?: string; env?: Record<string, string> } = {}) {
  const env = { PATH: process.env.PATH ?? "", SYSTEMROOT: process.env.SYSTEMROOT ?? "", HOME: process.env.HOME ?? process.env.USERPROFILE ?? "", GIT_TERMINAL_PROMPT: "0", ...o.env };
  const p = Bun.spawn(["git", ...SAFE_GIT, ...IDENTITY, ...args], { cwd: dir, env, stdin: o.stdin === undefined ? "ignore" : new Blob([o.stdin]), stdout: "pipe", stderr: "pipe", timeout: 30_000 });
  const [out, err, exit] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { exit, out: out.trim(), err: err.trim() };
}

export interface RepoSettings { raw: Record<string, unknown>; builderPaths: string[]; sharedPaths: string[] }
const strs = (x: unknown): string[] => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string") : []);

/** The settings as `main` holds them; null when the repository has no `main` or no settings file. */
export async function readSettings(dir: string): Promise<RepoSettings | null> {
  const r = await git(dir, ["show", `refs/heads/main:${FILE}`]);
  if (r.exit !== 0) return null;
  try {
    const raw = JSON.parse(r.out) as Record<string, unknown>;
    return { raw, builderPaths: strs(raw.builderPaths), sharedPaths: strs(raw.sharedPaths) };
  } catch {
    return null;
  }
}

/** The top folders under the Builder's paths on `main` ("src/admin/"), for a suggestion from the code; [] for an empty repository. */
export async function topFolders(dir: string, builderPaths: readonly string[]): Promise<string[]> {
  const out: string[] = [];
  for (const b of builderPaths) {
    const r = await git(dir, ["ls-tree", "-z", "-d", "--name-only", `refs/heads/main:${b}`]); // -z: git quotes "résumé" else
    if (r.exit === 0) out.push(...r.out.split("\0").filter(Boolean).map((n) => `${b}${n}/`));
  }
  return out;
}

/** The highest run number `main` already holds, 0 for none: a repository the AI worked in before brings its runs along. */
export async function lastRunOnMain(dir: string): Promise<number> {
  const r = await git(dir, ["ls-tree", "-d", "--name-only", "refs/heads/main:.aidlc/runs"]);
  return r.exit === 0 ? lastRunOf(r.out) : 0;
}

export type Written = { ok: true; commit: string; changed: boolean } | { ok: false; error: string };

/**
 * Commit `areas` into `main`'s project.json. The same areas a second time change nothing and answer main's tip, so a
 * retry after a crash between the commit and the database is a no-op.
 */
export async function writeAreas(dir: string, areas: readonly { id: string; name: string; paths: readonly string[] }[], message: string): Promise<Written> {
  const old = await git(dir, ["rev-parse", "--verify", "refs/heads/main"]);
  if (old.exit !== 0) return { ok: false, error: "The project's repository has no main branch." };
  const cur = await readSettings(dir);
  if (!cur) return { ok: false, error: "The project's repository has no readable .aidlc/project.json on main." };
  const { areas: _old, ...rest } = cur.raw;
  const next = areas.length ? { ...rest, areas: areas.map((a) => ({ id: a.id, name: a.name, paths: [...a.paths] })) } : rest;
  if (JSON.stringify(next) === JSON.stringify(cur.raw)) return { ok: true, commit: old.out, changed: false };
  const blob = await git(dir, ["hash-object", "-w", "--stdin"], { stdin: `${JSON.stringify(next, null, 2)}\n` });
  if (blob.exit !== 0) return { ok: false, error: "Git could not store the new settings." };
  const index = path.join(tmpdir(), `aidlc-parts-${Bun.randomUUIDv7()}.index`);
  try {
    const env = { GIT_INDEX_FILE: index };
    const steps = [
      await git(dir, ["read-tree", "refs/heads/main"], { env }),
      await git(dir, ["update-index", "--add", "--cacheinfo", `100644,${blob.out},${FILE}`], { env }),
    ];
    if (steps.some((s) => s.exit !== 0)) return { ok: false, error: "Git could not prepare the commit." };
    const tree = await git(dir, ["write-tree"], { env });
    const commit = tree.exit === 0 ? await git(dir, ["commit-tree", tree.out, "-p", old.out, "-m", message]) : tree;
    if (commit.exit !== 0) return { ok: false, error: "Git could not make the commit." };
    const moved = await git(dir, ["update-ref", "refs/heads/main", commit.out, old.out]);
    if (moved.exit !== 0) return { ok: false, error: "main changed while the parts were being written. Try again." };
    // A working copy on main takes the new file, so it does not show as changed.
    const on = await git(dir, ["symbolic-ref", "-q", "HEAD"]);
    if (on.out === "refs/heads/main") await git(dir, ["checkout", "-q", "refs/heads/main", "--", FILE]);
    return { ok: true, commit: commit.out, changed: true };
  } finally {
    rmSync(index, { force: true });
  }
}
