import { z } from "zod";
import { AIDLC_SEARCH_MAX, AIDLC_SEARCH_MAX_Q, AIDLC_SEARCH_MIN_Q } from "../aidlc/search";
import { PATHS_MAX, PATH_MAX_LENGTH, PROJECT_AGENTS, SLA_RANGE, isRepoPath } from "../aidlc/settings";
import { DESIGN_BASES, DESIGN_JOB_STATES, DESIGN_LIMITS, DESIGN_PICTURES_MAX, FIGMA_CHOICES } from "../aidlc/figma";
import { DEPLOY_KEY_MAX, DEPLOY_KEY_MIN, deployKeyName } from "../aidlc/deploy";
import { LIVE_WHY } from "../aidlc/live-check";
import { PRIORITIES, PRODUCT_FROM, PRODUCT_MAX } from "../aidlc/product";
import { BUILD_WITH } from "../aidlc/build-with";
import { ACTORS, BLOCK_CODES, REVIEW_LABELS, STAGES } from "../aidlc/run";
import { REVIEW_NOTE_MAX } from "../aidlc/human-review";
import { DECISION_KINDS, DECISION_TABS, REQUEST_STATUSES } from "../aidlc/lists";
import { ErrorReason, ListQuery, sortParam } from "./common";
import { filterSelection } from "./filter-selection";

/**
 * The aidlc module's contract (DEC-066): a space's AI-DLC project, its runs and their events. Decisions on a run follow the
 * PRD roles (`aidlc/space-roles.ts`), not these permissions; `aidlc.view` reads, `aidlc.manage` changes the settings and
 * the kill switch. `live` (Claude Code calls) is not set here: it needs the owner's OK per environment.
 */
const name = z.string().trim().min(1).max(100);
const slaHours = z.int().min(SLA_RANGE.min).max(SLA_RANGE.max);

/** How the version in production is doing, as the worker last saw it; `why` when it is not all right. */
const LiveCheckDto = z.object({ ok: z.boolean(), at: z.number(), since: z.number(), why: z.enum(LIVE_WHY).nullable(), detail: z.string().nullable(), restartedAt: z.number().nullable() });
/** A person turned it off: the worker stops it, and starts it again once it is turned on. */
const LiveOffDto = z.object({ at: z.number(), byName: z.string().nullable(), reason: z.string() });
export const AidlcProjectDto = z.object({
  id: z.uuid(),
  name: z.string(),
  repoPath: z.string(),
  slaHours: z.int(),
  live: z.boolean(),
  killed: z.object({ at: z.string(), by: z.uuid().nullable(), reason: z.string() }).nullable(),
  /** Why the project may not run (PRD 0.78: at least one Product Owner), with the counts; null: it may. */
  notLive: z.object({ code: z.enum(["owner", "approvers"]), owners: z.int(), approvers: z.int() }).nullable(),
  /** The project's own triage settings (null: the default below) and the org policy's values. */
  settings: z.object({ highRiskPaths: z.array(z.string()).nullable(), lightMaxFiles: z.int().nullable(), lightMaxLines: z.int().nullable() }),
  defaults: z.object({ policyVersion: z.string(), highRiskPaths: z.array(z.string()), lightMaxFiles: z.int(), lightMaxLines: z.int() }),
  /** The agents the project's new runs call (`PROJECT_AGENTS`, in that order); none turned on: []. */
  agentRoles: z.array(z.enum(PROJECT_AGENTS)),
  /** Of those, the ones an Admin turned off in every project (the org's ground rules, Q35): a new run calls them only once they are on again. */
  orgAgentsOff: z.array(z.enum(PROJECT_AGENTS)),
  /** New project (F-A5): its folder is being made (`pending`), could not be made (`failed`, why in words) or is `ready`; where its code came from, null for a project made before. */
  setup: z.object({ state: z.enum(["ready", "pending", "failed"]), error: z.string().nullable(), /** `error` by its key, for a page in another language; null when it has none. */ reason: ErrorReason.nullable(), source: z.enum(["empty", "folder", "github"]).nullable(), /** The folder or the GitHub address approved changes are sent to; null when there is none. */ sentTo: z.string().nullable() }),
  /**
   * Its design in Figma (PRD 1.27): whether the project keeps one ("unasked": nobody has answered yet, so nothing is
   * drawn), its file, the design system's version and how many screens it has, and how the newest drawing went.
   * `beforePlan`: nothing is built in the app yet, so a new request's design is drawn before its plan is approved.
   */
  figma: z.object({ choice: z.enum(FIGMA_CHOICES), url: z.string().nullable(), version: z.string().nullable(), screens: z.int(), last: z.object({ state: z.enum(DESIGN_JOB_STATES), at: z.string() }).nullable(), beforePlan: z.boolean() }),
  /** Its deploy settings name a port that another project here has too, with its own pair to use instead (PRD 19.6 R-4); null once answered. */
  portClash: z.object({ port: z.int(), project: z.string(), staging: z.int(), production: z.int() }).nullable().optional(),
  /** Its space is archived: hidden from the everyday lists, nothing in it starts or changes until it is restored. */
  archived: z.boolean(),
  /**
   * The version in production (PRD 8.6); null: none. `run`: the request that released it. `ours`: the engine started it, so
   * it can be turned off here; one a deploy script put live runs where that script put it.
   */
  liveApp: z.object({ run: z.int(), runId: z.uuid(), ours: z.boolean(), check: LiveCheckDto.nullable(), off: LiveOffDto.nullable() }).nullable(),
  /**
   * The version in main that is not live and can be released without a new request (PRD 19.6 R-3): the request merged last,
   * once its release was cancelled, closed, stopped or rolled back (`stage`). `unfinished`: its release failed and could not be put
   * back, so production may still run it. `may`: the caller may ask for it
   * (`POST …/runs/{id}/release-again` checks again). Null: nothing to release. Absent on the answer to a settings change.
   */
  releasable: z.object({ run: z.int(), runId: z.uuid(), title: z.string(), stage: z.enum(["merged", "rolledBack", "rejected", "killed"]), unfinished: z.literal(true).optional(), may: z.boolean() }).nullable().optional(),
  /**
   * The app has nothing in it yet, so its first requests may say what it is built with; null: it has, and they may not. `chosen`: what its
   * plan or a request that stands says already, which every later one takes over.
   */
  buildWith: z.object({ chosen: z.enum(BUILD_WITH).nullable() }).nullable().optional(),
  createdAt: z.string(),
});
export type AidlcProjectDto = z.infer<typeof AidlcProjectDto>;

/**
 * New project (F-A5, PRD 0.74 and 1.53): a name, and a folder on this computer or a GitHub address; null starts empty.
 * `idea`: what a new app is for, in the person's words; its plan (PRD 19.2) is asked for with the project, in one step.
 */
export const NewAidlcProjectBody = z.strictObject({
  name, location: z.string().max(500).nullable(),
  idea: z.string().trim().min(20, "Describe the app in at least one sentence (20 characters).").max(2000).optional(),
  /** What the new app is built with, for its whole plan; left out: nobody chose yet. */
  buildWith: z.enum(BUILD_WITH).optional(),
}).refine((b) => !(b.idea && b.location?.trim()), { message: "Only a new app starts from an idea.", path: ["idea"] })
  .refine((b) => !b.buildWith || !!b.idea, { message: "Say what the app is for, to choose what it is built with.", path: ["buildWith"] });
export type NewAidlcProjectBody = z.infer<typeof NewAidlcProjectBody>;
/** Connect GitHub repository (PRD 1.31): an empty repository for a project that sends its code nowhere yet. */
export const ConnectAidlcProjectBody = z.strictObject({ location: z.string().max(500) });
export type ConnectAidlcProjectBody = z.infer<typeof ConnectAidlcProjectBody>;
/** Archive project (true) or restore it (false), PRD 1.31. */
export const ArchiveAidlcProjectBody = z.strictObject({ archived: z.boolean() });
export type ArchiveAidlcProjectBody = z.infer<typeof ArchiveAidlcProjectBody>;
/** A new project whose deploy settings name another project's ports (PRD 19.6 R-4): its own two, or the same ones. */
export const AidlcOwnPortsBody = z.strictObject({ own: z.boolean() });
export type AidlcOwnPortsBody = z.infer<typeof AidlcOwnPortsBody>;
/** Turn the live app off, with a reason, or on again (PRD 8.6). */
export const LiveAppBody = z.discriminatedUnion("on", [
  z.strictObject({ on: z.literal(false), reason: z.string().trim().min(1, "Say why the live app is turned off.").max(500) }),
  z.strictObject({ on: z.literal(true) }),
]);
export type LiveAppBody = z.infer<typeof LiveAppBody>;
/** Fill in or replace one deploy key, or remove it (null). The value is never answered, logged or kept in the activity log. */
export const DeployKeyBody = z.strictObject({
  name: z.string().refine(deployKeyName, "Use the name the deploy settings give the key."),
  value: z.string().trim().min(DEPLOY_KEY_MIN, `A deploy key has at least ${DEPLOY_KEY_MIN} characters.`).max(DEPLOY_KEY_MAX, `A deploy key has at most ${DEPLOY_KEY_MAX} characters.`)
    .refine((v) => !v.includes("\0"), "A deploy key can't hold a null character.").nullable(),
});
export type DeployKeyBody = z.infer<typeof DeployKeyBody>;
/** The project's deploy keys by name (kontrak G3 section 6), never a value. */
export const DeployKeysDto = z.object({
  /** The deploy settings on main: there and valid, there but not valid, not there, or their folder can't be read. */
  settings: z.enum(["ok", "broken", "none", "unreadable"]),
  keys: z.array(z.object({
    name: z.string(),
    /** The settings on main name it; no: only kept, an earlier version may still use it in a rollback. */
    needed: z.boolean(),
    /** Where its value is: filled in here, in the file on the server, or nowhere (also one that can't be decrypted any more). */
    from: z.enum(["app", "file"]).nullable(),
    at: z.string().nullable(), byName: z.string().nullable(),
  })),
  /** The requests that stopped because the deploy was not ready, the oldest first. */
  waiting: z.array(z.object({ id: z.uuid(), number: z.int() })),
  /** The caller may fill them in: the app's Admin. */
  mayEdit: z.boolean(),
});
export type DeployKeysDto = z.infer<typeof DeployKeysDto>;
/** Delete project (PRD 1.31): the project's name, typed, so it is never deleted by a slip. */
export const DeleteAidlcProjectBody = z.strictObject({ name: z.string().max(200) });
export type DeleteAidlcProjectBody = z.infer<typeof DeleteAidlcProjectBody>;

/** The space the project lives in (its page) and the project, its folder still being made; `plan`: the run that plans its idea, waiting for that folder. */
export const AidlcNewProjectDto = z.object({ spaceId: z.uuid(), project: AidlcProjectDto, plan: z.object({ runId: z.uuid(), number: z.int() }).nullable() });
export type AidlcNewProjectDto = z.infer<typeof AidlcNewProjectDto>;

const paths = z.array(z.string().trim().min(1).max(PATH_MAX_LENGTH).refine(isRepoPath, "Write each path from the top of the repository.")).max(PATHS_MAX).refine((a) => new Set(a).size === a.length, "Each path once.");
export const UpdateAidlcProjectBody = z.strictObject({
  name: name.optional(), slaHours: slaHours.optional(),
  /** Triage settings (PRD 12.4 Settings); null goes back to the org policy. */
  highRiskPaths: paths.nullable().optional(),
  lightMaxFiles: z.int().min(1).nullable().optional(),
  lightMaxLines: z.int().min(1).nullable().optional(),
  /** The agents to turn on (the rest off), each once; stored in `PROJECT_AGENTS` order. */
  agentRoles: z.array(z.enum(PROJECT_AGENTS)).refine((a) => new Set(a).size === a.length, "Each agent once.").optional(),
  /** Keep the design in Figma or not, for the requests sent from now on; it can't go back to "unasked". */
  figma: z.enum(["on", "off"]).optional(),
});
export type UpdateAidlcProjectBody = z.infer<typeof UpdateAidlcProjectBody>;

/** Turn the project's kill switch on (no agent step runs; new requests wait and start once it is off) or off; a reason both ways. */
export const KillSwitchBody = z.strictObject({ on: z.boolean(), reason: z.string().trim().min(1).max(500) });
export type KillSwitchBody = z.infer<typeof KillSwitchBody>;
/**
 * The organisation's kill switch (Q4, decision 30): on, who turned it on, when and why (all null while off), and whether
 * the reader may change it (the app's Admins, PRD 4.2).
 */
export const AidlcOrgKillDto = z.object({ on: z.boolean(), at: z.string().nullable(), byName: z.string().nullable(), reason: z.string().nullable(), canChange: z.boolean() });
export type AidlcOrgKillDto = z.infer<typeof AidlcOrgKillDto>;
/** Whether the worker runs, and when it last gave a sign (null: never). While it is off nothing moves in any project. */
export const AidlcWorkerDto = z.object({ on: z.boolean(), at: z.string().nullable() });
export type AidlcWorkerDto = z.infer<typeof AidlcWorkerDto>;

/** `stage`: one stage, or up to eight separated by commas (the board's "Build and CI" column is `building,ci`). */
export const AidlcRunListQuery = ListQuery.extend({ sort: sortParam(["number", "updatedAt"]), stage: z.string().regex(/^[a-zA-Z0-9]+(,[a-zA-Z0-9]+){0,7}$/).max(160).optional() });
export type AidlcRunListQuery = z.infer<typeof AidlcRunListQuery>;

/** Where a run comes from: Simulation (stub agents), Live (Claude Code) or Recorded run (an imported log, read-only). */
export const RunSource = z.enum(["simulation", "live", "recorded"]);
export type RunSource = z.infer<typeof RunSource>;

/** `max` null: no limit. */
const limit = z.object({ used: z.int(), max: z.int().nullable() });
export const AidlcRunRowDto = z.object({
  id: z.uuid(),
  number: z.int(),
  title: z.string(),
  requester: z.string(),
  stage: z.string(),
  source: RunSource,
  seq: z.int(),
  createdAt: z.string(),
  updatedAt: z.string(),
  /** From the run's record, for the project's run table (PRD 12.4): null before triage. */
  path: z.enum(["light", "full"]).nullable(),
  risk: z.string().nullable(),
  status: z.enum(["working", "waiting", "parked", "done", "rejected"]),
  /** The loop limits used against the project's policy. */
  limits: z.object({ ci: limit, rework: limit, replan: limit }),
  /** The loop numbers of the run's own version of the ground rules (`ruledBy`), so a screen recommends as the server does. */
  rules: z.object({ ci: z.int(), rework: z.int(), replan: z.int() }),
  /** The PRD role the run waits on (Owner, Approver, Admin), or null. */
  waitingOn: z.string().nullable(),
});
export type AidlcRunRowDto = z.infer<typeof AidlcRunRowDto>;

/** Why the caller may not decide a gate now: a shared block code and the parameters its words need (`aidlc/run.ts`). */
export const AidlcBlockDto = z.object({
  code: z.enum(BLOCK_CODES), d: z.string().optional(), person: z.string().optional(), at: z.number().optional(), need: z.string().optional(),
  have: z.string().optional(), version: z.string().optional(), sha: z.string().optional(), act: z.string().optional(), role: z.string().optional(),
  escalated: z.boolean().optional(), run: z.int().optional(),
});
export type AidlcBlockDto = z.infer<typeof AidlcBlockDto>;
/** A run with its state (the shared `RunState`, `aidlc/run.ts`). */
export const AidlcRunDetailDto = AidlcRunRowDto.extend({
  /** A recorded run: where it came from and the stage its log shows, or null and why (its `stage` is then "recorded"). */
  recorded: z.object({ fromRun: z.int(), sha256: z.string(), stage: z.string().nullable(), reason: z.string().nullable() }).nullable(),
  run: z.record(z.string(), z.unknown()),
  /**
   * The caller only (design ruling on W1): their own AI-DLC roles in this project now, and for each gate why they may not
   * decide it (null: they may). Advisory: the decision route checks everything again under the run row's lock, so a stale
   * `blocked` can only end in a refusal, never in a wrong decision. A person in a code is the display name, never an id.
   */
  viewer: z.object({
    roles: z.array(z.string()),
    blocked: z.object({
      g1: AidlcBlockDto.nullable(), g2: AidlcBlockDto.nullable(), g3: AidlcBlockDto.nullable(), rollback: AidlcBlockDto.nullable(),
      answer: AidlcBlockDto.nullable(), parked: AidlcBlockDto.nullable(),
      /** The Release choice at G3 alone: G3's own block, else the kill switch or another run changing production. */
      release: AidlcBlockDto.nullable(),
    }),
    /** Q20: the caller may move this light run to the full path now (`POST …/runs/{id}/path` checks again). */
    moveFull: z.boolean(),
    /** The caller may stop this one request now (`POST …/runs/{id}/stop` checks again). */
    stop: z.boolean(),
    /** The caller may open this closed request again now (`POST …/runs/{id}/reopen` checks again). */
    reopen: z.boolean(),
    /** Nobody has built or tried this app, and the caller may have the checks run again now (`POST …/runs/{id}/try-again` checks again). */
    tryAgain: z.boolean(),
    /**
     * PRD 11.1: QA's latest verdict the caller may check now (the seat of the final approval, the run standing still), with
     * its event's seq to send back and the caller's own latest check of it; null when they may not check one now.
     */
    review: z.object({ verdictSeq: z.int(), pass: z.boolean(), mine: z.enum(REVIEW_LABELS).nullable() }).nullable(),
  }),
  /** Who decides now, by the same rule as the Requests row's `waitingFor` (the run header's avatars); null when nobody's decision is due. */
  waitingFor: z.object({ you: z.boolean(), names: z.array(z.string()) }).nullable(),
  /** The requester's display name, by the same rule as the Requests row; null when the account is gone (See the work: Reading). */
  requesterName: z.string().nullable().optional(),
  /**
   * Detail run v2: the display name of each person the run's log names (a decision's `person`), at most 50; an account that
   * is gone is left out, so the page shows the role instead. Names only: the event already carries the role.
   */
  people: z.record(z.uuid(), z.string()).optional(),
  /** Push or Hold was pressed and is not done yet: what, who (a display name) and when; left out while nothing is under way. */
  pushing: z.object({ what: z.enum(["push", "hold"]), who: z.string(), at: z.number() }).optional(),
  /** At G3 only: the release in production now, the version a failed release puts back (PRD 8.6); null: no release yet. */
  production: z.object({ run: z.int(), sha: z.string().nullable() }).nullable().optional(),
  /** At G1 only: the other parts this plan also changes where a request is at work now (Q53); once approved, this one waits for it. */
  /** A request made from a security report: whether the caller may open that check. Absent on any other. */
  checkOpen: z.boolean().optional(),
  alsoChanges: z.array(z.object({ part: z.string(), run: z.int() })).optional(),
  /**
   * The version in production only: how it is doing, as the worker last saw it at `at`, and since when; null: not looked at
   * yet. `detail`: the HTTP status, the start command's failure (keys masked) or the names of the missing keys.
   */
  liveCheck: LiveCheckDto.nullable().optional(),
  /** Beside `liveCheck`: who turned that version off, and whether the caller may turn it off or on now (`POST …/project/live` checks again). */
  liveOff: LiveOffDto.nullable().optional(), liveSwitch: z.boolean().optional(),
  /** Merged where no deploy was set up only: whether main has working deploy settings by now, so nobody sets them up twice. */
  deployReady: z.boolean().optional(),
});
export type AidlcRunDetailDto = z.infer<typeof AidlcRunDetailDto>;
/**
 * The answer to a new request: the run, and whether it waits because AI is stopped, in this project ("project") or in
 * every project ("org", said first when both are). It starts on its own, in the order requests came, once both are off.
 */
export const SubmitAidlcRunAnswer = AidlcRunDetailDto.extend({ aiStopped: z.enum(["project", "org"]).nullable() });
export type SubmitAidlcRunAnswer = z.infer<typeof SubmitAidlcRunAnswer>;
/** The caller's side of a run (`AidlcRunDetailDto.viewer`). */
export type AidlcRunViewerDto = AidlcRunDetailDto["viewer"];

/**
 * Submit a request (PRD FR-UI-01). The requester is the signed-in user, never a field: a body naming one is 400 (strict).
 * Limits as the request form's (120 and 2,000 characters).
 */
export const SubmitAidlcRunBody = z.strictObject({
  title: z.string().trim().min(1, "Enter a title: one sentence on what is needed.").max(120),
  text: z.string().trim().min(20, "Describe the need in at least one sentence (20 characters).").max(2000),
  /** The part the requester chose ("Change part", PRD 1.10), or "app" for the whole app; left out: read from the words. */
  part: z.string().trim().min(1).max(80).optional(),
  /** Files the sender staged first (POST .../aidlc/attachments), at most 5 (F-A7). */
  attachments: z.array(z.uuid()).max(5, "Attach at most 5 files to one request.").optional(),
  /** It writes the product's plan instead of code: from this idea, or from the project's code (PRD 19.2). */
  product: z.enum(PRODUCT_FROM).optional(),
  /** The suggested request of the approved plan this one was sent from. */
  productRequest: z.string().regex(/^R-\d{1,4}$/).optional(),
  /** What a new app is built with; only while the app has nothing in it yet. Left out: what was chosen before, else nobody chose. */
  buildWith: z.enum(BUILD_WITH).optional(),
}).refine((b) => !(b.product && b.productRequest), { message: "A plan of the product is not one of its requests.", path: ["productRequest"] });
/** A file staged for a request, or attached to a run (F-A7): its cleaned name, kind and size in bytes. */
export const AidlcAttachmentDto = z.strictObject({
  id: z.uuid(),
  name: z.string().min(1).max(120),
  kind: z.enum(["pdf", "docx", "md", "png", "jpeg", "gif", "webp"]),
  size: z.number().int().min(1).max(10 * 1024 * 1024),
});
export type AidlcAttachmentDto = z.infer<typeof AidlcAttachmentDto>;
export type SubmitAidlcRunBody = z.infer<typeof SubmitAidlcRunBody>;

/** Where a request sent from the plan stands. `done`: its change is in the app. */
const SentRequest = z.object({ runId: z.uuid(), number: z.int(), done: z.boolean() });
/**
 * A project's product plan (PRD 19.2). `from`: what a plan can be made from now, null when none can; `why` says why then.
 * `agentsOff`: the agents a plan needs that an Admin turned off in every project. `plan`: the newest plan that was
 * not closed. `requests`: the approved plan's list; nothing on it starts by itself.
 */
export const AidlcProductDto = z.object({
  from: z.enum(PRODUCT_FROM).nullable(),
  why: z.enum(["going", "made", "started"]).nullable(),
  agentsOff: z.array(z.enum(PROJECT_AGENTS)),
  plan: z.object({ runId: z.uuid(), number: z.int(), from: z.enum(PRODUCT_FROM), approved: z.boolean() }).nullable(),
  requests: z.array(z.object({
    id: z.string(), title: z.string(), text: z.string(), priority: z.enum(PRIORITIES), wave: z.int(),
    /** The run it was sent as, unless that one was closed; null: not sent. */
    sent: SentRequest.nullable(),
    /** What it needs in the app first and that is not there yet, by id. */
    waitsFor: z.array(z.string()),
  })).max(PRODUCT_MAX.requests),
});
export type AidlcProductDto = z.infer<typeof AidlcProductDto>;
/**
 * The documents of a product plan as text, as they lie on the run's branch: what an approval of the version puts in the
 * project. `version`: product.json's sha256, the one the approval is bound to; null: the plan is not written yet.
 */
export const AidlcRunProductDto = z.object({ version: z.string().nullable(), prd: z.string().nullable(), guide: z.string().nullable(), design: z.string().nullable() });
export type AidlcRunProductDto = z.infer<typeof AidlcRunProductDto>;

/** Places in one picture ("cart/loading-dark") that a check noticed. */
const spots = z.array(z.object({ key: z.string(), count: z.int() }));
/** What the engine read in Figma itself, as notes: colours and texts not from a variable or a style, and contrast that is too low. */
export const AidlcDesignCheckDto = z.discriminatedUnion("done", [
  z.object({ done: z.literal(false) }),
  z.object({
    done: z.literal(true), loose: spots, unsure: spots, contrastUnsure: spots, controls: z.int(),
    contrast: z.array(z.object({ kind: z.enum(["text", "control"]), colours: z.array(z.string()), on: z.string(), ratio: z.number(), needs: z.number(), places: spots })),
  }),
]);
export type AidlcDesignCheckDto = z.infer<typeof AidlcDesignCheckDto>;
/** A design in Figma, drawn for a run (rancangan-figma.md): `pictures` once done, each read at `designs/{id}/pictures/{id}`. */
export const AidlcDesignDto = z.object({
  id: z.uuid(), state: z.enum(DESIGN_JOB_STATES),
  /** `app`: the notes on contrast are about the app as people use it; `design`: about the design. */
  basis: z.enum(DESIGN_BASES),
  /** Drawing in the Figma file had begun, so one that did not end `done` may have left a page there; `keptVersion` names the file's version from before. */
  begun: z.boolean(), keptVersion: z.string().nullable(),
  /** The commit whose app was drawn; `laterApp`: it is later than the run's own merge, so the pictures may show other requests' changes too. */
  commit: z.string().nullable(), laterApp: z.boolean(),
  /** Why it failed, as a code, or "off" on a skipped one: Figma or the UI/UX Designer was off at the merge; `mayRetry`: it failed and the caller holds what "Try again" needs (`aidlc.manage`). */
  reason: z.string().nullable(), mayRetry: z.boolean(),
  version: z.string().nullable(),
  screens: z.array(z.object({ id: z.string(), name: z.string() })).max(DESIGN_LIMITS.screens),
  /** The states ("cart/stale") that were drawn but that the app's code does not have. */
  notInCode: z.array(z.string()),
  check: AidlcDesignCheckDto.nullable(),
  pictures: z.array(z.object({ id: z.uuid(), key: z.string(), width: z.int(), height: z.int() })).max(DESIGN_PICTURES_MAX),
  createdAt: z.string(), finishedAt: z.string().nullable(),
});
export type AidlcDesignDto = z.infer<typeof AidlcDesignDto>;
/**
 * A run's newest design; null when none was asked for. `plan`: what the plan's approval has to wait for in a new app, whose
 * design is approved with it. `none`: nothing. `ready`: `design` is that design, and the approval names its id.
 */
export const AidlcRunDesignDto = z.object({ design: AidlcDesignDto.nullable(), plan: z.enum(["none", "waiting", "failed", "ready"]) });
export type AidlcRunDesignDto = z.infer<typeof AidlcRunDesignDto>;

const reason = z.string().trim().max(2000).default("");
const needsReason = (b: { choice: string; reason: string }) => b.choice !== "reject" || b.reason.length > 0;
const REASON = { message: "A reason is required to reject.", path: ["reason"] };
/**
 * A person's decision on a run. G1 is bound to the Goal Baseline version (sha256) the person read, G2 to the commit; a
 * decision on another version is refused (409), so what is stored is what was approved.
 */
export const AidlcDecisionBody = z.discriminatedUnion("gate", [
  z.strictObject({ gate: z.literal("g1"), choice: z.enum(["approve", "change", "reject"]), reason, version: z.string().regex(/^[0-9a-f]{64}$/), design: z.uuid().optional() }).refine(needsReason, REASON),
  z.strictObject({ gate: z.literal("g2"), choice: z.enum(["approve", "rework", "reject"]), reason, sha: z.string().regex(/^[0-9a-f]{7,64}$/),
    /** The person knows that nobody has built or tried this app; approving such a request needs it (`run.untried`). */
    untriedRead: z.literal(true).optional() }).refine(needsReason, REASON),
  z.strictObject({ gate: z.literal("answer"), answer: z.string().trim().min(1).max(2000) }),
  z.strictObject({ gate: z.literal("parked"), choice: z.enum(["resume", "replan", "close"]), reason }),
  // G3 (kontrak G3 section 2): the version on the test server, the one the run merged; cancelling needs a reason.
  z.strictObject({ gate: z.literal("g3"), choice: z.enum(["release", "hold", "cancel"]), reason })
    .refine((b) => b.choice !== "cancel" || b.reason.length > 0, { message: "A reason is required to cancel the release.", path: ["reason"] }),
  // A rollback once live: always with a reason.
  z.strictObject({ gate: z.literal("rollback"), reason: z.string().trim().min(1, "A reason is required to roll back.").max(2000) }),
]);
export type AidlcDecisionBody = z.infer<typeof AidlcDecisionBody>;

/** Q20 (PRD §5.2): an Owner moves a light run up to the full path; nobody moves one down, so `to` is only "full". */
export const AidlcPathBody = z.strictObject({ to: z.literal("full"), reason });
export type AidlcPathBody = z.infer<typeof AidlcPathBody>;
/** Stop one request (PRD 1.34): its AI ends within seconds and it is paused; going on or closing it is a decision ("parked"). */
export const AidlcStopBody = z.strictObject({ reason });
export type AidlcStopBody = z.infer<typeof AidlcStopBody>;
/** Open a closed request again (PRD 1.38): it is paused where it was closed; what happens next is a decision ("parked"). */
export const AidlcReopenBody = z.strictObject({ reason });
export type AidlcReopenBody = z.infer<typeof AidlcReopenBody>;
/** The automatic checks once more on a version nobody had built or tried, now that the tools may be there. */
export const AidlcTryAgainBody = z.strictObject({ reason });
export type AidlcTryAgainBody = z.infer<typeof AidlcTryAgainBody>;
/** Release the version in main again (PRD 19.6 R-3): the test server, then the release approval as always; no agent works. */
export const AidlcReleaseAgainBody = z.strictObject({ reason });
export type AidlcReleaseAgainBody = z.infer<typeof AidlcReleaseAgainBody>;

/**
 * PRD 11.1: a person's check of QA's result. `verdictSeq` is the verdict event the caller read (viewer.review), refused
 * when QA judged again since; `blind`: the change was checked before QA's result was read (only those count in Results).
 * "retracted" withdraws the caller's earlier check of that verdict.
 */
export const AidlcReviewBody = z.strictObject({
  label: z.enum(REVIEW_LABELS), blind: z.boolean(), note: z.string().trim().max(REVIEW_NOTE_MAX).default(""), verdictSeq: z.int().min(1),
});
export type AidlcReviewBody = z.infer<typeof AidlcReviewBody>;

/**
 * Import a recorded run: the events of an engine `events.jsonl`, one object per line, parsed by the client; the server
 * checks every line (schema v1 or v2, one run, seq from 1 without a gap). The run's title is the importer's: a log has none.
 */
export const ImportAidlcRunBody = z.strictObject({
  title: z.string().trim().min(1, "Enter the run's title.").max(120),
  events: z.array(z.record(z.string(), z.unknown())).min(1).max(5000),
});
export type ImportAidlcRunBody = z.infer<typeof ImportAidlcRunBody>;

/** Home (FR-UI-24) across the caller's spaces; `projectId` narrows every part to one project. */
/** Home v4 (PRD 0.83): `range` is the Runs card's window (today since midnight Jakarta, the last 7 or 30 days). */
/** `part` (PRD 0.85) narrows one project's runs to one of its parts, so it needs `projectId`. */
export const AidlcHomeQuery = z.object({
  projectId: z.uuid().optional(), range: z.enum(["today", "7d", "30d"]).default("today"), part: z.string().regex(/^[a-z0-9-]+$/).max(60).optional(),
}).refine((q) => !q.part || q.projectId, { message: "A part needs its project.", path: ["part"] });
export type AidlcHomeQuery = z.infer<typeof AidlcHomeQuery>;

const card = z.object({
  runId: z.uuid(), projectId: z.uuid(), projectName: z.string(), spaceId: z.uuid(), number: z.int(), title: z.string(),
  gate: z.enum(["g1", "g2", "g3", "answer", "parked"]), role: z.string(), waitingMs: z.number(), risk: z.string().nullable(), blocker: z.boolean(),
  pool: z.array(z.string()),
  /** Home v4: the viewer sent this request. */
  yours: z.boolean(),
});
const dotState = z.enum(["merged", "running", "paused", "rejected", "queued"]);
const hourBucket = z.object({ merged: z.int(), running: z.int(), paused: z.int(), rejected: z.int(), queued: z.int() });
/** The shared homeSummary (`aidlc/home.ts`): decisions the caller may take now (at most 50, with the total), tiles, projects. */
export const AidlcHomeDto = z.object({
  /** May the caller create a project (F-A5, `mayCreateProject`): Projects enables "+ New project", else says who to ask. */
  canCreateProject: z.boolean(),
  /** Where a new project's folder is made (AIDLC_REPOS_ROOT), shown in the New project dialog; null unless they may. */
  projectsRoot: z.string().nullable(),
  /** Whether this server sends approved merges to a project's GitHub source (AIDLC_GITHUB_PUSH, off by default). */
  githubPush: z.boolean(),
  /** The organisation's kill switch (Q4); while on, every project below also reads stopped. */
  orgKill: AidlcOrgKillDto,
  needsAction: z.object({ items: z.array(card), total: z.int(), typicalWaitMs: z.number().nullable() }),
  /**
   * Home v4 (PRD 0.83), from the logged events (`aidlc/home-runs.ts`): runs started in the window and in the one compared
   * with, how many ended and merged, the median request-to-merge time (last 30 days), today's spend in the projects the
   * caller owns or runs (null for anyone else; no cap, PRD 1.27), queued runs, the newest 200 dots and the newest run on
   * its last QA or CI try.
   */
  runs: z.object({
    range: z.enum(["today", "7d", "30d"]), from: z.number(), started: z.int(), previous: z.int(), ended: z.int(), merged: z.int(),
    typicalMs: z.number().nullable(), spentUsd: z.number().nullable(), queued: z.int(),
    dots: z.array(z.object({ runId: z.uuid(), spaceId: z.uuid(), number: z.int(), projectId: z.uuid(), at: z.number(), state: dotState })),
  }),
  /** Projects of the caller that `projects` leaves out: it lists at most 200, those with a request under way first. Search finds the others. */
  projectsLeftOut: z.int(),
  tiles: z.object({
    projects: z.object({ active: z.int(), total: z.int() }),
    runningByStage: z.record(z.string(), z.int()),
    waitingOnPeople: z.int(), parked: z.int(), mergedThisWeek: z.int(),
    /** Sidebar v4: runs not ended yet (the Requests count). */
    openRequests: z.int(),
    cost: z.object({ usd: z.number(), lowerBound: z.boolean() }),
  }),
  projects: z.array(z.object({
    // Q17: whether the viewer may send a request here now (the server's rule, a Member's "Can send requests" included),
    // and whether they decide their own requests ("Can approve own requests", PRD 1.18).
    id: z.uuid(), spaceId: z.uuid(), name: z.string(), roles: z.array(z.string()), canRequest: z.boolean(), decidesOwn: z.boolean(), running: z.int(), waiting: z.int(), killed: z.boolean(),
    /** New project (F-A5): New request stays blocked, with why, until the project's folder is made. */
    setup: z.enum(["ready", "pending", "failed"]),
    /** The top bar (PRD 12.4): real agents or practice data, who turned the kill switch on, when and why (null while off; the reason feeds the thin stop line, PRD 0.84). */
    live: z.boolean(), kill: z.object({ at: z.string(), byName: z.string().nullable(), reason: z.string() }).nullable(),
    idle: z.boolean(),
    /** Its space is archived (read from the space; Home still lists the project, the client decides what to show). */
    archived: z.boolean(),
    lastFinished: z.object({ number: z.int(), title: z.string(), stage: z.string(), at: z.number() }).nullable(),
    /** The Projects list (PRD 0.37): the members' display names (the first five by name) and how many there are. */
    members: z.object({ names: z.array(z.string()), total: z.int() }),
    /** Below the minimum team (PRD 0.78: at least one Product Owner): the same answer as the project's own `notLive`; null when it may run. */
    notLive: z.object({ code: z.enum(["owner", "approvers"]), owners: z.int(), approvers: z.int() }).nullable(),
    /** Home v4: runs of the last 24 hours by start hour (the last bucket is the current hour), and the newest update ("Quiet since"). */
    hourly: z.array(hourBucket), lastActivityAt: z.number().nullable(),
    /** Parts (PRD 0.85) in their order, with the runs not ended in each: the sidebar's project tree and Home's part filter. */
    parts: z.array(z.object({ id: z.string(), name: z.string(), active: z.int() })),
  })),
});
export type AidlcHomeDto = z.infer<typeof AidlcHomeDto>;

const paged = <T extends z.ZodType>(row: T) => ({ items: z.array(row), total: z.int(), page: z.int(), pageSize: z.int(), totalCapped: z.boolean().optional() });

/**
 * The Requests page (PRD 12.4, decision 0.31): every request the caller may read across their projects (the spaces where
 * they hold aidlc.view, like Home). `tab` mine = the caller sent it; `status` from `requestStatus` (`aidlc/lists.ts`).
 */
export const AidlcRequestListQuery = ListQuery.extend({
  sort: sortParam(["number", "updatedAt"]), tab: z.enum(["mine", "all"]).default("mine"), status: filterSelection(z.enum(REQUEST_STATUSES)).optional(), projectId: z.uuid().optional(),
  /** A project board column's stages (PRD 0.37): its cards are request rows, with the plain sentence and who it waits on. */
  stage: filterSelection(z.enum(STAGES)).optional(),
  /** Only the product plans (the Planning page) or only the requests that change an app (Requests), PRD 1.53; left out: both. */
  kind: z.enum(["plan", "change"]).optional(),
});
export type AidlcRequestListQuery = z.infer<typeof AidlcRequestListQuery>;
const AidlcRunPart = z.object({ id: z.string(), name: z.string().nullable() });
/** `run`: the number of the run ahead; `whole`: that run is one for the whole app; `next`: nothing else is in line before this one. */
const AidlcTurn = z.object({ run: z.int(), whole: z.boolean(), next: z.boolean() });
export const AidlcRequestRowDto = AidlcRunRowDto.extend({
  spaceId: z.uuid(), projectId: z.uuid(), projectName: z.string(),
  /** On a product plan only (PRD 19.2): whether it is approved, and how many of its requests were sent and are in the app. */
  plan: z.object({ approved: z.boolean(), requests: z.int(), sent: z.int(), done: z.int() }).optional(),
  /** The requester's display name; null when the account is gone. */
  requesterName: z.string().nullable(),
  /**
   * Who decides now, for the plain status sentence (PRD 12.4): `you` when the caller may, and the other people who may, by
   * name (the same rule as Decisions). Null when nobody's decision is due.
   */
  waitingFor: z.object({ you: z.boolean(), names: z.array(z.string()) }).nullable(),
  /** The name of the person who took the run's latest decision ("Rejected at final approval by Dimas"); null when none. */
  decidedBy: z.string().nullable(),
  /**
   * What the run has spent (PRD 0.37 "Room used"; no cap, PRD 1.27), summed on the server from the whole log, which the
   * row's `run` no longer carries. `lowerBound`: a step was interrupted with its cost unknown, so the page says "at least".
   */
  cost: z.object({ usd: z.number(), lowerBound: z.boolean() }),
  /** The part of the app it works in (PRD 1.08; `id` "app" and no name: the whole app); null in a project without parts. */
  part: AidlcRunPart.nullable(),
  /** A queued run's turn (Q53): the run it waits for; null when it isn't queued, or waits for the AI to be turned on. */
  turn: AidlcTurn.nullable(),
  /** The run as a row carries it (`listRun`): for the sentence of where it is now and the mini stepper, as on the run page. */
  run: z.record(z.string(), z.unknown()),
});
export type AidlcRequestRowDto = z.infer<typeof AidlcRequestRowDto>;
/** A page of requests, with the counts of the tabs (under the project) and of each status (under the tab and project). */
export const AidlcRequestPage = z.object({
  ...paged(AidlcRequestRowDto),
  counts: z.object({ mine: z.int(), all: z.int(), running: z.int(), waiting: z.int(), parked: z.int(), done: z.int() }),
});
export type AidlcRequestPage = z.infer<typeof AidlcRequestPage>;

/**
 * The Decisions page (PRD 12.4, decision 0.31): Waiting for me (the same rule as Home and the bell), Decided by me (the
 * four person gates only) and Waiting for others. The order is fixed: blocker first, then the nearest deadline; decided
 * ones newest first.
 */
/** `sort` names the one fixed order (`due`): the table sends one, and there is no other. */
export const AidlcDecisionListQuery = ListQuery.extend({
  sort: sortParam(["due"]),
  tab: z.enum(DECISION_TABS).default("waitingForMe"), kind: filterSelection(z.enum(DECISION_KINDS as [string, ...string[]])).optional(), projectId: z.uuid().optional(),
});
export type AidlcDecisionListQuery = z.infer<typeof AidlcDecisionListQuery>;
export const AidlcDecisionRowDto = z.object({
  runId: z.uuid(), spaceId: z.uuid(), projectId: z.uuid(), projectName: z.string(), number: z.int(), title: z.string(),
  kind: z.enum(DECISION_KINDS as [string, ...string[]]),
  /** The caller's role for their own, the role the run waits on for others', the role decided in for theirs. */
  role: z.string(), blocker: z.boolean(),
  /** Who else may take it (Waiting for me) or who may (Waiting for others), by name; empty when decided. */
  pool: z.array(z.string()),
  waitingMs: z.number(),
  /** When the wait began plus the project's SLA hours; null when decided. */
  dueAt: z.string().nullable(),
  run: z.record(z.string(), z.unknown()),
  /** Decided by me: the choice as stored (approve, change, reject, rework, answer, resume, replan, close) and when. */
  choice: z.string().nullable(), decidedAt: z.string().nullable(),
});
export type AidlcDecisionRowDto = z.infer<typeof AidlcDecisionRowDto>;
export const AidlcDecisionPage = z.object({
  ...paged(AidlcDecisionRowDto),
  counts: z.object({ waitingForMe: z.int(), decidedByMe: z.int(), waitingForOthers: z.int(), g1: z.int(), g2: z.int(), g3: z.int(), answer: z.int(), parked: z.int() }),
});
export type AidlcDecisionPage = z.infer<typeof AidlcDecisionPage>;

/** Where a run lives (the run page's address carries only its id, PRD 12.4): its space, project and number. */
/** Where a project lives, for the project page whose address carries only the project's id (PRD 12.4). */
export const AidlcProjectPlaceDto = z.object({ id: z.uuid(), spaceId: z.uuid() });
export type AidlcProjectPlaceDto = z.infer<typeof AidlcProjectPlaceDto>;
export const AidlcRunPlaceDto = z.object({ id: z.uuid(), spaceId: z.uuid(), projectId: z.uuid(), number: z.int() });
export type AidlcRunPlaceDto = z.infer<typeof AidlcRunPlaceDto>;

export const AidlcEventListQuery = ListQuery.extend({ sort: sortParam(["seq"]) });
export type AidlcEventListQuery = z.infer<typeof AidlcEventListQuery>;

/** A run's live activity after a seq (the Terminal asks for what came since the last block it shows). */
/** `actor`: one agent's blocks (the Terminal shows the agent it watches); `after`: only blocks numbered past it. */
export const AidlcActivityListQuery = ListQuery.extend({ sort: sortParam(["seq"]), after: z.coerce.number().int().min(0).max(1_000_000).optional(), actor: z.enum(ACTORS).optional() });
export type AidlcActivityListQuery = z.infer<typeof AidlcActivityListQuery>;
/** One block of what an agent did while a step ran (censored in the engine, cut to 4 KB). */
export const AidlcActivityDto = z.object({ seq: z.int(), at: z.string(), actor: z.string(), block: z.string() });
export type AidlcActivityDto = z.infer<typeof AidlcActivityDto>;

/** One event of a run's log (schema v2, `aidlc/events.ts`). */
export const AidlcEventDto = z.object({ seq: z.int(), at: z.string(), event: z.record(z.string(), z.unknown()) });
export type AidlcEventDto = z.infer<typeof AidlcEventDto>;

// ---------------------------------------------------------------- away and delegation (PRD 4.4)

const projectRole = z.enum(["Requester", "Owner", "Approver", "Admin", "Observer", "Member"]);
/** Mark oneself away for a period, optionally lending some of one's own roles to other members for that period. */
export const AidlcAwayBody = z.strictObject({
  start: z.iso.datetime({ offset: true }),
  end: z.iso.datetime({ offset: true }),
  // Q17: a project has two roles to lend; the old five are only read on old records.
  delegations: z.array(z.strictObject({ role: z.enum(["Owner", "Member"]), to: z.uuid() })).max(5).default([]),
});
export type AidlcAwayBody = z.infer<typeof AidlcAwayBody>;
/** The away periods not over yet (current and coming), for the Members tab. */
export const AidlcAwayListQuery = ListQuery.extend({ sort: sortParam(["start"]) });
export type AidlcAwayListQuery = z.infer<typeof AidlcAwayListQuery>;

/**
 * Q17 (PRD 1.18): a Member's two permissions, set by the project's Product Owner or the app's Admin. A body names one or
 * both; the answer has both. No row means both on.
 */
export const AidlcMemberPermissionsBody = z.strictObject({ canRequest: z.boolean().optional(), canApproveOwn: z.boolean().optional() })
  .refine((b) => b.canRequest !== undefined || b.canApproveOwn !== undefined, { message: "Name canRequest, canApproveOwn or both." });
export type AidlcMemberPermissionsBody = z.infer<typeof AidlcMemberPermissionsBody>;
export const AidlcMemberPermissionsDto = z.object({ userId: z.uuid(), name: z.string(), canRequest: z.boolean(), canApproveOwn: z.boolean() });
export type AidlcMemberPermissionsDto = z.infer<typeof AidlcMemberPermissionsDto>;
export const AidlcMemberPermissionsListQuery = ListQuery.extend({ sort: sortParam(["name"]) });
export type AidlcMemberPermissionsListQuery = z.infer<typeof AidlcMemberPermissionsListQuery>;
export const AidlcAwayDto = z.object({
  id: z.uuid(), userId: z.uuid(), name: z.string(), start: z.string(), end: z.string(), endedEarlyAt: z.string().nullable(),
  delegations: z.array(z.object({ role: projectRole, to: z.uuid(), toName: z.string() })),
});
export type AidlcAwayDto = z.infer<typeof AidlcAwayDto>;

/**
 * Parts (PRD 0.85; the engine's areas, contract 0.79 §3): the project's parts with their runs this week, how many
 * "Suggest again" are left, and the worker's write of them into the repository's `.aidlc/project.json` on main.
 */
/** A folder of the repository, in any language: it ends in a slash, and is written from the top of the repository. */
const partPath = z.string().trim().min(2).max(200).regex(/^[^\p{Cc}\\/]+(\/[^\p{Cc}\\/]+)*\/$/u).refine(isRepoPath, "Write each folder from the top of the repository.");
export const AidlcPartShape = z.object({ id: z.string(), name: z.string(), sentence: z.string(), paths: z.array(z.string()) });
export type AidlcPartShape = z.infer<typeof AidlcPartShape>;
export const AidlcPartsDto = z.object({
  parts: z.array(AidlcPartShape.extend({ runsThisWeek: z.int(), usual: z.array(z.string()) })),
  sharedPaths: z.array(z.string()),
  suggestsLeft: z.int(),
  write: z.object({ state: z.enum(["idle", "pending", "failed", "written"]), error: z.string().nullable(), /** As in the project's `setup`. */ reason: ErrorReason.nullable(), at: z.string().nullable(), commit: z.string().nullable() }),
});
export type AidlcPartsDto = z.infer<typeof AidlcPartsDto>;
/** Step 1 of the split, or "Not quite" with what the project should have (`again`, at most 5 per split). */
export const SuggestPartsBody = z.strictObject({ description: z.string().trim().min(10).max(2000), again: z.boolean().default(false) });
export type SuggestPartsBody = z.infer<typeof SuggestPartsBody>;
export const SuggestPartsDto = z.object({ parts: z.array(AidlcPartShape), suggestsLeft: z.int() });
export type SuggestPartsDto = z.infer<typeof SuggestPartsDto>;
/** "Looks right", Add, Rename and Remove all save the whole list; a part without an id gets one from its name. */
export const SavePartsBody = z.strictObject({
  parts: z.array(z.strictObject({
    id: z.string().regex(/^[a-z0-9-]+$/).max(60).optional(),
    name: z.string().trim().min(1).max(60), sentence: z.string().trim().min(1).max(200), paths: z.array(partPath).min(1).max(10),
  })).max(12),
});
export type SavePartsBody = z.infer<typeof SavePartsBody>;
/** Add a part: one sentence; the answer places it in the code and names the part it is taken out of. */
export const PlacePartBody = z.strictObject({ sentence: z.string().trim().min(3).max(200) });
export type PlacePartBody = z.infer<typeof PlacePartBody>;
export const PlacePartDto = z.object({ part: AidlcPartShape, takenFrom: z.object({ id: z.string(), name: z.string() }).nullable() });
export type PlacePartDto = z.infer<typeof PlacePartDto>;
/** New request's check step: the part read from the request text, or the whole app (`id: "app"`, no name). */
export const MatchPartBody = z.strictObject({ text: z.string().trim().min(1).max(4000), part: z.string().trim().min(1).max(80).optional() });
export type MatchPartBody = z.infer<typeof MatchPartBody>;
/** `parts`: how many parts the project has; with none, the check step shows no part line. */
export const MatchPartDto = z.object({ id: z.string(), name: z.string().nullable(), word: z.string().nullable(), parts: z.int(),
  /** The project's parts to choose from ("Change part"), in their order. */
  choices: z.array(z.object({ id: z.string(), name: z.string() })),
  /** What a request sent now would wait for: a run (`whole`: one for the whole app), or null when it starts now. */
  ahead: z.object({ run: z.int(), whole: z.boolean() }).nullable(),
  /** The AI is stopped: nothing starts until it is on again. */
  aiStopped: z.boolean(),
});
export type MatchPartDto = z.infer<typeof MatchPartDto>;

/**
 * Q8 (decision 28): the AI-DLC bar's search across the caller's spaces where they hold aidlc.view; at most
 * AIDLC_SEARCH_MAX of each kind. A run matches by title words or its number ("12", "#12"); a project by name; a person
 * (a member with an AI-DLC role) by name, shown with their first role in the most recently active of their projects the
 * caller sees (ties by name) and how many more.
 */
export { AIDLC_SEARCH_MAX };
export const AidlcSearchQuery = z.object({ q: z.string().trim().min(AIDLC_SEARCH_MIN_Q).max(AIDLC_SEARCH_MAX_Q) });
export type AidlcSearchQuery = z.infer<typeof AidlcSearchQuery>;
export const AidlcSearchDto = z.object({
  runs: z.array(z.object({ id: z.uuid(), number: z.int(), title: z.string(), projectId: z.uuid(), projectName: z.string() })),
  projects: z.array(z.object({ id: z.uuid(), name: z.string() })),
  people: z.array(z.object({ id: z.uuid(), name: z.string(), role: projectRole, projectId: z.uuid(), projectName: z.string(), more: z.int() })),
});
export type AidlcSearchDto = z.infer<typeof AidlcSearchDto>;
