import { describe, expect, it } from "bun:test";
import { cp, mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, parse, relative } from "node:path";

const API = join(import.meta.dir, "../..");
// drizzle-kit joins `--out` onto its cwd, so the copy must sit on the API's drive: on Windows the temp folder may not
// (C: against D:), and then it goes under the repository's gitignored .superpowers/scratch instead.
async function tempRoot(): Promise<string> {
  if (parse(tmpdir()).root.toLowerCase() === parse(API).root.toLowerCase()) return tmpdir();
  const scratch = join(API, "../../.superpowers/scratch");
  await mkdir(scratch, { recursive: true });
  return scratch;
}

describe("schema.ts and the migrations agree", () => {
  it("drizzle-kit finds nothing to generate: every table, column and index in a schema.ts has its migration", async () => {
    // On a copy of drizzle/, so a missing migration is reported, never written. drizzle-kit prefixes `--out` with "./".
    const dir = await mkdtemp(join(await tempRoot(), "drift-"));
    try {
      await cp(join(API, "drizzle"), join(dir, "drizzle"), { recursive: true });
      const before = await readdir(join(dir, "drizzle"));
      const kit = Bun.spawnSync([process.execPath, "x", "drizzle-kit", "generate", "--dialect=postgresql", "--schema=./src/modules/*/schema.ts", `--out=${relative(API, join(dir, "drizzle"))}`], { cwd: API });
      const out = kit.stdout.toString() + kit.stderr.toString();
      expect(kit.exitCode).toBe(0);
      expect((await readdir(join(dir, "drizzle"))).filter((f) => !before.includes(f)), "a schema.ts change without its migration: run `bun run db:generate -- --name=<name>`").toEqual([]);
      expect(out).toContain("No schema changes");
    } finally {
      await rm(dir, { recursive: true });
    }
  });
});
