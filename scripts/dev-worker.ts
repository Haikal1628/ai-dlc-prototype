// The job worker under `bun run dev`: started again when its code changes, once the AI step it is at has ended.
// (`bun --watch` ends the process at every saved file, and with it the model call of a request, which is paid for again.)
import { watch } from "node:fs";
import path from "node:path";

const ROOT = path.join(import.meta.dir, "..");
/** The code the worker loads. */
const DIRS = ["apps/api/src", "apps/engine/src", "packages/shared/src", "packages/ui/src/lib"].map((d) => path.join(ROOT, d));
export const isCode = (file: string) => /\.(ts|json)$/.test(file) && !/\.test(-util)?\.ts$|(^|[\\/])tests[\\/]/.test(file);
/** An editor writes one save in several steps, and "Save all" several files. */
const SETTLE_MS = 300;

/** Runs `command` until `stop()`. It says "running" once it can be spoken to, and ends itself on "reload" and "stop". */
export function runWorker({ command, cwd, dirs, say }: { command: string[]; cwd: string; dirs: string[]; say: (line: string) => void }) {
  let child: Bun.Subprocess | undefined, running = false, changed = false, stopping = false;
  const start = () => {
    running = changed = false;
    child = Bun.spawn(command, { cwd, stdio: ["ignore", "inherit", "inherit"], ipc: (m) => { if (m === "running") { running = true; if (changed) reload(); } } });
    void child.exited.then((code) => {
      child = undefined;
      if (stopping) return;
      if (changed) start();
      else say(`The worker ended (${code}). It starts again when its code changes.`);
    });
  };
  const reload = () => { say("The worker's code changed. It starts again now, or once the AI step it is at has ended."); child?.send("reload"); };
  let settle: Timer | undefined;
  const onSaved = () => {
    if (stopping || changed) return;
    if (!child) return start();
    changed = true;
    if (running) reload();
  };
  const watchers = dirs.map((dir) => watch(dir, { recursive: true }, (_, file) => {
    if (file && isCode(file)) { clearTimeout(settle); settle = setTimeout(onSaved, SETTLE_MS); }
  }));
  start();
  return {
    async stop() {
      stopping = true;
      clearTimeout(settle);
      for (const w of watchers) w.close();
      if (running) child?.send("stop"); else child?.kill();
      await child?.exited;
    },
  };
}

if (import.meta.main) {
  const worker = runWorker({ command: [process.execPath, "src/worker.ts"], cwd: path.join(ROOT, "apps/api"), dirs: DIRS, say: console.log });
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => void worker.stop().then(() => process.exit(0)));
}
