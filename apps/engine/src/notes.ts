import type { DecisionNote } from "@starterkit/shared/aidlc/run";
import type { PromptRole } from "./prompts";

/**
 * Who reads what a person wrote with a decision (`RunState.notes`): every role the log's own sentence about it goes to
 * (`directions`, which keeps 160 characters), so nobody works from a note cut short, and the ones that check the work. A G2
 * note reaches them too, or a change a person asked for there would look like one outside the plan.
 */
const READERS: Record<DecisionNote["gate"], readonly PromptRole[]> = {
  path: ["planner", "planCheck", "architect"], g1: ["planner", "planCheck", "architect"], g2: ["planner", "planCheck", "designer", "builder", "security", "qa"], answer: ["planner", "designer", "builder", "qa"],
  parked: ["planner", "planCheck", "architect", "designer", "builder", "security", "qa"], g3: [], rollback: [],
};
/** `early`: the UI/UX Designer who designs before G1, so what was asked there is asked of the design too. */
export const notesFor = (role: PromptRole, notes: readonly DecisionNote[], early = false): DecisionNote[] => notes.filter((n) => READERS[n.gate].includes(role) || (early && n.gate === "g1"));
