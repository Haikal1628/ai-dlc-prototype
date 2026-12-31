/**
 * The AI-DLC run event log (`events.jsonl`, one JSON object per line, append-only, TR-11) and the per-run artifact files
 * (PRD §5.3). Written by the agent engine, read by the web (log, live coding view §12.11, network view §12.10).
 * A reader refuses a line of another schema version instead of half-reading it. Pure: no I/O.
 */
import { PLAN_FIELDS, type PlanField } from "./plan-summary";
import { validAccount, validHealth, validReadiness, validReleaseBlock, type Health, type Readiness, type ReleaseBlock } from "./deploy";
import { validCriteria, validEvidence, validNotChecked, validWhatToTry, type Evidence, type QaCriterion } from "./evidence";
import { validFindings, type Finding } from "./findings";
import { validTasks, type Task } from "./tasks";
import { ACTORS, AGENTS, CAUSED_BY, CONDITIONAL_AGENTS, ROSTER_REASONS, SEVERITIES, isAgentActor, isPersonActor, type Actor, type Agent, type Area, type Clash, REVIEW_LABELS, type FailureCard, type Review, type RosterEntry, type RunPreview, type RunState, type SecurityCount, type SetAside } from "./run";

/** A test server's address as an event may carry it: http on 127.0.0.1, a port, a path; nothing else (no user, query). */
function previewUrl(x: string): boolean {
  if (x.length > 300) return false;
  try {
    const u = new URL(x);
    return u.protocol === "http:" && u.hostname === "127.0.0.1" && u.port !== "" && !u.username && !u.password && !u.search && !u.hash;
  } catch { return false; }
}

/**
 * v2 (E5.2, PRD §12.0): every event says its source and its basis, and a park carries its failure card. v1 lines are still
 * read, upgraded on the way in. The shape maps one to one onto an append-only run_events row keyed by (run, seq).
 * v3 (PRD §4.5.3): the five conditional agents as actors, the run's agent list (`roster`), handoffs between agents
 * (`handoff`) and the Security Engineer's findings (`security`). v2 lines are still read: a run without a list uses the
 * three core roles by its path.
 * v4 (PRD 0.59, See the work): a Builder's edit may carry `patch`, the file's unified diff against the run's base, and an
 * Orchestrator step `tasks`, the plan's checklist from tasks.md, and (PRD 0.61) a document role's edit of its own run
 * document `doc`, its full text, and (PRD 0.62) the Security Engineer's `findings` in words; all redacted and capped by the engine. v1 to v3 lines are still read; one of them
 * carrying any of these is not. Still v4, optional (kontrak G3 section 5): a deploy command's `deploy` step, a health check's
 * `health` and the readiness check's `readiness`; an older line carrying one is not read either.
 */
export const EVENT_SCHEMA_VERSION = 4;
/** `queue`: the run waited for a free run slot (a cap on concurrent runs across projects). */
export type EventKind = "step" | "decision" | "edit" | "command" | "gate" | "apply" | "queue";
export const EVENT_KINDS: readonly EventKind[] = ["step", "decision", "edit", "command", "gate", "apply", "queue"];
/** TR-02: who produced the event. */
export type Source = "human" | "agent" | "system";
/**
 * What the event is worth as proof. `evidence`: recorded or checked by the system (tests run, diffs, gate and Orchestrator
 * checks), shown as "Verified by the system". `narrative`: text an agent wrote, shown as "Agent explanation", never as
 * proof. `decision`: a person's decision.
 */
export type Basis = "evidence" | "narrative" | "decision";

export interface RunEvent {
  v: typeof EVENT_SCHEMA_VERSION;
  run: number;
  /** 1, 2, 3 … in the order written. */
  seq: number;
  /** Epoch ms. */
  at: number;
  actor: Actor;
  source: Source;
  basis: Basis;
  /** A person's name, on events of a person (Owner, Approver, Admin). */
  person?: string;
  kind: EventKind;
  title: string;
  text: string;
  policyVersion: string;
  cost?: number;
  ms?: number;
  model?: string;
  effort?: string;
  /** A Builder's edit: the file it changed. */
  file?: string;
  /** v4: the edit's unified diff (redacted, at most 4,000 characters); absent for a binary, locked or secret-looking file. */
  patch?: string;
  /** v4 (PRD 0.61): a document role's own document in its run folder, full text after the gate, redacted, capped at 8,000. */
  doc?: string;
  /** v4 (PRD 0.62): the Security Engineer's findings in plain words, redacted, capped (title 200, advice 600, 20 findings). */
  findings?: Finding[];
  /** v4 (PRD §12.13 item 2): the G2 facts on the "Verified PR" event, measured by the Orchestrator, redacted and capped. */
  evidence?: Evidence;
  /** v4, optional (QA Evaluator view): the QA Engineer's goals on every "QA verdict" event, capped and redacted like evidence. */
  criteria?: QaCriterion[];
  /** v4, optional (Q23): what QA says it did not check, on its "QA verdict" event; empty: nothing, absent: it did not tell. */
  notChecked?: string[];
  /** v4, optional (PRD 1.10): QA's one sentence on what to try in the run's test server, on its "QA verdict" event. */
  whatToTry?: string;
  /** v4: the plan's checklist from tasks.md, logged when it changed (at most 30 items, 140 characters each, redacted). */
  tasks?: Task[];
  /** A command run by the Builder or CI, and its exit code. */
  command?: string;
  exit?: number;
  /** v4, optional (kontrak G3 section 5): the deploy step a `command` event ran; secret values masked by the engine. */
  deploy?: DeployStep;
  /** v4, optional: a health check of the test server or production. */
  health?: Health;
  /** v4, optional: the readiness check before the test server starts (names only, never values). */
  readiness?: Readiness;
  /** v4, optional (PRD 19.6): why a release did not start, on "Release not started". */
  releaseBlock?: ReleaseBlock;
  /** The Goal Baseline version or commit a decision was bound to. */
  version?: string;
  /** A person's decision that directed the code (out of the G2 pool after it). */
  directed?: boolean;
  /** An Admin decided an escalated gate in place of the pool it belonged to. */
  viaEscalation?: boolean;
  /** The six-line failure card, on a park. */
  card?: FailureCard;
  /** A human review: its label, blind as declared, and the verdict event it judged (False PASS QA, AC gap rate). */
  review?: Review;
  /** What a reroute set aside: files, line counts and the patch sha256. */
  setAside?: SetAside;
  /** Optional (contract 0.79 section 3.5): the run's area, on the request snapshot. Absent: the whole app. */
  area?: Area;
  /** v4, optional (contract 0.79 section 4): other active runs and the files they share with this plan, at G1. */
  clash?: Clash[];
  /** v4, optional (contract 0.79 section 5): the run's test server, on "Test server ready" and "Test server is not healthy". */
  preview?: RunPreview;
  /** v4, optional (pesanan C3): the kinds of work the Software Engineer changed, on its build event. */
  fields?: PlanField[];
  /** v3: the run's agent list, each agent assigned or not with its reason code (written at triage, rewritten on a trigger). */
  roster?: RosterEntry[];
  /** v3: one agent finished and the next starts, with the artifacts handed over and their sha256. */
  handoff?: Handoff;
  /** v3: the Security Engineer's findings per level, and whether the work went back to the Software Engineer. */
  security?: SecurityCount;
}
export interface Handoff { from: Agent; to: Agent; artifacts: { path: string; version: string }[] }
export type DeployStep = "staging" | "production" | "rollback" | "stop";
export const DEPLOY_STEPS: readonly DeployStep[] = ["staging", "production", "rollback", "stop"];
export type EventInput = Omit<RunEvent, "v" | "source" | "basis">;

export const sourceOf = (a: Actor): Source => (isPersonActor(a) ? "human" : isAgentActor(a) ? "agent" : "system");
/** An agent's file edit and a command's exit code are recorded by the Orchestrator, not claimed by the agent. */
export function basisOf(a: Actor, kind: EventKind): Basis {
  if (isPersonActor(a)) return "decision";
  if (isAgentActor(a)) return kind === "edit" || kind === "command" ? "evidence" : "narrative";
  return "evidence";
}
export const makeEvent = (e: EventInput): RunEvent => ({ v: EVENT_SCHEMA_VERSION, ...e, source: sourceOf(e.actor), basis: basisOf(e.actor, e.kind) });

/** The run's log as events: people's entries are decisions, the rest are steps. */
export function toEvents(r: RunState): RunEvent[] {
  return r.log.map((e, i) => {
    const out: EventInput = { run: r.id, seq: i + 1, at: e.at, actor: e.actor, kind: e.person ? "decision" : "step", title: e.title, text: e.text, policyVersion: r.policyVersion };
    if (e.person) out.person = e.person;
    if (e.cost != null) out.cost = e.cost;
    if (e.ms != null) out.ms = e.ms;
    if (e.model) out.model = e.model;
    if (e.version) out.version = e.version;
    if (e.directed) out.directed = true;
    if (e.viaEscalation) out.viaEscalation = true;
    if (e.card) out.card = e.card;
    if (e.review) out.review = e.review;
    if (e.setAside) out.setAside = e.setAside;
    if (e.area) out.area = e.area;
    if (e.roster) out.roster = e.roster;
    if (e.security) out.security = e.security;
    if (e.findings) out.findings = e.findings;
    if (e.evidence) out.evidence = e.evidence;
    if (e.criteria) out.criteria = e.criteria;
    if (e.notChecked) out.notChecked = e.notChecked;
    if (e.whatToTry) out.whatToTry = e.whatToTry;
    if (e.health) out.health = e.health;
    if (e.readiness) out.readiness = e.readiness;
    if (e.releaseBlock) out.releaseBlock = e.releaseBlock;
    if (e.clash) out.clash = e.clash.map((c) => ({ run: c.run, files: [...c.files] }));
    if (e.preview) out.preview = { url: e.preview.url, healthy: e.preview.healthy, ...(e.preview.account ? { account: e.preview.account } : {}) };
    if (e.fields?.length) out.fields = [...e.fields];
    return makeEvent(out);
  });
}

const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const CARD_LINES = ["what", "cause", "impact", "attempts", "next"] as const;
function parseCard(x: unknown): FailureCard | null {
  if (!x || typeof x !== "object") return null;
  const c = x as Record<string, unknown>;
  if (!CARD_LINES.every((k) => typeof c[k] === "string") || !(CAUSED_BY as readonly unknown[]).includes(c.causedBy)) return null;
  return { what: c.what, cause: c.cause, causedBy: c.causedBy, impact: c.impact, attempts: c.attempts, next: c.next } as FailureCard;
}
/**
 * One line read back, or null when it is not a valid event. A v1 line is upgraded (its source and basis follow from its
 * actor and kind); a v2 line must carry the source and basis its actor and kind give, so a line cannot dress narrative
 * up as evidence.
 */
export function parseEvent(x: unknown): RunEvent | null {
  if (!x || typeof x !== "object") return null;
  const e = x as Record<string, unknown>;
  if ((e.v !== 1 && e.v !== 2 && e.v !== 3 && e.v !== EVENT_SCHEMA_VERSION) || !isNum(e.run) || !isNum(e.seq) || !isNum(e.at)) return null;
  if (!(ACTORS as readonly unknown[]).includes(e.actor) || !(EVENT_KINDS as readonly unknown[]).includes(e.kind)) return null;
  if (typeof e.title !== "string" || typeof e.text !== "string" || typeof e.policyVersion !== "string") return null;
  const actor = e.actor as Actor, kind = e.kind as EventKind;
  // What v3 added never appears on an older line: a v2 line naming a new agent or carrying a list is not a v2 line.
  if (e.v !== EVENT_SCHEMA_VERSION && (e.patch !== undefined || e.tasks !== undefined || e.doc !== undefined || e.findings !== undefined || e.evidence !== undefined || e.criteria !== undefined || e.notChecked !== undefined || e.whatToTry !== undefined
    || e.deploy !== undefined || e.health !== undefined || e.readiness !== undefined || e.releaseBlock !== undefined || e.clash !== undefined || e.preview !== undefined || e.fields !== undefined)) return null;
  if ((e.v === 1 || e.v === 2) && ((CONDITIONAL_AGENTS as readonly unknown[]).includes(actor) || e.roster !== undefined || e.handoff !== undefined || e.security !== undefined)) return null;
  if (e.v !== 1 && (e.source !== sourceOf(actor) || e.basis !== basisOf(actor, kind))) return null;
  const out: EventInput = { run: e.run, seq: e.seq, at: e.at, actor, kind, title: e.title, text: e.text, policyVersion: e.policyVersion };
  for (const k of ["person", "model", "effort", "file", "command", "version"] as const) if (typeof e[k] === "string") out[k] = e[k];
  if (e.tasks !== undefined) {
    const tasks = validTasks(e.tasks);
    if (!tasks) return null;
    out.tasks = tasks;
  }
  if (e.findings !== undefined) {
    const findings = validFindings(e.findings);
    if (!findings) return null;
    out.findings = findings;
  }
  if (e.criteria !== undefined) {
    const criteria = validCriteria(e.criteria);
    if (!criteria) return null;
    out.criteria = criteria;
  }
  if (e.notChecked !== undefined) {
    const left = validNotChecked(e.notChecked);
    if (!left) return null;
    out.notChecked = left;
  }
  if (e.whatToTry !== undefined) {
    const said = validWhatToTry(e.whatToTry);
    if (!said) return null;
    out.whatToTry = said;
  }
  if (e.evidence !== undefined) {
    const evidence = validEvidence(e.evidence);
    if (!evidence) return null;
    out.evidence = evidence;
  }
  if (e.deploy !== undefined) {
    // Only on the command a deploy step ran.
    if (kind !== "command" || !(DEPLOY_STEPS as readonly unknown[]).includes(e.deploy)) return null;
    out.deploy = e.deploy as DeployStep;
  }
  if (e.health !== undefined) {
    const health = validHealth(e.health);
    if (!health) return null;
    out.health = health;
  }
  if (e.readiness !== undefined) {
    const readiness = validReadiness(e.readiness);
    if (!readiness) return null;
    out.readiness = readiness;
  }
  if (e.releaseBlock !== undefined) {
    const block = validReleaseBlock(e.releaseBlock);
    if (!block) return null;
    out.releaseBlock = block;
  }
  if (e.doc !== undefined) {
    if (typeof e.doc !== "string") return null;
    out.doc = e.doc;
  }
  if (e.patch !== undefined) {
    if (typeof e.patch !== "string") return null;
    out.patch = e.patch;
  }
  for (const k of ["cost", "ms", "exit"] as const) if (isNum(e[k])) out[k] = e[k];
  for (const k of ["directed", "viaEscalation"] as const) if (e[k] === true) out[k] = true;
  if (e.review !== undefined) {
    const v = e.review as Partial<Review> | null;
    if (!v || !(REVIEW_LABELS as readonly unknown[]).includes(v.label) || typeof v.blind !== "boolean" || !isNum(v.verdictSeq)) return null;
    out.review = { label: v.label!, blind: v.blind, verdictSeq: v.verdictSeq };
  }
  if (e.setAside !== undefined) {
    const s = e.setAside as { files?: unknown; sha256?: unknown } | null;
    const files = s && Array.isArray(s.files) ? s.files : null;
    if (!s || !files || typeof s.sha256 !== "string" || !files.every((f) => f && typeof f.path === "string" && isNum(f.lines))) return null;
    out.setAside = { files: files.map((f) => ({ path: f.path as string, lines: f.lines as number })), sha256: s.sha256 };
  }
  if (e.clash !== undefined) {
    const list = Array.isArray(e.clash) ? e.clash : null;
    if (!list || !list.every((c) => c && Number.isSafeInteger(c.run) && Array.isArray(c.files) && c.files.every((f: unknown) => typeof f === "string"))) return null;
    out.clash = list.map((c) => ({ run: c.run as number, files: [...(c.files as string[])] }));
  }
  if (e.fields !== undefined) {
    const f = e.fields;
    if (!Array.isArray(f) || f.length === 0 || new Set(f).size !== f.length || !f.every((x) => (PLAN_FIELDS as readonly unknown[]).includes(x))) return null;
    out.fields = [...(f as PlanField[])];
  }
  if (e.preview !== undefined) {
    const p = e.preview as { url?: unknown; healthy?: unknown; account?: unknown } | null;
    if (!p || typeof p.url !== "string" || typeof p.healthy !== "boolean" || !previewUrl(p.url)) return null;
    if (p.account !== undefined && !validAccount(p.account)) return null;
    out.preview = { url: p.url, healthy: p.healthy, ...(typeof p.account === "string" ? { account: p.account } : {}) };
  }
  if (e.area !== undefined) {
    const a = e.area as { id?: unknown; name?: unknown; paths?: unknown } | null;
    if (!a || typeof a.id !== "string" || typeof a.name !== "string" || !Array.isArray(a.paths) || !a.paths.every((x) => typeof x === "string")) return null;
    out.area = { id: a.id, name: a.name, paths: [...(a.paths as string[])] };
  }
  if (e.roster !== undefined) {
    const list = Array.isArray(e.roster) ? e.roster : null;
    if (!list || !list.every((x) => x && (AGENTS as readonly unknown[]).includes(x.agent) && typeof x.assigned === "boolean" && (ROSTER_REASONS as readonly unknown[]).includes(x.reason))) return null;
    out.roster = list.map((x) => ({ agent: x.agent as Agent, assigned: x.assigned as boolean, reason: x.reason }));
  }
  if (e.handoff !== undefined) {
    const h = e.handoff as { from?: unknown; to?: unknown; artifacts?: unknown } | null;
    const arts = h && Array.isArray(h.artifacts) ? h.artifacts : null;
    const agent = (x: unknown) => (AGENTS as readonly unknown[]).includes(x);
    if (!h || !agent(h.from) || !agent(h.to) || !arts || !arts.every((a) => a && typeof a.path === "string" && typeof a.version === "string")) return null;
    out.handoff = { from: h.from as Agent, to: h.to as Agent, artifacts: arts.map((a) => ({ path: a.path as string, version: a.version as string })) };
  }
  if (e.security !== undefined) {
    const c = e.security as { counts?: Record<string, unknown>; returned?: unknown } | null;
    if (!c || !c.counts || typeof c.returned !== "boolean" || !SEVERITIES.every((l) => isNum(c.counts![l]))) return null;
    if (c.returned !== ((c.counts.Medium as number) + (c.counts.High as number) + (c.counts.Critical as number) > 0)) return null;
    out.security = { counts: { Low: c.counts.Low as number, Medium: c.counts.Medium as number, High: c.counts.High as number, Critical: c.counts.Critical as number }, returned: c.returned };
  }
  if (e.card !== undefined) {
    const card = parseCard(e.card);
    if (!card) return null;
    out.card = card;
  }
  return makeEvent(out);
}

/** A whole events.jsonl read back: the events that parse, and how many non-empty lines were refused (never dropped silently). */
export function readEvents(text: string): { events: RunEvent[]; refused: number } {
  const events: RunEvent[] = [];
  let refused = 0;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let e: RunEvent | null = null;
    try { e = parseEvent(JSON.parse(line)); } catch { e = null; }
    if (e) events.push(e);
    else refused++;
  }
  return { events, refused };
}
/** What changed: events after a time (`at`, ms) or after a sequence number (`seq`, for a stream that resumes), in order. */
export function eventsSince(evs: readonly RunEvent[], after: { at?: number; seq?: number }): RunEvent[] {
  return evs.filter((e) => (after.at == null || e.at > after.at) && (after.seq == null || e.seq > after.seq)).sort((a, b) => a.seq - b.seq);
}

/** The files of one run in the target project, under runDir(id) (PRD §5.3). Acceptance tests are a folder. */
export const ARTIFACTS = {
  request: "request.md",
  goalBaseline: "goal-baseline.md",
  planSummary: "plan-summary.json",
  spec: "spec.md",
  plan: "plan.md",
  tasks: "tasks.md",
  acceptanceTests: "acceptance/",
  qaVerdict: "qa-verdict.json",
  requirements: "requirements.md",
  architectureReview: "architecture-review.md",
  /** Why one criterion kept failing and another way to do it, by the Solution Architect (PRD 19.1 Q-2). */
  rootCause: "root-cause.md",
  design: "design.md",
  /** The UI/UX Designer's rough wireframe (pesanan C4 a); checked by `safeSketch`. */
  sketch: "sketch.svg",
  securityReview: "security-review.md",
  /** A product plan (PRD 19.2): what is approved, each document with its sha256, and its pictures beside it. */
  product: "product.json",
  evidence: "evidence.md",
  events: "events.jsonl",
} as const;
export const runDir = (id: number) => `.aidlc/runs/${id}/`;
/**
 * The highest run number among the folder names a repository's `main` holds in `.aidlc/runs/` (git's own list, one a line),
 * 0 for none. The names come from the repository, so only a plain number of up to 6 digits counts.
 */
export const lastRunOf = (names: string): number => Math.max(0, ...names.split(/\r?\n/).filter((n) => /^[1-9]\d{0,5}$/.test(n)).map(Number));
