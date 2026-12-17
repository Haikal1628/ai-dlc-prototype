import path from "node:path";
import { DEFAULT_HIGH_RISK_PATHS, POLICY, type Policy } from "@starterkit/shared/aidlc/run";

/**
 * Why a target repository path is refused, or null (DEC-066, AGENTS §1): the target lives outside this repository, so a
 * run never writes the app that runs it, except a project folder in the gitignored scratch area (AGENTS §1: target projects
 * live under `.superpowers/scratch/`). `appRoot` is this repository's root. Both are compared resolved and, on a
 * Windows drive, case-insensitively.
 */
export function repoPathProblem(repoPath: string, appRoot: string): string | null {
  const norm = (p: string) => {
    const r = path.resolve(p).replace(/\\/g, "/").replace(/\/+$/, "");
    return /^[A-Za-z]:/.test(r) ? r.toLowerCase() : r;
  };
  const target = norm(repoPath), root = norm(appRoot), scratch = `${root}/.superpowers/scratch/`;
  if (target.startsWith(scratch) && target.length > scratch.length) return null;
  if (target === root || target.startsWith(`${root}/`) || root.startsWith(`${target}/`)) return "The target repository must be outside this application's repository.";
  return null;
}

/** The policy version the app runs projects under (their gate SLA and triage settings over the org `POLICY`). */
export const POLICY_VERSION = "aidlc-policy-2";
interface Settings { slaHours: number; highRiskPaths: string[] | null; lightMaxFiles: number | null; lightMaxLines: number | null }
/** The org defaults the Settings tab shows next to the project's own values. */
export const SETTINGS_DEFAULTS = { policyVersion: POLICY_VERSION, highRiskPaths: [...DEFAULT_HIGH_RISK_PATHS], lightMaxFiles: POLICY.lightMaxFiles, lightMaxLines: POLICY.lightMaxLines };
/**
 * What the engine runs a project with (PRD 12.4 Settings): the org policy with the project's gate SLA and light-path size
 * limits, and its high-risk paths when set (undefined: the repository's `.aidlc/project.json`, or the default list).
 */
export function engineSettings(x: Settings): { policy: Policy; highRiskPaths: readonly string[] | undefined } {
  return {
    policy: { ...POLICY, version: POLICY_VERSION, gateTimeoutMs: x.slaHours * 3_600_000, lightMaxFiles: x.lightMaxFiles ?? POLICY.lightMaxFiles, lightMaxLines: x.lightMaxLines ?? POLICY.lightMaxLines },
    highRiskPaths: x.highRiskPaths ?? undefined,
  };
}
