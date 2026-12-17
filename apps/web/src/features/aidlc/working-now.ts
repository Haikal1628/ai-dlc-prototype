import { turnOf, type Agent, type RunState } from "@starterkit/shared/aidlc/run";
import type { AidlcRequestRowDto } from "@starterkit/shared/contracts/aidlc";
import type { Gate } from "./localize";
import { gateOf, workActor } from "./run-page";

/**
 * See the work (PRD 12.11, "Working now, serah terima, dan kurasi"): who is at work across the requests the caller may
 * see, one item per request (inside a request agents take turns), and what happens when the watched agent's turn ends.
 */
export type WorkingItem = { runId: string; number: number; title: string; projectName: string; actor: Agent };

/** The agent whose turn it is in each running request; until every agent has its view, only those with one are listed. */
export function workingNow(rows: readonly AidlcRequestRowDto[]): WorkingItem[] {
  return rows.flatMap((x) => {
    const actor = turnOf(x.run as unknown as RunState);
    return actor && workActor(actor) ? [{ runId: x.id, number: x.number, title: x.title, projectName: x.projectName, actor }] : [];
  });
}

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
