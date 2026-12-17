/**
 * A run's stages, in their own module so a page that only filters by stage (the web's query keys, in every page's
 * first load) doesn't ship the run rules with them (budget fix B, decision 33 step 3d). `run.ts` re-exports both.
 */
export const STAGES = ["intake", "triage", "planning", "g1", "needsInput", "building", "ci", "qa", "verified", "merged", "parked", "rejected", "killed"] as const;
export type Stage = (typeof STAGES)[number];
