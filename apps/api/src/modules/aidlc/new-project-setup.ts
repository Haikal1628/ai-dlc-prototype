/**
 * New project (F-A5, design option C): the worker's job that makes the project's folder `root/<slug>`. A copy is made
 * beside it (`.<slug>.setup-<project id>`), marked as this project's (`.git/aidlc-setup` holds the project id) and only
 * then renamed into place, so a crash leaves either nothing or a half copy the next try clears, never a second folder.
 * The starter settings are committed only while `main` has none, so a try after a crash never commits twice. Nothing is
 * pushed: the starter commit reaches the source with the first approved change (G2). No submodule is fetched and no hook
 * runs (`SAFE_GIT`). Removing touches only a folder that carries this project's mark, found again inside the root.
 */
import { BRAND } from "@starterkit/shared/brand";
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { starterConfig } from "@starterkit/shared/aidlc/new-project";
import { gitEnv, SAFE_GIT, SIGN_IN_OWNER, type Source } from "./new-project-check";

export const STARTER_MESSAGE = `chore: ${BRAND.name} starter settings`;
const MARK = path.join(".git", "aidlc-setup");
const IDENTITY = ["-c", "user.name=aidlc-orchestrator", "-c", "user.email=orchestrator@aidlc.local"];
const SETTINGS = ".aidlc/project.json";
const COPY_TIMEOUT_MS = 10 * 60_000;

type Where = { root: string; slug: string; projectId: string };
export type SetupOut = { ok: true; commit: string } | { ok: false; error: string };

let jobSignal: AbortSignal | undefined;

async function git(cwd: string, args: string[], extra: string[] = [], env: Record<string, string> = {}) {
  // A job pg-boss gave up on (expired) is aborted, so it never runs beside the next try (review I4).
  const p = Bun.spawn(["git", ...SAFE_GIT, "-c", "init.templateDir=", ...IDENTITY, ...extra, ...args], { cwd, env: gitEnv(env), stdin: "ignore", stdout: "pipe", stderr: "pipe", timeout: COPY_TIMEOUT_MS, signal: jobSignal });
  const [out, err, exit] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { ok: exit === 0, out: out.trim(), err: err.trim().split("\n").filter((l) => l.trim()).at(-1) ?? "" };
}

const isLink = (p: string) => { try { return lstatSync(p).isSymbolicLink(); } catch { return false; } };

const marked = (dir: string, projectId: string) => {
  try {
    return readFileSync(path.join(dir, MARK), "utf8").trim() === projectId;
  } catch {
    return false;
  }
};

async function copy(source: Source, dir: string): Promise<string | null> {
  const parent = path.dirname(dir);
  if (source.kind === "empty" || (source.kind === "github" && source.empty)) {
    mkdirSync(dir);
    if (!(await git(dir, ["init", "-q", "-b", "main"])).ok) return "Couldn't make a new git repository in the projects folder.";
    if (source.kind === "github" && !(await git(dir, ["remote", "add", "origin", source.url])).ok) return "Couldn't link the new repository to GitHub.";
    return null;
  }
  const from = source.kind === "folder" ? source.path : source.url;
  // The machine's GitHub sign-in only for the one owner it may read (PRD 0.74); every other copy goes without it.
  const helper = source.kind === "github" && source.owner === SIGN_IN_OWNER ? [] : ["-c", "credential.helper="];
  // One transport per source: a folder copies over the local transport only, GitHub over https only.
  const c = await git(parent, ["clone", "-q", "--branch", "main", "--no-recurse-submodules", "--", from, dir], helper, { GIT_ALLOW_PROTOCOL: source.kind === "folder" ? "file" : "https" });
  if (!c.ok) return `Couldn't copy the repository${c.err ? `: ${c.err.replace(/^fatal:\s*/, "")}` : "."}`;
  return null;
}

async function starter(dir: string): Promise<string | null> {
  const hasCommit = (await git(dir, ["rev-parse", "--verify", "--quiet", "refs/heads/main"])).ok;
  if (hasCommit && (await git(dir, ["cat-file", "-e", `refs/heads/main:${SETTINGS}`])).ok) return null;
  const entries = hasCommit
    ? (await git(dir, ["ls-tree", "refs/heads/main"])).out.split("\n").filter(Boolean).map((l) => { const [meta, name] = l.split("\t"); return { name: name!, dir: meta!.split(" ")[1] === "tree" }; })
    : [];
  let testScript = false;
  const pkg = hasCommit ? await git(dir, ["show", "refs/heads/main:package.json"]) : { ok: false, out: "" };
  if (pkg.ok) {
    try {
      testScript = typeof (JSON.parse(pkg.out) as { scripts?: { test?: unknown } }).scripts?.test === "string";
    } catch { /* not JSON: no test script */ }
  }
  // A .aidlc that is a file or a link: never write through it (review I5).
  const at = path.join(dir, ".aidlc");
  if (existsSync(at) || isLink(at)) {
    if (isLink(at) || !lstatSync(at).isDirectory()) return "The repository has a .aidlc that is not a folder. Rename or remove it in the source, then try again.";
  }
  mkdirSync(at, { recursive: true });
  if (isLink(path.join(at, "project.json"))) return "The repository's .aidlc/project.json is a link. Replace it with a file in the source, then try again.";
  writeFileSync(path.join(dir, SETTINGS), JSON.stringify(starterConfig({ testScript, entries }), null, 2) + "\n");
  if (!(await git(dir, ["add", "--", SETTINGS])).ok) return "Couldn't add the starter settings.";
  if (!(await git(dir, ["commit", "-q", "--no-verify", "-m", STARTER_MESSAGE])).ok) return "Couldn't commit the starter settings.";
  return null;
}

export async function setupRepo(source: Source, w: Where & { signal?: AbortSignal }): Promise<SetupOut> {
  jobSignal = w.signal;
  try {
    return await setupRepoIn(source, w);
  } finally {
    jobSignal = undefined;
  }
}

async function setupRepoIn(source: Source, w: Where & { signal?: AbortSignal }): Promise<SetupOut> {
  const final = path.join(w.root, w.slug), temp = path.join(w.root, `.${w.slug}.setup-${w.projectId}`);
  if (existsSync(final) && !marked(final, w.projectId)) return { ok: false, error: `A folder named ${w.slug} is already in the projects folder, and ${BRAND.name} didn't make it. Remove this project and choose another name.` };
  if (!existsSync(final)) {
    rmSync(temp, { recursive: true, force: true });
    const problem = await copy(source, temp);
    if (problem) {
      rmSync(temp, { recursive: true, force: true });
      return { ok: false, error: problem };
    }
    writeFileSync(path.join(temp, MARK), w.projectId);
    if (w.signal?.aborted) {
      rmSync(temp, { recursive: true, force: true });
      return { ok: false, error: "The setup stopped before it finished. Try again, or remove the project." };
    }
    renameSync(temp, final);
  }
  const problem = await starter(final);
  if (problem) return { ok: false, error: problem };
  const head = await git(final, ["rev-parse", "refs/heads/main"]);
  return head.ok ? { ok: true, commit: head.out } : { ok: false, error: "The new repository has no main branch." };
}

/** The job's last step for a folder on this computer: the source takes a push to its checked-out main (PRD 0.74). */
export async function allowPushToMain(src: string): Promise<boolean> {
  // The folder's own .git named, never found by searching up from it (review C2).
  return (await git(src, [`--git-dir=${path.join(src, ".git")}`, "config", "receive.denyCurrentBranch", "updateInstead"])).ok;
}

/**
 * Remove, first half: renames this project's folder aside (`.<slug>.removed-<id>`) so its name is free at once; a rename
 * that fails throws, so Remove answers an error and keeps the project (review I6). Null when there is no such folder.
 */
export function setAsideSetupFolder(w: Where): string | null {
  let realRoot: string, real: string;
  try {
    realRoot = realpathSync(w.root);
    real = realpathSync(path.join(realRoot, w.slug));
  } catch {
    return null;
  }
  if (path.dirname(real) !== realRoot || path.basename(real) !== w.slug || !marked(real, w.projectId)) return null;
  const aside = path.join(realRoot, `.${w.slug}.removed-${w.projectId}`);
  rmSync(aside, { recursive: true, force: true });
  renameSync(real, aside);
  return aside;
}

/** Remove: only `root/<slug>` itself, carrying this project's mark, resolved again inside the root; never a source. */
export async function removeSetupFolder(w: Where): Promise<boolean> {
  let realRoot: string, real: string;
  try {
    realRoot = realpathSync(w.root);
  } catch {
    return false;
  }
  rmSync(path.join(realRoot, `.${path.basename(w.slug)}.setup-${w.projectId}`), { recursive: true, force: true });
  try {
    real = realpathSync(path.join(realRoot, w.slug));
  } catch {
    return false;
  }
  if (path.dirname(real) !== realRoot || path.basename(real) !== w.slug || !marked(real, w.projectId)) return false;
  rmSync(real, { recursive: true, force: true });
  return !existsSync(real);
}
