import type { RunEvent } from "@starterkit/shared/aidlc/events";
import type { Actor } from "@starterkit/shared/aidlc/run";
import { decisionOf, isDemo, placed, SYSTEM, whoOf, type DecisionResult, type FlowKey, type Names, type Who } from "./detail-model";

/**
 * Request detail v2's Activity lines (PRD 0.76), read from the run's log. Its own file: only the
 * Activity tab needs it, not the run page's first load.
 */
export type DocKey = "request" | "baseline" | "spec" | "tests";
export interface ActivityEntry {
  seq: number; at: number; actor: Actor; title: string; text: string; who: Who; basis: RunEvent["basis"]; kind: RunEvent["kind"];
  step: FlowKey; cost: number; decision: DecisionResult | null; docs: DocKey[]; file: string | null;
  /** An edit line: every file of the agent's edits in a row (one line, opening to the list); else empty. */
  files: string[];
  /** Plumbing (branch, apply, gate, a step starting, a hand-over, a command line): folded under "Show system steps". */
  system: boolean;
}
/** What means something to a person (design, 18 Dec 2026): besides a person's or an agent's own event, these system words. */
/** The deploy's own outcomes too (kontrak G3): whether the test server is healthy, the release live, taken back or failed. */
const FOR_PEOPLE = /^(Triage:|CI green|CI failed|QA verdict|Run parked|Merged$|App (still not tried|tried)$|Not released$|Photos put in the project$|Over the cost cap|Test server (healthy|not healthy|did not start)$|Production not healthy$|Live$|Rolled back$|Release cancelled$|Rollback failed$|Release failed$|Live app's own files )/;
const isSystemStep = (e: RunEvent) => SYSTEM.has(e.actor) && !FOR_PEOPLE.test(e.title);
function docsOf(title: string): DocKey[] {
  const d: DocKey[] = [];
  if (/^Request snapshot/.test(title)) d.push("request");
  if (/Goal Baseline/.test(title)) d.push("baseline");
  if (/\bspec\b/i.test(title)) d.push("spec");
  if (/acceptance tests/i.test(title) && !/locked/.test(title)) d.push("tests");
  return d;
}

/**
 * One line per event, oldest first; the demo marker becomes a flag for the card's header, not a row. One agent's edits
 * in a row become one line with their files; plumbing is marked `system` (kept, shown on request).
 */
export function activityEntries(log: readonly RunEvent[], names: Names): { demo: boolean; rows: ActivityEntry[] } {
  const rows: ActivityEntry[] = [];
  for (const { e, step } of placed(log)) {
    const last = rows.at(-1);
    if (e.kind === "edit" && e.file && last?.kind === "edit" && last.actor === e.actor && last.step === step) {
      if (!last.files.includes(e.file)) last.files.push(e.file);
      last.at = e.at;
      continue;
    }
    rows.push({
      seq: e.seq, at: e.at, actor: e.actor, title: e.title, text: e.text, who: whoOf(e, names), basis: e.basis, kind: e.kind, step,
      cost: e.cost ?? 0, decision: decisionOf(e.title), docs: docsOf(e.title), file: e.file ?? null,
      files: e.kind === "edit" && e.file ? [e.file] : [], system: isSystemStep(e),
    });
  }
  return { demo: log.some(isDemo), rows };
}
