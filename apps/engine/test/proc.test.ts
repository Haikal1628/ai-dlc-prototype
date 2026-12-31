import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { runCi } from "../src/ci";
import { alive, projectEnv, replaceFolder, sh, stopPid } from "../src/proc";
import { readProject } from "../src/project";
import { freshProject, SCRATCH } from "./helpers";

/**
 * How the engine ends a program it started: a person stops the AI, the time limit passes, or the program itself ends and
 * leaves another one running (a test's server) that still holds its output. Real processes, stopped by their own PID.
 */
setDefaultTimeout(60_000);
const BUN = process.execPath, cwd = process.cwd();
/** A program that lives for a minute and outlives its parent; `keeps`: it writes where its parent does. */
const child = (keeps: boolean, detached = true) => `const c = require("node:child_process").spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], { detached: ${detached}, stdio: ${keeps ? '"inherit"' : '"ignore"'} }); c.unref(); console.log("child " + c.pid);`;
/** Left behind the ordinary way: Windows ends a child with its parent, unless it was let go. */
const leftBehind = child(true, process.platform === "win32");
const pidIn = (text: string) => Number(/child (\d+)/.exec(text)?.[1]);
const mine = new Set<number>();
afterEach(async () => { for (const pid of mine) await stopPid(pid); mine.clear(); });

describe("the environment of a program of the project", () => {
  test("a program that names bun itself finds the engine's own, not npm's .cmd, which Windows does not start for another program", () => {
    const env = projectEnv("/nowhere/home");
    expect(path.dirname(Bun.which("bun", { PATH: env.PATH! })!)).toBe(path.dirname(BUN));
  });

  test("no home of the person who runs the engine, and none of their keys", () => {
    process.env.AIDLC_TEST_TOKEN = "secret";
    try {
      const env = projectEnv("/nowhere/home");
      expect([env.HOME, env.USERPROFILE, env.HOMEPATH, env.APPDATA, env.LOCALAPPDATA]).toEqual(Array(5).fill("/nowhere/home"));
      expect(Object.values(env)).not.toContain("secret");
    } finally { delete process.env.AIDLC_TEST_TOKEN; }
  });
});

describe("ending a program", () => {
  test("a signal stops it and everything it started, and what it wrote is kept", async () => {
    const stop = new AbortController();
    const r = await sh([BUN, "-e", `${child(true)} setTimeout(() => {}, 60000);`], cwd, 0, undefined, {
      signal: stop.signal, onLine: (l) => { mine.add(pidIn(l)); stop.abort(); },
    });
    expect(r.stopped).toBe("asked");
    expect(r.exit).not.toBe(0);
    expect(r.ms).toBeLessThan(20_000);
    expect(alive(pidIn(r.out))).toBe(false);
  });

  test("a signal given before the start: the program never starts", async () => {
    const mark = path.join(SCRATCH, `proc-never-${process.pid}.txt`);
    rmSync(mark, { force: true });
    const r = await sh([BUN, "-e", `require("node:fs").writeFileSync(${JSON.stringify(mark)}, "x")`], cwd, 0, undefined, { signal: AbortSignal.abort() });
    expect([r.stopped, r.exit === 0, r.out]).toEqual(["asked", false, ""]);
    expect(existsSync(mark)).toBe(false);
  });

  test("the time limit stops everything it started too", async () => {
    const r = await sh([BUN, "-e", `${child(true)} setTimeout(() => {}, 60000);`], cwd, 3_000, undefined, { group: true });
    mine.add(pidIn(r.out));
    expect(r.stopped).toBe("time");
    expect(r.exit).not.toBe(0);
    expect(r.ms).toBeLessThan(20_000);
    expect(alive(pidIn(r.out))).toBe(false);
  });

  test("it ended and left a program that holds its output: the result comes at once, and that program is stopped", async () => {
    const r = await sh([BUN, "-e", `${leftBehind} console.log("3 pass"); process.exit(0);`], cwd, 50_000, undefined, { group: true });
    mine.add(pidIn(r.out));
    expect(r).toMatchObject({ exit: 0, left: "stopped" });
    expect(r.stopped).toBeUndefined();
    expect(r.stdout).toContain("3 pass");
    expect(r.ms).toBeLessThan(25_000);
    expect(alive(pidIn(r.out))).toBe(false);
  });

  test("a program it left on purpose, with nothing to do with its output, goes on", async () => {
    const r = await sh([BUN, "-e", `${child(false)} process.exit(0);`], cwd, 50_000, undefined, { group: true });
    mine.add(pidIn(r.out));
    expect(r.exit).toBe(0);
    expect(r.left).toBeUndefined();
    expect(alive(pidIn(r.out))).toBe(true);
  });

  test("a program that ends by itself is as it was: its own exit code, all it wrote, nothing said about a stop", async () => {
    const stop = new AbortController();
    const r = await sh([BUN, "-e", `console.log("a"); console.error("b"); process.exit(3)`], cwd, 50_000, undefined, { signal: stop.signal });
    stop.abort();
    expect(r).toMatchObject({ exit: 3, stdout: "a\n", out: "a\nb\n" });
    expect("stopped" in r || "left" in r).toBe(false);
  });
});

describe("the project's checks", () => {
  const ci = async (name: string, script: string) => {
    const dir = await freshProject(`proc-${name}`);
    // `bun` as a project names it: on Windows that is often a batch file, which would hide whose child the server is.
    return runCi(dir, { ...(await readProject(dir)), ci: [["bun", "-e", script]] });
  };

  test("a test that leaves a server running passes at once, says so, and the server is stopped", async () => {
    const r = await ci("leaves", `${leftBehind} console.log("3 pass"); process.exit(0);`);
    mine.add(pidIn(r.commands[0]!.tail));
    expect(r.pass).toBe(true);
    expect(r.ms).toBeLessThan(25_000);
    expect(r.commands[0]).toMatchObject({ exit: 0, command: expect.stringMatching(/^bun -e /) });
    expect(r.commands[0]!.tail).toContain("3 pass");
    expect(r.commands[0]!.tail).toEndWith("It ended but left a program running, which the engine stopped. A test has to stop what it starts.");
    expect(alive(pidIn(r.commands[0]!.tail))).toBe(false);
  });

  test("a check that ended by itself says nothing of the kind", async () => {
    const r = await ci("clean", `console.log("3 pass")`);
    expect(r.commands[0]).toMatchObject({ exit: 0, tail: "3 pass" });
  });

  test("a check past its time is stopped with what it started, fails, and says why", async () => {
    const dir = await freshProject("proc-late");
    const r = await runCi(dir, { ...(await readProject(dir)), ci: [["bun", "-e", `${child(true)} setTimeout(() => {}, 60000);`], ["bun", "-e", "0"]] }, 3_000);
    mine.add(pidIn(r.commands[0]!.tail));
    expect(r.pass).toBe(false);
    expect(r.commands).toHaveLength(1);
    expect(r.commands[0]!.exit).not.toBe(0);
    expect(r.commands[0]!.tail).toEndWith("It was still running after 3 seconds, so the engine stopped it.");
    expect(alive(pidIn(r.commands[0]!.tail))).toBe(false);
  });
});

test("a folder another program holds for a moment is still put in place, whole", async () => {
  const at = path.join(SCRATCH, `held-${process.pid}`), next = `${at}.next`;
  try {
    for (const [d, f] of [[at, "old"], [next, "new"]] as const) { mkdirSync(d, { recursive: true }); writeFileSync(path.join(d, f), ""); }
    // Windows refuses to rename a folder some program works in; elsewhere this only shows the swap itself.
    const holds = Bun.spawn([BUN, "-e", 'console.log("in"); setTimeout(() => {}, 700)'], { cwd: next, stdout: "pipe", windowsHide: true });
    await holds.stdout.getReader().read();
    replaceFolder(next, at);
    expect([readdirSync(at), existsSync(next)]).toEqual([["new"], false]);
    await holds.exited;
  } finally { for (const d of [at, next]) rmSync(d, { recursive: true, force: true }); }
});
