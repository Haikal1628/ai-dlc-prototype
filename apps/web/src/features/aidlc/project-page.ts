import type { Stage } from "@starterkit/shared/aidlc/run";

/**
 * The project page's pure parts (PRD 12.4 Project): the board's columns and the tab and view the URL names. A board
 * column is the stages it shows; a stage is decided by the pipeline, never by dragging a card. Ended runs (merged,
 * rejected, killed) are on no column: the table shows them.
 */
export type BoardColumn = { id: "triage" | "planner" | "g1" | "build" | "qa" | "g2" | "parked"; stages: readonly Stage[] };
export const BOARD: readonly BoardColumn[] = [
  { id: "triage", stages: ["intake", "triage"] },
  { id: "planner", stages: ["planning", "needsInput"] },
  { id: "g1", stages: ["g1"] },
  { id: "build", stages: ["building", "ci"] },
  { id: "qa", stages: ["qa"] },
  { id: "g2", stages: ["verified"] },
  { id: "parked", stages: ["parked"] },
];

export const PROJECT_TABS = ["runs", "members", "settings"] as const;
export type ProjectTab = (typeof PROJECT_TABS)[number];
/** The tab in the URL; Settings only for a viewer who may change them (aidlc.manage), else Runs. */
export function projectTab(v: string | null, settings = true): ProjectTab {
  const tab = (PROJECT_TABS as readonly string[]).includes(v ?? "") ? (v as ProjectTab) : "runs";
  return tab === "settings" && !settings ? "runs" : tab;
}
export const projectView = (v: string | null): "table" | "board" => (v === "board" ? "board" : "table");
