import { expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

// Starting a program takes a tenth of a second or more on Windows, and some tests here start many: bun's own 5 s is too short.
setDefaultTimeout(60_000);

test("a run of the tests leaves nothing behind, tracked or not, and takes away what a killed run left, never a running one's", async () => {
  const ended = Bun.spawn([process.execPath, "-e", "0"]);
  await ended.exited;
  const code = `import { mkdirSync, writeFileSync } from "node:fs"; import { cleanup, SCRATCH } from "./test/helpers";
    mkdirSync(SCRATCH + "/cli-solo.aidlc-home/runs", { recursive: true }); writeFileSync(SCRATCH + "/installs.txt", "x"); console.log(SCRATCH); await cleanup();`;
  const root = path.resolve(import.meta.dir, "../../../.superpowers/scratch/engine-tests"), of = (pid: number) => path.join(root, String(pid));
  mkdirSync(path.join(of(ended.pid), "left"), { recursive: true });
  const live = Bun.spawn([process.execPath, "-e", "setInterval(() => {}, 1000)"]);
  mkdirSync(of(live.pid), { recursive: true }); writeFileSync(path.join(of(live.pid), "a.txt"), "x");
  try {
    const p = Bun.spawn([process.execPath, "-e", code], { cwd: path.resolve(import.meta.dir, ".."), stdout: "pipe", stderr: "inherit" });
    const [out, exit] = await Promise.all([new Response(p.stdout).text(), p.exited]);
    expect([exit, out.trim(), existsSync(of(p.pid))]).toEqual([0, of(p.pid), false]);
    expect([existsSync(of(ended.pid)), existsSync(of(live.pid))]).toEqual([false, true]);
  } finally {
    live.kill(); await live.exited;
  }
});
