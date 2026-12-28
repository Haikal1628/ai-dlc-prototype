import { spawn } from "node:child_process";
import path from "node:path";

// The API of the browser tests (playwright.config.ts), the same on every system: its own database made when missing,
// emptied, migrated and seeded, then the API with its worker beside it until Playwright ends them. Run by bun.
const root = path.resolve(import.meta.dirname, "../../..");
if (!URL.parse(process.env.DATABASE_URL ?? "")?.pathname.endsWith("_e2e")) throw new Error("The E2E database name must end in _e2e (its schema is dropped at start).");

const bun = (args, env = {}) => {
  const p = spawn(process.execPath, args, { cwd: root, env: { ...process.env, ...env }, stdio: "inherit" });
  return { p, ended: new Promise((r) => p.once("exit", (code) => r(code ?? 1))) };
};
for (const args of [
  ["-e", 'await (await import("./apps/api/src/db/migrate.ts")).createDatabase(process.env.DATABASE_URL)'],
  ["run", "--filter", "@starterkit/api", "db:reset"],
]) {
  const code = await bun(args).ended;
  if (code) process.exit(code);
}
// The report files' folder needs permissions Windows doesn't have (scripts/setup.ts goes on without it too): there only
// the specs that make a report fail.
const reports = await bun(["apps/api/src/modules/reports/volume.ts"]).ended;
if (reports && process.platform !== "win32") process.exit(reports);
const worker = bun(["apps/api/src/worker.ts"], { INTEGRATION_ALLOW_PRIVATE: "true" });
const code = await bun(["apps/api/src/index.ts"]).ended;
worker.p.kill();
process.exit(code);
