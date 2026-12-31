import { spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { deployOf, healthPassed, previewOf, type DeployRead, type Health, type HealthTarget, type PreviewRead } from "@starterkit/shared/aidlc/deploy";
import type { DeployStep } from "@starterkit/shared/aidlc/events";
import { OWN_PORTS_FILE, type PortClash, type PortMoves, portMoves, withOwnPorts } from "@starterkit/shared/aidlc/own-ports";
import { forgetWorktree, gitRun, halfMade } from "./git";
import { answersOn, freePorts, portAnswers, type PortsFolder } from "./ports";
import { toolsHere } from "./toolchain";
import { alive, projectEnv, replaceFile, sh, stopPid, stopRest } from "./proc";

/**
 * The deploy's machinery (kontrak G3 sections 3, 7 and 8; PRD 8.6 step 2): code, no agent. Settings come from the merge
 * commit's `.aidlc/project.json`; each target runs from its own git worktree under the deploy home, never the working copy
 * the engine moves between run branches: a new one for each test server, one that stays for production (`live-folder.ts`).
 * A server the engine starts is recorded by PID and start time the moment it starts, and stopped by that PID only after
 * its start time says it is still the same process (never by name). Deploy keys come from the engine's secret store, reach
 * only the production and rollback commands, and are masked in every line the run log keeps. The raw command logs stay in
 * the deploy home, beside `secrets.json`, and are as private.
 */

/** A version that was live, newest last: where a rollback goes back to. */
export interface Release { run: number; sha: string }
/**
 * What runs a target: its run, the commit, the process the engine started (null: none running, or a deploy script that
 * exited), when it started, its folder; production keeps the releases before it (`history`, newest last) and, after a
 * rollback, whose release it took out (`undone`), so one whose save was lost is never tried again. `unbegun`: a release
 * whose command has not run. `script`: a deploy script put a version live here, so its address may answer with no process
 * of the engine's. Production with no version live has no commit (`sha` empty).
 */
export interface Slot {
  run: number; sha: string; pid: number | null; startedAt: number | null; dir: string | null; at: number; history?: Release[];
  undone?: { run: number; nothingBefore: boolean }; unbegun?: boolean; script?: boolean;
}
/** One deploy command as the log keeps it: the command, how it ended (null: still running as the server), its last lines. */
export interface DeployRun { step: DeployStep; command: string; exit: number | null; ms: number; tail: string }
export interface Launched { health: Health; failed: string | null; pid: number | null; startedAt: number | null; run: DeployRun;
  /** Windows: the command's own process, under the starter whose PID is `pid` (tools/hidden-start.ts). */
  commandPid?: number }
export type Secrets = (name: string) => string | undefined;

export const deployDir = (home: string) => path.join(home, "deploy");
const slotFile = (home: string, target: HealthTarget) => path.join(deployDir(home), `${target}.json`);

/** The project's own ports in place of the ones its settings name (PRD 19.6 R-4), from its history's folder, a run's folder too. */
export async function ownPortMoves(repo: string): Promise<PortMoves> {
  const dir = await gitRun(["rev-parse", "--git-common-dir"], repo);
  if (dir.exit !== 0) return {};
  try { return portMoves(JSON.parse(readFileSync(path.resolve(repo, dir.out.trim(), OWN_PORTS_FILE), "utf8"))); } catch { return {}; }
}

/**
 * What a commit's `.aidlc/project.json` holds under `deploy`, not judged yet: null when the file is missing there. With the
 * project's own ports in it, unless `written`: what an agent who changes the file has to see.
 */
export async function deployAt(repo: string, sha: string, written = false): Promise<{ raw: unknown } | { ok: false; problem: string } | null> {
  const r = await gitRun(["show", `${sha}:.aidlc/project.json`], repo);
  if (r.exit !== 0) return null;
  let all: unknown;
  try { all = JSON.parse(r.stdout ?? r.out); } catch { return { ok: false, problem: ".aidlc/project.json is not valid JSON" }; }
  const raw = all && typeof all === "object" ? (all as Record<string, unknown>).deploy : undefined;
  return { raw: written || raw === undefined ? raw : withOwnPorts(raw, await ownPortMoves(repo)) };
}
/** The project's deploy settings at a commit: null when `.aidlc/project.json` has none (or the file is missing there). */
export async function readDeploy(repo: string, sha: string): Promise<DeployRead | null> {
  const at = await deployAt(repo, sha);
  return at && "raw" in at ? deployOf(at.raw) : at;
}

/**
 * The deploy settings a run's merge commit deploys with: main's as they were just before that merge (its first parent), so
 * a request's own change to them counts from the next run, never for its own release or rollback. A commit that is no
 * merge (none of a run's) is read as it is. Not a sandbox: the commands still run that commit's code.
 */
export async function readOwnerDeploy(repo: string, sha: string): Promise<DeployRead | null> {
  const parents = (await gitRun(["rev-list", "--parents", "-n", "1", sha], repo)).out.trim().split(/\s+/);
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

/** The port on this computer the live app of a project has, by the settings it went live with; null: nothing live here. */
export async function livePort(repo: string, home: string): Promise<number | null> {
  const slot = readSlot(home, "production"), was = slot?.sha ? await readReleaseDeploy(repo, slot.sha) : null;
  if (!was?.ok || !isLoopback(was.deploy.production.health)) return null;
  return portOf(was.deploy.production.health);
}

/** The port an address uses, also when it does not name it. */
export const portOf = (url: string): number => { const u = new URL(url); return Number(u.port || (u.protocol === "https:" ? 443 : 80)); };
/** The ports of this computer that main's deploy settings use; `production` null: its live app is on another server. */
async function portsOnMain(repo: string): Promise<{ staging: number; production: number | null } | null> {
  const d = await readDeploy(repo, "refs/heads/main");
  return d?.ok ? { staging: portOf(d.deploy.staging.health), production: isLoopback(d.deploy.production.health) ? portOf(d.deploy.production.health) : null } : null;
}
/**
 * A new project's ports against the other projects' of this computer (PRD 19.6 R-4): two made from one repository name the
 * same, so only one of them could be live. The first that has one of them too, and a free pair of the project's own.
 */
export async function portClash(repo: string, ports: PortsFolder, others: readonly { id: string; name: string; repo: string }[]): Promise<PortClash | null> {
  const named = await portsOnMain(repo);
  if (!named) return null;
  const mine = [named.production, named.staging].filter((x) => x !== null);
  for (const o of others) {
    const theirs = await portsOnMain(o.repo), port = mine.find((x) => x === theirs?.staging || x === theirs?.production);
    if (port !== undefined) return { port, project: { id: o.id, name: o.name }, named, own: await freePorts(ports, () => false, async (x) => mine.includes(x) || (await answersOn(x))) };
  }
  return null;
}

/** A commit's `deploy.preview` (kontrak-agent-0.79 section 5): null when the commit or the setting is not there. */
export async function readPreview(repo: string, sha: string): Promise<PreviewRead | null> {
  const at = await deployAt(repo, sha);
  return at && "raw" in at ? previewOf(at.raw) : at;
}
/**
 * A port on 127.0.0.1 that nothing answers on, for a run's test server: a random one in 20000-39999, probed by connecting.
 * The engine opens no listener of its own (AGENTS.md section 1), so it never binds one to find out. A refused connection is
 * free; anything else (an answer, another error, no reply in 4 s; Windows takes about 2 s to refuse) counts as taken.
 * Another program may still take it before the server starts, and Windows keeps ranges to itself where nothing answers and
 * nothing may listen: `serveRun` says so.
 */
export async function freePort(tries = 12): Promise<number> {
  for (let i = 0; i < tries; i++) {
    const port = 20000 + Math.floor(Math.random() * 20000);
    if (!(await portAnswers(port))) return port;
  }
  throw new Error("No free port on 127.0.0.1.");
}
/**
 * A run's test server as the engine keeps it: its own process (PID and start time), its folder and its address. `stuck`:
 * its process would not stop; it is not tried again on every save, only before a new one starts.
 */
export interface PreviewSlot { pid: number | null; startedAt: number | null; dir: string; url: string; stuck?: boolean }
export const previewDir = (home: string) => path.join(home, "preview");
/** Where a run's own server gets its checkout. */
export const previewFolder = (home: string, id: number) => path.join(previewDir(home), `run-${id}`);
const previewFile = (home: string, id: number) => `${previewFolder(home, id)}.json`;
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
  try { rmSync(`${previewFolder(home, id)}.log`, { force: true }); } catch { /* left for the next start */ }
  writePreviewSlot(home, id, null);
  return true;
}
/** A clean checkout of `sha` for a run's test server, as its own detached worktree in the engine home. */
export async function previewTree(repo: string, dir: string, sha: string): Promise<void> {
  rmSync(dir, { recursive: true, force: true });
  await forgetWorktree(repo, dir);
  const r = await gitRun(["worktree", "add", "--detach", "--force", dir, sha], repo);
  if (r.exit !== 0) throw new Error(`git worktree add for ${sha.slice(0, 7)} failed (${r.exit}): ${r.out.trim().slice(-300)}`);
}

/**
 * The default secret store: `<home>/deploy/secrets.json`, `{ "NAME": "value" }`, filled in by a person outside the target
 * repository (agents never hold secrets, PRD §4). Read on every call, so a key added while a run waits counts on resume.
 */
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
  const r = await gitRun(["worktree", "add", "--detach", "--force", dir, sha], repo);
  if (r.exit !== 0) throw new Error(`git worktree add for ${sha.slice(0, 7)} failed (${r.exit}): ${r.out.trim().slice(-300)}`);
  return dir;
}
/** Removes a target's checkout; a folder a process still holds open (Windows) is left for the next prune, never an error. */
export async function dropWorktree(repo: string, dir: string | null): Promise<void> {
  if (!dir || !existsSync(dir)) return;
  const r = await gitRun(["worktree", "remove", "--force", dir], repo);
  if (r.exit !== 0) { try { rmSync(dir, { recursive: true, force: true }); } catch { /* still held open: pruned later */ } }
  await forgetWorktree(repo, dir);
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
type Started = { pid: number | null; startedAt: number | null };
/**
 * Stops the server a slot names when it is still the process the engine started: a PID whose start time differs (the
 * server ended and the number went to another program, after a restart for instance) is left alone, as already gone.
 * False when the engine's own server is still running afterwards, or when whether it is ours cannot be told.
 */
export async function stopOwn(s: Started): Promise<boolean> {
  const own = await ownProcess(s);
  return own === null ? false : own ? stopPid(s.pid!) : true;
}
/** Whether what the engine started there still runs; one whose start time cannot be read counts as running. */
export const isOwn = async (s: Started): Promise<boolean> => (await ownProcess(s)) !== false;
/** Null: a process of that number runs, and whether it is the engine's cannot be told. */
async function ownProcess(s: Started): Promise<boolean | null> {
  if (s.pid == null || !alive(s.pid)) return false;
  if (s.startedAt == null) return true;
  const started = await processStart(s.pid);
  if (started == null) return alive(s.pid) ? null : false;
  return Math.abs(started - s.startedAt) <= SAME_PROCESS_MS;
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

const HIDDEN_START = path.resolve(import.meta.dir, "../tools/hidden-start.ts");
/** How `launch` begins to say that another program has the address. */
export const ADDRESS_TAKEN = "Something already answers at";
const tailOf = (file: string) => (existsSync(file) ? readFileSync(file, "utf8").trim().split(/\r?\n/).slice(-20).join("\n") : "");
export async function answers(url: string, signal?: AbortSignal): Promise<number | null> {
  const limit = AbortSignal.timeout(5_000);
  try {
    const res = await fetch(url, { redirect: "manual", signal: signal ? AbortSignal.any([signal, limit]) : limit });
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
 * key never overrides; the home folder is the deploy home's own, kept while the server runs. `signal`: a person stopped
 * the work, so the wait ends and what was started is stopped like after any failed step.
 */
export async function launch(o: {
  cwd: string; command: string[]; url: string; target: HealthTarget; step: DeployStep; timeoutSec: number; logFile: string; homeDir: string;
  extraEnv: Record<string, string>; secrets: readonly string[]; pollMs: number; checkFree: boolean; onStart?: (pid: number, startedAt: number) => void; signal?: AbortSignal;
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
      return done(`${ADDRESS_TAKEN} ${new URL(o.url).href} (${taken}): the address is taken, so its health would not be this version's. Stop it, then try again.`, health(taken, 0, 1), null, null, null);
    }
  }
  mkdirSync(o.homeDir, { recursive: true });
  const env = { ...projectEnv(o.homeDir), ...o.extraEnv, ...listenEnv(o.url, o.target) };
  const out = openSync(o.logFile, "w");
  let exit: number | null = null, error: string | null = null;
  // `bun` is the engine's own runtime: started by its path, so a Windows `bun.cmd` shim never reads the arguments.
  const exe = o.command[0] === "bun" ? process.execPath : o.command[0]!;
  // On Windows through the engine's own starter, or a program the command starts would open a window (tools/hidden-start.ts).
  const pidFile = `${o.logFile}.pid`;
  rmSync(pidFile, { force: true });
  const [file, args, cwd] = process.platform === "win32" && existsSync(o.cwd) && Bun.which(exe, { cwd: o.cwd })
    ? [process.execPath, [HIDDEN_START, o.cwd, pidFile, exe, ...o.command.slice(1)], path.dirname(HIDDEN_START)] as const
    : [exe, o.command.slice(1), o.cwd] as const;
  const child = spawn(file, args, { cwd, env, detached: true, stdio: ["ignore", out, out], windowsHide: true });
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
    status = await answers(o.url, o.signal);
    last = Math.max(0, Math.round(performance.now() - c0));
    if (healthPassed(status) || Date.now() >= deadline || o.signal?.aborted) break;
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
  const own = existsSync(pidFile) ? Number(readFileSync(pidFile, "utf8")) : NaN;
  rmSync(pidFile, { force: true });
  return { ...done(failed, health(status, last, checks), pid, pid != null ? startedAt : null, pid != null ? null : exit), ...(own > 0 ? { commandPid: own } : {}) };
}

/**
 * A run's own server as it was started: its address, whether it is healthy and why not (`why`: more than a health check that
 * did not pass), its last HTTP status, and its command as the log keeps it. `taken`: another program got its port first.
 */
export interface Served { url: string; healthy: boolean; why: string | null; status: number | null; taken: boolean; run: DeployRun }
/** Whether the app ended because this port was refused to it, in the words of Bun and Node. Another port than its own is the app's fault. */
const refusedPort = (tail: string, url: string) => /\b(?:EADDRINUSE|EACCES)\b/.test(tail) && new RegExp(`\\b${new URL(url).port}\\b`).test(tail);
/**
 * Starts a run's own server and waits until it is healthy: from a clean checkout of `sha`, on a free port of 127.0.0.1
 * (`PORT`, `HOST`), with `AIDLC_RUN_ID` for its throwaway data. Its process is recorded the moment it starts, so
 * `stopRunPreview` ends it also after a crash; the caller calls that before (one server per run) and when this throws
 * (a folder, a port, git). A command that ends is no server: what it left running is stopped here, since nothing could find
 * it later and it would hold the folder. A port it could not have is no fault of the app: once more, on another.
 */
export async function serveRun(o: ServeRun): Promise<Served> {
  const app = await serveOnce(o);
  return app.taken && !o.signal?.aborted ? serveOnce(o) : app;
}
interface ServeRun { repo: string; home: string; id: number; sha: string; command: string[]; health: string; timeoutSec: number; pollMs: number; env?: Record<string, string>; signal?: AbortSignal }
async function serveOnce(o: ServeRun): Promise<Served> {
  const dir = previewFolder(o.home, o.id), url = `http://127.0.0.1:${await freePort()}${o.health}`, slot: PreviewSlot = { pid: null, startedAt: null, dir, url };
  await previewTree(o.repo, dir, o.sha);
  writePreviewSlot(o.home, o.id, slot);
  let began: { pid: number; at: number } | null = null;
  const out = await launch({ cwd: dir, command: o.command, url, target: "staging", step: "staging", timeoutSec: o.timeoutSec,
    // An app in Flutter takes its packages from New Order's own folder, where its checks found them.
    extraEnv: { AIDLC_RUN_ID: String(o.id), ...(existsSync(path.join(dir, "pubspec.yaml")) ? { PUB_CACHE: path.join(toolsHere().store, "pub"), FLUTTER_SUPPRESS_ANALYTICS: "true", ...(toolsHere().downloads ? { AIDLC_APP_DOWNLOADS: "1" } : {}) } : {}), ...o.env }, secrets: [], checkFree: true, logFile: `${dir}.log`, homeDir: path.join(previewDir(o.home), "home"),
    pollMs: o.pollMs, signal: o.signal, onStart: (pid, startedAt) => { began = { pid, at: startedAt }; writePreviewSlot(o.home, o.id, { ...slot, pid, startedAt }); } });
  // launch stops a server that failed its check; one still running here passed, or would not stop (its PID stays kept).
  const running = out.pid != null, healthy = running && !out.failed && out.health.ok;
  if (running) writePreviewSlot(o.home, o.id, { ...slot, pid: out.pid, startedAt: out.startedAt });
  else {
    const own = began as { pid: number; at: number } | null;
    if (own && out.run.exit !== null) await stopRest(out.commandPid ?? own.pid, own.at);
    await stopRunPreview(o.repo, o.home, o.id);
  }
  const taken = !running && (out.failed?.startsWith(ADDRESS_TAKEN) === true || refusedPort(out.run.tail, url));
  const why = healthy ? null : taken ? "Another program took its port just as it started." : out.failed ?? (out.health.ok ? "Its command ended: a test server must keep running, so the engine can stop it after the decision." : null);
  return { url, healthy, why, status: taken ? null : out.health.status, taken, run: out.run };
}
