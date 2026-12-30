import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { launch } from "../src/deploy";
import { stopPid } from "../src/proc";
import { SCRATCH } from "./helpers";

setDefaultTimeout(60_000);
/**
 * A server is started detached, and on Windows a detached process has no console: a program it starts gets a new one, in a
 * window on the person's screen. With a console of its own, hidden, the server hands that one on.
 */
const SERVER = [
  'import { dlopen } from "bun:ffi";',
  'const console_ = dlopen("kernel32.dll", { GetConsoleWindow: { returns: "ptr" } }).symbols.GetConsoleWindow();',
  'const shown = console_ ? dlopen("user32.dll", { IsWindowVisible: { args: ["ptr"], returns: "i32" } }).symbols.IsWindowVisible(console_) : null;',
  "Bun.serve({ hostname: process.env.HOST, port: Number(process.env.PORT), fetch: () => Response.json({ console: Boolean(console_), shown }) });",
].join("\n");

describe.skipIf(process.platform !== "win32")("starting a server on Windows", () => {
  test("it has a console to hand on, and nobody sees it", async () => {
    const dir = path.join(SCRATCH, "hidden start");
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "server.ts"), SERVER);
    const free = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("") }), url = `http://127.0.0.1:${free.port}/`;
    await free.stop(true);
    const out = await launch({ cwd: dir, command: ["bun", "server.ts"], url, target: "staging", step: "staging", timeoutSec: 20, logFile: path.join(dir, "log.txt"),
      homeDir: path.join(dir, "home"), extraEnv: {}, secrets: [], pollMs: 100, checkFree: true });
    try {
      expect([out.failed, out.health.ok, readFileSync(path.join(dir, "log.txt"), "utf8")]).toEqual([null, true, ""]);
      expect(await (await fetch(url)).json()).toEqual({ console: true, shown: 0 });
    } finally { if (out.pid) expect(await stopPid(out.pid)).toBe(true); }
    // The server itself is gone with its starter.
    expect(await fetch(url).catch(() => null)).toBeNull();
  });
});
