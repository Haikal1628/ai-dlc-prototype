import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { BrowserReport, With } from "../tools/browser-check";
import type { CiCommand } from "./ci";
import { scrubbedEnv, sh } from "./proc";

/**
 * The browser check after green CI (owner, 18 Dec 2026): `tools/browser-check.ts` opens the change's page in headless
 * Chromium, plays the states its plan names, and fails on what a person sees at once (a script error, "null" on screen, a
 * page wider than a phone). It runs as a child process, like a CI command, so the engine itself never loads a browser or a
 * browser library (AGENTS.md §1). The page is the one `"browser": { "entry": "index.html" }` in `.aidlc/project.json` names,
 * else the plain page the change is tried on (`pagesToOpen`). A project with a server of its own has its pages opened there
 * (`server-pages.ts`); the entry is then an address.
 */
export interface BrowserRun {
  command: CiCommand; pass: boolean; shots: string[];
  /** Why the check itself could not run, in its own words: that says nothing about the change. */
  broken?: string;
  /** The problems: `said` as the report words them, `what` without the pages and sizes they showed on. */
  found?: { what: string; said: string }[];
  /** With `only`: the screens, counted from 0, no picture was taken of, and why. */
  unseen?: { screen: number; why: string }[];
}
export type BrowserCheck = (dir: string, entry: string, out: string, more?: With, signal?: AbortSignal) => Promise<BrowserRun>;

export const BROWSER_TOOL = path.resolve(import.meta.dir, "../tools/browser-check.ts");
export const BROWSER_COMMAND = "browser check";
const LIMIT_MIN = 10;

/** The tool's report as CI text: its own lines without the JSON at the end, which is for the engine. */
function reportText(out: string): string {
  return out.trim().split(/\r?\n/).filter((l) => !l.startsWith("{")).join("\n");
}
/** That JSON; null when the tool never got to it (it was stopped, or did not even start). */
function reportOf(out: string): (BrowserReport & { error?: string }) | null {
  const line = out.trim().split(/\r?\n/).findLast((l) => l.startsWith("{"));
  try { return line ? (JSON.parse(line) as BrowserReport & { error?: string }) : null; } catch { return null; }
}
const pictures = (out: string) => (existsSync(out) ? readdirSync(out).filter((f) => f.endsWith(".png")).sort().map((f) => path.join(out, f)) : []);

/**
 * Runs the tool on the working copy: exit 0 clean, 1 problems, anything else `broken`. It starts in the engine's own folder,
 * like the page's server (`static-page.ts`): a bunfig.toml or tsconfig.json of the project would name code of its own to run.
 */
export const realBrowserCheck: BrowserCheck = async (dir, entry, out, more = {}, signal) => {
  const given = path.join(path.dirname(out), "browser-check.json"), at = process.env.PLAYWRIGHT_BROWSERS_PATH;
  rmSync(out, { recursive: true, force: true }); // the pictures of an earlier version never pass for this one's
  mkdirSync(path.dirname(given), { recursive: true });
  writeFileSync(given, JSON.stringify(more));
  const r = await sh([process.execPath, BROWSER_TOOL, "--dir", path.resolve(dir), "--entry", entry, "--out", path.resolve(out), "--with", path.resolve(given)], path.dirname(BROWSER_TOOL), LIMIT_MIN * 60_000,
    { ...scrubbedEnv(), ...(at ? { PLAYWRIGHT_BROWSERS_PATH: at } : {}) }, { signal });
  const said = r.stdout ?? r.out, report = reportOf(said), n = more.screens?.length ?? 0;
  let text = reportText(said) || r.out.trim().slice(-2000), broken = report?.error;
  if (!report) {
    broken = r.stopped === "asked" ? "a person stopped the work" : r.stopped ? `it was still running after ${LIMIT_MIN} minutes, so it was stopped` : text.split("\n").at(-1)!.trim().slice(0, 300) || `it ended with code ${r.exit}`;
    text = `${text}\nThe browser check could not run: ${broken}`.trim();
  }
  const command = `${BROWSER_COMMAND} (${more.server ? "the app on its own server" : entry}${n ? `, ${n} screen${n > 1 ? "s" : ""} of the plan` : ""}, ${more.phone ? "phone" : "desktop and phone"}, light and dark)`;
  return {
    command: { command, exit: broken === undefined ? r.exit : r.exit || 3, ms: r.ms, tail: text.split("\n").slice(-30).join("\n") },
    pass: broken === undefined && r.exit === 0, shots: pictures(out),
    ...(report?.faults?.length === report?.problems.length && report?.faults?.length ? { found: report.faults.map((what, n) => ({ what, said: report.problems[n]! })) } : {}), ...(report?.unseen ? { unseen: report.unseen } : {}), ...(broken === undefined ? {} : { broken }),
  };
};

/** Why a run stops when a check its project asks for cannot run here: the Software Engineer could not repair that. */
export const browserStopped = (why: string) =>
  `The page could not be checked in a browser on this computer. The check said: "${why.replace(/\s+/g, " ").replaceAll('"', "'").trim()}". That is no fault of the change: once the check runs, resume the run.`;

/** Where a run's screenshots are kept: the engine's home, never the project's repository. */
export const screensDir = (home: string, id: number) => path.join(home, "runs", String(id), "screens");
/** The screenshots of the last browser check of a run, or none. */
export const lastShots = (home: string, id: number): string[] => pictures(screensDir(home, id));
/** Where the pictures of the page as the UI/UX Designer finds it are kept, beside those of the checks. */
export const pageNowDir = (home: string, id: number) => path.join(home, "runs", String(id), "page-now");
