import { z } from "zod";
import {
  CHECK_FAILURES, CHECK_LANGUAGES, CHECK_MAX, CHECK_STATES, CHECK_STEPS, CHECK_WAITS, FINDING_KINDS, FINDING_SOURCES, PERSON_NEEDS, STEP_STATES, UNCHECKED_WHY,
  type CheckActivity, type SecurityReport,
} from "../aidlc/security-check";
import { SEVERITIES, type Severity } from "../aidlc/run";
import { ListQuery, sortParam } from "./common";
import { filterSelection } from "./filter-selection";

/**
 * Security checks (PRD 19.9, the Security menu). A check is of a project, or of a GitHub address or a folder no project
 * works on; then no project, setting or commit is made. Reading: a project's checks by whoever may see that project
 * (`aidlc.view`), any other check by who started it and the app's Admins.
 */
const levels = z.enum(SEVERITIES as [Severity, ...Severity[]]);
const counts = z.record(levels, z.int());
const findingId = z.string().regex(/^F-\d{1,4}$/);
const scanned = z.enum(["secrets", "code", "libraries", "review"]);

const Place = z.object({ file: z.string(), line: z.int().nullable(), commit: z.string().nullable() });
const Seen = z.object({
  id: z.string(), keys: z.array(z.string()).max(CHECK_MAX.keys), level: levels, kind: z.enum(FINDING_KINDS), title: z.string(),
  places: z.array(Place).max(CHECK_MAX.places), morePlaces: z.int(), tool: z.string().nullable(), refs: z.array(z.string()).max(CHECK_MAX.refs), exempted: z.boolean(),
});
export const SecurityFindingDto = Seen.extend({
  effect: z.string(), fix: z.string(), source: z.enum(FINDING_SOURCES),
  library: z.object({ name: z.string(), version: z.string().nullable(), fixedIn: z.string().nullable() }).nullable(),
  needs: z.enum(PERSON_NEEDS).nullable(), reviewed: z.boolean(),
});
export type SecurityFindingDto = z.infer<typeof SecurityFindingDto>;
/** The report as it is stored (`aidlc/security-check.ts` says what each field means). */
export const SecurityReportDto = z.object({
  v: z.literal(1), language: z.enum(CHECK_LANGUAGES), branch: z.string(), commit: z.string(), files: z.int(),
  findings: z.array(SecurityFindingDto).max(CHECK_MAX.findings),
  dismissed: z.array(Seen.extend({ reason: z.string() })).max(CHECK_MAX.dismissed),
  leftOut: counts,
  unchecked: z.array(z.object({ step: scanned, why: z.enum(UNCHECKED_WHY), what: z.string().nullable(), files: z.int().nullable() })).max(CHECK_MAX.unchecked),
  exceptions: z.array(z.object({ file: z.string(), what: z.string() })).max(CHECK_MAX.exceptions),
  scans: z.array(z.object({ step: scanned, state: z.enum(["done", "partly", "unchecked"]), tool: z.string().nullable(), version: z.string().nullable(), ms: z.int() })),
}) satisfies z.ZodType<SecurityReport>;
export type SecurityReportDto = z.infer<typeof SecurityReportDto>;

/** What was checked. `project`: one of the app's. The others have no project: `location` is the address or the folder. */
export const SecurityTargetDto = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("project"), projectId: z.uuid(), spaceId: z.uuid() }),
  z.object({ kind: z.literal("github"), location: z.string() }),
  z.object({ kind: z.literal("folder"), location: z.string() }),
]);
export type SecurityTargetDto = z.infer<typeof SecurityTargetDto>;

export const SecurityCheckRowDto = z.object({
  id: z.uuid(),
  /** The project's name, or the repository's or folder's own. */
  name: z.string(),
  target: SecurityTargetDto,
  /** What it looks for: the kinds chosen when it started. The others are in the report's `unchecked` as `notChosen`. */
  kinds: z.array(z.enum(FINDING_KINDS)).min(1),
  state: z.enum(CHECK_STATES),
  /** On a pending check: AI is stopped, so it does not start yet. Null: it is in line. */
  waits: z.enum(CHECK_WAITS).nullable(),
  failure: z.enum(CHECK_FAILURES).nullable(),
  /** Findings by level; null until the report is there. */
  counts: counts.nullable(),
  /** Parts that could not be checked; a kind nobody chose is not one of them (`kinds`). Above 0, "no findings" is never shown as clean. */
  unchecked: z.int().nullable(),
  startedByName: z.string().nullable(),
  /** `startedAt`: when the worker began; null while it waits. */
  createdAt: z.string(), startedAt: z.string().nullable(), finishedAt: z.string().nullable(),
});
export type SecurityCheckRowDto = z.infer<typeof SecurityCheckRowDto>;

export const SecurityCheckListQuery = ListQuery.extend({
  sort: sortParam(["createdAt"]), projectId: z.uuid().optional(), state: filterSelection(z.enum(CHECK_STATES)).optional(),
});
export type SecurityCheckListQuery = z.infer<typeof SecurityCheckListQuery>;

/** Why "Fix selected" is off for the caller, in the order the server checks it. */
export const FIX_BLOCKS = ["notDone", "noFindings", "archived", "requestNotAllowed", "createNotAllowed", "noMain"] as const;
/** A request made from this report, newest first. `done`: its change is in the app; `closed`: it ended without. `byHand`: those of its findings only a person can close, still open whatever became of the request. */
const SentFix = z.object({ runId: z.uuid(), spaceId: z.uuid(), projectId: z.uuid(), number: z.int(), findings: z.array(findingId), byHand: z.array(findingId), done: z.boolean(), closed: z.boolean() });
export const SecurityCheckDto = SecurityCheckRowDto.extend({
  steps: z.array(z.object({ step: z.enum(CHECK_STEPS), state: z.enum(STEP_STATES) })).length(CHECK_STEPS.length),
  report: SecurityReportDto.nullable(),
  /** The code is at another commit now: a fix request looks at its findings again first. Null: can't be told from here. */
  codeMoved: z.boolean().nullable(),
  fixes: z.array(SentFix),
  can: z.object({
    fix: z.boolean(), fixBlock: z.enum(FIX_BLOCKS).nullable(),
    /** Who could go on instead, by name, when the caller may not (K-11); empty otherwise. */
    fixBy: z.array(z.string()),
    again: z.boolean(), remove: z.boolean(),
  }),
  cost: z.object({ usd: z.number(), lowerBound: z.boolean() }),
});
export type SecurityCheckDto = z.infer<typeof SecurityCheckDto>;

const code = z.object({ from: z.int().min(1), lines: z.array(z.string().max(CHECK_MAX.codeLine)).min(1).max(CHECK_MAX.codeLines) }).nullable();
/** What happened during a check, for its terminal, in order (`aidlc/security-check.ts` says what each means). Codes and values; only `says` and `thinks` are words, the agent's. */
const what = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("copied"), files: z.int(), branch: z.string(), commit: z.string() }),
  z.object({ kind: z.literal("scanned"), step: scanned, tool: z.string(), version: z.string().nullable(), count: z.int() }),
  z.object({ kind: z.literal("notScanned"), step: scanned, tool: z.string().nullable(), why: z.enum(UNCHECKED_WHY) }),
  z.object({ kind: z.literal("flagged"), step: scanned.exclude(["review"]), tool: z.string(), rule: z.string().nullable(), file: z.string(), line: z.int().nullable(), code }),
  z.object({ kind: z.literal("reading"), file: z.string(), from: z.int().nullable(), to: z.int().nullable(), code }),
  z.object({ kind: z.enum(["listing", "searching"]), pattern: z.string() }),
  z.object({ kind: z.literal("found"), count: z.int() }),
  z.object({ kind: z.literal("refused") }),
  z.object({ kind: z.enum(["says", "thinks"]), text: z.string() }),
  z.object({ kind: z.literal("answering") }),
  z.object({ kind: z.literal("shortened") }),
]) satisfies z.ZodType<CheckActivity>;
export const SecurityActivityDto = z.object({ seq: z.int(), at: z.string(), step: z.enum(CHECK_STEPS), what });
export type SecurityActivityDto = z.infer<typeof SecurityActivityDto>;
/** `after`: only what came after that number, which is how the terminal of a running check asks for the rest. */
export const SecurityActivityListQuery = ListQuery.extend({ sort: sortParam(["seq"]), after: z.coerce.number().int().min(0).max(1_000_000).optional() });
export type SecurityActivityListQuery = z.infer<typeof SecurityActivityListQuery>;

/** What to look for: code (SQL injection, XSS and the like), secrets, libraries (CVE), one or more. Left out: all of them, or on "again" the earlier check's. */
const kinds = z.array(z.enum(FINDING_KINDS)).min(1, "Choose at least one thing to check.").max(FINDING_KINDS.length).refine((k) => new Set(k).size === k.length, "Choose each kind once.").optional();
/** Check a project, or a GitHub address or folder without one. `language`: what the report is written in (the page's). */
export const NewSecurityCheckBody = z.strictObject({
  kinds,
  projectId: z.uuid().optional(), location: z.string().trim().min(1).max(500).optional(), language: z.enum(CHECK_LANGUAGES),
}).refine((b) => (b.projectId === undefined) !== (b.location === undefined), { message: "Choose a project, or enter a GitHub address or a folder.", path: ["location"] });
export type NewSecurityCheckBody = z.infer<typeof NewSecurityCheckBody>;
/** Check the same project, address or folder again; the earlier report stays. */
export const SecurityCheckAgainBody = z.strictObject({ kinds, language: z.enum(CHECK_LANGUAGES) });
export type SecurityCheckAgainBody = z.infer<typeof SecurityCheckAgainBody>;
/** "Fix selected": the ticked findings become one ordinary request. `projectName`: only for a check without a project, which gets one now. */
export const FixFindingsBody = z.strictObject({
  findings: z.array(findingId).min(1, "Choose at least one finding.").max(CHECK_MAX.selected, `Choose at most ${CHECK_MAX.selected} findings for one request.`)
    .refine((f) => new Set(f).size === f.length, "Choose each finding once."),
  projectName: z.string().trim().min(1).max(CHECK_MAX.name).optional(),
});
export type FixFindingsBody = z.infer<typeof FixFindingsBody>;
export const FixFindingsDto = z.object({ spaceId: z.uuid(), projectId: z.uuid(), runId: z.uuid(), number: z.int() });
export type FixFindingsDto = z.infer<typeof FixFindingsDto>;
