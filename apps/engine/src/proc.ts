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
/** Runs `cmd` in `cwd` with the scrubbed environment; stdout and stderr together; killed after `timeoutMs` (0: never). */
export async function sh(cmd: string[], cwd: string, timeoutMs = 120_000, env: Record<string, string> = scrubbedEnv()): Promise<Ran> {
  const t0 = performance.now();
  const p = Bun.spawn(cmd, { cwd, env, stdout: "pipe", stderr: "pipe", stdin: "ignore", ...(timeoutMs > 0 ? { timeout: timeoutMs } : {}) });
  const [out, err, exit] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { exit, out: out + err, stdout: out, ms: Math.max(1, Math.round(performance.now() - t0)) };
}
