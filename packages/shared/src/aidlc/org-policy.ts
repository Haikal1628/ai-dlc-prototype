import { type ConditionalAgent, LIGHT_MAX_LINES_EVER, LOCKFILES, POLICY, type Agent, type Policy } from "./run";

/**
 * Settings / Ground rules and AI helpers (Q12, Q35, Q36, PRD "Area admin"): the organisation's rules, what each may be
 * set to, and the careful areas every project keeps. No zod here: the web form reads these as values (AGENTS §9).
 */

/** The numbers an Admin may change, each with its smallest and largest value (the database's checks say the same). */
export const ORG_RULES = ["ci", "rework", "replan", "lightMaxFiles", "lightMaxLines", "slaHours"] as const;
export type OrgRule = (typeof ORG_RULES)[number];
export const ORG_RULE_RANGE: Record<OrgRule, readonly [number, number]> = {
  ci: [0, 5], rework: [0, 5], replan: [0, 3], lightMaxFiles: [1, 50], lightMaxLines: [1, LIGHT_MAX_LINES_EVER], slaHours: [1, 720],
};

/** The AI's own settings file in a repository (the engine's `PROJECT_FILE`): always a careful area. */
export const AI_SETTINGS_FILE = ".aidlc/project.json";
/**
 * The careful areas the engine always checks when a repository names none (`DEFAULT_HIGH_RISK_PATHS`), by a name an Admin
 * reads (PRD: "nama area, bukan folder"). Shown on Ground rules and never removed there; the AI's own project settings
 * file is one of them (Alvien, 23 Dec 2026, through design).
 */
export const BUILT_IN_AREAS = [
  { key: "signIn", paths: ["auth"] },
  { key: "payments", paths: ["payments"] },
  { key: "database", paths: ["migrations"] },
  { key: "deployment", paths: [".github/"] },
  { key: "packages", paths: ["package.json", ...LOCKFILES] },
  { key: "aiSettings", paths: [AI_SETTINGS_FILE] },
] as const satisfies readonly { key: string; paths: readonly string[] }[];
export type BuiltInArea = (typeof BUILT_IN_AREAS)[number]["key"];
export const BUILT_IN_PATHS: readonly string[] = BUILT_IN_AREAS.flatMap((a) => a.paths);

/** An Admin's own careful area: a name and the folders or files it covers. */
export interface ExtraArea { name: string; paths: string[] }
export const AREA_LIMITS = { areas: 20, name: 60, paths: 10, path: 200 } as const;

/**
 * The six agents of PRD 1.06 (section 4.5.1) as the AI helpers tab shows them, in the mockup's order. The engine's
 * BusinessAnalyst and TestAutomation stay in `AGENTS` so old runs still read; they are not shown.
 */
export const TEAM = ["Planner", "Builder", "QA", "Architect", "Designer", "Security"] as const satisfies readonly Agent[];
export type TeamAgent = (typeof TEAM)[number];
/** The conditional agents an Admin may turn off ("Trying out", decision 26): the database's agent_roles check. */
export const TRIAL_AGENTS = ["Architect", "Designer", "Security"] as const satisfies readonly ConditionalAgent[];
export type TrialAgent = (typeof TRIAL_AGENTS)[number];

/** The loop numbers a run works under, from its own version of the rules (`AidlcRunRowDto.rules`). */
export interface RunRules { ci: number; rework: number; replan: number }
/**
 * The rules a screen reads a run against: its own loop numbers over `POLICY`. `limits`, `recommend` and `failureCode` read
 * only these, so the screen says what the server decides (Q12). No loop limit holds on a real run (`noLimits`).
 */
export const ruledBy = (rules: RunRules): Policy => ({ ...POLICY, ci: rules.ci, rework: rules.rework, replan: rules.replan, noLimits: true });
