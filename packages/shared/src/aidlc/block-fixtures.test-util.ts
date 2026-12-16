import { answerQuestion, askQuestion, budgetStop, buildReady, ciResult, decideG1, decideG2, intakeDone, newRun, planReady, qaResult, triaged, type Viewer } from "./run";

/** Runs at every point a block rule looks at (block-golden and block-code tests). */
const T = 1_800_000_000_000;
const M = { cost: 0.1, ms: 1000 };
const v = (person: string, role: Viewer["role"]): Viewer => ({ person, role });
const FULL = { title: "Export monthly report to CSV", text: "Admins download the monthly report as CSV." };
export const golden = () => {
  const fresh = newRun({ id: 1, ...FULL, requester: "Rina", at: T });
  const atG1 = planReady(triaged(intakeDone(fresh, T), T), T, M);
  const building = decideG1(atG1, v("Ana", "Owner"), "approve", "", T)!;
  const asked = askQuestion(building, "Builder", { text: "Which format?", options: ["A", "B"], blocking: true }, T);
  const answered = answerQuestion(asked, v("Owen", "Owner"), "A", T)!;
  const verified = qaResult(ciResult(buildReady(answered, T, M), true, T, 500), "PASS", T, M);
  const once = decideG2(verified, v("Dimas", "Approver"), "approve", "ok", T)!;
  const applying = once.applying ? once : decideG2(once, v("Eko", "Approver"), "approve", "ok", T)!;
  const parked = budgetStop(building, "Daily cap reached.", T);
  return { fresh, atG1, asked, answered, verified, applying, parked };
};
