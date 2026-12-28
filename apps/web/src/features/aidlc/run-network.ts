import type { RunEvent } from "@starterkit/shared/aidlc/events";
import type { Limit, Policy, RunState, Step } from "@starterkit/shared/aidlc/run";
import type { T } from "./i18n";
import { titleWords } from "./title-words";
import { networkOf, networkOfRun, recentByDesk, type Network } from "./network";
import { workTasks } from "./work-model";

/**
 * What the run page knows of its network (PRD 12.10.1), read into desks and lines only where one is drawn: the network
 * view and the 3D office, both loaded on demand (bundle budget, lazy-parts.test.ts). The page imports the type only.
 */
export interface RunNetwork {
  run: RunState; log: readonly RunEvent[]; mine: boolean; recorded: boolean; policy: Policy;
  /** The newest events are here; without them the latest task list may be an old one: no count is better than a wrong one. */
  newest: boolean;
}
type Limits = { ci: Limit; rework: Limit; replan: Limit };

/** The network to draw: a ready one, the run's own, or what the steps and limits alone say. */
export function networkFrom(n: Network | RunNetwork | undefined, steps: readonly Step[], limits: Limits): Network {
  if (!n) return networkOf(steps, limits);
  if ("columns" in n) return n;
  const tasks = n.newest ? workTasks(n.log) : null;
  return networkOfRun(n.run, { tasks: tasks ? { done: tasks.done, total: tasks.items.length } : null, mine: n.mine, recorded: n.recorded, policy: n.policy });
}
/** Each desk's latest events in the viewer's words, from the run's log; none for a ready network. */
export function recentFrom(t: T, n: Network | RunNetwork | undefined) {
  return !n || "columns" in n ? undefined
    : Object.fromEntries(Object.entries(recentByDesk(n.log, (e) => titleWords(t, e.title).text)).map(([k, v]) => [k, { recent: v }]));
}
