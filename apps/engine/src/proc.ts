import { readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
/** Child processes for the engine: a scrubbed environment (no tokens, no keys, PRD §9) and a hard time limit. */

/** Only what a compiler, git and a test runner need to start. Every token, key and cloud credential stays out. */
const KEEP = ["PATH", "Path", "PATHEXT", "SystemRoot", "SYSTEMROOT", "windir", "WINDIR", "ComSpec", "TEMP", "TMP", "HOME", "USERPROFILE", "HOMEDRIVE", "HOMEPATH", "LOCALAPPDATA", "APPDATA", "LANG"];
export function scrubbedEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const k of KEEP) { const v = process.env[k]; if (v != null) env[k] = v; }
  return env;
}

/**
 * The environment of a program of the target project (a check, a server): scrubbed, with a home folder of its own and no
 * sign-in or key files of the person who runs the engine. The engine's own `bun` stands first in PATH, so a script that
 * starts `bun` itself finds a real program: npm installs a .cmd on Windows, which most programs cannot start.
 */
export function projectEnv(home: string): Record<string, string> {
  const env: Record<string, string> = { ...scrubbedEnv(), HOME: home, USERPROFILE: home, HOMEPATH: home, APPDATA: home, LOCALAPPDATA: home };
  const own = path.dirname(process.execPath);
  for (const k of WINDOWS ? ["PATH", "Path"] : ["PATH"]) env[k] = env[k] ? `${own}${path.delimiter}${env[k]}` : own;
  return env;
}

/**
 * `out` is stdout and stderr together; `stdout` alone when a caller parses it. `stopped`: it did not end by itself, its time
 * was up or a person asked (its exit code is never 0 then). `left`: it ended, but a program it had started still held its
 * output, and whether that one was stopped.
 */
export interface Ran { exit: number; out: string; ms: number; stdout?: string; stopped?: "time" | "asked"; left?: "stopped" | "running" }
export interface ShOptions {
  /** Each stdout line as the process writes it (a watcher on screen); the result still holds all of it. */
  onLine?: (line: string) => void;
  /** What the process reads on stdin (nothing without it). */
  input?: string;
  /** Aborted, the process is stopped with everything it started, and the call returns at once. */
  signal?: AbortSignal;
  /** In a process group of its own (not on Windows, which needs none), so what it leaves running can be stopped too. */
  group?: boolean;
}
const WINDOWS = process.platform === "win32";
/** How long the output of a program that has ended may stay open: another one it started holds it then, not waited for. */
const OUTPUT_GRACE_MS = 3_000;
/** The programs at work in a group of their own. Ctrl+C in a terminal does not reach those: they end with the engine. */
const groups = new Set<number>();
process.on("exit", () => { for (const g of groups) signal(-g, "SIGKILL"); });

/**
 * Runs `cmd` in `cwd` with the scrubbed environment; stopped with everything it started after `timeoutMs` (0: never) or on
 * the caller's signal. A server a test leaves behind never keeps the caller waiting: the result comes once the program
 * itself has ended, and what still holds its output is stopped. `windowsHide`: from a worker without a terminal, Windows would
 * open a window for it and for each program it starts.
 */
export async function sh(cmd: string[], cwd: string, timeoutMs = 120_000, env: Record<string, string> = scrubbedEnv(), o: ShOptions = {}): Promise<Ran> {
  if (o.signal?.aborted) return { exit: 1, out: "", stdout: "", ms: 1, stopped: "asked" };
  const t0 = performance.now(), began = Date.now();
  const group = !!o.group && !WINDOWS;
  const p = Bun.spawn(cmd, { cwd, env, windowsHide: true, stdout: "pipe", stderr: "pipe", stdin: o.input === undefined ? "ignore" : Buffer.from(o.input), ...(group ? { detached: true } : {}) });
  if (group) groups.add(p.pid);
  const out = reading(p.stdout, o.onLine), err = reading(p.stderr), read = Promise.all([out.end, err.end]);
  let why: Ran["stopped"], cut = () => {}, code = 1;
  const over = p.exited.then((c) => { code = c; });
  const asked = new Promise<void>((done) => { cut = done; });
  const stop = (w: Ran["stopped"]) => { why ??= w; cut(); };
  const timer = timeoutMs > 0 ? setTimeout(() => stop("time"), timeoutMs) : undefined;
  const onAbort = () => stop("asked");
  o.signal?.addEventListener("abort", onAbort, { once: true });
  try {
    await Promise.race([over, asked]);
    const stopped = p.exitCode === null && p.signalCode === null ? why : undefined;
    if (stopped) await stopPid(p.pid);
    // One that would not stop is not waited for either: the caller goes on, as after its own end.
    await within(over, OUTPUT_GRACE_MS);
    const ended = Date.now();
    let left: Ran["left"];
    if (!(await within(read, OUTPUT_GRACE_MS))) {
      const gone = WINDOWS ? await stopLeft(p.pid, began, ended) : group && await stopGroup(p.pid);
      if (!(await within(read, gone ? OUTPUT_GRACE_MS : 0))) { out.drop(); err.drop(); }
      if (!stopped) left = gone ? "stopped" : "running";
    }
    return { exit: stopped ? code || 1 : code, out: out.text() + err.text(), stdout: out.text(), ms: Math.max(1, Math.round(performance.now() - t0)), ...(stopped ? { stopped } : {}), ...(left ? { left } : {}) };
  } finally {
    clearTimeout(timer);
    o.signal?.removeEventListener("abort", onAbort);
    groups.delete(p.pid);
  }
}

/** Whether `p` settles within `ms`. */
async function within(p: Promise<unknown>, ms: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<false>((done) => { timer = setTimeout(() => done(false), ms); });
  try { return await Promise.race([p.then(() => true as const), late]); } finally { clearTimeout(timer); }
}

/** A stream read as text, each complete line handed to `onLine` on the way (one that throws never stops the read); `drop` ends the read early. */
function reading(stream: ReadableStream<Uint8Array>, onLine?: (line: string) => void) {
  const from = stream.getReader(), dec = new TextDecoder();
  let all = "", rest = "";
  const emit = (l: string) => { try { onLine?.(l.replace(/\r$/, "")); } catch { /* the watcher's fault, not the process's */ } };
  const take = (text: string) => {
    all += text;
    if (!onLine) return;
    const parts = (rest + text).split("\n");
    rest = parts.pop() ?? "";
    for (const l of parts) emit(l);
  };
  const end = (async () => {
    for (;;) {
      const { done, value } = await from.read();
      if (done) break;
      take(dec.decode(value, { stream: true }));
    }
    take(dec.decode());
    if (rest) emit(rest);
  })();
  return { end, text: () => all, drop: () => { from.cancel().catch(() => {}); } };
}

/** Sends a signal to a process, or to a group (a negative number); false when nothing is there to take it. */
function signal(pid: number, sig: "SIGTERM" | "SIGKILL" | 0): boolean {
  try { process.kill(pid, sig); return true; } catch { return false; }
}
/** Linux's own line on a process. Null on another system, and once the process is gone. */
function statOf(pid: number): { pid: number; state: string; parent: number; group: number } | null {
  try {
    const s = readFileSync(`/proc/${pid}/stat`, "utf8"), [state, parent, group] = s.slice(s.lastIndexOf(")") + 2).split(" ");
    return { pid, state: state!, parent: Number(parent), group: Number(group) };
  } catch { return null; }
}
const linuxProcesses = () => readdirSync("/proc").filter((d) => /^\d+$/.test(d)).map((d) => statOf(Number(d))).filter((x) => x !== null);
/** Whether the process still runs (signal 0 checks without touching it). One that ended and waits to be cleared away does not. */
export const alive = (pid: number): boolean => signal(pid, 0) && statOf(pid)?.state !== "Z";
/** `pid` and every process under it, on macOS and Linux (Windows' taskkill walks the tree itself). */
async function tree(pid: number): Promise<number[]> {
  let all: { pid: number; parent: number }[] = process.platform === "linux" ? linuxProcesses() : [];
  if (process.platform !== "linux") {
    const p = Bun.spawn(["ps", "-A", "-o", "pid=,ppid="], { stdout: "pipe", stderr: "ignore", stdin: "ignore", timeout: 10_000 });
    all = (await new Response(p.stdout).text()).trim().split("\n").map((l) => l.trim().split(/\s+/).map(Number)).map(([id, parent]) => ({ pid: id!, parent: parent! }));
  }
  const out = [pid];
  for (let i = 0; i < out.length; i++) out.push(...all.filter((x) => x.parent === out[i]).map((x) => x.pid));
  return out;
}
/** Asks to end, then ends: true once `gone` says so. */
async function end(send: (sig: "SIGTERM" | "SIGKILL") => void, gone: () => boolean): Promise<boolean> {
  for (const sig of ["SIGTERM", "SIGKILL"] as const) {
    send(sig);
    for (let i = 0; i < 50 && !gone(); i++) await Bun.sleep(100);
    if (gone()) return true;
  }
  return false;
}
const stopGroup = (id: number) => end((sig) => signal(-id, sig), () => !signal(-id, 0) || (process.platform === "linux" && !linuxProcesses().some((x) => x.group === id && x.state !== "Z")));
/** Stops a process the engine started, with everything under it, by its own PID (never by name). True once it is gone. */
export async function stopPid(pid: number): Promise<boolean> {
  if (!alive(pid)) return true;
  if (!WINDOWS) {
    const all = await tree(pid).catch(() => [pid]);
    return end((sig) => { signal(-pid, sig); for (const id of all) signal(id, sig); }, () => !all.some(alive));
  }
  // Not through `sh`, which stops its own programs with this.
  await Bun.spawn(["taskkill", "/PID", String(pid), "/T", "/F"], { windowsHide: true, stdout: "ignore", stderr: "ignore", stdin: "ignore", timeout: 30_000 }).exited;
  for (let i = 0; i < 50 && alive(pid); i++) await Bun.sleep(100);
  return !alive(pid);
}
/**
 * Stops what a program that has ended left running, on Windows: it still knows whose child a process was. Only those that
 * began while the program ran, since its number may be another program's by now. False when none was found or one stayed.
 */
async function stopLeft(pid: number, began: number, ended: number): Promise<boolean> {
  const ask = `Get-CimInstance Win32_Process -Filter 'ParentProcessId=${pid}' | ForEach-Object { "$($_.ProcessId) $($_.CreationDate.ToUniversalTime().ToString('o'))" }`;
  const p = Bun.spawn(["powershell", "-NoProfile", "-NonInteractive", "-Command", ask], { windowsHide: true, stdout: "pipe", stderr: "ignore", stdin: "ignore", timeout: 60_000 });
  const found = (await new Response(p.stdout).text()).trim().split(/\r?\n/).map((l) => l.split(" ") as [string, string])
    .filter(([id, at]) => Number(id) > 0 && Date.parse(at) >= began - 1_000 && Date.parse(at) <= ended + 1_000);
  const gone = await Promise.all(found.map(([id]) => stopPid(Number(id))));
  return gone.length > 0 && gone.every(Boolean);
}
/** Stops what a program that `launch` started, in a group of its own, left running when it ended. */
export const stopRest = (pid: number, began: number): Promise<boolean> => (WINDOWS ? stopLeft(pid, began, Date.now()) : stopGroup(pid));

/**
 * A change of a file that rides out Windows holding it for a moment (an indexer or antivirus reading it: EPERM, EBUSY,
 * EACCES), up to about 2 s; any other error, or one that lasts, is thrown.
 */
export function retried(f: () => void): void {
  for (let i = 0; ; i++) {
    try { f(); return; } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (i >= 20 || (code !== "EPERM" && code !== "EBUSY" && code !== "EACCES")) throw e;
      Bun.sleepSync(100);
    }
  }
}
export const replaceFile = (tmp: string, file: string): void => retried(() => renameSync(tmp, file));
/** The same for a folder made beside the one it replaces. */
export const replaceFolder = (next: string, dir: string): void => retried(() => { rmSync(dir, { recursive: true, force: true }); renameSync(next, dir); });
