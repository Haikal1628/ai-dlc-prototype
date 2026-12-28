import { AGENTS, assigned, designsFirst, turnOf, type Agent, type RunState, type Stage } from "@starterkit/shared/aidlc/run";
import { placed, SIX } from "./run-place";

/**
 * See the work's role rail (PRD 0.66, design's states): the six agents of PRD §4.5.1 in order, System Analyst to QA
 * Engineer; a role retired in PRD 1.06 only on an old run that had it. Not on the run: skipped. Before the one at work:
 * done. The one at work: now (stopped where a halted run left it, asking while its question waits for an answer). The first
 * assigned role after it: next; the rest: later. `off`: skipped because nobody turned this agent on. Pure: read from the run and its latest task list.
 */
export type RailState = "done" | "now" | "asking" | "stopped" | "next" | "later" | "skipped";
export type RailRole = { agent: Agent; state: RailState; off?: true; task?: number; of?: number };

const WORKING: readonly Stage[] = ["planning", "building", "qa"];
/** Between working stages nobody works: the roles before this index are done; from the merge on, all of them. */
const ALL = AGENTS.length;
const BETWEEN: Partial<Record<Stage, number>> = {
  intake: 0, triage: 0, g1: 3, ci: 6, verified: ALL, merged: ALL, staging: ALL, g3: ALL, releasing: ALL, live: ALL, rolledBack: ALL,
};

export function roleRail(run: RunState, tasks: { done: number; total: number } | null): RailRole[] {
  const r = placed(run);
  const halted = r.stage === "parked" || r.stage === "rejected" || r.stage === "killed", asking = r.stage === "needsInput";
  const stage: Stage = asking ? (r.resume ?? "planning") : halted ? (r.from ?? "intake") : r.stage;
  const cur = WORKING.includes(stage) ? turnOf({ ...r, stage }) : null;
  // A new app's UI/UX Designer worked before the plan's approval too.
  const pos = (cur ? AGENTS.indexOf(cur) : BETWEEN[stage] ?? 0) + (stage === "g1" && designsFirst(r) ? 1 : 0);
  let nextGiven = false;
  return AGENTS.flatMap((agent, i): RailRole[] => {
    if (!assigned(r, agent)) return SIX.includes(agent) ? [{ agent, state: "skipped", ...(r.roster?.some((e) => e.agent === agent && e.reason === "off") ? { off: true } : {}) }] : [];
    if (i < pos) return [{ agent, state: "done" }];
    if (i === pos && cur === agent) {
      if (asking || halted) return [{ agent, state: asking ? "asking" : "stopped" }];
      // The task list is the code's: only the Software Engineer works through it.
      return [agent === "Builder" && tasks && tasks.total > 0 ? { agent, state: "now", task: Math.min(tasks.done + 1, tasks.total), of: tasks.total } : { agent, state: "now" }];
    }
    if (!nextGiven) { nextGiven = true; return [{ agent, state: "next" }]; }
    return [{ agent, state: "later" }];
  });
}
