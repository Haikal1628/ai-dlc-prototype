import { spawn } from "node:child_process";
import { connect } from "node:net";
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { deployOf, healthPassed, previewOf, type DeployRead, type Health, type HealthTarget, type PreviewRead } from "@starterkit/shared/aidlc/deploy";
import type { DeployStep } from "@starterkit/shared/aidlc/events";
import { forgetWorktree, freeLocks, git, halfMade } from "./git";
import { replaceFile, sh, scrubbedEnv } from "./proc";

/**
 * The deploy's machinery (kontrak G3 sections 3, 7 and 8; PRD 8.6 step 2): code, no agent. Settings come from the merge
 * commit's `.aidlc/project.json`; each target runs from its own git worktree under the deploy home, never the working copy
 * the engine moves between run branches: a new one for each test server, one that stays for production (`liveTree`). A server the engine starts is recorded by PID and start time the moment it
 * starts, and stopped by that PID only after its start time says it is still the same process (never by name). Deploy
 * keys come from the engine's secret store, reach only the production and rollback commands, and are masked in every
 * line the run log keeps. The raw command logs stay in the deploy home, beside `secrets.json`, and are as private.
 */

/** A version that was live, newest last: where a rollback goes back to. */
export interface Release { run: number; sha: string }
/**
 * What runs a target: its run, the commit, the process the engine started (null: none running, or a deploy script that
 * exited), when it started, its folder; production keeps the releases before it (`history`, newest last) and, after a
 * rollback, whose release it took out (`undone`), so one whose save was lost is never tried again. Production with no
 * version live has no commit (`sha` empty).
 */
export interface Slot {
  run: number; sha: string; pid: number | null; startedAt: number | null; dir: string | null; at: number; history?: Release[];
  undone?: { run: number; nothingBefore: boolean };
}
/** One deploy command as the log keeps it: the command, how it ended (null: still running as the server), its last lines. */
export interface DeployRun { step: DeployStep; command: string; exit: number | null; ms: number; tail: string }
export interface Launched { health: Health; failed: string | null; pid: number | null; startedAt: number | null; run: DeployRun }
export type Secrets = (name: string) => string | undefined;

export const deployDir = (home: string) => path.join(home, "deploy");
const slotFile = (home: string, target: HealthTarget) => path.join(deployDir(home), `${target}.json`);

/** The project's deploy settings at a commit: null when `.aidlc/project.json` has none (or the file is missing there). */
export async function readDeploy(repo: string, sha: string): Promise<DeployRead | null> {
  const r = await sh(["git", "show", `${sha}:.aidlc/project.json`], repo);
  if (r.exit !== 0) return null;
  let raw: unknown;
  try { raw = JSON.parse(r.stdout ?? r.out); } catch { return { ok: false, problem: ".aidlc/project.json is not valid JSON" }; }
  return deployOf(raw && typeof raw === "object" ? (raw as Record<string, unknown>).deploy : undefined);
}

/**
 * The deploy settings a run's merge commit deploys with: main's as they were just before that merge (its first parent), so
 * a request's own change to them counts from the next run, never for its own release or rollback. A commit that is no
 * merge (none of a run's) is read as it is. Not a sandbox: the commands still run that commit's code.
 */
export async function readOwnerDeploy(repo: string, sha: string): Promise<DeployRead | null> {
  const parents = (await sh(["git", "rev-list", "--parents", "-n", "1", sha], repo)).out.trim().split(/\s+/);
  return readDeploy(repo, parents.length >= 3 ? parents[1]! : sha);
}

/**
 * The settings a version in production went live with, for its rollback: main's before its merge; for a release made
 * before the engine read them so (its first deploy settings came with it, 23 Dec 2026), the ones it was released with.
 * A release since then never lacks them: a run that brings the first settings ends at its merge.
 */
export async function readReleaseDeploy(repo: string, sha: string): Promise<DeployRead | null> {
  return (await readOwnerDeploy(repo, sha)) ?? readDeploy(repo, sha);
}

/**
 * The default secret store: `<home>/deploy/secrets.json`, `{ "NAME": "value" }`, filled in by a person outside the target
 * repository (agents never hold secrets, PRD §4). Read on every call, so a key added while a run waits counts on resume.
 */
/** A commit's `deploy.preview` (kontrak-agent-0.79 section 5): null when the commit or the setting is not there. */
export async function readPreview(repo: string, sha: string): Promise<PreviewRead | null> {
  const r = await sh(["git", "show", `${sha}:.aidlc/project.json`], repo);
  if (r.exit !== 0) return null;
  let raw: unknown;
  try { raw = JSON.parse(r.stdout ?? r.out); } catch { return { ok: false, problem: ".aidlc/project.json is not valid JSON" }; }
  return previewOf(raw && typeof raw === "object" ? (raw as Record<string, unknown>).deploy : undefined);
}
/** A port of 127.0.0.1 the system has free now (taken again before the server binds, the launch's own check says so). */
/**
 * A port on 127.0.0.1 that nothing answers on, for a run's test server: a random one in 20000-39999, probed by connecting.
 * The engine opens no listener of its own (AGENTS.md section 1), so it never binds one to find out. A refused connection is
 * free; anything else (an answer, another error, no reply in 4 s; Windows takes about 2 s to refuse) counts as taken.
 * Another program may still take it before the server starts: `startPreview` says so.
 */
export async function freePort(tries = 12): Promise<number> {
  for (let i = 0; i < tries; i++) {
    const port = 20000 + Math.floor(Math.random() * 20000);
    if (!(await portAnswers(port))) return port;
  }
  throw new Error("No free port on 127.0.0.1.");
}
function portAnswers(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const c = connect({ host: "127.0.0.1", port });
    const done = (taken: boolean) => { c.destroy(); resolve(taken); };
    c.setTimeout(4000, () => done(true));
    c.once("connect", () => done(true));
    c.once("error", (e: NodeJS.ErrnoException) => done(e.code !== "ECONNREFUSED"));
  });
}
/**
 * A run's test server as the engine keeps it: its own process (PID and start time), its folder and its address. `stuck`:
 * its process would not stop; it is not tried again on every save, only before a new one starts.
 */
export interface PreviewSlot { pid: number | null; startedAt: number | null; dir: string; url: string; stuck?: boolean }
export const previewDir = (home: string) => path.join(home, "preview");
const previewFile = (home: string, id: number) => path.join(previewDir(home), `run-${id}.json`);
export function readPreviewSlot(home: string, id: number): PreviewSlot | null {
  const f = previewFile(home, id);
  if (!existsSync(f)) return null;
  try { return JSON.parse(readFileSync(f, "utf8")) as PreviewSlot; } catch { return null; }
}
/** Writes or (null) removes a run's test server record. */
export function writePreviewSlot(home: string, id: number, s: PreviewSlot | null): void {
  const f = previewFile(home, id);
  if (!s) { rmSync(f, { force: true }); return; }
  mkdirSync(previewDir(home), { recursive: true });
  writeFileSync(f, JSON.stringify(s, null, 2));
}
/**
 * Stops a run's test server by its own PID and removes its folder, log and record (kontrak-agent-0.79 section 5). True
 * when nothing of it runs any more; false when its process would not stop: the record stays, marked `stuck`. `repo`:
 * the project, whose worktree list names the folder; null when it cannot be found (the folder alone is removed).
 */
export async function stopRunPreview(repo: string | null, home: string, id: number): Promise<boolean> {
  const slot = readPreviewSlot(home, id);
  if (!slot) return true;
  if (slot.pid != null && !(await stopOwn(slot))) { writePreviewSlot(home, id, { ...slot, stuck: true }); return false; }
  if (repo) await dropWorktree(repo, slot.dir);
  else { try { rmSync(slot.dir, { recursive: true, force: true }); } catch { /* a folder Windows still holds: left, the record goes */ } }
  // Best effort: a log Windows still holds stays; the record goes, so nothing names a process any more.
  try { rmSync(path.join(previewDir(home), `run-${id}.log`), { force: true }); } catch { /* left for the next start */ }
  writePreviewSlot(home, id, null);
  return true;
}
/** A clean checkout of `sha` for a run's test server, as its own detached worktree in the engine home. */
export async function previewTree(repo: string, dir: string, sha: string): Promise<void> {
  rmSync(dir, { recursive: true, force: true });
  await forgetWorktree(repo, dir);
  const r = await sh(["git", "worktree", "add", "--detach", "--force", dir, sha], repo);
  if (r.exit !== 0) throw new Error(`git worktree add for ${sha.slice(0, 7)} failed (${r.exit}): ${r.out.trim().slice(-300)}`);
}

export function homeSecrets(home: string): Secrets {
  return (name) => {
    const f = path.join(deployDir(home), "secrets.json");
    if (!existsSync(f)) return undefined;
    try {
      const v = (JSON.parse(readFileSync(f, "utf8")) as Record<string, unknown>)[name];
      return typeof v === "string" && v.length > 0 ? v : undefined;
    } catch { return undefined; }
  };
}
/**
 * Every value of the named keys replaced by ****: the longest first, so a key inside another never leaves the rest of it,
 * and each line of a value that spans lines on its own. Values under 4 characters are not masked (they would mask
 * ordinary words); a deploy key that short is no key.
 */
export function mask(text: string, values: readonly string[]): string {
  const parts = values.flatMap((v) => [v, ...v.split(/\r?\n/)]).filter((v) => v.length >= 4);
  return [...new Set(parts)].sort((a, b) => b.length - a.length).reduce((t, v) => t.split(v).join("****"), text);
}

/**
 * The slot a target has; null when it has none. A file that does not read is an error, never an empty slot: treating it
 * as empty would free another run's live server and lose its PID.
 */
export function readSlot(home: string, target: HealthTarget): Slot | null {
  const f = slotFile(home, target);
  if (!existsSync(f)) return null;
  try { return JSON.parse(readFileSync(f, "utf8")) as Slot; }
  catch { throw new Error(`The ${target} slot file ${f} does not read. Check which server runs there, then fix or delete the file.`); }
}
/** Written whole or not at all (a temporary file renamed over it), so a crash mid-write never leaves half a slot. */
export function writeSlot(home: string, target: HealthTarget, s: Slot | null): void {
  mkdirSync(deployDir(home), { recursive: true });
  const f = slotFile(home, target);
  if (!s) { rmSync(f, { force: true }); return; }
  const tmp = `${f}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(s, null, 2));
  replaceFile(tmp, f);
}
/**
 * Takes the empty slot for `s.run` in one step (the file is created only if none exists), so two engines or two worker
 * jobs never both start a test server. False when a slot is there already.
 */
export function takeSlot(home: string, target: HealthTarget, s: Slot): boolean {
  mkdirSync(deployDir(home), { recursive: true });
  try { writeFileSync(slotFile(home, target), JSON.stringify(s, null, 2), { flag: "wx" }); return true; }
  catch (e) { if ((e as NodeJS.ErrnoException).code === "EEXIST") return false; throw e; }
}

/** A clean checkout of `sha` for one target, as its own git worktree outside the target project; reused when it exists. */
export async function worktree(repo: string, home: string, target: HealthTarget, sha: string): Promise<string> {
  const dir = path.join(deployDir(home), `${target}-${sha.slice(0, 12)}`);
  if (existsSync(path.join(dir, ".git")) && !halfMade(dir)) return dir;
  mkdirSync(deployDir(home), { recursive: true });
  rmSync(dir, { recursive: true, force: true });
  await forgetWorktree(repo, dir);
  const r = await sh(["git", "worktree", "add", "--detach", "--force", dir, sha], repo);
  if (r.exit !== 0) throw new Error(`git worktree add for ${sha.slice(0, 7)} failed (${r.exit}): ${r.out.trim().slice(-300)}`);
  return dir;
}
/** What could not stay in production's folder: the files (none: the whole folder), and where the deploy folder keeps them now. */
export interface SetAside { files: string[]; folder: string }
/**
 * Production's folder at `sha`. One folder serves every release and rollback, so what the app wrote in it (a database
 * file, uploads) is still there afterwards. `had`: the folder production has now. Of a project file that both the app and
 * this version changed, the version's is used and the app's is set aside, never deleted; so is a folder git can no longer
 * bring to a version (its repository was put there again), and production starts in a new one.
 */
export async function liveTree(repo: string, home: string, sha: string, had: string | null, name: string): Promise<{ dir: string; aside: SetAside | null }> {
  const dir = had ?? path.join(deployDir(home), "production"), folder = `kept/${name}`, kept = path.join(deployDir(home), folder);
  const move = (from: string, to: string) => { mkdirSync(path.dirname(to), { recursive: true }); replaceFile(from, to); };
  // Without its own `.git`, git would look upwards and find another repository.
  const known = existsSync(path.join(dir, ".git")) && !halfMade(dir) && (await sh(["git", "rev-parse", "-q", "--verify", "HEAD"], dir)).exit === 0;
  if (!known) {
    // One whose making was cut off never ran an app; anything else may hold what one wrote.
    const keep = existsSync(dir) && !halfMade(dir) && readdirSync(dir).length > 0;
    if (keep) move(dir, kept);
    else rmSync(dir, { recursive: true, force: true });
    mkdirSync(deployDir(home), { recursive: true });
    await forgetWorktree(repo, dir);
    const r = await sh(["git", "worktree", "add", "--detach", "--force", dir, sha], repo);
    if (r.exit !== 0) throw new Error(`git worktree add for ${sha.slice(0, 7)} failed (${r.exit}): ${r.out.trim().slice(-300)}`);
    return { dir, aside: keep ? { files: [], folder } : null };
  }
  await freeLocks(dir, "main");
  const names = async (...a: string[]) => (await git(dir, "diff", "--name-only", "--no-renames", "-z", ...a)).stdout!.split("\0").filter(Boolean);
  const own = new Set([...await names("HEAD"), ...await names("--diff-filter=A", "HEAD", sha)]);
  const inTheWay = (await names("HEAD", sha)).filter((f) => own.has(f) && existsSync(path.join(dir, f)));
  // One that is this version's own already was put there by a step that was cut off: nothing of the app's to keep.
  const other = new Set(await names(sha)), files = inTheWay.filter((f) => other.has(f));
  for (const f of inTheWay) { if (other.has(f)) move(path.join(dir, f), path.join(kept, f)); else rmSync(path.join(dir, f)); }
  await git(dir, "checkout", "-q", "--detach", "--no-overwrite-ignore", sha);
  return { dir, aside: files.length ? { files, folder } : null };
}
/** Removes a target's checkout; a folder a process still holds open (Windows) is left for the next prune, never an error. */
export async function dropWorktree(repo: string, dir: string | null): Promise<void> {
  if (!dir || !existsSync(dir)) return;
  const r = await sh(["git", "worktree", "remove", "--force", dir], repo);
  if (r.exit !== 0) { try { rmSync(dir, { recursive: true, force: true }); } catch { /* still held open: pruned later */ } }
  await forgetWorktree(repo, dir);
}

/** Whether the process still runs (signal 0 checks without touching it). */
export function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch { return false; }
}
/** When the process started (ms since 1970), from the operating system; null when it is gone or cannot be read. */
export async function processStart(pid: number): Promise<number | null> {
  // Read twice at most, the second time with longer: PowerShell on a busy Windows can take over 20 s to start, and a time
  // that cannot be read leaves the server running (a stop never guesses).
  for (const ms of [20_000, 60_000]) {
    const r = process.platform === "win32"
      ? await sh(["powershell", "-NoProfile", "-NonInteractive", "-Command", `(Get-Process -Id ${pid}).StartTime.ToUniversalTime().ToString('o')`], process.cwd(), ms)
      : await sh(["ps", "-o", "lstart=", "-p", String(pid)], process.cwd(), ms);
    const t = r.exit === 0 ? Date.parse(r.out.trim()) : NaN;
    if (Number.isFinite(t)) return t;
    if (!alive(pid)) return null;
  }
  return null;
}
/** How far the operating system's start time may be from the one the engine wrote and still be the same process. */
const SAME_PROCESS_MS = 60_000;
/** Stops a process the engine started, with its children, by its own PID (never by name). True once it is gone. */
async function stopPid(pid: number): Promise<boolean> {
  if (!alive(pid)) return true;
  if (process.platform === "win32") await sh(["taskkill", "/PID", String(pid), "/T", "/F"], process.cwd(), 30_000);
  else {
    for (const sig of ["SIGTERM", "SIGKILL"] as const) {
      try { process.kill(-pid, sig); } catch { /* not a group leader */ }
      try { process.kill(pid, sig); } catch { /* already gone */ }
      for (let i = 0; i < 50 && alive(pid); i++) await Bun.sleep(100);
      if (!alive(pid)) return true;
    }
  }
  for (let i = 0; i < 50 && alive(pid); i++) await Bun.sleep(100);
  return !alive(pid);
}
/**
 * Stops the server a slot names when it is still the process the engine started: a PID whose start time differs (the
 * server ended and the number went to another program, after a restart for instance) is left alone, as already gone.
 * False when the engine's own server is still running afterwards, or when whether it is ours cannot be told.
 */
export async function stopOwn(s: { pid: number | null; startedAt: number | null }): Promise<boolean> {
  if (s.pid == null || !alive(s.pid)) return true;
  if (s.startedAt != null) {
    const started = await processStart(s.pid);
    if (started == null) return !alive(s.pid);
    if (Math.abs(started - s.startedAt) > SAME_PROCESS_MS) return true;
  }
  return stopPid(s.pid);
}

/** Whether an address is this computer's own (a production the engine runs here, as the local deploy does). */
export const isLoopback = (url: string): boolean => ["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname);
/** `PORT` and `HOST` a server needs to listen where its health address says; HOST only for a loopback address. */
export function listenEnv(url: string, target: HealthTarget): Record<string, string> {
  const u = new URL(url);
  const port = u.port || (u.protocol === "https:" ? "443" : "80");
  // The test server always listens on 127.0.0.1 only (kontrak G3 section 6); production only when its address is local.
  const local = target === "staging" || isLoopback(url);
  return { PORT: port, ...(local ? { HOST: "127.0.0.1" } : {}) };
}

const tailOf = (file: string) => (existsSync(file) ? readFileSync(file, "utf8").trim().split(/\r?\n/).slice(-20).join("\n") : "");
async function answers(url: string): Promise<number | null> {
  try {
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(5_000) });
    await res.body?.cancel();
    return res.status;
  } catch { return null; }
}

/**
 * Runs one deploy command from `cwd` and checks `url` until it answers 2xx or `timeoutSec` passes. The command may be a
 * server (still running when healthy: its PID is kept) or a script that deploys and exits 0 (then the address is checked).
 * Refused before it starts when something already answers at the address (`checkFree`): a server left running would
 * otherwise pass for this version. A command that exits non-zero, or cannot start, fails. Anything still running when the
 * step fails is stopped (when it will not stop, `pid` still names it and the step fails). `onStart` gets the PID the moment the process starts, so a crash during the health check never
 * loses it. The environment is the CI's (no person's keys) plus `extraEnv`, then the address's PORT and HOST, which a
 * key never overrides; the home folder is the deploy home's own, kept while the server runs.
 */
export async function launch(o: {
  cwd: string; command: string[]; url: string; target: HealthTarget; step: DeployStep; timeoutSec: number; logFile: string; homeDir: string;
  extraEnv: Record<string, string>; secrets: readonly string[]; pollMs: number; checkFree: boolean; onStart?: (pid: number, startedAt: number) => void;
}): Promise<Launched> {
  const t0 = performance.now();
  const done = (failed: string | null, health: Health, pid: number | null, startedAt: number | null, exit: number | null): Launched => ({
    health, failed: failed ? mask(failed, o.secrets) : null, pid, startedAt,
    run: { step: o.step, command: o.command.join(" "), exit, ms: Math.max(1, Math.round(performance.now() - t0)), tail: mask(tailOf(o.logFile), o.secrets) },
  });
  const health = (status: number | null, ms: number, checks: number): Health =>
    ({ target: o.target, url: new URL(o.url).href, status, ms, ok: healthPassed(status), checks: Math.max(1, Math.min(checks, 10_000)) });
  mkdirSync(path.dirname(o.logFile), { recursive: true });
  if (o.checkFree) {
    const taken = await answers(o.url);
    if (taken != null) {
      writeFileSync(o.logFile, "");
      return done(`Something already answers at ${new URL(o.url).href} (${taken}): the address is taken, so its health would not be this version's. Stop it, then try again.`, health(taken, 0, 1), null, null, null);
    }
  }
  mkdirSync(o.homeDir, { recursive: true });
  const h = o.homeDir;
  const env = { ...scrubbedEnv(), HOME: h, USERPROFILE: h, HOMEPATH: h, APPDATA: h, LOCALAPPDATA: h, ...o.extraEnv, ...listenEnv(o.url, o.target) };
  const out = openSync(o.logFile, "w");
  let exit: number | null = null, error: string | null = null;
  // `bun` is the engine's own runtime: started by its path, so a Windows `bun.cmd` shim never reads the arguments.
  const exe = o.command[0] === "bun" ? process.execPath : o.command[0]!;
  const child = spawn(exe, o.command.slice(1), { cwd: o.cwd, env, detached: true, stdio: ["ignore", out, out], windowsHide: true });
  const startedAt = Date.now();
  child.on("exit", (code, signal) => { exit = code ?? (signal ? 1 : 0); });
  child.on("error", (e) => { error = e.message; });
  child.unref();
  closeSync(out);
  if (child.pid != null) o.onStart?.(child.pid, startedAt);
  const deadline = Date.now() + o.timeoutSec * 1000;
  let status: number | null = null, checks = 0, last = 0, failed: string | null = null;
  for (;;) {
    if (error) { failed = `${o.command[0]} could not start: ${error}.`; break; }
    if (exit != null && exit !== 0) { failed = `${o.command.join(" ")} exited with code ${exit}.`; break; }
    checks++;
    const c0 = performance.now();
    status = await answers(o.url);
    last = Math.max(0, Math.round(performance.now() - c0));
    if (healthPassed(status) || Date.now() >= deadline) break;
    await Bun.sleep(o.pollMs);
  }
  // A server that answered and then exited with an error (it lost its port, say) did not pass.
  if (!failed && exit != null && exit !== 0) failed = `${o.command.join(" ")} exited with code ${exit}.`;
  const running = child.pid != null && exit == null && !error && alive(child.pid);
  const healthy = !failed && healthPassed(status);
  // A failed step's process that would not stop keeps its PID, so the slot still names it and the next step can stop it.
  const stuck = !healthy && running && !(await stopPid(child.pid!));
  if (stuck) failed = `${failed ?? "The health check did not pass."} Its process ${child.pid} did not stop.`;
  const pid = (healthy && running) || stuck ? child.pid! : null;
  return done(failed, health(status, last, checks), pid, pid != null ? startedAt : null, pid != null ? null : exit);
}
