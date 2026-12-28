import type { Decision, RunState } from "./run";

/** How long a decision may wait (PRD 4.4, decision 16): one rule for the Decisions list, the decision card and the worker's clock. */
type Waiting = Pick<RunState, "at" | "parkCause">;

/** The project's waiting time after the run came to a person; `times` 2: the second one, after which the run is paused. */
export const dueTime = (run: Pick<RunState, "at">, slaHours: number, times: 1 | 2 = 1): number => run.at + times * slaHours * 3_600_000;

/** Nothing counts down to a release (kontrak G3 section 2), nor for a request a person stopped: it is paused for as long as they like. */
export const noDeadline = (run: Pick<RunState, "parkCause">, gate: Decision): boolean =>
  gate === "g3" || gate === "rollback" || (gate === "parked" && run.parkCause === "stopped");

/**
 * What the decision card says of a run's deadline: when it comes due, and when the run is paused if nobody decided (a
 * plan, a question and a final approval, `gateTimeout`; null for a paused run, which stays paused). Null without a deadline.
 */
export function decisionDue(run: Waiting, gate: Decision, slaHours: number): { at: number; pauses: number | null } | null {
  if (noDeadline(run, gate)) return null;
  return { at: dueTime(run, slaHours), pauses: gate === "parked" ? null : dueTime(run, slaHours, 2) };
}
