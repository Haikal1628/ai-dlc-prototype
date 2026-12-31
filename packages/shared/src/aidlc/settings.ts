/**
 * A project's own settings beside the org policy (PRD 12.4 Settings): the decision SLA and the triage limits. Zod-free, so
 * the settings form imports these values (AGENTS §9); the contract (`contracts/aidlc.ts`) checks the same.
 */
import type { ConditionalAgent } from "./run";

export const DEFAULT_SLA_HOURS = 24;
/**
 * The agents a project turns on for its new runs (owner, 22 Dec 2026; the terminal's `--roles`), in this order; the
 * database's check (`aidlc_projects_agent_roles`) allows the same three. Off until the project's Product Owner or
 * an Admin turns one on, but for a new app's (`NEW_APP_AGENTS`).
 */
export const PROJECT_AGENTS = ["Architect", "Designer", "Security"] as const satisfies readonly ConditionalAgent[];
export type ProjectAgent = (typeof PROJECT_AGENTS)[number];
/** On from the start in a project that begins without code: its screens are made from nothing (PRD 1.33, Alvien, 28 Dec 2026). */
export const NEW_APP_AGENTS: readonly ProjectAgent[] = ["Designer"];
/** A new app that starts from an idea (PRD 1.53): the agents that wrote its technical guide and its design also work on its requests. */
export const PLANNED_APP_AGENTS: readonly ProjectAgent[] = ["Architect", "Designer"];
export const SLA_RANGE = { min: 1, max: 720 } as const;
/** High-risk paths: how many, and how long each. */
export const PATHS_MAX = 100;
export const PATH_MAX_LENGTH = 200;
/** A path from the top of the repository: anything else (`../x`, `/x`, `C:\\x`) never matches a changed file, so it would protect nothing. */
export const isRepoPath = (path: string): boolean => !/^\/|\\|^[A-Za-z]:|(^|\/)\.{1,2}(\/|$)/.test(path);
