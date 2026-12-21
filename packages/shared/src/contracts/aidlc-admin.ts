import { z } from "zod";
import { RESULTS_KINDS, RESULTS_RANGES, WAIT_STEPS } from "../aidlc/admin-results";
import { SPEND_OUTCOMES } from "../aidlc/admin-spending";
import { ListQuery, sortParam } from "./common";
import { filterSelection } from "./filter-selection";

/**
 * The AI-DLC admin pages (Q9 on, PRD "Area admin"): read by the app's Admins only (global role Admin or Superadmin,
 * `isAppAdmin`), across every space that holds an AI-DLC project.
 */

/** Insights / Results. `kind` left out: live when the range holds a live run, else practice. */
export const AdminResultsQuery = z.object({
  projectId: z.uuid().optional(), range: z.enum(RESULTS_RANGES).default("30d"), kind: z.enum(RESULTS_KINDS).optional(),
});
export type AdminResultsQuery = z.infer<typeof AdminResultsQuery>;

/** The five decision metrics of one scope (PRD §11.1, `aidlc/metrics.ts`), as counts so the screen writes "X of Y". */
const AdminMetricsDto = z.object({
  runs: z.int(), settled: z.int(), delivered: z.int(),
  /** USD, failed tries included; `costLowerBound` when a step's cost was lost. */
  cost: z.number(), costLowerBound: z.boolean(), cvd: z.number().nullable(),
  pass3: z.object({ tasks: z.int(), passed: z.int() }),
  /** Blind reviews of a QA PASS: how many found a defect QA missed, of all those labelled. */
  falsePass: z.object({ missed: z.int(), labelled: z.int() }),
  /** Minutes delivered runs waited on people, per delivery (a proxy: waiting, not effort). */
  waitMinutes: z.number().nullable(),
});

export const AdminResultsDto = z.object({
  range: z.enum(RESULTS_RANGES), from: z.string(), kind: z.enum(RESULTS_KINDS),
  /** Runs in the range per kind, all projects (or the one picked), before the cap. */
  kinds: z.object({ live: z.int(), practice: z.int() }),
  capped: z.boolean(), cap: z.int(),
  /** Every AI-DLC project the Admin sees, for the project segment. */
  projects: z.array(z.object({ id: z.uuid(), name: z.string() })),
  total: AdminMetricsDto,
  byProject: z.array(AdminMetricsDto.extend({
    projectId: z.uuid(), name: z.string(),
    waitLongest: z.object({ step: z.enum(WAIT_STEPS), share: z.number() }).nullable(),
  })),
});
export type AdminResultsDto = z.infer<typeof AdminResultsDto>;

/** Insights / Spending: the same choices as Results (project, range, kind). */
export const AdminSpendingQuery = AdminResultsQuery;
export type AdminSpendingQuery = AdminResultsQuery;

/**
 * Insights / Spending (Q10): USD from each run's log by the time it was spent, of one kind only, the day limit the sum of
 * the shown projects' day caps (`dayLimitUsd`). Days are Asia/Jakarta. The latest RESULTS_RUN_CAP runs that moved since the
 * period before at most; `capped` says when more did.
 */
export const AdminSpendingDto = z.object({
  range: z.enum(RESULTS_RANGES), from: z.string(), kind: z.enum(RESULTS_KINDS),
  kinds: z.object({ live: z.int(), practice: z.int() }),
  capped: z.boolean(), cap: z.int(),
  projects: z.array(z.object({ id: z.uuid(), name: z.string() })),
  /** The day limit, a status only: nothing stops at it (PRD 0.64). */
  limitUsd: z.number(),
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
  days: z.array(z.object({ day: z.string(), usd: z.number(), over: z.boolean() })),
});
export type AdminSpendingDto = z.infer<typeof AdminSpendingDto>;

/** "Cost per request": requests that moved in the range, of one kind; `outcome` filters what happened. */
export const AdminSpendRequestQuery = ListQuery.extend({
  sort: sortParam(["number", "updatedAt"]), projectId: z.uuid().optional(), range: z.enum(RESULTS_RANGES).default("30d"),
  kind: z.enum(RESULTS_KINDS).optional(), outcome: filterSelection(z.enum(SPEND_OUTCOMES)).optional(),
  format: z.enum(["json", "csv"]).default("json"),
});
export type AdminSpendRequestQuery = z.infer<typeof AdminSpendRequestQuery>;
export const AdminSpendRequestDto = z.object({
  id: z.uuid(), number: z.int(), title: z.string(), projectId: z.uuid(), projectName: z.string(), outcome: z.enum(SPEND_OUTCOMES),
  /** The run's whole cost (every try), against its project's per-request cap: a warning, never a stop. */
  costUsd: z.number(), costLowerBound: z.boolean(), capUsd: z.number(),
  tries: z.int(), updatedAt: z.string(),
});
export type AdminSpendRequestDto = z.infer<typeof AdminSpendRequestDto>;
export const AdminSpendRequestPage = z.object({
  items: z.array(AdminSpendRequestDto), total: z.int(), page: z.int(), pageSize: z.int(), totalCapped: z.boolean().optional(),
});
export type AdminSpendRequestPage = z.infer<typeof AdminSpendRequestPage>;
