import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { launch } from "../src/deploy";
import { stopPid } from "../src/proc";
import { SCRATCH } from "./helpers";

setDefaultTimeout(60_000);
/**
 * A server is started detached, and on Windows a detached process has no console: a program it starts gets a new one, in a
 * window on the person's screen. With a console of its own, hidden, the server hands that one on. This server starts such a
 * program, which says whether its console has a window and whether that shows.
 */
const ASKS = 'Add-Type -Name W -Namespace N -MemberDefinition \'[DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow(); [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);\'; '
  + "$h = [N.W]::GetConsoleWindow(); \"$($h -ne [IntPtr]::Zero) $([N.W]::IsWindowVisible($h))\"";
const SERVER = [
  "const shell = (process.env.SystemRoot ?? \"C:/Windows\") + \"/System32/WindowsPowerShell/v1.0/powershell.exe\";",
  `const asked = Bun.spawnSync([shell, "-NoProfile", "-NonInteractive", "-EncodedCommand", "${Buffer.from(ASKS, "utf16le").toString("base64")}"], { stderr: "ignore" });`,
  "const [console_, shown] = asked.stdout.toString().trim().split(\" \");",
  "Bun.serve({ hostname: process.env.HOST, port: Number(process.env.PORT), fetch: () => Response.json({ console: console_, shown }) });",
].join("\n");

describe.skipIf(process.platform !== "win32")("starting a server on Windows", () => {
  test("it has a console to hand on, and nobody sees it", async () => {
    const dir = path.join(SCRATCH, "hidden start");
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "server.ts"), SERVER);
    const free = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("") }), url = `http://127.0.0.1:${free.port}/`;
    await free.stop(true);
    const out = await launch({ cwd: dir, command: ["bun", "server.ts"], url, target: "staging", step: "staging", timeoutSec: 40, logFile: path.join(dir, "log.txt"),
      homeDir: path.join(dir, "home"), extraEnv: {}, secrets: [], pollMs: 100, checkFree: true });
    try {
      expect([out.failed, out.health.ok, readFileSync(path.join(dir, "log.txt"), "utf8")]).toEqual([null, true, ""]);
      expect(await (await fetch(url)).json()).toEqual({ console: "True", shown: "False" });
    } finally { if (out.pid) expect(await stopPid(out.pid)).toBe(true); }
    // The server itself is gone with its starter.
    expect(await fetch(url).catch(() => null)).toBeNull();
  });

  test("a worker without a terminal opens no window for the programs it runs, nor for what those start", async () => {
    const dir = path.join(SCRATCH, "hidden sh"), said = path.join(dir, "said.txt");
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "program.ts"), SERVER.replace(/Bun\.serve.*$/, "console.log(shown);"));
    writeFileSync(path.join(dir, "worker.ts"), [
      `import { sh } from ${JSON.stringify(path.resolve(import.meta.dir, "../src/proc.ts"))};`,
      `const r = await sh([process.execPath, "program.ts"], ${JSON.stringify(dir)}, 40_000, process.env, { group: true });`,
      `await Bun.write(${JSON.stringify(said)}, r.out.trim());`,
    ].join("\n"));
    const worker = spawn(process.execPath, ["worker.ts"], { cwd: dir, detached: true, stdio: "ignore", windowsHide: true });
    await new Promise((done) => worker.on("exit", done));
    expect(readFileSync(said, "utf8")).toBe("False");
  });
});
