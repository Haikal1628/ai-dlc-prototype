import { limits, type ParkCause, type RunState, type Stage } from "./run";

/**
 * PRD 12.4 "Bahasa awam di seluruh halaman" and 12.5: the six plain steps and the status sentence a first-time reader
 * understands, read from the same run state as the technical stepper (TR-10). No agent and no gate is named here: CI,
 * QA and the verified PR are parts of "Build and check", which the Progress tab opens.
 */
export const PLAIN_STEPS = ["request", "plan", "planApproval", "build", "finalApproval", "added"] as const;
export type PlainStepKey = (typeof PLAIN_STEPS)[number];
/** `stopped`: paused there, a person decides what happens next; `ended`: rejected or killed there, nothing follows. */
export type PlainStepState = "done" | "current" | "stopped" | "ended" | "todo" | "skipped";

/** The plain step each working stage sits on; a merged run has passed them all. */
const STEP_OF: Partial<Record<Stage, number>> = { intake: 0, triage: 0, planning: 1, g1: 2, building: 3, ci: 3, qa: 3, verified: 4 };

export function plainSteps(r: RunState): { key: PlainStepKey; state: PlainStepState }[] {
  const ended = r.stage === "rejected" || r.stage === "killed";
  const stopped = r.stage === "parked" || ended;
  const here = r.stage === "needsInput" ? r.resume : stopped ? r.from : r.stage;
  const at = r.stage === "merged" ? PLAIN_STEPS.length : (here && STEP_OF[here]) ?? 0;
  const lightPath = r.triage?.path === "light";
  return PLAIN_STEPS.map((key, i) => {
    if (lightPath && (key === "plan" || key === "planApproval")) return { key, state: "skipped" };
    return { key, state: i < at ? "done" : i === at ? (ended ? "ended" : stopped ? "stopped" : "current") : "todo" };
  });
}

/** What the status sentence says, as a code each language words (the people's names come from the page). */
export type PlainLine =
  | { kind: "sorting" }
  | { kind: "planning"; rewriting: boolean }
  | { kind: "wait"; act: "planApproval" | "answer" | "finalApproval" }
  | { kind: "building" }
  | { kind: "fixing"; attempt: number; of: number }
  | { kind: "checks" }
  | { kind: "review" }
  | { kind: "added"; at: number }
  | { kind: "rejected"; at: "planApproval" | "finalApproval" | null }
  | { kind: "closed" }
  | { kind: "stopped" }
  | { kind: "paused"; cause: ParkCause | null };

export function plainLine(r: RunState): PlainLine {
  switch (r.stage) {
    case "intake": case "triage": return { kind: "sorting" };
    case "planning": return { kind: "planning", rewriting: r.replanning };
    case "g1": return { kind: "wait", act: "planApproval" };
    case "needsInput": return { kind: "wait", act: "answer" };
    case "verified": return { kind: "wait", act: "finalApproval" };
    case "building": return r.reworks ? { kind: "fixing", attempt: r.reworks, of: limits(r).rework.max } : { kind: "building" };
    case "ci": return { kind: "checks" };
    case "qa": return { kind: "review" };
    case "merged": return { kind: "added", at: r.log.at(-1)?.at ?? r.at };
    case "rejected": return r.closed ? { kind: "closed" } : { kind: "rejected", at: r.from === "g1" ? "planApproval" : r.from === "verified" ? "finalApproval" : null };
    case "killed": return { kind: "stopped" };
    case "parked": return { kind: "paused", cause: r.parkCause };
  }
}
