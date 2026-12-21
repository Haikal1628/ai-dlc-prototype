import { z } from "zod";
import { RESULTS_KINDS, RESULTS_RANGES } from "../aidlc/admin-results";
import { WAIT_STEPS } from "../aidlc/admin-waits";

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
