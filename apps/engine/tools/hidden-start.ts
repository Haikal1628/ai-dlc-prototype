import { writeFileSync } from "node:fs";

/**
 * Windows only: starts a deploy command so that nothing of it opens a window (30 December 2026: a Next.js app's start script
 * started its server, and a terminal opened on the person's screen). `src/deploy.ts` starts a server detached, so it outlives
 * the worker; a detached process has no console, and every program it starts then gets a new one, in a window. This program is
 * the detached one: it starts the command with a hidden console, which everything below it shares, and ends as it ends.
 * It runs in the engine's own folder: a bunfig.toml or .env of the project would reach it otherwise. The command's own PID
 * goes into a file: what the command leaves running when it ends is found by its parent (`stopRest`).
 */
const [cwd, pidFile, exe, ...args] = process.argv.slice(2);
if (!cwd || !pidFile || !exe) {
  console.error("Usage: hidden-start.ts <folder> <file for the PID> <program> [arguments]");
  process.exit(2);
}
try {
  const app = Bun.spawn([exe, ...args], { cwd, env: process.env, stdin: "ignore", stdout: "inherit", stderr: "inherit", windowsHide: true });
  writeFileSync(pidFile, String(app.pid));
  process.exit(await app.exited);
} catch (e) {
  console.error(`${exe} could not start: ${(e as Error).message}`);
  process.exit(1);
}
