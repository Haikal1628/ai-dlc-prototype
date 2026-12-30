/**
 * New project (F-A5, PRD 0.74 "Project baru", design option C): the quick check before anything is made. It reads, never
 * writes: a problem is a 400 under the field, a taken name a 409, and the project's folder, space and job are made only
 * after it passes. It stays well inside the web's 10 s: GitHub gets one or two `ls-remote` calls of at most 6 s each and
 * the folder checks are local. Git never asks for anything (GIT_TERMINAL_PROMPT=0, GCM_INTERACTIVE=never), reads only
 * over https, and runs with hooks and the file-system monitor off, since a source folder's own config is not trusted.
 */
import { BRAND } from "@starterkit/shared/brand";
import { existsSync, lstatSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import { type Location, problemText, SIGN_IN_OWNER } from "@starterkit/shared/aidlc/new-project";
import type { FigmaChoice } from "@starterkit/shared/aidlc/figma";
import { NEW_APP_AGENTS } from "@starterkit/shared/aidlc/settings";
import { repoPathProblem } from "./rules";

export { SIGN_IN_OWNER };
/** The whole check's budget, every git call together, well inside the web's 10 s (review I2). */
const CHECK_BUDGET_MS = 8_000;

export type Source =
  | { kind: "empty" }
  | { kind: "github"; url: string; owner: string; repo: string; empty: boolean }
  | { kind: "folder"; path: string };
/** Begins without code: started empty, or a GitHub repository with nothing in it yet. */
export const isNewApp = (s: Source): s is Extract<Source, { kind: "empty" }> | (Extract<Source, { kind: "github" }> & { empty: true }) =>
  s.kind === "empty" || (s.kind === "github" && s.empty);
/**
 * What a new app's project starts with (Alvien, 28 Dec 2026): the UI/UX Designer and Figma on. Any other project keeps the
 * settings' own defaults (Figma not asked yet), and whoever manages the project may change them later.
 */
export const newAppSettings = (s: Source) => (isNewApp(s) ? { agentRoles: [...NEW_APP_AGENTS], figma: "on" satisfies FigmaChoice } : {});
export type Checked = { ok: true; source: Source } | { ok: false; code: "bad_request" | "duplicate"; problem: string };
/** `git ls-remote` of a GitHub address; `signIn` lets the machine's credential helper answer. */
export type LsRemote = (url: string, signIn: boolean, deadline?: number) => Promise<{ ok: boolean; out: string }>;

const NO_PROMPT = { GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never", GIT_ALLOW_PROTOCOL: "https" };
/** The settings every git call here runs with: no hooks, no file-system monitor, no signing, nothing a repository's config may start. */
export const SAFE_GIT = ["-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", "-c", "commit.gpgSign=false", "-c", "core.askPass=", "-c", "protocol.allow=never", "-c", "protocol.https.allow=always", "-c", "protocol.file.allow=always"];

export function gitEnv(extra: Record<string, string> = {}): Record<string, string> {
  return { PATH: process.env.PATH ?? "", SYSTEMROOT: process.env.SYSTEMROOT ?? "", HOME: process.env.HOME ?? process.env.USERPROFILE ?? "", USERPROFILE: process.env.USERPROFILE ?? "", APPDATA: process.env.APPDATA ?? "", LOCALAPPDATA: process.env.LOCALAPPDATA ?? "", ...NO_PROMPT, ...extra };
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * One git call that ends by `deadline`. On Windows the timeout kills git.exe only, and a helper it started may keep the
 * pipe open, so past the deadline the answer is "not ok" without waiting for the pipe.
 */
async function git(cwd: string, args: string[], deadline = Date.now() + CHECK_BUDGET_MS) {
  const left = deadline - Date.now();
  if (left <= 0) return { ok: false, out: "" };
  const p = Bun.spawn(["git", ...SAFE_GIT, ...args], { cwd, windowsHide: true, env: gitEnv(), stdin: "ignore", stdout: "pipe", stderr: "ignore", timeout: left });
  const done = Promise.all([new Response(p.stdout).text(), p.exited]).then(([out, exit]) => ({ ok: exit === 0, out: out.trim() }));
  return Promise.race([done, sleep(left + 250).then(() => { p.kill(); return { ok: false, out: "" }; })]);
}

export const lsRemote: LsRemote = (url, signIn, deadline) =>
  // An empty credential.helper clears every helper the machine set, so a first try never uses its sign-in.
  git(process.cwd(), [...(signIn ? [] : ["-c", "credential.helper="]), "ls-remote", "--symref", "--", url], deadline);

const slash = (p: string) => p.replaceAll("\\", "/");
const bad = (problem: string): Checked => ({ ok: false, code: "bad_request", problem });

function inside(child: string, parent: string): boolean {
  const rel = path.relative(parent, child);
  return !rel || !(rel.startsWith("..") || path.isAbsolute(rel));
}

/**
 * The folder checks alone, also run again by the setup job right before it copies (review I3). `anyBranch`: a security check
 * reads the folder's own default branch, whatever it is called (PRD 19.9, K-12), so it needs no main.
 */
export async function checkFolder(input: string, root: string, appRoot: string, deadline = Date.now() + CHECK_BUDGET_MS, anyBranch = false): Promise<Checked> {
  let real: string;
  try {
    real = realpathSync(input);
  } catch {
    return bad(problemText("noFolder"));
  }
  if (!statSync(real).isDirectory()) return bad(problemText("isFile"));
  const app = repoPathProblem(real, appRoot);
  if (app) return bad(problemText("appRepo", { app: BRAND.name }));
  if (existsSync(root) && inside(real, realpathSync(root))) return bad(problemText("inRoot", { app: BRAND.name }));
  // A worktree, or a .git file pointing elsewhere, shares another repository's store: copying it, and later letting it take
  // pushes to main, would reach that repository, maybe this app's own (review C2). Only a folder with its own .git folder.
  let own = false;
  try {
    own = lstatSync(path.join(real, ".git")).isDirectory();
  } catch { /* no .git at all: told below */ }
  const same = (a: string | undefined, b: string) => { try { return !!a && slash(realpathSync(a)).toLowerCase() === slash(realpathSync(b)).toLowerCase(); } catch { return false; } };
  const top = await git(real, ["rev-parse", "--path-format=absolute", "--show-toplevel", "--git-common-dir"], deadline);
  if (!top.ok && !existsSync(path.join(real, ".git"))) return bad(problemText("notGit"));
  const [shown, common] = top.out.split("\n").map((l) => l.trim());
  if (!existsSync(path.join(real, ".git"))) return bad(problemText("insideRepo"));
  if (!own || !top.ok || !same(common, path.join(real, ".git"))) return bad(problemText("notOwnGit"));
  if (!same(shown, real)) return bad(problemText("insideRepo"));
  // The app may run from a linked worktree of its own repository: that repository's store is the app's (design, 23 Dec).
  const appStore = await git(appRoot, ["rev-parse", "--path-format=absolute", "--git-common-dir"], deadline);
  if (appStore.ok && same(common, appStore.out)) return bad(problemText("appRepo", { app: BRAND.name }));
  if (!anyBranch && !(await git(real, ["rev-parse", "--verify", "--quiet", "refs/heads/main"], deadline)).ok) return bad(problemText("noMain", { app: BRAND.name }));
  return { ok: true, source: { kind: "folder", path: slash(real) } };
}

/** A repository's references, without this computer's GitHub sign-in first; `mayUseSignIn` false: never with it. Null: can't be read. */
export async function readGithub(loc: Extract<Location, { kind: "github" }>, mayUseSignIn = true, ls: LsRemote = lsRemote): Promise<{ out: string; signIn: boolean } | null> {
  const deadline = Date.now() + CHECK_BUDGET_MS;
  const open = await ls(loc.url, false, deadline).catch(() => ({ ok: false, out: "" }));
  if (open.ok) return { out: open.out, signIn: false };
  if (!mayUseSignIn || loc.owner !== SIGN_IN_OWNER) return null;
  const own = await ls(loc.url, true, deadline).catch(() => ({ ok: false, out: "" }));
  return own.ok ? { out: own.out, signIn: true } : null;
}

async function github(loc: Extract<Location, { kind: "github" }>, ls: LsRemote): Promise<Checked> {
  const read = await readGithub(loc, true, ls);
  if (!read) return bad(problemText("githubUnread", { owner: SIGN_IN_OWNER }));
  const refs = read.out.split("\n").map((l) => l.split("\t")[1]?.trim()).filter(Boolean);
  if (!refs.length) return { ok: true, source: { kind: "github", url: loc.url, owner: loc.owner, repo: loc.repo, empty: true } };
  if (!refs.includes("refs/heads/main")) return bad(problemText("noMain", { app: BRAND.name }));
  return { ok: true, source: { kind: "github", url: loc.url, owner: loc.owner, repo: loc.repo, empty: false } };
}

/** A GitHub repository alone, for a project that has its folder already (Connect, PRD 1.31). */
export const checkGithub = (loc: Extract<Location, { kind: "github" }>, ls: LsRemote = lsRemote): Promise<Checked> => github(loc, ls);

/** The check: the project's folder `root/slug` must be free (asked first, so a taken name never reaches GitHub). */
export async function checkLocation(loc: Location | null, o: { root: string; appRoot: string; slug: string; lsRemote?: LsRemote }): Promise<Checked> {
  if (!existsSync(o.root)) return bad(problemText("rootMissing", { root: slash(o.root) }));
  if (existsSync(path.join(o.root, o.slug))) return { ok: false, code: "duplicate", problem: problemText("nameTaken") };
  if (!loc) return { ok: true, source: { kind: "empty" } };
  return loc.kind === "folder" ? checkFolder(loc.path, o.root, o.appRoot) : github(loc, o.lsRemote ?? lsRemote);
}
