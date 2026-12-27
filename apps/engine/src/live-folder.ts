import {
  closeSync, copyFileSync, existsSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, readlinkSync, realpathSync, rmdirSync, rmSync,
  statSync, symlinkSync, unlinkSync, writeFileSync, type BigIntStats,
} from "node:fs";
import path from "node:path";
import { deployDir } from "./deploy";
import { forgetWorktree, git, halfMade, stateDir } from "./git";
import { replaceFile, retried, scrubbedEnv, sh } from "./proc";

/**
 * Production's folder: one for every release and rollback, so what the app wrote in it (a database file, uploads) is still
 * there afterwards. Bringing it to a version is all or nothing: the version's files are written beside it first, what is
 * about to move is noted (`production-folder.json`), then each file is renamed into its place. A change that fails (another
 * program has a file open) or was cut off (the computer went off) is taken back, so the version before starts in the
 * folder it knew.
 *
 * Nothing the app wrote is ever deleted. It stays where it is, a project file the app changed included, unless the version
 * brings something of that name: then the app's moves to `kept/`, and going back to the version it was used with brings it
 * back.
 */
export interface SetAside { files: string[]; folder: string }
/** For the run's log: the app's files that gave way, those that came back, and those that stay though the version has none. */
export type LiveNote = SetAside & { what: "aside" | "back" | "stay" };
/** What was so when a version was left. `own`: its files that the app had changed and the next version did not have. */
interface Left extends SetAside { own: string[] }
/** A change under way. `files`: the app's own that give way, into `folder`. */
interface Change extends SetAside {
  to: string;
  /** Places (`Place`) where a project file was missing, and those the change leaves alone. */
  gone: string[]; same: string[];
  /** What gave way when `to` was left, and comes back with it. */
  back: Left | null;
}
interface Folder {
  /** The version the folder is wholly at; "" when nobody knows: then every file in the way is taken for the app's. */
  at: string;
  change: Change | null;
  left: Record<string, Left>;
  /** Not in a log yet: a step that died before it saved its lines says them the next time. */
  untold: LiveNote[];
}

const stateFile = (home: string) => path.join(deployDir(home), "production-folder.json");
function readFolder(home: string): Folder | null {
  try { return JSON.parse(readFileSync(stateFile(home), "utf8")) as Folder; } catch { return null; }
}
function writeFolder(home: string, f: Folder): void {
  const tmp = `${stateFile(home)}.tmp`;
  writeFileSync(tmp, JSON.stringify(f, null, 2));
  flush(tmp);
  replaceFile(tmp, stateFile(home));
}
/** On the disk itself, not only on its way there: a file is renamed into its place whole, also when the power goes. */
function flush(file: string): void {
  const f = openSync(file, "r+");
  try { fsyncSync(f); } finally { closeSync(f); }
}

/** Brings production's folder to `sha`. `had`: the folder it has now; `name`: what its folder in `kept/` is called. */
export async function liveTree(repo: string, home: string, sha: string, had: string | null, name: string): Promise<{ dir: string; notes: LiveNote[] }> {
  const dir = had ?? path.join(deployDir(home), "production");
  mkdirSync(deployDir(home), { recursive: true });
  mkdirSync(dir, { recursive: true });
  let f: Folder = readFolder(home) ?? { at: await atBefore(dir), change: null, left: {}, untold: [] };
  if (f.change) {
    f = await takenBack(repo, home, dir, f, f.change);
    writeFolder(home, f);
  }
  // Emptied by hand, or its version is in no commit of the repository any more (it was put there again).
  if (!readdirSync(dir).some((x) => x !== ".git") || !(await inRepo(repo, f.at))) f = { ...f, at: "" };
  if (f.at !== sha) f = await brought(repo, home, dir, f, sha, name);
  return { dir, notes: f.untold };
}
/** The notes `liveTree` gave are saved in the log. */
export function liveTold(home: string): void {
  const f = readFolder(home);
  if (f?.untold.length) writeFolder(home, { ...f, untold: [] });
}

/** The version of a folder older than `production-folder.json`: its own git knows, unless it was never finished. */
async function atBefore(dir: string): Promise<string> {
  // Without its own `.git`, git would look upwards and find another repository.
  if (!existsSync(path.join(dir, ".git")) || halfMade(dir)) return "";
  const r = await sh(["git", "rev-parse", "-q", "--verify", "HEAD^{commit}"], dir);
  return r.exit === 0 ? r.out.trim() : "";
}
const inRepo = async (repo: string, v: string) => v !== "" && (await sh(["git", "cat-file", "-e", `${v}^{commit}`], repo)).exit === 0;

/** The folder at `sha`, with what gave way and what came back noted; as it was when that fails. */
async function brought(repo: string, home: string, dir: string, f: Folder, sha: string, name: string): Promise<Folder> {
  const v = await versions(repo, home, dir, f.at, sha), here = (p: string) => path.join(dir, p), kept = (x: string, p: string) => path.join(deployDir(home), x, p);
  let folder = `kept/${name}`;
  for (let n = 2; existsSync(kept(folder, "")); n++) folder = `kept/${name}-${n}`;
  const back = f.left[sha] ?? null, { own, ...way } = inTheWay(dir, v, back), change: Change = { to: sha, folder, ...way, back };
  writeFolder(home, { ...f, change });
  try {
    for (const p of change.files) on(p, () => disk.move(here(p), kept(folder, p)));
    const same = new Set(change.same), places = [...v.places].filter(([key]) => !same.has(key)).map(([, x]) => x);
    // Those that leave go first: one may make room for a folder, or come back with its name in other letter case.
    for (const { was, will } of places) if (was && was !== will && statOf(here(was))?.isDirectory() === false) on(was, () => disk.drop(here(was)));
    for (const { will } of places) if (will) on(will, () => place(dir, will, v.will(will)));
    for (const p of comingBack(home, back)) on(p, () => { disk.copy(kept(back!.folder, p), v.spare); place(dir, p, v.spare); });
    await gitAt(repo, dir, sha);
  } catch (e) {
    const why = (e as Error).message;
    const as = await takenBack(repo, home, dir, f, change).catch((u: Error) => { throw new Error(`${why} The folder could not be put back as it was either: ${u.message}`); });
    writeFolder(home, as);
    throw e;
  } finally { v.done(); }
  const { [sha]: _back, ...left } = f.left, notes: LiveNote[] = [
    { what: "aside", files: change.files, folder }, { what: "stay", files: own, folder: "" }, { what: "back", files: back?.files ?? [], folder: back?.folder ?? "" },
  ];
  const done: Folder = {
    at: sha, change: null, left: { ...left, ...(f.at && (change.files.length || own.length) ? { [f.at]: { files: change.files, folder, own } } : {}) },
    untold: [...f.untold, ...notes.filter((n) => n.files.length)],
  };
  writeFolder(home, done);
  return done;
}

/**
 * A change taken back: the folder as it was before, wherever the change stopped. Only a file that is a copy to the byte (of
 * the version's, or of one in `kept/`) goes; anything else found there is somebody's and stays.
 */
async function takenBack(repo: string, home: string, dir: string, f: Folder, c: Change): Promise<Folder> {
  const here = (p: string) => path.join(dir, p), kept = (x: string, p: string) => path.join(deployDir(home), x, p);
  const moved = c.files.filter((p) => statOf(kept(c.folder, p)));
  const told = (files: string[]): LiveNote[] => [...f.untold, ...(files.length ? [{ what: "aside" as const, files, folder: c.folder }] : [])];
  // The version it was going to is in no commit any more: its files cannot be told from the app's, so what gave way stays kept.
  if (!(await inRepo(repo, c.to))) return { ...f, at: "", change: null, untold: told(moved) };
  const at = (await inRepo(repo, f.at)) ? f.at : "", v = await versions(repo, home, dir, at, c.to), stay: string[] = [];
  try {
    // The version's files come once everything in the way has gone: with one still in place none came, or all left again.
    if (moved.length === c.files.length) {
      for (const p of comingBack(home, c.back)) if (equal(here(p), kept(c.back!.folder, p))) on(p, () => disk.drop(here(p)));
      const same = new Set(c.same);
      for (const [key, { will }] of v.places) if (will && !same.has(key) && equal(here(will), v.will(will))) on(will, () => disk.drop(here(will)));
    }
    for (const p of moved) if (filesAt(dir, p).length) stay.push(p); else on(p, () => place(dir, p, kept(c.folder, p)));
    const gone = new Set(c.gone);
    for (const [key, { was }] of v.places) if (was && !gone.has(key) && !v.under(c.files, was) && !filesAt(dir, was).length) on(was, () => place(dir, was, v.was(was)));
    // The files are what the version before starts from; git's own view of them is set again with the next version.
    if (at) await gitAt(repo, dir, at).catch(() => {});
  } finally { v.done(); }
  return { ...f, at, change: null, untold: told(stay) };
}
/** Each file that comes back with a version. */
const comingBack = (home: string, back: Left | null): string[] => (back?.files ?? []).flatMap((p) => filesAt(path.join(deployDir(home), back!.folder), p));
/**
 * A place in the folder where two versions differ, with the project file each has there. Its key is the path as the disk
 * takes it: where `Readme.md` and `README.md` are one file, they are one place.
 */
interface Place { was?: string; will?: string }
/** Folders git keeps for another repository (submodules) are none of the project's files. */
const LINKED = "160000";
async function between(repo: string, from: string, to: string, fold: (p: string) => string): Promise<Map<string, Place>> {
  const out = new Map<string, Place>(), put = (p: string, x: Place) => out.set(fold(p), { ...out.get(fold(p)), ...x });
  if (!from) {
    for (const l of (await git(repo, "ls-tree", "-r", "-z", to)).stdout!.split("\0")) if (l && !l.startsWith(LINKED)) { const will = l.slice(l.indexOf("\t") + 1); put(will, { will }); }
    return out;
  }
  const t = (await git(repo, "diff", "--raw", "--no-renames", "-z", from, to)).stdout!.split("\0");
  for (let i = 0; i + 1 < t.length; i += 2) {
    const [a, b] = t[i]!.slice(1).split(" "), p = t[i + 1]!;
    if (a !== LINKED && b !== LINKED) put(p, { ...(a !== "000000" ? { was: p } : {}), ...(b !== "000000" ? { will: p } : {}) });
  }
  return out;
}
/** These files as `v` has them, written by git as in any checkout (line endings, filters) into a folder of their own. */
async function copies(repo: string, v: string, files: readonly string[], into: string): Promise<string> {
  rmSync(into, { recursive: true, force: true });
  mkdirSync(into, { recursive: true });
  if (!files.length) return into;
  const index = `${into}.index`;
  for (const x of [index, `${index}.lock`]) rmSync(x, { force: true });
  const env = { ...scrubbedEnv(), GIT_DIR: (await git(repo, "rev-parse", "--absolute-git-dir")).out.trim(), GIT_WORK_TREE: into, GIT_INDEX_FILE: index };
  const run = async (args: string[], input?: string) => {
    const r = await sh(["git", ...args], into, 120_000, env, undefined, input);
    if (r.exit !== 0) throw new Error(`git ${args[0]} for ${v.slice(0, 7)} failed (${r.exit}): ${r.out.trim().slice(-300)}`);
  };
  await run(["read-tree", v]);
  await run(["checkout-index", "-z", "--stdin"], files.join("\0"));
  rmSync(index, { force: true });
  for (const p of files) if (statOf(path.join(into, p))?.isFile()) flush(path.join(into, p));
  return into;
}
/** The project's files that differ, as both versions have them, beside production's folder. */
async function versions(repo: string, home: string, dir: string, from: string, to: string) {
  const beside = (x: string) => path.join(deployDir(home), `production-${x}`), spare = beside("spare");
  const oneCase = statOf(path.join(path.dirname(dir), path.basename(dir).toUpperCase()))?.ino === statOf(dir)!.ino;
  const fold = (p: string) => (oneCase ? p.toLowerCase() : p);
  /** Whether one of `files` is `p`, or a folder `p` is in. */
  const under = (files: readonly string[], p: string) => files.some((x) => fold(p) === fold(x) || fold(p).startsWith(`${fold(x)}/`));
  const places = await between(repo, from, to, fold), of = (k: keyof Place) => [...places.values()].flatMap((x) => x[k] ?? []);
  const was = await copies(repo, from, of("was"), beside("was")), will = await copies(repo, to, of("will"), beside("will"));
  const done = () => { for (const d of [was, will, spare]) try { rmSync(d, { recursive: true, force: true }); } catch { /* made anew the next time */ } };
  return { places, fold, under, was: (p: string) => path.join(was, p), will: (p: string) => path.join(will, p), spare, done };
}
type Versions = Awaited<ReturnType<typeof versions>>;

/**
 * What of the app's own stands where the version, or a file that comes back with it, has to go (`files`); the places where a
 * project file is missing (`gone`) and those the change leaves alone (`same`), with the app's changed files the version has
 * none of (`own`).
 */
function inTheWay(dir: string, v: Versions, back: Left | null): Pick<Change, "files" | "gone" | "same"> & { own: string[] } {
  const here = (p: string) => path.join(dir, p), files = new Map<string, string>(), gone: string[] = [], same: string[] = [], own: string[] = [];
  /** The file there is the one the version left had, unchanged. */
  const ours = (p: string) => { const was = v.places.get(v.fold(p))?.was; return was !== undefined && equal(here(p), v.was(was), true); };
  const leaves = (p: string) => ours(p) && !v.places.get(v.fold(p))!.will;
  /** By the name it has there, so it comes back as it was. */
  const giveWay = (p: string) => {
    const name = readdirSync(path.dirname(here(p))).find((x) => v.fold(x) === v.fold(path.posix.basename(p)));
    files.set(v.fold(p), path.posix.join(path.posix.dirname(p), name ?? path.posix.basename(p)));
  };
  /** A file where a folder has to be, or a folder that holds more than project files that leave. */
  const makeRoom = (p: string) => {
    for (let up = path.posix.dirname(p); up !== "."; up = path.posix.dirname(up)) if (statOf(here(up))?.isDirectory() === false && !ours(up)) giveWay(up);
    if (statOf(here(p))?.isDirectory() && !filesAt(dir, p).every(leaves)) giveWay(p);
  };
  for (const { will } of v.places.values()) if (will) makeRoom(will);
  for (const p of back?.files ?? []) {
    makeRoom(p);
    if (statOf(here(p))?.isDirectory() === false && !v.places.has(v.fold(p))) giveWay(p);
  }
  for (const [key, { was, will }] of v.places) {
    const p = will ?? was!, s = statOf(here(p)), returns = v.under(back?.files ?? [], p);
    if (!s || s.isDirectory()) { if (was) gone.push(key); continue; }
    // One that is the version's already needs nothing, unless its name changes in letter case.
    if (will && !returns && (!was || was === will) && equal(here(p), v.will(will))) same.push(key);
    else if (ours(p)) continue;
    else if (will && !returns && back && v.under(back.own, p)) same.push(key);
    else if (will || returns) giveWay(p);
    else { same.push(key); own.push(p); }
  }
  // A folder takes along what is in it.
  const all = [...files.values()], out = all.filter((p) => !v.under(all.filter((x) => x !== p), p));
  return { files: out, gone, same: same.filter((key) => !v.under(out, key)), own: own.filter((p) => !v.under(out, p)) };
}

function statOf(f: string): BigIntStats | undefined {
  try { return lstatSync(f, { bigint: true }); } catch { return undefined; }
}
/** The same file: its bytes, its link, whether it runs. `text`: line endings aside (git's setting for them may have changed). */
function equal(a: string, b: string, text = false): boolean {
  const x = statOf(a), y = statOf(b);
  if (!x || !y || x.isDirectory() || y.isDirectory() || x.isSymbolicLink() !== y.isSymbolicLink()) return false;
  if (x.isSymbolicLink()) return readlinkSync(a) === readlinkSync(b);
  if (process.platform !== "win32" && (x.mode & 0o111n) !== (y.mode & 0o111n)) return false;
  const p = readFileSync(a), q = readFileSync(b), lf = (t: Buffer) => t.toString("latin1").replaceAll("\r\n", "\n");
  return p.equals(q) || (text && !p.includes(0) && !q.includes(0) && lf(p) === lf(q));
}
/** The files at `p` under `root`: itself, or all those in the folder there. */
function filesAt(root: string, p: string): string[] {
  const s = statOf(path.join(root, p));
  if (!s) return [];
  return s.isDirectory() ? readdirSync(path.join(root, p)).flatMap((x) => filesAt(root, `${p}/${x}`)) : [p];
}

/** Every change of the folder; the tests cut it off at each one. */
export const disk = {
  move(from: string, to: string) { mkdirSync(path.dirname(to), { recursive: true }); replaceFile(from, to); },
  copy(from: string, to: string) {
    rmSync(to, { recursive: true, force: true });
    if (statOf(from)?.isSymbolicLink()) symlinkSync(readlinkSync(from), to, statSync(from, { throwIfNoEntry: false })?.isDirectory() ? "junction" : "file");
    // A read-only file cannot be opened to flush it.
    else { copyFileSync(from, to); if (statOf(to)!.mode & 0o200n) flush(to); }
  },
  /** One file; never a folder. */
  drop(f: string) { retried(() => unlinkSync(f)); },
  /** A folder that holds folders only: with any file in it this fails. */
  clear(d: string) {
    for (const x of readdirSync(d, { withFileTypes: true })) if (x.isDirectory()) disk.clear(path.join(d, x.name));
    retried(() => rmdirSync(d));
  },
};
/** `from` into its place at `p`. What is left of a folder there makes room, and so does a read-only file (Windows renames over none). */
function place(dir: string, p: string, from: string): void {
  const to = path.join(dir, p), s = statOf(to);
  if (s?.isDirectory()) disk.clear(to);
  else if (s && !(s.mode & 0o200n)) disk.drop(to);
  disk.move(from, to);
}
/** Names the file a change failed on: whoever reads it has to know which program to close. */
function on(p: string, f: () => void): void {
  try { f(); } catch (e) {
    const { code = "", message } = e as NodeJS.ErrnoException, held = code === "EBUSY" || (process.platform === "win32" && ["EPERM", "EACCES"].includes(code));
    throw new Error(`${p} in the live app's folder could not be replaced${held ? ": another program may have it open" : ` (${message})`}.`);
  }
}

/**
 * git's own state of the folder set to `v` (its commit, its list of files), for a build that asks git, whatever state it was
 * in: a damaged list, a lock left behind, a repository put there again.
 */
async function gitAt(repo: string, dir: string, v: string): Promise<void> {
  const link = path.join(dir, ".git");
  // A repository of its own that someone made there is theirs.
  if (statOf(link)?.isDirectory()) return;
  const common = path.resolve(repo, (await git(repo, "rev-parse", "--git-common-dir")).out.trim());
  const set = async () => {
    const state = stateDir(dir);
    if (!state || !existsSync(state) || realpathSync.native(path.join(state, "..", "..")) !== realpathSync.native(common)) return false;
    for (const x of ["index", "index.lock", "HEAD.lock"]) rmSync(path.join(state, x), { force: true });
    writeFileSync(path.join(state, "HEAD"), `${v}\n`);
    if ((await sh(["git", "read-tree", v], dir)).exit !== 0) return false;
    // It ends with an error when the app changed a project file: that is no fault here.
    await sh(["git", "update-index", "-q", "--refresh"], dir);
    return true;
  };
  if (await set()) return;
  const fresh = `${dir}-git`;
  rmSync(fresh, { recursive: true, force: true });
  await forgetWorktree(repo, fresh);
  await git(repo, "worktree", "add", "--no-checkout", "--detach", "--force", fresh, v);
  writeFileSync(link, readFileSync(path.join(fresh, ".git")));
  await git(repo, "worktree", "repair", dir);
  rmSync(fresh, { recursive: true, force: true });
  if (!(await set())) throw new Error(`git could not take the live app's folder over at ${v.slice(0, 7)}.`);
}
