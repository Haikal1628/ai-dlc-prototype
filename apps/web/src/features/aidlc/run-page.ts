import type { AidlcDecisionBody } from "@starterkit/shared/contracts/aidlc";
import { deploySha, type Actor, type RunState } from "@starterkit/shared/aidlc/run";
import type { DecisionReady } from "./components/decision-card";
import { formatMinor } from "@starterkit/ui/lib/format";
import type { Gate } from "./localize";

/** The decision a run waits on, by its stage; none while a decision's git effect is being applied. */
export function gateOf(r: RunState): Gate | null {
  // A decision's effect being applied leaves nothing to decide, unless the run parked meanwhile: then a person must act.
  if (r.applying && r.stage !== "parked") return null;
  return r.stage === "g1" ? "g1" : r.stage === "verified" ? "g2" : r.stage === "g3" ? "g3" : r.stage === "needsInput" ? "answer" : r.stage === "parked" ? "parked" : null;
}

/** What the Decision card's press sends: G1 bound to the plan version, G2 to the reviewed commit; null when that is missing. G3 is bound by the API to the merged commit it reads. */
export function decisionBody(r: RunState, gate: Gate, choice: string, reason: string): AidlcDecisionBody | null {
  if (gate === "g1") return r.baselineVersion ? { gate, choice: choice as "approve", reason, version: r.baselineVersion } : null;
  if (gate === "g2") return r.reviewSha ? { gate, choice: choice as "approve", reason, sha: r.reviewSha } : null;
  if (gate === "g3") return { gate, choice: choice as "release", reason };
  if (gate === "answer") return { gate, answer: reason };
  return { gate, choice: choice as "resume", reason };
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
  return {
    settings: readiness.config,
    keys: { set: readiness.secrets.filter((s) => s.set).length, total: readiness.secrets.length },
    server: health ? { ok: health.ok, status: health.status, ms: health.ms, url: health.url } : null,
  };
}
/** Production's latest health check, for the In production panel of a live run; null when none was logged. */
export function productionHealth(r: RunState): { url: string; at: number } | null {
  const e = r.log.findLast((x) => x.health?.target === "production" && x.health.ok);
  return e ? { url: e.health!.url, at: e.at } : null;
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
  owner: "Owner", ba: "BusinessAnalyst", planner: "Planner", architect: "Architect", designer: "Designer", testauto: "TestAutomation", builder: "Builder",
  ci: "CI", security: "Security", qa: "QA", verified: "Orchestrator", approver: "Approver",
};
export const deskActor = (desk: string): Actor | null => DESK_ACTOR[desk] ?? null;

/** The agents whose See the work view is the coding view (PRD 12.11), read from the URL's `work`; anything else is none. */
/** The agents with a See the work view: the code views, the document view (PRD 0.61), then the security review (0.62) and CI's full terminal. */
const WORK_ACTORS = ["Builder", "TestAutomation", "Planner", "BusinessAnalyst", "Architect", "Designer", "Security", "QA", "CI"] as const;
export type WorkActor = (typeof WORK_ACTORS)[number];
export const workActor = (x: string | null): WorkActor | null => (WORK_ACTORS as readonly string[]).includes(x ?? "") ? (x as WorkActor) : null;

/** An event's person as the API stores it can be a user id; the events carry no names yet, so an id is never shown. */
/** Dollars as the page shows them: "$1.40". */
/** The run's mode beside its title (PRD 12.4): practice data, a recorded run replayed, or real agents. */
export const runMode = (source: string): "practice" | "recorded" | "live" => source === "recorded" ? "recorded" : source === "live" ? "live" : "practice";
export const usdText = (n: number) => "$" + formatMinor(BigInt(Math.round(n * 100)), 2);
/** PRD 0.64: a run past its cost cap goes on; the page only warns. At the cap is not over it; no cap, no warning. */
export const overCap = (spentUsd: number, capUsd: number): boolean => capUsd > 0 && Math.round(spentUsd * 100) > Math.round(capUsd * 100);
export const personName = (p?: string): string | undefined => (p && !/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(p) ? p : undefined);

/** The run page's tabs (PRD 0.95, Q18), in the URL; a link from before them that filters Activity (?actor=) opens it. */
export const RUN_TABS = ["flow", "activity", "files"] as const;
export type RunTab = (typeof RUN_TABS)[number];
export function runTab(q: URLSearchParams): RunTab {
  const v = q.get("tab");
  return (RUN_TABS as readonly string[]).includes(v ?? "") ? (v as RunTab) : q.has("actor") ? "activity" : "flow";
}
