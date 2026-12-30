/**
 * Two diagnostics over the people's decisions (aidlc_decisions rows), for Metrics (PRD §11, §6, decision 24). Pure.
 * - Follow rate: of the decisions that had an AI recommendation, the share that took it. A high rate can mean approval
 *   is only a formality; it is a signal, never a block. Null with no recommendation shown: not measured, never 0.
 * - No-comment approvals: Plan or Final approval given with no comment, the rubber-stamp signal of §6 (diagnostic only).
 */
export interface DecisionRow { gate: string; choice: string; followedRecommendation: boolean | null; reason: string }
export interface DecisionSignals {
  follow: { withRecommendation: number; followed: number; rate: number | null };
  noComment: { approvals: number; withoutComment: number; rate: number | null };
}

const APPROVAL_GATES: readonly string[] = ["g1", "g2"];
const share = (n: number, of: number) => (of ? n / of : null);

export function decisionSignals(rows: readonly DecisionRow[]): DecisionSignals {
  const shown = rows.filter((r) => r.followedRecommendation !== null);
  const followed = shown.filter((r) => r.followedRecommendation).length;
  const approvals = rows.filter((r) => APPROVAL_GATES.includes(r.gate) && r.choice === "approve");
  const bare = approvals.filter((r) => !r.reason.trim()).length;
  return {
    follow: { withRecommendation: shown.length, followed, rate: share(followed, shown.length) },
    noComment: { approvals: approvals.length, withoutComment: bare, rate: share(bare, approvals.length) },
  };
}
