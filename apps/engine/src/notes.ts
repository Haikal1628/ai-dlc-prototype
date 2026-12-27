import type { DecisionNote } from "@starterkit/shared/aidlc/run";
import type { PromptRole } from "./prompts";

/**
 * Who reads what a person wrote with a decision (`RunState.notes`): the roles that act on it, and the one that checks it was
 * done. A G2 note reaches QA too, or a change a person asked for there would look like one outside the plan.
 */
const READERS: Record<DecisionNote["gate"], readonly PromptRole[]> = {
  path: ["planner", "planCheck", "architect"], g1: ["planner", "planCheck", "architect"], g2: ["builder", "qa"], answer: ["planner", "designer", "builder", "qa"],
  parked: ["planner", "builder"], g3: [], rollback: [],
};
export const notesFor = (role: PromptRole, notes: readonly DecisionNote[]): DecisionNote[] => notes.filter((n) => READERS[n.gate].includes(role));
