import { turnOf, type Agent, type RunState } from "@starterkit/shared/aidlc/run";
import type { Gate } from "./localize";
import { gateOf, workActor } from "./run-page";

/**
 * See the work (PRD 12.11, "Serah terima dan kurasi"): what happens when the watched agent's turn ends.
 */
export type Handoff =
  /** The next agent starts; `follow`: its view exists, so the sheet moves there after the countdown. */
  | { kind: "next"; from: Agent; to: Agent; follow: boolean }
  /** A person decides next: the sheet stays and says who. */
  | { kind: "wait"; from: Agent; gate: Gate };

/** The watched agent was at work in `prev` and is not in `now`: to whom the work went. Null otherwise. */
export function handoff(prev: RunState | null, now: RunState, watched: Agent): Handoff | null {
  if (!prev || turnOf(prev) !== watched || turnOf(now) === watched) return null;
  const next = turnOf(now);
  if (next) return { kind: "next", from: watched, to: next, follow: !!workActor(next) };
  const gate = gateOf(now);
  return gate ? { kind: "wait", from: watched, gate } : null;
}
