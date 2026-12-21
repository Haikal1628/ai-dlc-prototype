import { answerQuestion, askQuestion, buildReady, ciResult, decideG1, decideG2, effectApplied, failureCard, intakeDone, newRun, planReady, qaResult, triaged, type RunState, type Viewer } from "./run";

/** Runs at every point a block rule looks at (block-golden and block-code tests). */
const T = 1_800_000_000_000;
const M = { cost: 0.1, ms: 1000 };
const v = (person: string, role: Viewer["role"]): Viewer => ({ person, role });
const FULL = { title: "Export monthly report to CSV", text: "Admins download the monthly report as CSV." };
export const golden = () => {
  const fresh = newRun({ id: 1, ...FULL, requester: "Rina", at: T });
  const atG1 = planReady(triaged(intakeDone(fresh, T), T), T, M);
  // The worker locks the acceptance tests before the build goes on (worker.ts applies a pending effect first).
  const building = effectApplied(decideG1(atG1, v("Ana", "Owner"), "approve", "", T)!, { kind: "lock", sha: "a".repeat(40) }, T);
  const asked = askQuestion(building, "Builder", { text: "Which format?", options: ["A", "B"], blocking: true }, T);
  const answered = answerQuestion(asked, v("Owen", "Owner"), "A", T)!;
  const verified = qaResult(ciResult(buildReady(answered, T, M), true, T, 500), "PASS", T, M);
  const once = decideG2(verified, v("Dimas", "Approver"), "approve", "ok", T)!;
  const applying = once.applying ? once : decideG2(once, v("Eko", "Approver"), "approve", "ok", T)!;
  const parked = oldBudgetPark(building, "Run cap reached.", T);
  return { fresh, atG1, asked, answered, verified, applying, parked };
};

/**
 * A run parked by the old per-run budget stop (before PRD 0.64 made the cap a warning). Such records still exist, so the
 * readers keep their "budget" park; this builds one the way the removed budgetStop did.
 */
export function oldBudgetPark<R extends RunState>(r: R, reason: string, at: number): R {
  const parked = { ...r, parkCause: "budget" as const, from: r.stage, stage: "parked" as const, at };
  const card = failureCard(parked, reason) ?? undefined;
  return { ...parked, log: [...r.log,
    { actor: "Orchestrator", title: "Budget limit reached", text: reason, at },
    { actor: "Orchestrator", title: "Run parked", text: `${reason} A person decides what happens next.`, at, card }] };
}
