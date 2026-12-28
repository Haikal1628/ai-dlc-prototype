// The worker under `bun run dev` (scripts/dev-worker.ts): new code starts it again, but never in the middle of its work.
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { isCode, runWorker } from "../../../scripts/dev-worker";

let dir: string, worker: ReturnType<typeof runWorker> | undefined;
const log = () => readFileSync(path.join(dir, "log"), "utf8").trim().split("\n").filter(Boolean);
async function until(what: string, ok: () => boolean, ms = 10_000) {
  for (const end = Date.now() + ms; Date.now() < end; await Bun.sleep(25)) if (ok()) return;
  throw new Error(`${what}, but the log says: ${log().join(", ")}`);
}
const save = (file: string, text = "// changed\n") => writeFileSync(path.join(dir, "code", file), text);

/** Stands in for src/worker.ts: says when it runs, and on "reload" ends once the file `done` lets it. */
const FAKE = `import { appendFileSync, existsSync } from "node:fs";
const say = (s) => appendFileSync("log", s + "\\n");
if (existsSync("broken")) { say("broken"); process.exit(1); }
process.on("message", async (m) => {
  say(m);
  if (m === "reload") while (!existsSync("done")) await Bun.sleep(20);
  say("ended"); process.exit(0);
});
setInterval(() => {}, 1000);
say("started"); process.send("running");`;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "dev-worker-"));
  mkdirSync(path.join(dir, "code"));
  writeFileSync(path.join(dir, "worker.mjs"), FAKE); writeFileSync(path.join(dir, "log"), "");
});
afterEach(async () => { writeFileSync(path.join(dir, "done"), ""); await worker?.stop(); worker = undefined; rmSync(dir, { recursive: true, force: true }); });
const run = () => { worker = runWorker({ command: [process.execPath, "worker.mjs"], cwd: dir, dirs: [path.join(dir, "code")], say: () => {} }); };

describe("the worker under bun run dev", () => {
  it("a saved code file starts it again once, after the work it is at has ended", async () => {
    run(); await until("it starts", () => log().length === 1);
    save("a.ts"); save("b.ts"); await until("it is told", () => log().includes("reload"));
    save("a.ts", "// changed again\n"); await Bun.sleep(700);
    expect(log()).toEqual(["started", "reload"]);
    appendFileSync(path.join(dir, "done"), "");
    await until("the new one starts", () => log().length === 4); await Bun.sleep(500);
    expect(log()).toEqual(["started", "reload", "ended", "started"]);
  }, 30_000);
  it("a worker that can't start is tried again at the next saved change, not in a loop", async () => {
    writeFileSync(path.join(dir, "broken"), "");
    run(); await until("it fails", () => log().length === 1); await Bun.sleep(500);
    expect(log()).toEqual(["broken"]);
    rmSync(path.join(dir, "broken")); save("a.ts");
    await until("it starts", () => log().length === 2); expect(log()).toEqual(["broken", "started"]);
  }, 30_000);
  it("stopping it ends the worker the orderly way and starts none", async () => {
    run(); await until("it starts", () => log().length === 1);
    await Bun.sleep(300); // its "running" has arrived
    await worker!.stop(); save("a.ts"); await Bun.sleep(700);
    expect(log()).toEqual(["started", "stop", "ended"]);
  }, 30_000);
  it("only code the worker loads counts: no test, no text", () => {
    expect(["worker.ts", "modules/aidlc/worker.ts", "modules\\aidlc\\service.ts", "db/seed/x.json"].filter(isCode)).toHaveLength(4);
    expect(["a.test.ts", "modules/aidlc/tests/integration/fixture.ts", "modules\\aidlc\\tests\\unit\\a.ts", "aidlc/lines.test-util.ts", "notes.md", "worker.ts~"].filter(isCode)).toEqual([]);
  });
});
