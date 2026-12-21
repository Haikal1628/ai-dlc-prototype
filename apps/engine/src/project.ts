import { DEFAULT_HIGH_RISK_PATHS, POLICY, type Policy } from "@starterkit/shared/aidlc/run";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { sh } from "./proc";

/**
 * A target project's settings, read by the engine from `.aidlc/project.json` on the base branch. An agent never changes
 * them, but for the Builder's `deploy` key (`deployOnlyChange`, checked by the gate; reviewed at G2 as a high-risk path,
 * and in effect only once merged). `ci`: the commands CI runs, in order.
 * `builderPaths`: where the Builder may write. `lockedPaths`: acceptance tests, written by the Planner before G1 and
 * never changed by an agent after. `maxDiffLines`: the largest change the gate lets through.
 */
/**
 * `highRiskPaths`: the project's high-risk paths for triage layer 2 (PRD §5.2); the default list when not set.
 * `browser`: the page the browser check opens after green CI (`src/browser.ts`), a file of the project such as
 * `index.html`; not set, no browser check.
 */
export interface ProjectConfig { ci: string[][]; builderPaths: string[]; lockedPaths: string[]; maxDiffLines: number; highRiskPaths: string[]; browser?: { entry: string } }

/** A browser entry inside the project: a relative file path that never climbs out of it. */
function browserOf(x: unknown): { entry: string } | undefined {
  const entry = x && typeof x === "object" ? (x as { entry?: unknown }).entry : undefined;
  if (typeof entry !== "string" || !entry.trim()) return undefined;
  const e = entry.trim().replace(/\\/g, "/");
  if (path.isAbsolute(e) || e.split("/").includes("..")) throw new Error(".aidlc/project.json: browser.entry must be a file inside the project");
  return { entry: e };
}

/** The project's settings file. The one file under `.aidlc/` that is the project's own: a change to it is shown, reviewed and high risk. */
export const PROJECT_FILE = ".aidlc/project.json";
/** The engine's own run files (`.aidlc/runs/…`), left out of a run's code change; `.aidlc/project.json` is not one of them. */
export const isRunFile = (file: string): boolean => file.startsWith(".aidlc/") && file !== PROJECT_FILE;
/**
 * The Builder may change the settings' `deploy` key only (kontrak G3 section 9, deploy set up by an ordinary request):
 * true when both texts are JSON objects and equal but for `deploy`. CI commands, paths and limits stay the person's.
 */
export function deployOnlyChange(before: string, after: string): boolean {
  let a: unknown, b: unknown;
  try { a = JSON.parse(before); b = JSON.parse(after); } catch { return false; }
  const obj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
  if (!obj(a) || !obj(b)) return false;
  const { deploy: _a, ...restA } = a, { deploy: _b, ...restB } = b;
  return Bun.deepEquals(restA, restB, true);
}

const strs = (x: unknown): string[] => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string") : []);
/** The settings as `main` holds them, so a run branch cut before a settings change still gets it; the working copy without `main`. */
async function projectText(dir: string): Promise<string> {
  if (existsSync(dir)) {
    const r = await sh(["git", "show", "main:.aidlc/project.json"], dir);
    if (r.exit === 0) return r.out;
  }
  return readFileSync(path.join(dir, ".aidlc/project.json"), "utf8");
}
export async function readProject(dir: string): Promise<ProjectConfig> {
  const raw = JSON.parse(await projectText(dir)) as Record<string, unknown>;
  const ci = Array.isArray(raw.ci) ? raw.ci.map(strs).filter((c) => c.length > 0) : [];
  const max = typeof raw.maxDiffLines === "number" && raw.maxDiffLines > 0 ? raw.maxDiffLines : 400;
  if (!ci.length) throw new Error(".aidlc/project.json has no CI command");
  const highRiskPaths = Array.isArray(raw.highRiskPaths) ? strs(raw.highRiskPaths) : [...DEFAULT_HIGH_RISK_PATHS];
  const browser = browserOf(raw.browser);
  return { ci, builderPaths: strs(raw.builderPaths), lockedPaths: strs(raw.lockedPaths), maxDiffLines: max, highRiskPaths, ...(browser ? { browser } : {}) };
}

/**
 * The engine's policy for a project: POLICY, plus `soloDeveloper` when `.aidlc/project.json` on `main` sets it to true
 * (one developer requests, decides G1 and approves at G2; owner's ruling, 2026-12-17). Read from `main`, never from the
 * working copy, so a run branch cannot switch it on. The version says so, and every run records it.
 */
export async function projectPolicy(dir: string): Promise<Policy> {
  if (!existsSync(dir)) return POLICY;
  const r = await sh(["git", "show", "main:.aidlc/project.json"], dir);
  if (r.exit !== 0) return POLICY;
  try {
    const raw = JSON.parse(r.out) as Record<string, unknown>;
    return raw.soloDeveloper === true ? { ...POLICY, version: `${POLICY.version}+solo`, soloDeveloper: true } : POLICY;
  } catch {
    return POLICY;
  }
}
