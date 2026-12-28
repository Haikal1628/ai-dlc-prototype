/**
 * A project's own settings beside the org policy (PRD 12.4 Settings): the decision SLA and the triage limits. Zod-free, so
 * the settings form imports these values (AGENTS §9); the contract (`contracts/aidlc.ts`) checks the same.
 */
import type { ConditionalAgent } from "./run";

export const DEFAULT_SLA_HOURS = 24;
/**
 * The agents a project turns on for its new runs (owner, 22 Dec 2026; the terminal's `--roles`), in this order; the
 * database's check (`aidlc_projects_agent_roles`) allows the same three. Off until someone who manages the project turns
 * one on, but for the Designer of a new app's project, on from the start (Alvien, 28 Dec 2026; the API's `newAppSettings`).
 */
export const PROJECT_AGENTS = ["Architect", "Designer", "Security"] as const satisfies readonly ConditionalAgent[];
export type ProjectAgent = (typeof PROJECT_AGENTS)[number];
export const SLA_RANGE = { min: 1, max: 720 } as const;
/** High-risk paths: how many, and how long each. */
export const PATHS_MAX = 100;
export const PATH_MAX_LENGTH = 200;
/** A path from the top of the repository: anything else (`../x`, `/x`, `C:\\x`) never matches a changed file, so it would protect nothing. */
export const isRepoPath = (path: string): boolean => !/^\/|\\|^[A-Za-z]:|(^|\/)\.{1,2}(\/|$)/.test(path);
