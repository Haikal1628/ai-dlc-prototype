import { lastRunOf } from "@starterkit/shared/aidlc/events";
import { partsProblem } from "@starterkit/shared/aidlc/parts";
import { DEFAULT_HIGH_RISK_PATHS, POLICY, type Area, type Policy } from "@starterkit/shared/aidlc/run";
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
 * `index.html`; not set, the plain page the change is tried on, when it has one (`pagesToOpen`).
 * `areas`: the parts of the app a request may name, each a set of folders inside `builderPaths` (contract 0.79 section
 * 3.1); none: one implicit area, the whole app. `sharedPaths`: folders every area's run may write, as a full-path change.
 */
export interface ProjectConfig {
  ci: string[][]; builderPaths: string[]; lockedPaths: string[]; maxDiffLines: number; highRiskPaths: string[]; browser?: { entry: string };
  areas: Area[]; sharedPaths: string[];
}

/**
 * The areas of the settings, refused like a missing `ci` when they break a rule of section 3.1: a folder outside
 * `builderPaths`, two areas sharing a folder, an id that is not lower-case letters, digits and dashes, a duplicate id, a
 * shared folder inside an area. The rules are the web's own for its parts (`partsProblem`), so both sides refuse the same.
 */
function areasOf(raw: Record<string, unknown>, builderPaths: string[]): { areas: Area[]; sharedPaths: string[] } {
  const sharedPaths = strs(raw.sharedPaths);
  if (raw.areas !== undefined && !Array.isArray(raw.areas)) throw new Error(".aidlc/project.json: areas must be a list");
  const areas: Area[] = (Array.isArray(raw.areas) ? raw.areas : []).map((a) => {
    const x = a as { id?: unknown; name?: unknown; paths?: unknown } | null;
    if (!x || typeof x.id !== "string" || typeof x.name !== "string") throw new Error(".aidlc/project.json: every area needs an id and a name");
    return { id: x.id, name: x.name, paths: strs(x.paths) };
  });
  const problem = partsProblem(areas.map((a) => ({ ...a, sentence: "" })), { builderPaths, sharedPaths });
  if (problem) throw new Error(`.aidlc/project.json: ${problem}`);
  return { areas, sharedPaths };
}

/** A browser entry inside the project: a relative file path that never climbs out of it. */
function browserOf(x: unknown): { entry: string } | undefined {
  const entry = x && typeof x === "object" ? (x as { entry?: unknown }).entry : undefined;
  if (typeof entry !== "string" || !entry.trim()) return undefined;
  const e = entry.trim().replace(/\\/g, "/");
  if (path.isAbsolute(e) || e.split("/").includes("..")) throw new Error(".aidlc/project.json: browser.entry must be a file inside the project");
  return { entry: e };
}

/**
 * The highest run number `main` already holds in `.aidlc/runs/`, 0 for none: a repository the AI worked in before (another
 * server, the terminal) brings its runs along. A new run starts after it, or it would open that run's request and overwrite
 * its documents and locked acceptance test. The API numbers its runs by the same rule with its own git (parts-git.ts).
 */
export async function lastRunOnMain(dir: string): Promise<number> {
  const r = await sh(["git", "ls-tree", "-d", "--name-only", "refs/heads/main:.aidlc/runs"], dir, 10_000);
  return r.exit === 0 ? lastRunOf(r.out) : 0;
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
    const r = await sh(["git", "show", "refs/heads/main:.aidlc/project.json"], dir);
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
  const builderPaths = strs(raw.builderPaths);
  return { ci, builderPaths, lockedPaths: strs(raw.lockedPaths), maxDiffLines: max, highRiskPaths, ...(browser ? { browser } : {}), ...areasOf(raw, builderPaths) };
}

/**
 * The engine's policy for a project: POLICY. `soloDeveloper` in `.aidlc/project.json` is still read as an accepted no-op
 * (PRD 0.78, kontrak-agent-0.79 section 1: the requester decides their own request in every project), so an old settings
 * file still loads; it changes neither the rules nor the policy version a run records.
 */
export async function projectPolicy(dir: string): Promise<Policy> {
  if (!existsSync(dir)) return POLICY;
  const r = await sh(["git", "show", "refs/heads/main:.aidlc/project.json"], dir);
  if (r.exit !== 0) return POLICY;
  try {
    const raw = JSON.parse(r.out) as Record<string, unknown>;
    void raw.soloDeveloper; // accepted, ignored
    return POLICY;
  } catch {
    return POLICY;
  }
}
