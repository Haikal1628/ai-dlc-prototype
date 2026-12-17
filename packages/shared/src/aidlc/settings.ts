/**
 * A project's own settings beside the org policy (PRD 12.4 Settings): the decision SLA and the triage limits. Zod-free, so
 * the settings form imports these values (AGENTS §9); the contract (`contracts/aidlc.ts`) checks the same.
 */
export const DEFAULT_SLA_HOURS = 24;
export const SLA_RANGE = { min: 1, max: 720 } as const;
/** High-risk paths: how many, and how long each. */
export const PATHS_MAX = 100;
export const PATH_MAX_LENGTH = 200;
