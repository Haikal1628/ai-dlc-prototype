import type { Limit } from "@starterkit/shared/aidlc/run";

/**
 * Room left (PRD 0.95, Q18): what is left of each retry limit, in the PRD's order (test fixes, send-backs, re-plan), for
 * one small line on the decision card or under the summary cards. A limit used up is `out`: the line warns with its
 * effect. A light run has no re-plan (its max is 0), so it is not counted.
 */
export type RoomKind = "ci" | "rework" | "replan";
export interface Room { kind: RoomKind; left: number; max: number; out: boolean }

export function roomLeft(l: Record<RoomKind, Limit>): Room[] {
  return (["ci", "rework", "replan"] as const).filter((k) => l[k].max > 0).map((kind) => {
    const left = Math.max(0, l[kind].max - l[kind].used);
    return { kind, left, max: l[kind].max, out: left === 0 };
  });
}
