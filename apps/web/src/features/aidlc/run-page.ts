import type { AidlcDecisionBody } from "@starterkit/shared/contracts/aidlc";
import type { Actor, RunState } from "@starterkit/shared/aidlc/run";
import { formatMinor } from "@starterkit/ui/lib/format";
import type { Gate } from "./localize";

/** The decision a run waits on, by its stage; none while a decision's git effect is being applied. */
export function gateOf(r: RunState): Gate | null {
  // A decision's effect being applied leaves nothing to decide, unless the run parked meanwhile: then a person must act.
  if (r.applying && r.stage !== "parked") return null;
  return r.stage === "g1" ? "g1" : r.stage === "verified" ? "g2" : r.stage === "needsInput" ? "answer" : r.stage === "parked" ? "parked" : null;
}

/** What the Decision card's press sends: G1 bound to the plan version, G2 to the reviewed commit; null when that is missing. */
export function decisionBody(r: RunState, gate: Gate, choice: string, reason: string): AidlcDecisionBody | null {
  if (gate === "g1") return r.baselineVersion ? { gate, choice: choice as "approve", reason, version: r.baselineVersion } : null;
  if (gate === "g2") return r.reviewSha ? { gate, choice: choice as "approve", reason, sha: r.reviewSha } : null;
  if (gate === "answer") return { gate, answer: reason };
  return { gate, choice: choice as "resume", reason };
}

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

/**
 * Q21 (PRD 12.4, G2: "Next decision" for someone deciding one after another): the first decision still waiting for the
 * viewer that is not this run, in the list's own order (soonest due first); null when nothing else waits.
 */
export function nextDecision(rows: readonly { runId: string; title: string }[] | undefined, current: string): { href: string; title: string } | null {
  const next = rows?.find((r) => r.runId !== current);
  return next ? { href: `/aidlc/requests/${encodeURIComponent(next.runId)}#decision`, title: next.title } : null;
}
