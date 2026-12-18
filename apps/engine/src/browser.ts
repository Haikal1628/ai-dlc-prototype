import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import type { CiCommand } from "./ci";
import { scrubbedEnv, sh } from "./proc";

/**
 * The browser check after green CI (owner, 18 Dec 2026): `tools/browser-check.ts` opens the project's page in headless
 * Chromium and fails on what a person sees at once (a script error, "null" on screen, a page wider than a phone). It runs
 * as a child process, like a CI command, so the engine itself never loads a browser or a browser library (AGENTS.md §1).
 * A project turns it on with `"browser": { "entry": "index.html" }` in `.aidlc/project.json`.
 */
export interface BrowserRun { command: CiCommand; pass: boolean; shots: string[] }
export type BrowserCheck = (dir: string, entry: string, out: string) => Promise<BrowserRun>;

export const BROWSER_TOOL = path.resolve(import.meta.dir, "../tools/browser-check.ts");
export const BROWSER_COMMAND = "browser check";

/** The tool's report as CI text: its own lines without the JSON at the end, which is for the engine. */
function reportText(out: string): string {
  return out.trim().split(/\r?\n/).filter((l) => !l.startsWith("{")).join("\n");
}

/** Runs the tool on the working copy; exit 0 clean, 1 problems, anything else: the check could not run (also red). */
export const realBrowserCheck: BrowserCheck = async (dir, entry, out) => {
  const r = await sh([process.execPath, BROWSER_TOOL, "--dir", dir, "--entry", entry, "--out", out], dir, 300_000, scrubbedEnv());
  const shots = existsSync(out) ? readdirSync(out).filter((f) => f.endsWith(".png")).sort().map((f) => path.join(out, f)) : [];
  const text = reportText(r.stdout ?? r.out) || r.out.trim().slice(-2000) || `exit ${r.exit}`;
  return { command: { command: `${BROWSER_COMMAND} (${entry}, desktop and phone, light and dark)`, exit: r.exit, ms: r.ms, tail: text.split("\n").slice(-30).join("\n") }, pass: r.exit === 0, shots };
};

/** Where a run's screenshots are kept: the engine's home, never the project's repository. */
export const screensDir = (home: string, id: number) => path.join(home, "runs", String(id), "screens");
/** The screenshots of the last browser check of a run, or none. */
export function lastShots(home: string, id: number): string[] {
  const d = screensDir(home, id);
  return existsSync(d) ? readdirSync(d).filter((f) => f.endsWith(".png")).sort().map((f) => path.join(d, f)) : [];
}
