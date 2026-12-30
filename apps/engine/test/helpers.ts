import { readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { previewDir, readPreviewSlot, readSlot, stopOwn } from "../src/deploy";
import { createFixture } from "../src/fixture";

const ALL = path.resolve(import.meta.dir, "../../../.superpowers/scratch/engine-tests");
/**
 * Test projects live in the repo's gitignored scratch folder, never in this repository itself (AGENTS.md §1): one folder
 * per test process, so whatever its tests make there, tracked or not, goes with it.
 */
export const SCRATCH = path.join(ALL, String(process.pid));
let n = 0;
const made = new Set<string>();
/** Marks a project a test made, so its servers are stopped (`stopServers`). */
export function track(dir: string): string {
  made.add(dir);
  return dir;
}
/** On Windows a program that just ended (a browser, a server) may hold its folder a moment longer. */
function remove(dir: string): void {
  for (let i = 0; ; i++) {
    try { return rmSync(dir, { recursive: true, force: true }); } catch (e) {
      if (i >= 50 || !["EBUSY", "EPERM", "EACCES", "ENOTEMPTY"].includes((e as NodeJS.ErrnoException).code ?? "")) throw e;
      Bun.sleepSync(100);
    }
  }
}
const homesOf = (d: string) => [`${d}-home`, `${d}.aidlc-home`];
/** Some tests break an engine home on purpose (a folder that is a file, a slot file that isn't one): it names no server. */
function known<T>(read: () => T, none: T): T {
  try { return read(); } catch { return none; }
}
/**
 * Stops the servers the runs of a test left up, as they do for a person (a run waits for the final approval with its own
 * test server, a release stays live): the engine's own processes, by the PIDs it keeps. All at once: each stop reads the
 * process's start time (PowerShell on Windows, about a second), and one after another they outrun a hook's time.
 */
export async function stopServers(): Promise<void> {
  const slots = [...made].flatMap(homesOf).flatMap((home) => {
    const runs = known(() => readdirSync(previewDir(home)), []).flatMap((f) => /^run-(\d+)\.json$/.exec(f)?.[1] ?? []);
    return [
      ...(["staging", "production"] as const).map((t) => known(() => readSlot(home, t), null)),
      ...runs.map((id) => known(() => readPreviewSlot(home, Number(id)), null)),
    ];
  });
  await Promise.all(slots.map((s) => (s?.pid != null ? stopOwn(s) : null)));
}
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === "EPERM"; } };
/** Called once after the whole run (test/cleanup.ts, preloaded by bunfig.toml): no run leaves its folders or a server behind. */
export async function cleanup(): Promise<void> {
  await stopServers();
  made.clear();
  remove(SCRATCH);
  // A run that was killed cleaned up nothing.
  for (const d of known(() => readdirSync(ALL), [])) if (/^\d+$/.test(d) && !alive(Number(d))) known(() => rmSync(path.join(ALL, d), { recursive: true, force: true }), undefined);
}
/** A fresh copy of the sample project in its own folder, with its own git history. */
export async function freshProject(name: string): Promise<string> {
  const dir = track(path.join(SCRATCH, `${name}-${process.pid}-${n++}`));
  rmSync(dir, { recursive: true, force: true });
  await createFixture(dir);
  return dir;
}
