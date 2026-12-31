import { z } from "zod";
import { AUDIT_GATES, DECISION_OUTCOMES, DECISION_SERIES, DECISION_WEEKS, SUGGESTIONS } from "../aidlc/admin-decisions";
import { RESULTS_RANGES, WAIT_STEPS } from "../aidlc/admin-results";
import { LINE_KINDS, PARKED } from "../aidlc/combined-network";
import { DESK_IDS } from "../aidlc/desks";
import { EFFORTS, MODEL_IDS } from "../aidlc/model";
import { SPEND_OUTCOMES } from "../aidlc/spend-outcomes";
import { AREA_LIMITS, ORG_RULE_RANGE, TEAM, TRIAL_AGENTS } from "../aidlc/org-policy";
import { ListQuery, sortParam } from "./common";
import { filterSelection } from "./filter-selection";

/**
 * The AI-DLC admin pages (Q9 on, PRD "Area admin"): read by the app's Admins only (global role Admin or Superadmin,
 * `isAppAdmin`), across every space that holds an AI-DLC project.
 */

/** Insights / Results: live and recorded runs (`COUNTED_SOURCES`), of one project or all. */
export const AdminResultsQuery = z.object({
  projectId: z.uuid().optional(), range: z.enum(RESULTS_RANGES).default("30d"),
});
export type AdminResultsQuery = z.infer<typeof AdminResultsQuery>;

/** The five decision metrics of one scope (PRD §11.1, `aidlc/metrics.ts`), as counts so the screen writes "X of Y". */
const AdminMetricsDto = z.object({
  runs: z.int(), settled: z.int(), delivered: z.int(),
  /** USD, failed tries included; `costLowerBound` when a step's cost was lost. */
  cost: z.number(), costLowerBound: z.boolean(), cvd: z.number().nullable(),
  /** Of `delivered`: approved with no changes asked for after QA passed the work, and after one round at most. */
  approved: z.object({ asIs: z.int(), oneRound: z.int() }),
  /** `triesPassed`: of the 3 x `tasks` runs compared. */
  pass3: z.object({ tasks: z.int(), passed: z.int(), triesPassed: z.int() }),
  /** Blind reviews of a QA PASS: how many found a defect QA missed, of all those labelled. */
  falsePass: z.object({ missed: z.int(), labelled: z.int() }),
  /** Minutes delivered runs waited on people, per delivery (a proxy: waiting, not effort). */
  waitMinutes: z.number().nullable(),
});

export const AdminResultsDto = z.object({
  range: z.enum(RESULTS_RANGES), from: z.string(),
  capped: z.boolean(), cap: z.int(),
  /** Every AI-DLC project the Admin sees, for the project segment. */
  projects: z.array(z.object({ id: z.uuid(), name: z.string() })),
  total: AdminMetricsDto,
  byProject: z.array(AdminMetricsDto.extend({
    projectId: z.uuid(), name: z.string(),
    waitLongest: z.object({ step: z.enum(WAIT_STEPS), share: z.number() }).nullable(),
  })),
  /** L4 of the four proof layers (PRD §11.2, live pilot): the live runs alone, of the runs counted above. */
  livePilot: z.object({ runs: z.int(), settled: z.int(), delivered: z.int() }),
});
export type AdminResultsDto = z.infer<typeof AdminResultsDto>;

/** Insights / Results, the combined network (PRD §12.10.3, FR-UI-25): the same runs as Results. */
export const AdminNetworkQuery = AdminResultsQuery;
export type AdminNetworkQuery = AdminResultsQuery;
export const AdminNetworkDto = z.object({
  range: z.enum(RESULTS_RANGES), from: z.string(), capped: z.boolean(), cap: z.int(),
  /** Runs whose log was read whole, and those left out because it was not (never guessed at). */
  read: z.int(), unread: z.int(),
  desks: z.array(z.enum(DESK_IDS)),
  /** Handoff lines count the runs that passed them; back and parked lines every time (`aidlc/combined-network.ts`). */
  lines: z.array(z.object({
    key: z.string(), from: z.enum(DESK_IDS), to: z.enum([...DESK_IDS, PARKED]), kind: z.enum(LINE_KINDS), times: z.int(), runs: z.int(),
  })),
});
export type AdminNetworkDto = z.infer<typeof AdminNetworkDto>;
/** The runs one line of the combined network counts, newest first. */
export const AdminNetworkRunQuery = ListQuery.extend({
  sort: sortParam(["createdAt"]), projectId: z.uuid().optional(), range: z.enum(RESULTS_RANGES).default("30d"),
  line: z.string().regex(/^[a-z]+>[a-z]+$/).max(40),
});
export type AdminNetworkRunQuery = z.infer<typeof AdminNetworkRunQuery>;
export const AdminNetworkRunDto = z.object({
  id: z.uuid(), number: z.int(), title: z.string(), projectId: z.uuid(), projectName: z.string(), createdAt: z.string(),
  /** How many times this run used the line. */
  times: z.int(),
});
export type AdminNetworkRunDto = z.infer<typeof AdminNetworkRunDto>;
export const AdminNetworkRunPage = z.object({
  items: z.array(AdminNetworkRunDto), total: z.int(), page: z.int(), pageSize: z.int(), totalCapped: z.boolean().optional(),
});
export type AdminNetworkRunPage = z.infer<typeof AdminNetworkRunPage>;

/** Insights / Spending: the same choices as Results (project, range). */
export const AdminSpendingQuery = AdminResultsQuery;
export type AdminSpendingQuery = AdminResultsQuery;

/**
 * Insights / Spending (Q10): USD from each live or recorded run's log by the time it was spent, with no limit to set it
 * against (PRD 1.27). Days are Asia/Jakarta. The latest RESULTS_RUN_CAP runs that moved since the period before at most;
 * `capped` says when more did.
 */
export const AdminSpendingDto = z.object({
  range: z.enum(RESULTS_RANGES), from: z.string(),
  capped: z.boolean(), cap: z.int(),
  projects: z.array(z.object({ id: z.uuid(), name: z.string() })),
  todayUsd: z.number(),
  /** The range, and the range of the same length before it. */
  periodUsd: z.number(), previousUsd: z.number(),
  /** The cost of each finished change, as on Results (runs sent in the range, failed tries included). */
  cvd: z.number().nullable(),
  /** The cost of each finished change counts a step whose cost was lost (as Results reads it). */
  cvdLowerBound: z.boolean(),
  /** Spent in the range on requests rejected or stopped. */
  wastedUsd: z.number(),
  /** A step's cost was lost in the range: the range's sums are lower bounds. */
  costLowerBound: z.boolean(),
  /** A step's cost was lost today: today's sum is a lower bound. */
  todayLowerBound: z.boolean(),
  /** A step's cost was lost in the range on a request rejected or stopped: the wasted sum is a lower bound. */
  wastedLowerBound: z.boolean(),
  /** One entry per day of the range, oldest first; `day` is the day's date (YYYY-MM-DD, Asia/Jakarta). */
  days: z.array(z.object({ day: z.string(), usd: z.number() })),
  /** What each agent (the log entry's actor) spent in the range, most first; agents that spent nothing are left out. "Figma" (`FIGMA_LINE`) is the drawings in Figma. */
  byAgent: z.array(z.object({ actor: z.string(), usd: z.number() })),
});
export type AdminSpendingDto = z.infer<typeof AdminSpendingDto>;

/** "Cost per request": live and recorded requests that moved in the range; `outcome` filters what happened. */
export const AdminSpendRequestQuery = ListQuery.extend({
  sort: sortParam(["number", "updatedAt"]), projectId: z.uuid().optional(), range: z.enum(RESULTS_RANGES).default("30d"),
  outcome: filterSelection(z.enum(SPEND_OUTCOMES)).optional(),
  format: z.enum(["json", "csv"]).default("json"),
});
export type AdminSpendRequestQuery = z.infer<typeof AdminSpendRequestQuery>;
export const AdminSpendRequestDto = z.object({
  id: z.uuid(), number: z.int(), title: z.string(), projectId: z.uuid(), projectName: z.string(), outcome: z.enum(SPEND_OUTCOMES),
  /** The run's whole cost (every try), without its drawings in Figma, which only the summary counts. */
  costUsd: z.number(), costLowerBound: z.boolean(),
  tries: z.int(), updatedAt: z.string(),
  /** The actor the whole run spent most on; null when it spent nothing. */
  most: z.string().nullable(),
});
export type AdminSpendRequestDto = z.infer<typeof AdminSpendRequestDto>;
export const AdminSpendRequestPage = z.object({
  items: z.array(AdminSpendRequestDto), total: z.int(), page: z.int(), pageSize: z.int(), totalCapped: z.boolean().optional(),
});
export type AdminSpendRequestPage = z.infer<typeof AdminSpendRequestPage>;

/** Audit / Run decisions (Q11): the cards read the last DECISION_DAYS days, the chart the last `weeks` weeks. */
export const AdminDecisionsQuery = z.object({ weeks: z.enum(DECISION_WEEKS).default("5w") });
export type AdminDecisionsQuery = z.infer<typeof AdminDecisionsQuery>;
const Named = z.object({ id: z.uuid(), name: z.string() });
export const AdminDecisionsDto = z.object({
  weeks: z.enum(DECISION_WEEKS), from: z.string(),
  /** Decisions in the period, and in the period of the same length before it. */
  taken: z.int(), previous: z.int(),
  /** Plan and Final approvals given with no comment, of all of them (the rubber-stamp signal, PRD section 6). */
  noComment: z.object({ without: z.int(), approvals: z.int() }),
  /** Decisions that went against the AI's suggestion, of those that had one. */
  against: z.object({ against: z.int(), withSuggestion: z.int() }),
  /** Decided by an Admin in place of the pool after the deadline passed. */
  escalated: z.int(),
  /** One entry per week, oldest first; `start` is its first day (YYYY-MM-DD, Asia/Jakarta). */
  perWeek: z.array(z.object({ start: z.string(), total: z.int(), counts: z.record(z.enum(DECISION_SERIES), z.int()) })),
  /** Who decided most in the period, at most five; `role` the one they decided as most. `name`: "" once the account is deleted. */
  topDeciders: z.array(z.object({ personId: z.uuid(), name: z.string(), role: z.string(), roleNow: z.boolean(), count: z.int() })),
  /** For the list's filters: every AI-DLC project, and everyone who decided anything (`name` "" once the account is deleted). */
  projects: z.array(Named), people: z.array(Named),
});
export type AdminDecisionsDto = z.infer<typeof AdminDecisionsDto>;

/** "All decisions": newest first; `q` matches the title, "#number" or the person's name. */
export const AdminDecisionQuery = ListQuery.extend({
  sort: sortParam(["decidedAt"]), projectId: z.uuid().optional(), range: z.enum(RESULTS_RANGES).optional(),
  kind: filterSelection(z.enum(AUDIT_GATES)).optional(), outcome: filterSelection(z.enum(DECISION_OUTCOMES)).optional(),
  personId: filterSelection(z.uuid()).optional(), format: z.enum(["json", "csv"]).default("json"),
});
export type AdminDecisionQuery = z.infer<typeof AdminDecisionQuery>;
export const AdminDecisionDto = z.object({
  id: z.uuid(), decidedAt: z.string(),
  runId: z.uuid(), spaceId: z.uuid(), projectId: z.uuid(), projectName: z.string(), number: z.int(), title: z.string(),
  gate: z.enum(AUDIT_GATES), outcome: z.enum(DECISION_OUTCOMES).nullable(),
  /** `personName`: "" once the account is deleted; the decision stays. */
  personId: z.uuid(), personName: z.string(),
  /**
   * What the person decided as ("Owner", "Requester", "Admin"), as stored when they decided; `roleNow`: the row is older
   * than that, so this is what the person is now. Empty when they hold none of them now.
   */
  role: z.string(), roleNow: z.boolean(),
  /** An Admin decided in place of the pool once the deadline passed; `slaHours` is that deadline. */
  viaEscalation: z.boolean(), slaHours: z.int(),
  /** The person's own words; empty when they gave none. */
  reason: z.string(), suggestion: z.enum(SUGGESTIONS),
  /** For a question from the AI: the option the person picked; null for any other decision, or when the log has none. */
  answer: z.string().nullable(),
});
export type AdminDecisionDto = z.infer<typeof AdminDecisionDto>;
export const AdminDecisionPage = z.object({
  items: z.array(AdminDecisionDto), total: z.int(), page: z.int(), pageSize: z.int(), totalCapped: z.boolean().optional(),
});
export type AdminDecisionPage = z.infer<typeof AdminDecisionPage>;

/** One decision for the side panel: what was in front of the person, and the run's events around it. */
export const AdminDecisionDetailDto = AdminDecisionDto.extend({
  /** The Goal Baseline version (G1) or the commit (G2, G3, a rollback) it was bound to. */
  boundTo: z.string().nullable(),
  /** The last checks logged before the decision: CI and the independent review's goals; null when none were. */
  checks: z.object({
    /** `untried`: nothing failed, but nobody could build or try the app. */
    ci: z.object({ green: z.boolean(), round: z.int(), untried: z.object({ kind: z.enum(["flutter", "kotlin"]), missing: z.array(z.string()) }).optional() }).nullable(),
    qa: z.object({ met: z.int(), total: z.int() }).nullable(),
  }).nullable(),
  /** What the run had cost by then (no cap to set it against, PRD 1.27); a lower bound when a step's cost was lost. */
  costUsd: z.number(), costLowerBound: z.boolean(),
  /** From the event that opened the decision to the decision; null when nothing waited (a rollback, the kill switch). */
  waitedMs: z.int().nullable(),
  /** The run's events just before and after the decision, oldest first; `person` marks a person's decision. */
  around: z.array(z.object({ seq: z.int(), at: z.string(), title: z.string(), person: z.boolean(), current: z.boolean() })),
});
export type AdminDecisionDetailDto = z.infer<typeof AdminDecisionDetailDto>;

/** Settings / Kill switch (Q12, PRD "Area admin"): every time the organisation's switch was turned on or off, newest first. */
export const AdminKillHistoryQuery = ListQuery.extend({ sort: sortParam(["at"]) });
export type AdminKillHistoryQuery = z.infer<typeof AdminKillHistoryQuery>;
export const AdminKillHistoryDto = z.object({
  id: z.uuid(), at: z.string(),
  /** true: AI was stopped in every project; false: it was turned back on. */
  on: z.boolean(),
  /** The Admin who pressed it, as the activity log keeps the name. */
  byName: z.string(),
  /** The words they gave; empty when none were kept. */
  reason: z.string(),
});
export type AdminKillHistoryDto = z.infer<typeof AdminKillHistoryDto>;
export const AdminKillHistoryPage = z.object({
  items: z.array(AdminKillHistoryDto), total: z.int(), page: z.int(), pageSize: z.int(), totalCapped: z.boolean().optional(),
});
export type AdminKillHistoryPage = z.infer<typeof AdminKillHistoryPage>;

/**
 * Settings / Ground rules (Q12, Q35): the organisation's rules now. `version` null = never saved, the built-in rules; a
 * save names the version it was made on (`baseVersion`), so two Admins never overwrite each other unseen.
 */
const rule = (k: keyof typeof ORG_RULE_RANGE) => z.int().min(ORG_RULE_RANGE[k][0]).max(ORG_RULE_RANGE[k][1]);
const AdminRules = z.object({
  ci: rule("ci"), rework: rule("rework"), replan: rule("replan"), lightMaxFiles: rule("lightMaxFiles"), lightMaxLines: rule("lightMaxLines"), slaHours: rule("slaHours"),
});
const ExtraArea = z.strictObject({
  name: z.string().trim().min(1).max(AREA_LIMITS.name),
  paths: z.array(z.string().trim().min(1).max(AREA_LIMITS.path)).min(1).max(AREA_LIMITS.paths).refine((a) => new Set(a).size === a.length, "Each folder once."),
});
export const AdminPolicyDto = AdminRules.extend({
  version: z.int().nullable(), savedAt: z.string().nullable(), savedByName: z.string().nullable(),
  /** The Admin's own careful areas, on top of the six built-in ones (`BUILT_IN_AREAS`), which are never removed. */
  extraAreas: z.array(z.object({ name: z.string(), paths: z.array(z.string()) })),
});
export type AdminPolicyDto = z.infer<typeof AdminPolicyDto>;
export const AdminPolicyBody = AdminRules.extend({
  baseVersion: z.int().min(1).nullable(),
  extraAreas: z.array(ExtraArea).max(AREA_LIMITS.areas).refine((a) => new Set(a.map((x) => x.name.toLowerCase())).size === a.length, "Each area name once."),
}).strict();
export type AdminPolicyBody = z.infer<typeof AdminPolicyBody>;

/** What one agent thinks with (PRD 19.7): its model, and the effort of its first try. */
const AgentSetting = z.strictObject({ model: z.enum(MODEL_IDS), effort: z.enum(EFFORTS) });
const TeamSettings = z.strictObject({ Planner: AgentSetting, Builder: AgentSetting, QA: AgentSetting, Architect: AgentSetting, Designer: AgentSetting, Security: AgentSetting });
/** Settings / AI helpers (Q36, Q37, PRD 19.7): which trial agents are on, what each agent thinks with, what that cost, and the AI coding tool. */
export const AdminAgentsDto = z.object({
  version: z.int().nullable(),
  /** The trial agents an Admin turned off in every project. */
  agentsOff: z.array(z.enum(TRIAL_AGENTS)),
  /** What each agent thinks with in a new request. */
  settings: TeamSettings,
  /** Per agent and model it ran on, over the requests that ended: the average cost and how often it worked again. */
  compare: z.array(z.object({ agent: z.enum(TEAM), model: z.string(), requests: z.int(), usd: z.number(), retries: z.number() })),
  /** `claude --version` as the newest live or recorded run noted it, and when that run last moved; null before any. */
  codingTool: z.object({ version: z.string(), seenAt: z.string() }).nullable(),
});
export type AdminAgentsDto = z.infer<typeof AdminAgentsDto>;
export const AdminAgentBody = z.strictObject({ baseVersion: z.int().min(1).nullable(), agent: z.enum(TRIAL_AGENTS), on: z.boolean() });
export type AdminAgentBody = z.infer<typeof AdminAgentBody>;

/** What every agent thinks with from the next request on (PRD 19.7, M-1). */
export const AdminAgentModelsBody = z.strictObject({ baseVersion: z.int().min(1).nullable(), settings: TeamSettings });
export type AdminAgentModelsBody = z.infer<typeof AdminAgentModelsBody>;

/** "Can create projects" (PRD 0.74): turn it on or off for one person. */
export const AdminCreatorBody = z.strictObject({ on: z.boolean() });
export type AdminCreatorBody = z.infer<typeof AdminCreatorBody>;
/** Whether the person may create projects; `appAdmin`: always, as an app Admin (no switch). */
export const AdminCreatorDto = z.object({ userId: z.uuid(), appAdmin: z.boolean(), on: z.boolean() });
export type AdminCreatorDto = z.infer<typeof AdminCreatorDto>;

/**
 * People and access, Users (F-B3, PRD "Area admin"): everyone who can sign in, whether they are an app Admin, and their
 * role in each AI-DLC project of a space that is not archived, every project listed (never cut).
 */
export const ADMIN_PEOPLE_SORTS = ["name", "email", "lastLoginAt"] as const;
export const ADMIN_PERSON_ADMIN = ["admin", "none"] as const;
/** The same words as the users list (`/users?status=inactive`), so one remembered view reads the same either way. */
export const ADMIN_PERSON_STATUS = ["active", "inactive"] as const;
export const AdminPeopleQuery = ListQuery.extend({
  sort: sortParam(ADMIN_PEOPLE_SORTS), admin: filterSelection(z.enum(ADMIN_PERSON_ADMIN)).optional(),
  projectId: filterSelection(z.uuid()).optional(), status: filterSelection(z.enum(ADMIN_PERSON_STATUS)).optional(),
});
export type AdminPeopleQuery = z.infer<typeof AdminPeopleQuery>;
export const AdminPersonDto = z.object({
  id: z.uuid(), name: z.string(), email: z.string(),
  /** The app-Admin role the person holds (Superadmin over Admin), or null. */
  adminRole: z.enum(["Superadmin", "Admin"]).nullable(),
  /** Every AI-DLC project they are in, by name; Product Owner over Member when they hold both. */
  projects: z.array(z.object({ id: z.uuid(), name: z.string(), role: z.enum(["owner", "member"]) })),
  isActive: z.boolean(), lastLoginAt: z.string().nullable(),
  /** Let create projects by an app Admin (PRD 0.74); an app Admin always may, whatever this says. */
  creator: z.boolean(),
});
export type AdminPersonDto = z.infer<typeof AdminPersonDto>;
export const AdminPeoplePage = z.object({
  items: z.array(AdminPersonDto), total: z.int(), page: z.int(), pageSize: z.int(), totalCapped: z.boolean().optional(),
  /** For the Project filter: every AI-DLC project of a space that is not archived, by name. */
  projects: z.array(z.object({ id: z.uuid(), name: z.string() })),
});
export type AdminPeoplePage = z.infer<typeof AdminPeoplePage>;
