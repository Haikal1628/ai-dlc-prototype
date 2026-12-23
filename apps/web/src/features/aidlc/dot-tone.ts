import type { DotState } from "@starterkit/shared/aidlc/home-runs";

/**
 * Home v4 and Sidebar v4 (PRD 0.83): one look per run state on the dot chart, the hourly bars and the NOW group. In the
 * app: ink; running: the chart's first series (blue); paused and rejected: the degraded and down marks; queued: a ring.
 */
export type { DotState };
/** A request row's dot: a ring while it waits for its turn, blue at work, amber with a person or paused, ink once it is over. */
export const rowDot = (r: { turn: unknown; status: string }): DotState =>
  r.turn ? "queued" : r.status === "working" ? "running" : r.status === "done" ? "merged" : r.status === "rejected" ? "rejected" : "paused";
export const DOT_STATES: readonly DotState[] = ["merged", "running", "paused", "rejected", "queued"];
export const DOT_FILL: Record<DotState, string> = {
  merged: "bg-fg", running: "bg-chart-1", paused: "bg-degraded-mark", rejected: "bg-down-mark", queued: "inset-ring-2 inset-ring-fg-3",
};
