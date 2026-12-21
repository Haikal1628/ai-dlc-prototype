import type { OfficeWho } from "./office-model";

/**
 * What an agent with no task on any run does at their desk (PRD §12.12.7 "Agent santai", list of 17 Dec 2026): seated,
 * facing the desk, head down to what they hold. The pantry walk and the Planner's stroll are walks, not here. The rig has
 * a pose for each (office/rig.ts); the scene shows the matching prop. Pure, so the schedule is tested without WebGL.
 */
export type IdleAct = "coffee" | "eat" | "game" | "book" | "film" | "stretch";
type Agent = Exclude<OfficeWho, "owner" | "approver">;

/** Each agent's own mix, so the room never moves in step (the v2 mockup: the Solution Architect watches films). */
export const IDLE_ACTS: Record<Agent, readonly IdleAct[]> = {
  ba: ["coffee", "stretch", "coffee", "book"],
  planner: ["book", "coffee", "stretch"],
  architect: ["film", "coffee", "film"],
  designer: ["game", "coffee", "book"],
  testauto: ["eat", "coffee", "game"],
  builder: ["coffee", "stretch", "eat"],
  security: ["book", "film", "coffee"],
  qa: ["coffee", "eat", "book"],
};

/** Seconds an idle activity lasts before the next one (the v2 mockup's 11). */
export const IDLE_EVERY = 11;
/** Where each agent starts in their list, so neighbours change at different moments. */
const OFFSET: Record<Agent, number> = { ba: 0, planner: 3.7, architect: 7.1, designer: 1.9, testauto: 5.3, builder: 8.8, security: 2.6, qa: 6.4 };

/** The activity an idle agent is doing at scene time `t` (seconds). */
export function idleAct(who: Agent, t: number): IdleAct {
  const l = IDLE_ACTS[who];
  return l[Math.floor((t + OFFSET[who]) / IDLE_EVERY) % l.length]!;
}
