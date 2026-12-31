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
  /** QA's one sentence on what to try in the test server (PRD 1.10), in its own words; null when it said nothing. */
  whatToTry: string | null;
  /** The checks in one line (PRD 1.10), each part from the logged evidence; a check that did not run says so. */
  said: G2Said[];
}
export type G2Said = "ciPassed" | "ciUntried" | "ciFailed" | "ciNotRun" | "qaPassed" | "qaReadOnly" | "qaOnlyRead" | "qaNotPassed" | "qaNotRun" | "securityChecked" | "securityNotes" | "securityNotCalled";

/** The one line of checks: what CI, QA and the Security Engineer recorded, never a pass for a check that did not run. */
export function g2Said(e: Evidence): G2Said[] {
  const untried = !!e.ci?.untried;
  return [
    !e.ci ? "ciNotRun" : untried ? "ciUntried" : e.ci.green ? "ciPassed" : "ciFailed",
    !e.qa ? "qaNotRun" : e.qa.verdict === "PASS" && e.qa.criteria.every((c) => c.met) ? (untried ? "qaOnlyRead" : "qaPassed") : "qaNotPassed",
    // Nobody tried those: whoever approves knows it without opening the evidence.
    ...(!untried && e.qa?.criteria.some((c) => c.met && c.proof === "code") ? ["qaReadOnly" as const] : []),
    e.safety.security === "passed" ? "securityChecked" : e.safety.security === "lowOnly" ? "securityNotes" : "securityNotCalled",
  ];
}

export function g2View(run: RunState): G2View {
  const evidence = run.log.findLast((e) => e.evidence)?.evidence;
  const security = run.log.findLast((e) => e.actor === "Security" && e.findings);
  const notes = (security?.findings ?? []).filter((f) => f.level === "Low").map((f) => f.title);
  const verdict = run.log.findLast((e) => e.actor === "QA" && e.title.startsWith("QA verdict: "));
  const notChecked = verdict?.notChecked ?? null, whatToTry = verdict?.whatToTry ?? null;
  if (!evidence) return { files: null, checks: null, criteria: [], notChecked, notes, whatToTry, said: [] };
  return { files: evidence.files, checks: g2Checks(evidence), criteria: evidence.qa?.criteria ?? [], notChecked, notes, whatToTry, said: g2Said(evidence) };
}
