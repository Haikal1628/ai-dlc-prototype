/**
 * A run's stages, in their own module so a page that only filters by stage (the web's query keys, in every page's
 * first load) doesn't ship the run rules with them (budget fix B, decision 33 step 3d). `run.ts` re-exports both.
 */
/**
 * After `merged`, a project with deploy settings (kontrak G3 section 1): `staging` (the readiness check, then the test
 * server and its health check), `g3` (release, hold or cancel), `releasing` (production and its health check), then
 * `live` or `rolledBack`. A project without them ends at `merged`, as before.
 */
export const STAGES = ["intake", "triage", "planning", "g1", "needsInput", "building", "ci", "qa", "verified", "merged", "staging", "g3", "releasing", "live", "rolledBack", "parked", "rejected", "killed"] as const;
export type Stage = (typeof STAGES)[number];
