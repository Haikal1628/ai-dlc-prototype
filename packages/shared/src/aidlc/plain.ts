import { workLog } from "./human-review";
import type { ProductPiece } from "./product";
import { DEPLOY_STAGES, isDeployEffect, workStage, type DeployEffect, type Effect, type ParkCause, type RunState, type Stage } from "./run";

/**
 * PRD 12.4 "Bahasa awam di seluruh halaman" and 12.5: the six plain steps and the status sentence a first-time reader
 * understands, read from the same run state as the technical stepper (TR-10). No agent and no gate is named here: CI,
 * QA and the verified PR are parts of "Build and check", which the Progress tab opens.
 */
export const PLAIN_STEPS = ["request", "plan", "planApproval", "build", "finalApproval", "added"] as const;
export type PlainStepKey = (typeof PLAIN_STEPS)[number];
/** `stopped`: paused there, a person decides what happens next; `ended`: rejected or killed there, nothing follows. */
export type PlainStepState = "done" | "current" | "stopped" | "ended" | "todo" | "skipped";

/** The plain step each working stage sits on; a merged run has passed them all. */
const STEP_OF: Partial<Record<Stage, number>> = { intake: 0, triage: 0, planning: 1, g1: 2, building: 3, ci: 3, qa: 3, verified: 4 };

export function plainSteps(r: RunState): { key: PlainStepKey; state: PlainStepState }[] {
  const ended = r.stage === "rejected" || r.stage === "killed";
  const stopped = r.stage === "parked" || ended;
  const here = workStage(r);
  // The code is in the app from the merge on: the deploy stages come after the six plain steps, also for a run stopped there.
  const at = r.stage === "merged" || DEPLOY_STAGES.includes(r.stage) || (here && DEPLOY_STAGES.includes(here)) ? PLAIN_STEPS.length : (here && STEP_OF[here]) ?? 0;
  const lightPath = r.triage?.path === "light";
  // A product plan is documents only: nothing is built and there is one approval.
  return PLAIN_STEPS.flatMap((key, i): { key: PlainStepKey; state: PlainStepState }[] => {
    if (r.product && (key === "build" || key === "finalApproval")) return [];
    if (lightPath && (key === "plan" || key === "planApproval")) return [{ key, state: "skipped" }];
    return [{ key, state: i < at ? "done" : i === at ? (ended ? "ended" : stopped ? "stopped" : "current") : "todo" }];
  });
}

/** The rubric's high-risk categories (`triage`, PRD 5.2) as the keys the page words them by. */
const CARE_CATEGORY: Record<string, string> = {
  "login and sessions": "login", "permissions and roles": "permissions", payments: "payments", "personal data": "personalData",
  "data migration or deletion": "dataChange", "security and encryption": "security", secrets: "secrets",
  "CI or deploy configuration": "deploy", "adding a dependency": "dependency",
};
/**
 * A request's size and, when it is high risk, what makes it so (PRD 12.4: "Small change", "Needs extra care: it touches
 * payment data"), read from the rule triage kept (TR-03): the rubric's category, or the high-risk path a change touched.
 * `care` is `{}` when the rule names neither; null when the request is not high risk.
 */
export type PlainCare = { category?: string; path?: string };
export function plainSize(r: RunState): { size: "small" | "larger" | null; care: PlainCare | null } {
  const t = r.triage;
  if (!t) return { size: null, care: null };
  const size = t.path === "light" ? "small" : "larger";
  if (t.risk !== "High") return { size, care: null };
  const cat = /^High-risk category (.+?):/.exec(t.rule)?.[1];
  if (cat && CARE_CATEGORY[cat]) return { size, care: { category: CARE_CATEGORY[cat] } };
  const path = /high-risk path (\S+)/.exec(t.rule)?.[1];
  return { size, care: path ? { path } : {} };
}

/** The pieces of a product plan as a first-time reader tells them apart. */
export type PlainPiece = "prd" | "references" | "design" | "look" | "guide";
const PLAIN_PIECE: Record<ProductPiece, PlainPiece> = { prd: "prd", prdCode: "prd", references: "references", read: "references", design: "design", style: "design", fix: "design", look: "look", guide: "guide" };

/** What the status sentence says, as a code each language words (the people's names come from the page). */
export type PlainLine =
  | { kind: "sorting" }
  | { kind: "planning"; rewriting: boolean; /** What of a product plan is being made. */ product?: PlainPiece }
  | { kind: "wait"; act: "planApproval" | "answer" | "finalApproval" | "releaseApproval" }
  | { kind: "testServer" }
  | { kind: "releasing"; rollingBack: boolean }
  | { kind: "live"; rollingBack: boolean }
  | { kind: "rolledBack" }
  | { kind: "building" }
  | { kind: "fixing"; attempt: number }
  | { kind: "checks" }
  | { kind: "review" }
  | { kind: "added"; at: number; /** The product's documents, not a change of the app. */ product?: true }
  | { kind: "rejected"; at: "planApproval" | "finalApproval" | null }
  | { kind: "closed"; after?: "merge" | "release" }
  | { kind: "stopped" }
  | { kind: "paused"; cause: ParkCause | null }
  /** A decision taken, its effect (the merge, the test lock) not applied yet by the worker. */
  | { kind: "applying"; effect: Exclude<Effect["kind"], "start" | DeployEffect["kind"]>; product?: true };

/** Closed: before the merge nothing reached the app; after it, the change is in main; after a release, production may differ. */
function closedLine(r: RunState): PlainLine {
  if (r.from === "releasing" || r.from === "live") return { kind: "closed", after: "release" };
  return r.from && DEPLOY_STAGES.includes(r.from) ? { kind: "closed", after: "merge" } : { kind: "closed" };
}
export function plainLine(r: RunState): PlainLine {
  if (r.applying && !isDeployEffect(r.applying) && r.applying.kind !== "start" && r.stage !== "parked") return { kind: "applying", effect: r.applying.kind, ...(r.product && r.applying.kind === "merge" ? { product: true as const } : {}) };
  switch (r.stage) {
    case "intake": case "triage": return { kind: "sorting" };
    case "planning": return { kind: "planning", rewriting: r.replanning, ...(r.product ? { product: PLAIN_PIECE[r.product.doing?.piece ?? "prd"] } : {}) };
    case "g1": return { kind: "wait", act: "planApproval" };
    case "needsInput": return { kind: "wait", act: "answer" };
    case "verified": return { kind: "wait", act: "finalApproval" };
    case "building": return r.reworks ? { kind: "fixing", attempt: r.reworks } : { kind: "building" };
    case "ci": return { kind: "checks" };
    case "qa": return { kind: "review" };
    case "merged": return { kind: "added", at: workLog(r.log).at(-1)?.at ?? r.at, ...(r.product ? { product: true as const } : {}) };
    case "staging": return { kind: "testServer" };
    case "g3": return { kind: "wait", act: "releaseApproval" };
    case "releasing": case "live": return { kind: r.stage, rollingBack: r.applying?.kind === "rollback" };
    case "rolledBack": return { kind: "rolledBack" };
    case "rejected": return r.closed ? closedLine(r) : { kind: "rejected", at: r.from === "g1" ? "planApproval" : r.from === "verified" ? "finalApproval" : null };
    case "killed": return { kind: "stopped" };
    case "parked": return { kind: "paused", cause: r.parkCause };
  }
}
