import { g2Checks, type Evidence } from "@starterkit/shared/aidlc/evidence";
import type { G2Checks } from "@starterkit/shared/aidlc/recommend";
import type { RunState } from "@starterkit/shared/aidlc/run";

/**
 * What the final approval card shows (PRD §12.13 item 2): the G2 facts the Orchestrator logged on the Verified PR event,
 * never a guess. No evidence (a run verified before the facts were logged): no files and no checks, so the card says the
 * change is not available here and recommends nothing. Low Security findings are notes (PRD §4: "Low becomes a note on the
 * final approval card"), titles only.
 */
export interface G2View {
  files: Evidence["files"] | null;
  checks: Partial<G2Checks> | null;
  criteria: NonNullable<Evidence["qa"]>["criteria"];
  /** What QA says it did not check (Q23): empty when nothing was left out, null when it did not tell (an older run). */
  notChecked: string[] | null;
  notes: string[];
}

export function g2View(run: RunState): G2View {
  const evidence = run.log.findLast((e) => e.evidence)?.evidence;
  const security = run.log.findLast((e) => e.actor === "Security" && e.findings);
  const notes = (security?.findings ?? []).filter((f) => f.level === "Low").map((f) => f.title);
  const notChecked = run.log.findLast((e) => e.actor === "QA" && e.title.startsWith("QA verdict: "))?.notChecked ?? null;
  if (!evidence) return { files: null, checks: null, criteria: [], notChecked, notes };
  return { files: evidence.files, checks: g2Checks(evidence), criteria: evidence.qa?.criteria ?? [], notChecked, notes };
}
