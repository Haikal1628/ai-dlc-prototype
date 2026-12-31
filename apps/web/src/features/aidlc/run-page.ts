import type { AidlcDecisionBody } from "@starterkit/shared/contracts/aidlc";
import { deploySha, impactCode, isEnded, releaseHold, type Actor, type ImpactCode, type RunState } from "@starterkit/shared/aidlc/run";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { inApp } from "@starterkit/shared/aidlc/home-runs";
import { sendLeft } from "@starterkit/shared/aidlc/source-push";
import type { DecisionReady } from "./components/decision-card";
import type { Gate } from "./localize";

/** The decision a run waits on, by its stage; none while a decision's git effect is being applied. */
export function gateOf(r: RunState): Gate | null {
  // A decision's effect being applied leaves nothing to decide, unless the run parked meanwhile: then a person must act.
  if (r.applying && r.stage !== "parked") return null;
  return r.stage === "g1" ? "g1" : r.stage === "verified" ? "g2" : r.stage === "g3" ? "g3" : r.stage === "needsInput" ? "answer" : r.stage === "parked" ? "parked" : null;
}

/** When a person is needed next: an approval, nobody (a release or a send finishes on its own), or never again. */
export type PersonNext = "planApproval" | "finalApproval" | "releaseApproval" | "nobody" | "sending" | "done";
/**
 * What the page says about people while none is asked anything, so it can be left until then (PRD 12.0: never silent
 * without a status). Null while the decision card asks someone, before triage chose the path, while a rollback runs or a
 * cancelled release ends, and for a request that ended without its change in the app: its state says how.
 * `source`: the folder or GitHub address the project's code is sent to; null: none; undefined: not known yet.
 */
export function personNext(r: RunState, source: string | null | undefined, now: number): PersonNext | null {
  if (isEnded(r)) {
    if (!inApp(r) || source === undefined) return null;
    // Merged is not done while it is on its way there; after a failed send its notice asks a person.
    const left = sendLeft(r.log, source, r.at, now);
    return left === "due" ? "sending" : left ? null : "done";
  }
  if (gateOf(r)) return null;
  // A product's plan (PRD 19.2) has one approval; its documents then go in without anyone.
  if (r.product) return r.stage === "planning" ? "planApproval" : null;
  switch (r.stage) {
    // A plan rewritten inside the approved one goes back to the code without G1 (run.ts planReady).
    case "planning": return r.replanning ? "finalApproval" : "planApproval";
    // G1 here is a plan just approved, being locked; G3 below, a release just approved.
    // An approval already given stands while the code is checked again with the latest main (run.ts mergeAfterSync).
    case "g1": case "building": case "ci": case "qa": return r.synced && !r.synced.overlap.length ? null : "finalApproval";
    case "merged": case "staging": return "releaseApproval";
    case "g3": case "releasing": return r.applying?.kind === "release" ? "nobody" : null;
    default: return null;
  }
}

/** What the Decision card's press sends: G1 bound to the plan version, G2 to the reviewed commit; null when that is missing. G3 is bound by the API to the merged commit it reads. */
export function decisionBody(r: RunState, gate: Gate, choice: string, reason: string, design?: string, untriedRead = false): AidlcDecisionBody | null {
  // `design`: the one approved together with a new app's plan. `untriedRead`: the person ticked that nobody has built or tried the app.
  if (gate === "g1") return r.baselineVersion ? { gate, choice: choice as "approve", reason, version: r.baselineVersion, ...(design && choice === "approve" ? { design } : {}) } : null;
  if (gate === "g2") return r.reviewSha ? { gate, choice: choice as "approve", reason, sha: r.reviewSha, ...(untriedRead && choice === "approve" ? { untriedRead } : {}) } : null;
  if (gate === "g3") return { gate, choice: choice as "release", reason };
  if (gate === "answer") return { gate, answer: reason };
  return { gate, choice: choice as "resume", reason };
}

/**
 * PRD 4.3 (1.18): a Member without "Can approve own requests" sees their own G1, G2 and G3 card read-only, decided by a
 * Product Owner or the Admin. The API says so as `needsRole` for the requester: the requester is blocked with that code
 * for no other reason, so other needsRole cases (someone else's request) keep their own words.
 */
export function ownDecisionOff(gate: Gate | null, blocked: { code: string } | null | undefined, requester: string, me: string): boolean {
  return (gate === "g1" || gate === "g2" || gate === "g3") && blocked?.code === "needsRole" && requester === me;
}

/** A rollback of a live run, with the person's reason (the contract refuses it without one). */
export const rollbackBody = (reason: string): AidlcDecisionBody => ({ gate: "rollback", reason: reason.trim() });

/**
 * G3's "Ready to release" block from the run's log (kontrak G3 section 8): the latest readiness check and the latest health
 * check of the test server since it. Null before the readiness check was logged.
 */
export function g3Ready(r: RunState): DecisionReady | null {
  const at = r.log.findLastIndex((e) => e.readiness);
  if (at < 0) return null;
  const readiness = r.log[at]!.readiness!;
  const health = r.log.slice(at).findLast((e) => e.health?.target === "staging")?.health ?? null;
  // Keys taken away since that check, as the release that did not start found them (PRD 19.6).
  const held = releaseHold(r)?.releaseBlock, gone = held?.kind === "keys" ? held.keys : [];
  return {
    settings: readiness.config,
    keys: { set: readiness.secrets.filter((s) => s.set && !gone.includes(s.name)).length, total: readiness.secrets.length },
    server: health ? { ok: health.ok, status: health.status, ms: health.ms, checks: health.checks, url: health.url } : null,
  };
}
/** The run's log keeps the first 160 characters of a reason (run.ts `why`). */
const LOGGED_REASON = 160;
/** The reason a person gave, as the decision's logged text quotes it (`Reason: "…".`), "…" where the log cut it; null when none was given. For display only. */
export function saidReason(text: string): string | null {
  const said = /Reason: "([\s\S]*)"\.(?: Decided through escalation[\s\S]*)?$/.exec(text)?.[1] ?? null;
  return said && said.length >= LOGGED_REASON ? `${said}…` : said;
}
/** Who gave the final approval, when and why, for the G3 card (PRD 8.6): the latest one; null when the log has none. */
export function finalApproval(r: RunState): { person: string | undefined; at: number; reason: string | null } | null {
  const e = r.log.findLast((x) => x.title === "G2 approved");
  return e ? { person: e.person, at: e.at, reason: saidReason(e.text) } : null;
}
/** Production's latest health check, for the In production panel of a live run; null when none was logged. */
export function productionHealth(r: RunState): { url: string; at: number } | null {
  const e = r.log.findLast((x) => x.health?.target === "production" && x.health.ok);
  return e ? { url: e.health!.url, at: e.at } : null;
}
/** How this run's version went live (PRD 8.6): the release command and the version it replaced, from the events; null when not logged. */
export function releasedWith(events: readonly RunEvent[]): { command: string; before: string | null } | null {
  const e = events.findLast((x) => x.kind === "command" && x.deploy === "production" && x.command);
  return e ? { command: e.command!, before: e.version ?? null } : null;
}
export type RollbackCause = { code: "person"; person: string | undefined; reason: string } | { code: "unhealthy"; checks: number } | { code: "failed" };
/**
 * A rolled back run (PRD 8.6 "Sesudah rollback"): why, and the version put back (`sha` null: the rollback command
 * did not name it; `stopped`: a first release, so nothing runs). Null for any other run.
 */
export function rolledBack(r: RunState): { cause: RollbackCause; sha: string | null; stopped: boolean } | null {
  if (r.stage !== "rolledBack") return null;
  const end = r.log.findLast((e) => e.title === "Rolled back");
  // The latest of the three starts a rollback has: a person's ask, an unhealthy production, a release that failed.
  const from = r.log.findLast((e) => e.title === "Roll back asked" || e.title === "Production not healthy" || e.title === "Release failed");
  const cause: RollbackCause = from?.title === "Roll back asked" ? { code: "person", person: from.person, reason: saidReason(from.text) ?? "" }
    : from?.title === "Production not healthy" && from.health ? { code: "unhealthy", checks: from.health.checks } : { code: "failed" };
  return { cause, sha: end?.version ?? null, stopped: !!end && !end.version && end.text.includes("no version before") };
}
/** The commit a G3 decision or a rollback is about: the merged one. */
export const releaseSha = (r: RunState): string | undefined => deploySha(r) ?? undefined;

/** Which of the card's buttons shows pending: a question's option by its text, a typed answer as "answer", else the choice. */
export function pendingKey(r: RunState, gate: Gate, choice: string, reason: string): string {
  if (gate !== "answer") return choice;
  return r.question?.options.includes(reason) ? reason : "answer";
}

/** "See the work" on a desk opens the Activity of whoever works there (the live coding view comes later, PRD 12.11). */
const DESK_ACTOR: Record<string, Actor> = {
  owner: "Owner", planner: "Planner", architect: "Architect", designer: "Designer", builder: "Builder",
  ci: "CI", security: "Security", qa: "QA", approver: "Approver",
  // An old run's retired role at work on the desk that took its job over: its own work, never the desk's.
  BusinessAnalyst: "BusinessAnalyst", TestAutomation: "TestAutomation",
};
export const deskActor = (desk: string): Actor | null => DESK_ACTOR[desk] ?? null;

/** The agents whose See the work view is the coding view (PRD 12.11), read from the URL's `work`; anything else is none. */
/** The agents with a See the work view: the code views, the document view (PRD 0.61), then the security review (0.62) and CI's full terminal. */
const WORK_ACTORS = ["Builder", "TestAutomation", "Planner", "BusinessAnalyst", "Architect", "Designer", "Security", "QA", "CI"] as const;
export type WorkActor = (typeof WORK_ACTORS)[number];
export const workActor = (x: string | null): WorkActor | null => (WORK_ACTORS as readonly string[]).includes(x ?? "") ? (x as WorkActor) : null;

/** An event's person as the API stores it can be a user id; the events carry no names yet, so an id is never shown. */
/** The run's mode beside its title (PRD 12.4): a recorded run replayed, or real agents (decision 34: no Practice mode). */
export const runMode = (source: string): "recorded" | "sample" | "live" => source === "recorded" ? "recorded" : source === "simulation" ? "sample" : "live";
export { usdText } from "./usd";
export const personName = (p?: string): string | undefined => (p && !/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(p) ? p : undefined);

/** The run page's tabs (PRD 0.95, Q18), in the URL; a link from before them that filters Activity (?actor=) opens it. */
export const RUN_TABS = ["flow", "activity", "files"] as const;
export type RunTab = (typeof RUN_TABS)[number];
export function runTab(q: URLSearchParams): RunTab {
  const v = q.get("tab");
  return (RUN_TABS as readonly string[]).includes(v ?? "") ? (v as RunTab) : q.has("actor") ? "activity" : "flow";
}

/**
 * Q21 (PRD 12.4, G2: "Next decision" for someone deciding one after another): the first decision still waiting for the
 * viewer that is not this run, in the list's own order (soonest due first); null when nothing else waits.
 */
export function nextDecision(rows: readonly { runId: string; title: string }[] | undefined, current: string): { href: string; title: string } | null {
  const next = rows?.find((r) => r.runId !== current);
  return next ? { href: `/aidlc/requests/${encodeURIComponent(next.runId)}#decision`, title: next.title } : null;
}

/**
 * What a stop means for the app, on the decision card. A stop after the merge that is no deploy stop (AI stopped while the
 * release waits, for one) has the change in the code too, so it never reads "Nothing went into the app".
 */
export function stopImpact(run: RunState): ImpactCode {
  const code = run.parkCause ? impactCode(run.parkCause) : "notMerged";
  return code === "notMerged" && releaseSha(run) ? "notReleased" : code;
}
