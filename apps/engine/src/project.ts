import { DEFAULT_HIGH_RISK_PATHS } from "@starterkit/shared/aidlc/run";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * A target project's settings, read by the engine from `.aidlc/project.json` on the base branch (an agent may never
 * change it: `.aidlc/` is outside every agent's paths). `ci`: the commands CI runs, in order.
 * `builderPaths`: where the Builder may write. `lockedPaths`: acceptance tests, written by the Planner before G1 and
 * never changed by an agent after. `maxDiffLines`: the largest change the gate lets through.
 */
/** `highRiskPaths`: the project's high-risk paths for triage layer 2 (PRD §5.2); the default list when not set. */
export interface ProjectConfig { ci: string[][]; builderPaths: string[]; lockedPaths: string[]; maxDiffLines: number; highRiskPaths: string[] }

const strs = (x: unknown): string[] => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string") : []);
export async function readProject(dir: string): Promise<ProjectConfig> {
  const raw = JSON.parse(readFileSync(path.join(dir, ".aidlc/project.json"), "utf8")) as Record<string, unknown>;
  const ci = Array.isArray(raw.ci) ? raw.ci.map(strs).filter((c) => c.length > 0) : [];
  const max = typeof raw.maxDiffLines === "number" && raw.maxDiffLines > 0 ? raw.maxDiffLines : 400;
  if (!ci.length) throw new Error(".aidlc/project.json has no CI command");
  const highRiskPaths = Array.isArray(raw.highRiskPaths) ? strs(raw.highRiskPaths) : [...DEFAULT_HIGH_RISK_PATHS];
  return { ci, builderPaths: strs(raw.builderPaths), lockedPaths: strs(raw.lockedPaths), maxDiffLines: max, highRiskPaths };
}
