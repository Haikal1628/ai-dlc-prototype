import { rmSync } from "node:fs";
import path from "node:path";
import { createFixture } from "../src/fixture";

/** Test projects live in the repo's gitignored scratch folder, never in this repository itself (AGENTS.md §1). */
export const SCRATCH = path.resolve(import.meta.dir, "../../../.superpowers/scratch/engine-tests");
let n = 0;
/** A fresh copy of the sample project in its own folder, with its own git history. */
export async function freshProject(name: string): Promise<string> {
  const dir = path.join(SCRATCH, `${name}-${process.pid}-${n++}`);
  rmSync(dir, { recursive: true, force: true });
  await createFixture(dir);
  return dir;
}
