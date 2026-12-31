import type { ProductFrom } from "@starterkit/shared/aidlc/product";
import { sql } from "drizzle-orm";
import { DESIGN_LIMITS, DESIGN_PICTURES_MAX } from "@starterkit/shared/aidlc/figma";
import { boolean, check, foreignKey, index, integer, numeric, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { LiveCheck, LiveOff } from "@starterkit/shared/aidlc/live-check";
import type { AgentSettings } from "@starterkit/shared/aidlc/model";
import type { PushAsked } from "@starterkit/shared/aidlc/source-push";
import { jsonb } from "../../kernel/columns";
import { spaces } from "../spaces/schema";
import { users } from "../users/schema";

/**
 * The `aidlc` module's tables (DEC-066). Every row belongs to a space: `space_id`, forced row level security and `withSpace`
 * (drizzle/NNNN_aidlc custom SQL). The database is the source of truth for a run's state, decisions and events (the
 * shared `RunStore` contract); git keeps code and artifacts, the database their path and sha256.
 */
const space = () =>
  uuid("space_id")
    .notNull()
    .references(() => spaces.id, { onDelete: "cascade" });
const time = (k: string) => timestamp(k, { withTimezone: true });

/** One AI-DLC project per space: the target repository and the project's settings. */
export const aidlcProjects = pgTable(
  "aidlc_projects",
  {
    id: uuid("id").primaryKey(),
    spaceId: space(),
    name: text("name").notNull(),
    /** The target working copy on the worker's machine, outside this repository. */
    repoPath: text("repo_path").notNull(),
    /** Escalate to the app's Admin after one SLA, park after the second (decision 16). */
    slaHours: integer("sla_hours").notNull().default(24),
    /** Live runs call Claude Code; off by default, turned on only with the owner's OK per environment. */
    live: boolean("live").notNull().default(false),
    /** Old spend caps in cents (DEC-066): nothing sets or enforces them since PRD 1.27; Insights / Spending still reads them. */
    runCapCents: integer("run_cap_cents"),
    dayCapCents: integer("day_cap_cents"),
    /** Triage settings of the project (PRD 12.4 Settings); null = the org policy (`POLICY`, `DEFAULT_HIGH_RISK_PATHS`). */
    highRiskPaths: text("high_risk_paths").array(),
    lightMaxFiles: integer("light_max_files"),
    lightMaxLines: integer("light_max_lines"),
    /** The conditional agents a new run may call (owner, 22 Dec 2026; the terminal's `--roles`); null: none. */
    agentRoles: text("agent_roles").array(),
    /** The kill switch: set, no agent step runs in this project. */
    killedAt: time("killed_at"),
    killedBy: uuid("killed_by"),
    killReason: text("kill_reason"),
    /**
     * Whose turn it is (Q1, PRD keputusan 14): the one run of this project that works now; the others wait in order. Kept
     * by the worker only, read through `slotHolder` (a run that left its working stages holds nothing). No foreign key: a
     * stale id is simply nobody's turn.
     */
    slotRunId: uuid("slot_run_id"),
    /**
     * Parts (PRD 0.85): how many times the PO asked "Suggest again" in the current split (at most 5), and the write of
     * the saved parts into the target repository's `.aidlc/project.json` on main by the worker: idle (nothing to write),
     * pending, failed (with the reason in plain words) or written (with the commit).
     */
    partsSuggests: integer("parts_suggests").notNull().default(0),
    partsWrite: text("parts_write").notNull().default("idle"),
    partsWriteError: text("parts_write_error"),
    partsWriteAt: time("parts_write_at"),
    partsCommit: text("parts_commit"),
    /**
     * New project (F-A5): `pending` while the setup job makes its folder, `failed` with `setupError` in words (Retry or
     * Remove), `ready` once made and for every project made before; no request starts until it is ready.
     */
    setup: text("setup").notNull().default("ready"),
    setupError: text("setup_error"),
    /** Where its code came from (F-A5: empty, a folder on this computer or GitHub); null for a project made before. */
    setupSource: jsonb("setup_source"),
    /** How the version in production is doing, as the worker last saw it (`live-watch.ts`); null: nothing live, or not looked at yet. */
    liveCheck: jsonb("live_check").$type<LiveCheck>(),
    /** A person turned the version in production off (`live-watch.ts` `switchLive`); null: it is to run. */
    liveOff: jsonb("live_off").$type<LiveOff>(),
    /**
     * Figma (PRD 1.27; Alvien, 28 Dec 2026): on, off, or not asked yet, which makes no call either. A new app starts on
     * (`newAppSettings`). The key of the project's one file, written by the worker only and kept while Figma is off.
     */
    figma: text("figma").notNull().default("unasked"),
    figmaFileKey: text("figma_file_key").unique(),
    /** Not read since PRD 1.53 (asking for a plan is enough); dropped with the next migration of this table. */
    productPlan: boolean("product_plan").notNull().default(false),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [
    check("aidlc_projects_figma", sql`${t.figma} in ('on', 'off', 'unasked')`),
    check("aidlc_projects_figma_file_key", sql`${t.figmaFileKey} ~ '^[0-9A-Za-z]{22,128}$'`),
    check("aidlc_projects_setup", sql`${t.setup} in ('ready', 'pending', 'failed')`),
    check("aidlc_projects_parts_write", sql`${t.partsWrite} in ('idle', 'pending', 'failed', 'written')`),
    check("aidlc_projects_parts_suggests", sql`${t.partsSuggests} between 0 and 5`),
    check("aidlc_projects_agent_roles", sql`${t.agentRoles} <@ array['Architect', 'Designer', 'Security']::text[]`),
    unique().on(t.spaceId),
    unique().on(t.spaceId, t.id),
    check("aidlc_projects_sla_hours", sql`${t.slaHours} between 1 and 720`),
    check("aidlc_projects_run_cap", sql`${t.runCapCents} between 10 and 5000`),
    check("aidlc_projects_day_cap", sql`${t.dayCapCents} between 10 and 50000`),
    check("aidlc_projects_light_max_files", sql`${t.lightMaxFiles} >= 1`),
    check("aidlc_projects_light_max_lines", sql`${t.lightMaxLines} >= 1`),
  ],
);

/**
 * A part of the project's app (PRD 0.85; the engine's `area`, contract 0.79 §3): its id in project.json, the name and
 * sentence people read, and the folders it covers. The web's copy; the worker writes it into the repository.
 */
export const aidlcParts = pgTable(
  "aidlc_parts",
  {
    id: uuid("id").primaryKey(),
    spaceId: space(),
    projectId: uuid("project_id").notNull(),
    /** The area id in `.aidlc/project.json`: lower-case letters, digits and dashes. */
    key: text("key").notNull(),
    name: text("name").notNull(),
    sentence: text("sentence").notNull(),
    paths: text("paths").array().notNull(),
    position: integer("position").notNull(),
    /** The run whose turn it is in this part (PRD 1.08: one run per part at a time); the whole app's is the project's own. */
    slotRunId: uuid("slot_run_id"),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [
    unique().on(t.spaceId, t.id),
    unique("aidlc_parts_key").on(t.projectId, t.key),
    foreignKey({ name: "aidlc_parts_project_fkey", columns: [t.spaceId, t.projectId], foreignColumns: [aidlcProjects.spaceId, aidlcProjects.id] }).onDelete("cascade"),
    check("aidlc_parts_key_shape", sql`${t.key} ~ '^[a-z0-9-]+$'`),
  ],
);

/** A run: the shared RunRecord (state, counters, git heads) as jsonb, with the columns lists and guards read. */
export const aidlcRuns = pgTable(
  "aidlc_runs",
  {
    id: uuid("id").primaryKey(),
    spaceId: space(),
    projectId: uuid("project_id").notNull(),
    /** The engine's run id, 1, 2, 3 … per project. */
    number: integer("number").notNull(),
    title: text("title").notNull(),
    /** The person who sent the request, as the engine names them (a user id in the API). */
    requester: text("requester").notNull(),
    /**
     * The part of the app the web read from the request (PRD 0.85), an area id, or null for the whole app. For display
     * only until G3: the engine does not read areas yet (contract 0.79 §3.2), so the run still works on the whole app.
     */
    area: text("area"),
    stage: text("stage").notNull(),
    /** Where the run comes from, always shown: simulated (stub agents), live (Claude Code) or recorded (an imported log, read-only). */
    source: text("source").notNull().default("simulation"),
    /** Events stored so far; a save names the seq it read (`StaleWrite` otherwise). */
    seq: integer("seq").notNull().default(0),
    record: jsonb("record").notNull(),
    /** Whether this run works with Figma, as it was when the request was sent (`usesFigma`); a later change leaves it. */
    figma: boolean("figma").notNull().default(false),
    /** Push or Hold was pressed and is not done yet. Beside the record, not in it: a deploy step at work on the run saves over the seq it read. */
    pushAsked: jsonb("push_asked").$type<PushAsked>(),
    /** It writes the product's plan, from the idea or from the code, instead of code; null: an ordinary request. */
    product: text("product").$type<ProductFrom>(),
    /** The suggested request of the approved plan it was sent from ("R-1"); null: a person's own. */
    productRequest: text("product_request"),
    createdAt: time("created_at").notNull().defaultNow(),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ columns: [t.spaceId, t.projectId], foreignColumns: [aidlcProjects.spaceId, aidlcProjects.id] }).onDelete("cascade"),
    unique().on(t.projectId, t.number),
    unique().on(t.spaceId, t.id),
    index("aidlc_runs_space_stage").on(t.spaceId, t.stage, t.updatedAt),
    check("aidlc_runs_source", sql`${t.source} in ('simulation', 'live', 'recorded')`),
    check("aidlc_runs_product", sql`${t.product} in ('idea', 'code')`),
    check("aidlc_runs_product_request", sql`${t.product} is null or ${t.productRequest} is null`),
  ],
);

/** The run's event log, schema v2 (E5.2): append-only, `seq` per run with no gap. */
export const aidlcRunEvents = pgTable(
  "aidlc_run_events",
  {
    spaceId: space(),
    runId: uuid("run_id").notNull(),
    seq: integer("seq").notNull(),
    at: time("at").notNull(),
    event: jsonb("event").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.runId, t.seq] }),
    foreignKey({ columns: [t.spaceId, t.runId], foreignColumns: [aidlcRuns.spaceId, aidlcRuns.id] }).onDelete("cascade"),
    check("aidlc_run_events_seq", sql`${t.seq} >= 1`),
  ],
);

/**
 * What an agent did while a step ran, one screen block per row (live activity, PRD 12.11; design ruling 23 Dec 2026): censored
 * in the engine before it gets here, cut to fixed sizes (activity.ts), read by the Terminal, removed after ACTIVITY.days.
 */
export const aidlcActivity = pgTable(
  "aidlc_activity",
  {
    id: uuid("id").primaryKey(),
    spaceId: space(),
    runId: uuid("run_id").notNull(),
    seq: integer("seq").notNull(),
    actor: text("actor").notNull(),
    block: text("block").notNull(),
    at: time("at").notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ columns: [t.spaceId, t.runId], foreignColumns: [aidlcRuns.spaceId, aidlcRuns.id] }).onDelete("cascade"),
    unique("aidlc_activity_run_seq").on(t.runId, t.seq),
    index("aidlc_activity_space_run").on(t.spaceId, t.runId, t.seq),
    index("aidlc_activity_at").on(t.at),
  ],
);

/** Every person decision on a run (G1, G2, an answer, a parked run, the kill switch), as a queryable projection of its event. */
export const aidlcDecisions = pgTable(
  "aidlc_decisions",
  {
    id: uuid("id").primaryKey(),
    spaceId: space(),
    runId: uuid("run_id").notNull(),
    seq: integer("seq").notNull(),
    gate: text("gate").notNull(),
    choice: text("choice").notNull(),
    personId: uuid("person_id").notNull(),
    role: text("role").notNull(),
    /**
     * What the person decided as when they decided (`decidedAs` in rules.ts): "Owner", "Requester" or "Admin"; null for a
     * row written before this column (never guessed) and for a person who held none of them.
     */
    roleAt: text("role_at"),
    /** The Goal Baseline version (G1) or the commit SHA (G2) the decision is bound to. */
    boundTo: text("bound_to"),
    /** The design in Figma approved with the plan (G1 of a new app). No foreign key: a decision is a record of its own. */
    designId: uuid("design_id"),
    reason: text("reason").notNull().default(""),
    viaEscalation: boolean("via_escalation").notNull().default(false),
    /**
     * Whether the choice was the one recommend() gave on the run as the person saw it (decision 24): worked out here, never
     * sent by the browser; null when no recommendation was shown (G1 and a question in stage 1, or none for the run).
     */
    followedRecommendation: boolean("followed_recommendation"),
    decidedAt: time("decided_at").notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ columns: [t.spaceId, t.runId], foreignColumns: [aidlcRuns.spaceId, aidlcRuns.id] }).onDelete("cascade"),
    unique().on(t.runId, t.seq),
    index("aidlc_decisions_person").on(t.spaceId, t.personId, t.decidedAt),
    check("aidlc_decisions_role_at", sql`${t.roleAt} in ('Owner', 'Requester', 'Admin')`),
    check("aidlc_decisions_gate", sql`${t.gate} in ('g1', 'g2', 'g3', 'rollback', 'answer', 'parked', 'kill', 'path', 'review')`),
  ],
);

/** A blocking question an agent asked, and its answer. */
export const aidlcQuestions = pgTable(
  "aidlc_questions",
  {
    id: uuid("id").primaryKey(),
    spaceId: space(),
    runId: uuid("run_id").notNull(),
    askedBy: text("asked_by").notNull(),
    text: text("text").notNull(),
    options: jsonb("options").$type<string[]>().notNull(),
    answer: text("answer"),
    answeredBy: uuid("answered_by"),
    askedAt: time("asked_at").notNull().defaultNow(),
    answeredAt: time("answered_at"),
  },
  (t) => [
    foreignKey({ columns: [t.spaceId, t.runId], foreignColumns: [aidlcRuns.spaceId, aidlcRuns.id] }).onDelete("cascade"),
    index("aidlc_questions_open").on(t.spaceId, t.runId).where(sql`${t.answer} is null`),
  ],
);

/** An artifact in the target repository (baseline, plan, evidence, events.jsonl): its path and sha256, never its content. */
export const aidlcArtifacts = pgTable(
  "aidlc_artifacts",
  {
    id: uuid("id").primaryKey(),
    spaceId: space(),
    runId: uuid("run_id").notNull(),
    kind: text("kind").notNull(),
    path: text("path").notNull(),
    sha256: text("sha256").notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ columns: [t.spaceId, t.runId], foreignColumns: [aidlcRuns.spaceId, aidlcRuns.id] }).onDelete("cascade"),
    unique().on(t.runId, t.path, t.sha256),
    check("aidlc_artifacts_sha256", sql`${t.sha256} ~ '^[0-9a-f]{64}$'`),
  ],
);

/**
 * A member marked away for a period (PRD 4.4): only the member marks themselves; they stay in every decision pool. Ending
 * early moves `ends_at` to that moment and sets `ended_early_at`. Two periods of one person never overlap (checked under
 * the person's membership row locks, `away.ts`).
 */
/**
 * The organisation's AI-DLC settings: one row (id true), global (no space). Today only its kill switch (Q4, decision 30):
 * set, no agent step runs in any project (a new request waits until it is off). No row = off. `workerSeenAt`: the worker's
 * last sign of life, one for the whole installation (`worker-seen.ts`).
 */
export const aidlcOrg = pgTable(
  "aidlc_org",
  {
    id: boolean("id").primaryKey().default(true),
    killedAt: time("killed_at"),
    killedBy: uuid("killed_by"),
    killReason: text("kill_reason"),
    workerSeenAt: time("worker_seen_at"),
  },
  (t) => [check("aidlc_org_one_row", sql`${t.id}`)],
);

/**
 * PRD 0.74 "Siapa": the people an app Admin let create AI-DLC projects, beside the app's Admins, who always may
 * (`mayCreateProject`). Global (no space). No row = not allowed. Taking it away leaves the projects they made.
 */
export const aidlcProjectCreators = pgTable("aidlc_project_creators", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  grantedBy: uuid("granted_by").notNull(),
  grantedAt: time("granted_at").notNull().defaultNow(),
});

/**
 * The keys a project's releases need (kontrak G3 section 6), filled in by the app's Admin: `value_enc` = encryptSecret(the
 * value, AAD `deployKeyAad`). Only the worker reads a value, for a deploy step; no answer, log or activity entry holds one.
 */
export const aidlcDeployKeys = pgTable(
  "aidlc_deploy_keys",
  {
    spaceId: space(),
    projectId: uuid("project_id").notNull(),
    name: text("name").notNull(),
    valueEnc: text("value_enc").notNull(),
    setBy: uuid("set_by").notNull(),
    setAt: time("set_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "aidlc_deploy_keys_pkey", columns: [t.projectId, t.name] }),
    foreignKey({ name: "aidlc_deploy_keys_project_fkey", columns: [t.spaceId, t.projectId], foreignColumns: [aidlcProjects.spaceId, aidlcProjects.id] }).onDelete("cascade"),
    check("aidlc_deploy_keys_name", sql`${t.name} ~ '^[A-Z_][A-Z0-9_]{0,63}$'`),
  ],
);
export const deployKeyAad = (projectId: string, name: string) => `aidlc:${projectId}:deploy_key:${name}`;

/**
 * Q17 (PRD 1.18): a Member's two permissions in a space, set by the project's Product Owner or the app's Admin. No row
 * means both on, the default for a new Member. Read beside the member's aidlc_member row; a row for someone who is not a
 * Member changes nothing.
 */
export const aidlcMemberFlags = pgTable(
  "aidlc_member_flags",
  {
    spaceId: space(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    canRequest: boolean("can_request").notNull().default(true),
    canApproveOwn: boolean("can_approve_own").notNull().default(true),
  },
  (t) => [primaryKey({ name: "aidlc_member_flags_pkey", columns: [t.spaceId, t.userId] })],
);

export const aidlcAway = pgTable(
  "aidlc_away",
  {
    id: uuid("id").primaryKey(),
    spaceId: space(),
    userId: uuid("user_id").notNull(),
    startsAt: time("starts_at").notNull(),
    endsAt: time("ends_at").notNull(),
    endedEarlyAt: time("ended_early_at"),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [
    unique().on(t.spaceId, t.id),
    index("aidlc_away_user").on(t.spaceId, t.userId, t.endsAt),
    check("aidlc_away_period", sql`${t.endsAt} > ${t.startsAt}`),
  ],
);

/**
 * A role the away member lends for their away period (PRD 4.4): one delegate per role, never lent on (the role is the
 * lender's own), and it counts only while the delegate is a member and the lender still holds the role (`rolesAt`).
 */
export const aidlcDelegations = pgTable(
  "aidlc_delegations",
  {
    id: uuid("id").primaryKey(),
    spaceId: space(),
    awayId: uuid("away_id").notNull(),
    role: text("role").notNull(),
    toUserId: uuid("to_user_id").notNull(),
  },
  (t) => [
    foreignKey({ columns: [t.spaceId, t.awayId], foreignColumns: [aidlcAway.spaceId, aidlcAway.id] }).onDelete("cascade"),
    unique().on(t.awayId, t.role),
    // Q17: a project's two roles; the old five were mapped in drizzle/0045_aidlc_three_roles.sql.
    check("aidlc_delegations_role", sql`${t.role} in ('Owner', 'Member')`),
  ],
);

/**
 * The organisation's ground rules (Q12, Q35, PRD "Area admin"): one row per saved version, append-only, newest = the
 * highest `version`. A new run is created under the newest and keeps it to its end (`policyVersion` "org-<version>"),
 * so a change applies to new requests only (mockup ground-rules-results). No row = the built-in `POLICY`. A project's own
 * settings win over these (PRD 12.4); `extraAreas` adds careful areas to the repository's list, never replaces it, and
 * `agentsOff` turns a conditional agent off in every project (the project's `agent_roles` decides the rest), and
 * `agentModels` is what each agent thinks with (PRD 19.7: model and effort; {} until an Admin chose, then all six).
 */
export const aidlcPolicy = pgTable(
  "aidlc_policy",
  {
    version: integer("version").primaryKey(),
    ci: integer("ci").notNull(),
    rework: integer("rework").notNull(),
    replan: integer("replan").notNull(),
    lightMaxFiles: integer("light_max_files").notNull(),
    lightMaxLines: integer("light_max_lines").notNull(),
    /** The gate deadline a new project starts with (each project keeps its own `sla_hours`). */
    slaHours: integer("sla_hours").notNull(),
    extraAreas: jsonb("extra_areas").$type<{ name: string; paths: string[] }[]>().notNull().default(sql`'[]'::jsonb`),
    agentsOff: text("agents_off").array().notNull().default(sql`'{}'::text[]`),
    agentModels: jsonb("agent_models").$type<AgentSettings>().notNull().default(sql`'{}'::jsonb`),
    createdAt: time("created_at").notNull().defaultNow(),
    createdBy: uuid("created_by"),
  },
  (t) => [
    check("aidlc_policy_version", sql`${t.version} >= 1`),
    check("aidlc_policy_ci", sql`${t.ci} between 0 and 5`),
    check("aidlc_policy_rework", sql`${t.rework} between 0 and 5`),
    check("aidlc_policy_replan", sql`${t.replan} between 0 and 3`),
    check("aidlc_policy_light_files", sql`${t.lightMaxFiles} between 1 and 50`),
    check("aidlc_policy_light_lines", sql`${t.lightMaxLines} between 1 and 400`),
    check("aidlc_policy_sla", sql`${t.slaHours} between 1 and 720`),
    check("aidlc_policy_agent_models", sql`jsonb_typeof(${t.agentModels}) = 'object'`),
    check("aidlc_policy_agents_off", sql`${t.agentsOff} <@ array['Architect', 'Designer', 'Security']::text[]`),
  ],
);

/**
 * A request's attached file (F-A7, PRD 0.25 and 0.94): uploaded first (staged, `run_id` null, only its uploader may attach
 * it, in its own space, within 24 hours), then attached when the request is sent. The bytes live on disk beside the
 * projects (`attachments.ts`), never in a commit; the row keeps the cleaned name, kind, size and sha256.
 */
export const aidlcAttachments = pgTable(
  "aidlc_attachments",
  {
    id: uuid("id").primaryKey(),
    spaceId: space(),
    uploadedBy: uuid("uploaded_by").notNull().references(() => users.id, { onDelete: "cascade" }),
    runId: uuid("run_id"),
    name: text("name").notNull(),
    kind: text("kind").notNull(),
    size: integer("size").notNull(),
    sha256: text("sha256").notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
    attachedAt: time("attached_at"),
  },
  (t) => [
    foreignKey({ columns: [t.spaceId, t.runId], foreignColumns: [aidlcRuns.spaceId, aidlcRuns.id] }).onDelete("cascade"),
    index("aidlc_attachments_staged").on(t.uploadedBy, t.createdAt),
    index("aidlc_attachments_run").on(t.spaceId, t.runId),
    check("aidlc_attachments_kind", sql`${t.kind} in ('pdf', 'docx', 'md', 'png', 'jpeg', 'gif', 'webp')`),
    check("aidlc_attachments_size", sql`${t.size} between 1 and 10485760`),
    check("aidlc_attachments_sha256", sql`${t.sha256} ~ '^[0-9a-f]{64}$'`),
    check("aidlc_attachments_name", sql`length(${t.name}) between 1 and 120`),
  ],
);

/**
 * One drawing of a project's design in Figma (rancangan-figma.md, step 3): its job, what came out of it and what it cost.
 * Drawing again, also after "Ask for changes", makes a new row: a done one never changes (trigger in
 * drizzle/0061_aidlc_designs.sql), so a plan's approval can name the design it was given for. One runs at a time per
 * project, since two would write the same file.
 */
export const aidlcDesigns = pgTable(
  "aidlc_designs",
  {
    id: uuid("id").primaryKey(),
    spaceId: space(),
    projectId: uuid("project_id").notNull(),
    /** The run it was drawn for; null for an existing app's first reading. */
    runId: uuid("run_id"),
    state: text("state").notNull().default("pending"),
    /** Why it failed, the engine's code; on a skipped one "off": Figma or its agent was off at the merge (null: no screen changed). */
    reason: text("reason"),
    /** The design system's version (docs/standards/figma-versioning.md), once done. */
    version: text("version"),
    /** The screens drawn, `{ id, name }`, empty until the job has read which ones the merge changed; and the states ("cart/stale") the app's code does not have. */
    screens: jsonb("screens").notNull(),
    notInCode: text("not_in_code").array(),
    /** What the engine read in Figma itself (`DesignCheck`), and each picture's frame, for taking them again. */
    checked: jsonb("checked"),
    frames: jsonb("frames"),
    /** This try's cost; counted in Insights / Spending from here, on the day it ended, never as an event of a run that has ended. */
    costUsd: numeric("cost_usd", { precision: 12, scale: 6, mode: "number" }).notNull().default(0),
    /** The same cost call by call (`DesignCall`), so it shows which call is the expensive one. */
    calls: jsonb("calls").notNull().default([]),
    /** What it follows (`DESIGN_BASES`): the app as built, or a design drawn before its code. */
    basis: text("basis").notNull().default("app"),
    /** Which design of its run it draws, for one made before the plan's approval (`RunState.designRound`); 0 after a merge. */
    round: integer("round").notNull().default(0),
    /** The version of the Figma file kept before drawing began, by name: a drawing that stops half way leaves its page there. */
    keptVersion: text("kept_version"),
    /** The commit of the project's main whose app was drawn: the run's own merge, or a later one when it was tried again. */
    commit: text("commit"),
    /** A call was cut before it said its cost, so the real one is higher. */
    costLowerBound: boolean("cost_lower_bound").notNull().default(false),
    ms: integer("ms").notNull().default(0),
    /** Which try of its run this row is: "Try again" makes a new row, so each keeps its own cost and day. */
    attempts: integer("attempts").notNull().default(0),
    /** No foreign key: emptying it when the person goes would change a done design, and the trigger would refuse that. */
    requestedBy: uuid("requested_by"),
    createdAt: time("created_at").notNull().defaultNow(),
    /** When the worker took it: a worker that died leaves it running, and this tells how long ago. */
    startedAt: time("started_at"),
    finishedAt: time("finished_at"),
  },
  (t) => [
    unique().on(t.spaceId, t.id),
    unique("aidlc_designs_version").on(t.projectId, t.version),
    uniqueIndex("aidlc_designs_running").on(t.projectId).where(sql`${t.state} = 'running'`),
    index("aidlc_designs_project").on(t.spaceId, t.projectId, t.createdAt),
    index("aidlc_designs_run").on(t.spaceId, t.runId),
    foreignKey({ name: "aidlc_designs_project_fkey", columns: [t.spaceId, t.projectId], foreignColumns: [aidlcProjects.spaceId, aidlcProjects.id] }).onDelete("cascade"),
    foreignKey({ name: "aidlc_designs_run_fkey", columns: [t.spaceId, t.runId], foreignColumns: [aidlcRuns.spaceId, aidlcRuns.id] }).onDelete("cascade"),
    check("aidlc_designs_state", sql`${t.state} in ('pending', 'running', 'failed', 'done', 'skipped')`),
    check("aidlc_designs_reason", sql`case ${t.state} when 'failed' then ${t.reason} is not null when 'skipped' then ${t.reason} is null or ${t.reason} = 'off' else ${t.reason} is null end and ${t.reason} ~ '^[A-Za-z]{1,40}$'`),
    check("aidlc_designs_version_shape", sql`(${t.version} is not null) = (${t.state} = 'done') and ${t.version} ~ '^[0-9]{1,5}[.][0-9]{1,5}[.][0-9]{1,5}$'`),
    check("aidlc_designs_screens", sql`case when jsonb_typeof(${t.screens}) = 'array' then jsonb_array_length(${t.screens}) between (${t.state} = 'done')::int and ${sql.raw(String(DESIGN_LIMITS.screens))} else false end`),
    check("aidlc_designs_times", sql`(${t.finishedAt} is not null) = (${t.state} in ('failed', 'done', 'skipped')) and (${t.startedAt} is not null or ${t.state} in ('pending', 'failed'))`),
    check("aidlc_designs_basis", sql`${t.basis} in ('app', 'design')`),
    check("aidlc_designs_spent", sql`${t.costUsd} >= 0 and ${t.ms} >= 0 and ${t.attempts} >= 0 and (${t.round} > 0) = (${t.basis} = 'design')`),
  ],
);

/**
 * A design's stored pictures: the row here, the PNG on disk under the row's id (`designsRoot`). `position` counts from 0 in
 * a design, so the database itself holds the most a design may have. Written before the design is done and never after.
 */
export const aidlcDesignPictures = pgTable(
  "aidlc_design_pictures",
  {
    id: uuid("id").primaryKey(),
    spaceId: space(),
    designId: uuid("design_id").notNull(),
    position: integer("position").notNull(),
    /** "design-system/light", "cart/loading-dark" (packages/shared/src/aidlc/figma.ts). */
    key: text("key").notNull(),
    sha256: text("sha256").notNull(),
    size: integer("size").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
  },
  (t) => [
    unique("aidlc_design_pictures_key").on(t.designId, t.key),
    unique("aidlc_design_pictures_position").on(t.designId, t.position),
    foreignKey({ name: "aidlc_design_pictures_design_fkey", columns: [t.spaceId, t.designId], foreignColumns: [aidlcDesigns.spaceId, aidlcDesigns.id] }).onDelete("cascade"),
    check("aidlc_design_pictures_count", sql`${t.position} >= 0 and ${t.position} < ${sql.raw(String(DESIGN_PICTURES_MAX))}`),
    check("aidlc_design_pictures_key_shape", sql`${t.key} ~ '^(design-system/(light|dark)|(?!design-system/)[a-z0-9][a-z0-9-]{0,39}/(data|loading|empty|error|stale)-(light|dark))$'`),
    check("aidlc_design_pictures_sha256", sql`${t.sha256} ~ '^[0-9a-f]{64}$'`),
    check("aidlc_design_pictures_size", sql`${t.size} between 1 and ${sql.raw(String(DESIGN_LIMITS.bytes))}`),
    check("aidlc_design_pictures_sides", sql`${t.width} between 1 and ${sql.raw(String(DESIGN_LIMITS.side))} and ${t.height} between 1 and ${sql.raw(String(DESIGN_LIMITS.side))}`),
  ],
);

/**
 * A security check (PRD 19.9): of a project, or of a GitHub address or a folder without one (`space_id` null, seen by who
 * started it and the app's Admins only). It is no run: it takes no turn, has no gate, and changes nothing it reads. A check
 * done or failed never comes back; checking again makes a new row. No secret's value is in any column.
 */
export const aidlcSecurityChecks = pgTable(
  "aidlc_security_checks",
  {
    id: uuid("id").primaryKey(),
    spaceId: uuid("space_id").references(() => spaces.id, { onDelete: "cascade" }),
    projectId: uuid("project_id"),
    /** Without a project: what was checked, as the location check read it, and whether this computer's own GitHub sign-in was needed. */
    kind: text("kind").notNull(),
    location: text("location"),
    signIn: boolean("sign_in").notNull().default(false),
    name: text("name").notNull(),
    language: text("language").notNull(),
    /** What it looked for (`FINDING_KINDS`): all of them, but for a check made while a person could still choose. */
    kinds: text("kinds").array().notNull(),
    startedBy: uuid("started_by").references(() => users.id, { onDelete: "set null" }),
    state: text("state").notNull().default("pending"),
    failure: text("failure"),
    /** `{ copy: "done", secrets: "running", … }`, written as the check goes. */
    steps: jsonb("steps").notNull().default({}),
    /** `SecurityReport`, once done, and what the list shows of it. */
    report: jsonb("report"),
    counts: jsonb("counts"),
    unchecked: integer("unchecked"),
    costUsd: numeric("cost_usd", { precision: 12, scale: 6, mode: "number" }).notNull().default(0),
    costLowerBound: boolean("cost_lower_bound").notNull().default(false),
    ms: integer("ms").notNull().default(0),
    createdAt: time("created_at").notNull().defaultNow(),
    startedAt: time("started_at"),
    finishedAt: time("finished_at"),
  },
  (t) => [
    // One at a time for a project, and for one person's address or folder: a second press starts nothing.
    uniqueIndex("aidlc_security_checks_project_going").on(t.projectId).where(sql`${t.state} in ('pending', 'running')`),
    uniqueIndex("aidlc_security_checks_location_going").on(t.startedBy, t.location).where(sql`${t.state} in ('pending', 'running') and ${t.projectId} is null`),
    index("aidlc_security_checks_space").on(t.spaceId, t.createdAt),
    index("aidlc_security_checks_started").on(t.startedBy, t.createdAt),
    foreignKey({ name: "aidlc_security_checks_project_fkey", columns: [t.spaceId, t.projectId], foreignColumns: [aidlcProjects.spaceId, aidlcProjects.id] }).onDelete("cascade"),
    check("aidlc_security_checks_target", sql`(${t.spaceId} is null) = (${t.projectId} is null) and (${t.projectId} is null) = (${t.location} is not null) and ${t.kind} in ('project', 'github', 'folder') and (${t.kind} = 'project') = (${t.projectId} is not null)`),
    check("aidlc_security_checks_state", sql`${t.state} in ('pending', 'running', 'done', 'failed')`),
    check("aidlc_security_checks_end", sql`(${t.failure} is not null) = (${t.state} = 'failed') and (${t.report} is not null) = (${t.state} = 'done') and (${t.finishedAt} is not null) = (${t.state} in ('done', 'failed')) and (${t.counts} is null) = (${t.report} is null) and (${t.unchecked} is null) = (${t.report} is null)`),
    check("aidlc_security_checks_kinds", sql`${t.kinds} <@ array['code', 'secret', 'library']::text[] and cardinality(${t.kinds}) between 1 and 3`),
    check("aidlc_security_checks_language", sql`${t.language} in ('id', 'en')`),
    check("aidlc_security_checks_spent", sql`${t.costUsd} >= 0 and ${t.ms} >= 0`),
  ],
);

/** What happened during a check, for its terminal: codes, values and a few censored lines of the code (`CheckActivity`), kept 7 days like a run's. */
export const aidlcSecurityActivity = pgTable(
  "aidlc_security_activity",
  {
    id: uuid("id").primaryKey(),
    /** The check's own, null with it. */
    spaceId: uuid("space_id").references(() => spaces.id, { onDelete: "cascade" }),
    checkId: uuid("check_id").notNull().references(() => aidlcSecurityChecks.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    step: text("step").notNull(),
    what: jsonb("what").notNull(),
    at: time("at").notNull().defaultNow(),
  },
  (t) => [unique("aidlc_security_activity_seq").on(t.checkId, t.seq), index("aidlc_security_activity_at").on(t.at)],
);

/** The requests made from a report ("Fix selected", K-4), with the findings each took along by their number in the report. */
export const aidlcSecurityFixes = pgTable(
  "aidlc_security_fixes",
  {
    id: uuid("id").primaryKey(),
    spaceId: space(),
    checkId: uuid("check_id").notNull().references(() => aidlcSecurityChecks.id, { onDelete: "cascade" }),
    runId: uuid("run_id").notNull(),
    findings: text("findings").array().notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [
    unique("aidlc_security_fixes_run").on(t.runId),
    index("aidlc_security_fixes_check").on(t.checkId, t.createdAt),
    index("aidlc_security_fixes_space").on(t.spaceId),
    foreignKey({ name: "aidlc_security_fixes_run_fkey", columns: [t.spaceId, t.runId], foreignColumns: [aidlcRuns.spaceId, aidlcRuns.id] }).onDelete("cascade"),
    check("aidlc_security_fixes_findings", sql`cardinality(${t.findings}) between 1 and 50`),
  ],
);
