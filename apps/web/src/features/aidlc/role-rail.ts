import { AGENTS, assigned, turnOf, workStage, type Agent, type RunState, type Stage } from "@starterkit/shared/aidlc/run";

/**
 * See the work's role rail (PRD 0.66, design's states): every agent of PRD §4.5.1 in order, Business Analyst to QA
 * Engineer. Not on the run: skipped. Before the one at work: done. The one at work: now (or stopped where a parked run
 * left it). The first assigned role after it: next; the rest: later. Pure: read from the run and its latest task list.
 */
export type RailState = "done" | "now" | "stopped" | "next" | "later" | "skipped";
export type RailRole = { agent: Agent; state: RailState; task?: number; of?: number };

const WORKING: readonly Stage[] = ["planning", "building", "qa"];
/** Between working stages nobody works: the roles before this index are done. */
const BETWEEN: Partial<Record<Stage, number>> = { intake: 0, triage: 0, g1: 3, ci: 6, verified: 8, merged: 8 };

export function roleRail(r: RunState, tasks: { done: number; total: number } | null): RailRole[] {
  const halted = r.stage === "parked" || r.stage === "rejected" || r.stage === "killed";
  // Where the work stands, as the stepper reads it; a question with no stage recorded counts as the plan's.
  const stage: Stage = workStage(r) ?? (r.stage === "needsInput" || r.from === "needsInput" ? "planning" : "intake");
  const cur = WORKING.includes(stage) ? turnOf({ ...r, stage }) : null;
  const pos = cur ? AGENTS.indexOf(cur) : BETWEEN[stage] ?? 0;
  // Waiting for an answer, the role that asked is next in line; a halted run stops at it; otherwise it works.
  const curState: RailState = r.stage === "needsInput" ? "next" : halted ? "stopped" : "now";
  let nextGiven = curState === "next";
  return AGENTS.map((agent, i): RailRole => {
    if (!assigned(r, agent)) return { agent, state: "skipped" };
    if (i < pos) return { agent, state: "done" };
    if (i === pos && cur === agent) {
      return curState === "now" && tasks && tasks.total > 0 ? { agent, state: "now", task: Math.min(tasks.done + 1, tasks.total), of: tasks.total } : { agent, state: curState };
    }
    if (!nextGiven) { nextGiven = true; return { agent, state: "next" }; }
    return { agent, state: "later" };
  });
}
