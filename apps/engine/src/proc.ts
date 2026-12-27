import { renameSync } from "node:fs";
/** Child processes for the engine: a scrubbed environment (no tokens, no keys, PRD §9) and a hard time limit. */

/** Only what a compiler, git and a test runner need to start. Every token, key and cloud credential stays out. */
const KEEP = ["PATH", "Path", "PATHEXT", "SystemRoot", "SYSTEMROOT", "windir", "WINDIR", "ComSpec", "TEMP", "TMP", "HOME", "USERPROFILE", "HOMEDRIVE", "HOMEPATH", "LOCALAPPDATA", "APPDATA", "LANG"];
export function scrubbedEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const k of KEEP) { const v = process.env[k]; if (v != null) env[k] = v; }
  return env;
}

/** `out` is stdout and stderr together; `stdout` alone when a caller parses it. */
export interface Ran { exit: number; out: string; ms: number; stdout?: string }
/**
 * Runs `cmd` in `cwd` with the scrubbed environment; stdout and stderr together; killed after `timeoutMs` (0: never).
 * `onLine` gets each stdout line as the process writes it (a watcher on screen); the result still holds all of it.
 * `input`: what the process reads on stdin (nothing without it).
 */
export async function sh(cmd: string[], cwd: string, timeoutMs = 120_000, env: Record<string, string> = scrubbedEnv(), onLine?: (line: string) => void, input?: string): Promise<Ran> {
  const t0 = performance.now();
  const p = Bun.spawn(cmd, { cwd, env, stdout: "pipe", stderr: "pipe", stdin: input === undefined ? "ignore" : Buffer.from(input), ...(timeoutMs > 0 ? { timeout: timeoutMs } : {}) });
  const [out, err, exit] = await Promise.all([onLine ? readLines(p.stdout, onLine) : new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { exit, out: out + err, stdout: out, ms: Math.max(1, Math.round(performance.now() - t0)) };
}

/** The whole stream as text, handing each complete line to `onLine` on the way; a watcher that throws never stops the read. */
async function readLines(stream: ReadableStream<Uint8Array>, onLine: (line: string) => void): Promise<string> {
  const dec = new TextDecoder();
  let all = "", rest = "";
  const emit = (l: string) => { try { onLine(l.replace(/\r$/, "")); } catch { /* the watcher's fault, not the process's */ } };
  for await (const chunk of stream) {
    const text = dec.decode(chunk, { stream: true });
    all += text;
    const parts = (rest + text).split("\n");
    rest = parts.pop() ?? "";
    for (const l of parts) emit(l);
  }
  const tail = dec.decode();
  all += tail;
  if (rest + tail) emit(rest + tail);
  return all;
}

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
