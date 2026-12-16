/**
 * The L1 status line of PRD §12.0: one sentence that says the stage, who acts and who is waited on. It is never silent:
 * given the time now, it ends with when the last event happened. Pure: no I/O, no clock.
 */
import { waitingOn, type RunState } from "./run";

const ago = (ms: number) => {
  const m = Math.floor(ms / 60_000);
  if (m < 1) return "under a minute";
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h} h` : `${Math.floor(h / 24)} days`;
};

function line(r: RunState): string {
  const esc = r.escalated ? " Escalated: the project Admin may decide too." : "";
  switch (r.stage) {
    case "intake": return "The Orchestrator is reading the request.";
    case "triage": return "The Orchestrator is choosing the path with the triage rubric.";
    case "planning": return r.replanning ? "The Planner is rewriting the plan." : "The Planner is writing the Goal Baseline and the acceptance tests.";
    case "g1": return `Waiting on an Owner to decide G1 on the Goal Baseline.${esc}`;
    case "needsInput": return `Waiting on an Owner to answer the Builder's question.${esc}`;
    case "building": return r.reworks ? `The Builder is reworking the code (rework ${r.reworks}).` : "The Builder is writing the code.";
    case "ci": return "CI is running the project's checks and tests.";
    case "qa": return "QA is checking the change against the acceptance tests.";
    case "verified": {
      const n = r.g2Approvals.length;
      return `Waiting on an Approver to decide G2.${n ? ` ${n} approval${n > 1 ? "s" : ""} so far.` : ""}${esc}`;
    }
    case "merged": return "Merged after G2.";
    case "parked": {
      const card = [...r.log].reverse().find((e) => e.card)?.card;
      const who = waitingOn(r) === "Owner" ? "an Owner" : "an Approver";
      return `Parked: ${card?.what ?? "a limit or condition stopped the run."} Waiting on ${who}.`;
    }
    case "rejected": return r.closed ? "Closed without a merge." : "Rejected at a gate.";
    case "killed": return "Stopped by the kill switch.";
  }
}

/** `now`: add when the last event happened, so a quiet run still says what it waits on and since when. */
export function statusLine(r: RunState, now?: number): string {
  const last = r.log.at(-1)?.at ?? r.at;
  return now == null ? line(r) : `${line(r)} Last event ${ago(Math.max(0, now - last))} ago.`;
}
