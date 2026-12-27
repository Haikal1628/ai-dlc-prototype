import { rmSync } from "node:fs";
import path from "node:path";
import { createFixture } from "../src/fixture";

/** Test projects live in the repo's gitignored scratch folder, never in this repository itself (AGENTS.md §1). */
export const SCRATCH = path.resolve(import.meta.dir, "../../../.superpowers/scratch/engine-tests");
let n = 0;
const made = new Set<string>();
/** Marks a folder a test made, so `cleanup` removes it and the engine homes beside it once every test file has run. */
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
/** Called once after the whole run (test/cleanup.ts, preloaded by bunfig.toml): no run leaves its folders behind. */
export function cleanup(): void {
  for (const d of made) for (const p of [d, `${d}-home`, `${d}.aidlc-home`]) remove(p);
  made.clear();
}
/** A fresh copy of the sample project in its own folder, with its own git history. */
export async function freshProject(name: string): Promise<string> {
  const dir = track(path.join(SCRATCH, `${name}-${process.pid}-${n++}`));
  rmSync(dir, { recursive: true, force: true });
  await createFixture(dir);
  return dir;
}
