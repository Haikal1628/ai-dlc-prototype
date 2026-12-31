import { G2_CHECK_KEYS as CHECK_KEYS } from "./evidence";
import { planCheckFor } from "./plan-check";
import { POLICY, type Policy, type RunState } from "./run";

/**
 * The AI recommendation on a decision card, stage 1 (decision 24): a pure rule over what the run and its checks already
 * say, never a new agent call and never the word of the agent that did the work. It never recommends reject or close,
 * says nothing on a high-risk run, and has nothing to say on a question or on a request a person stopped (null: no box at all). On G1 (stage 2) it is the plan
 * check's suggestion, made by an AI that did not write the plan (`plan-check.ts`), or null while there is none. When it holds
 * back, `because` says why, so the card can say it in words.
 */
export type RecommendGate = "g1" | "g2" | "answer" | "parked";
/** The G2 checks the card shows ("N of N checks passed"); a missing one means no recommendation. */
export interface G2Checks { ci: boolean; qaAllMet: boolean; safety: boolean; lockedUnchanged: boolean; configUnchanged: boolean }
export type RecommendWhy =
  | "allChecks" | "replanFresh" | "replanCi" | "resumeRetry"
  | "planChecked"
  | "checkFailed" | "checksMissing" | "notTried" | "noChange" | "highRisk" | "noReplanLeft" | "personCall";
export type Recommendation = { choice: "approve" | "resume" | "replan" | "change"; because: RecommendWhy } | { choice: null; because: RecommendWhy };

const RESUME: readonly string[] = ["inconclusive", "changed", "g1Timeout", "g2Timeout", "questionTimeout"];
const REPLAN: readonly string[] = ["qaLimit", "reworkRequestLimit", "mergeConflict"];

export function recommend(i: { gate: RecommendGate; run: RunState; checks?: Partial<G2Checks> | null; /** G2: how many files the evidence says changed; 0 = nothing to approve. */ files?: number; policy?: Policy }): Recommendation | null {
  const { gate, run: r, policy = POLICY } = i;
  if (gate === "answer" || (gate === "parked" && r.parkCause === "stopped")) return null;
  if (gate === "g1") { const c = planCheckFor(r); return c && { choice: c.recommend, because: "planChecked" }; }
  if (r.triage?.risk === "High") return { choice: null, because: "highRisk" };
  if (gate === "g2") {
    // Nothing is known of an app nobody has tried: a person weighs that, never a suggestion.
    if (r.untried) return { choice: null, because: "notTried" };
    const c = i.checks;
    if (!c || CHECK_KEYS.some((k) => typeof c[k] !== "boolean")) return { choice: null, because: "checksMissing" };
    if (r.verdict !== "PASS" || CHECK_KEYS.some((k) => !c[k])) return { choice: null, because: "checkFailed" };
    if (i.files === 0) return { choice: null, because: "noChange" };
    return { choice: "approve", because: "allChecks" };
  }
  // A product's plan has no way named "a new plan" (`parkedWays`): going on writes it again from what the project has now.
  if (r.product && r.parkCause === "mergeConflict") return null;
  const replanLeft = r.triage?.path === "full" && (policy.noLimits || r.replans < policy.replan);
  const replan = (because: RecommendWhy): Recommendation => (replanLeft ? { choice: "replan", because } : { choice: null, because: "noReplanLeft" });
  const cause = r.parkCause;
  if (cause && RESUME.includes(cause)) return { choice: "resume", because: "resumeRetry" };
  if (cause && REPLAN.includes(cause)) return replan("replanFresh");
  if (cause === "blocked" && (r.blockedBy === "spec" || r.blockedBy === "scope")) return replan("replanFresh");
  // CI limit: one more try with the limits reset first; after an earlier resume (the totals outran the counter), a new plan.
  if (cause === "ciLimit") return r.totals.ci <= r.ci ? { choice: "resume", because: "resumeRetry" } : replan("replanCi");
  return { choice: null, because: "personCall" };
}
