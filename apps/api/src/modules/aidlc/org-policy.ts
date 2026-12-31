import { desc, inArray } from "drizzle-orm";
import { type AgentSetting, DEFAULT_SETTING } from "@starterkit/shared/aidlc/model";
import { BUILT_IN_PATHS, TEAM, type TeamAgent } from "@starterkit/shared/aidlc/org-policy";
import { type ConditionalAgent, POLICY, type Policy } from "@starterkit/shared/aidlc/run";
import type { InTx } from "../../kernel/db";
import { POLICY_VERSION } from "./rules";
import { aidlcPolicy } from "./schema";

/**
 * The organisation's ground rules over the built-in `POLICY` (Q12, Q35): saved as versions that never change, so a run
 * keeps the version it was created under (its `policyVersion`, "org-<n>") to its end, and a change applies to new
 * requests only. A run from before any version ("aidlc-policy-2") reads the built-in rules it started with.
 */
export type OrgPolicy = typeof aidlcPolicy.$inferSelect;
const PREFIX = "org-";
export const orgVersionName = (v: number) => `${PREFIX}${v}`;
const versionOf = (name: string | undefined): number | null => {
  const m = name?.startsWith(PREFIX) ? /^\d{1,9}$/.exec(name.slice(PREFIX.length)) : null;
  return m ? Number(m[0]) : null;
};

/** The newest version, or null when an Admin never saved one. */
export async function latestOrgPolicy(tx: InTx): Promise<OrgPolicy | null> {
  const [x] = await tx.select().from(aidlcPolicy).orderBy(desc(aidlcPolicy.version)).limit(1);
  return x ?? null;
}

/**
 * The versions the given runs were created under, read in one query; a run's lookup answers null for a run from before
 * any version. A version a run names that is not there throws (fails closed): the run never falls back to other rules.
 */
export async function orgPoliciesOf(tx: InTx, policyVersions: readonly (string | undefined)[]): Promise<(policyVersion: string | undefined) => OrgPolicy | null> {
  const wanted = [...new Set(policyVersions.map(versionOf).filter((v): v is number => v !== null))];
  const rows = wanted.length ? await tx.select().from(aidlcPolicy).where(inArray(aidlcPolicy.version, wanted)) : [];
  const by = new Map(rows.map((x) => [x.version, x]));
  return (name) => {
    const v = versionOf(name);
    if (v === null) return null;
    const x = by.get(v);
    if (!x) throw new Error(`aidlc_policy ${name} is missing`);
    return x;
  };
}

/** What each agent thinks with under a version (PRD 19.7), as before any setting where none was chosen; always in `TEAM`'s order. */
export const teamSettings = (org: OrgPolicy | null) => Object.fromEntries(TEAM.map((a) => {
  const { model, effort } = org?.agentModels[a] ?? DEFAULT_SETTING;
  return [a, { model, effort }];
})) as Record<TeamAgent, AgentSetting>;

interface ProjectRules { slaHours: number; lightMaxFiles: number | null; lightMaxLines: number | null }
/**
 * The rules a run works under: the version's numbers over `POLICY`, the project's own light-path size over both (PRD
 * 12.4: the project's settings win), and the project's gate deadline.
 */
export function policyFor(x: ProjectRules, org: OrgPolicy | null): Policy {
  return {
    ...POLICY,
    version: org ? orgVersionName(org.version) : POLICY_VERSION,
    ci: org?.ci ?? POLICY.ci, rework: org?.rework ?? POLICY.rework, replan: org?.replan ?? POLICY.replan,
    noLimits: true,
    gateTimeoutMs: x.slaHours * 3_600_000,
    lightMaxFiles: x.lightMaxFiles ?? org?.lightMaxFiles ?? POLICY.lightMaxFiles,
    lightMaxLines: x.lightMaxLines ?? org?.lightMaxLines ?? POLICY.lightMaxLines,
  };
}

/** The conditional agents a new run may call: the project's, less those an Admin turned off everywhere. */
export const agentsFor = (roles: readonly ConditionalAgent[], org: OrgPolicy | null): ConditionalAgent[] =>
  roles.filter((a) => !org?.agentsOff.includes(a));

/**
 * The careful areas a run checks: the organisation's, the six built-in areas and the Admin's extra ones, which always count ("Areas that always get a plan
 * and a security check", PRD l.1009-1011), with the repository's own list (`readProject`) and the project's added.
 */
export function areasFor(own: readonly string[] | null, org: OrgPolicy | null, repository: readonly string[]): readonly string[] {
  // A project only adds to the list; it never takes a built-in or an organisation area away (Alvien, 23 Dec 2026).
  return [...new Set([...BUILT_IN_PATHS, ...(org?.extraAreas.flatMap((a) => a.paths) ?? []), ...repository, ...(own ?? [])])];
}
