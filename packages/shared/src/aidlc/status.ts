import { type PushKey, pushOutcome, pushText } from "./source-push";
/**
 * The L1 status line of PRD §12.0: one sentence that says the stage, who acts and who is waited on. It is never silent:
 * given the time now, it ends with when the last event happened. Pure: no I/O, no clock.
 */
import type { ProductPiece } from "./product";
import { actorName as n, withArticle } from "./names";
import { APPLYING, CONDITIONAL_AGENTS, DEPLOY_STAGES, findsCause, isDeployEffect, turnOf, waitingOn, type ConditionalAgent, type DeployEffect, type Effect, type ParkCause, type Role, type RunState } from "./run";

const ago = (ms: number) => {
  const m = Math.floor(ms / 60_000);
  if (m < 1) return "under a minute";
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h} h` : `${Math.floor(h / 24)} days`;
};

/**
 * The L1 line as a code (design ruling on W1): the stage and what its words need, for the web to word in the viewer's
 * language. `statusLine` gives the English sentence the API and the engine keep.
 */
/**
 * `turn`: a conditional role at work in that stage (PRD §4.5); absent, the stage's core role. `applying`: a decision is
 * taken and the worker has yet to apply its effect (run.applying: the test lock, the merge, a restart from main), whatever
 * the stage it left the run at; a parked run keeps its own line. A new run's branch ("start") is no decision.
 */
export type LineCode =
  | { stage: "applying"; effect: Exclude<Effect["kind"], "start" | DeployEffect["kind"]>; /** A merge of the product's documents, not of a change of the app. */ product?: true }
  | { stage: "intake" | "triage" | "ci" | "killed" | "g3" | "rolledBack" }
  /** `push`: whether the merge reached the project's source (F-A5), once its line is in the log. */
  /** `product`: the product's documents, not a change of the app. */
  | { stage: "merged"; product?: true; push?: { key: PushKey; vars: Record<string, string> } }
  | { stage: "staging"; ready?: true }
  | { stage: "releasing" | "live"; rollingBack?: true }
  | { stage: "qa"; turn?: ConditionalAgent }
  | { stage: "planning"; replanning?: true; turn?: ConditionalAgent; /** The piece of a product plan at work, instead of the plan of one request. */ piece?: ProductPiece }
  | { stage: "g1" | "needsInput"; escalated?: true }
  | { stage: "building"; reworks?: number; turn?: ConditionalAgent; rootCause?: true }
  | { stage: "verified"; escalated?: true }
  | { stage: "parked"; cause?: ParkCause; by: Role }
  | { stage: "rejected"; closed?: true; afterMerge?: true; afterRelease?: true };
export function lineCode(r: RunState): LineCode {
  const esc = r.escalated ? { escalated: true as const } : {};
  const who = turnOf(r), turn = who && (CONDITIONAL_AGENTS as readonly string[]).includes(who) ? { turn: who as ConditionalAgent } : {};
  // A deploy step is the Orchestrator's own work, not a decision being applied: its stage says it (below).
  if (r.applying && !isDeployEffect(r.applying) && r.applying.kind !== "start" && r.stage !== "parked") return { stage: "applying", effect: r.applying.kind, ...(r.product && r.applying.kind === "merge" ? { product: true as const } : {}) };
  switch (r.stage) {
    case "planning":
      if (r.product) return { stage: "planning", piece: r.product.doing?.piece ?? "prd" };
      return r.replanning ? { stage: "planning", replanning: true, ...turn } : { stage: "planning", ...turn };
    case "qa": return { stage: "qa", ...turn };
    case "g1": case "needsInput": return { stage: r.stage, ...esc };
    case "building":
      if (findsCause(r)) return { stage: "building", turn: "Architect", rootCause: true };
      return r.reworks ? { stage: "building", reworks: r.reworks, ...turn } : { stage: "building", ...turn };
    case "verified": return { stage: "verified", ...esc };
    case "parked": return { stage: "parked", ...(r.parkCause ? { cause: r.parkCause } : {}), by: waitingOn(r) ?? "Approver" };
    case "rejected":
      // Closed at a deploy step: the change is in main, so "without a merge" would not be true.
      if (r.closed && (r.from === "releasing" || r.from === "live")) return { stage: "rejected", closed: true, afterRelease: true };
      if (r.closed && r.from && DEPLOY_STAGES.includes(r.from)) return { stage: "rejected", closed: true, afterMerge: true };
      return r.closed ? { stage: "rejected", closed: true } : { stage: "rejected" };
    case "merged": {
      const push = pushOutcome(r.log);
      return { stage: "merged", ...(r.product ? { product: true as const } : {}), ...(push ? { push } : {}) };
    }
    case "staging": return r.applying?.kind === "staging" && r.applying.ready ? { stage: "staging", ready: true } : { stage: "staging" };
    case "releasing": case "live": return r.applying?.kind === "rollback" ? { stage: r.stage, rollingBack: true } : { stage: r.stage };
    default: return { stage: r.stage };
  }
}

const TURN_LINE: Record<ConditionalAgent, string> = {
  BusinessAnalyst: "is writing the business requirements.",
  Architect: "is reviewing the plan before it is approved.",
  Designer: "is designing the screens from the existing components.",
  TestAutomation: "is writing the automated tests, locked before the code.",
  Security: "is reviewing the change for security.",
};
const PIECE_LINE: Record<ProductPiece, string> = {
  prd: `The ${n("Planner")} is writing the product's PRD and its list of requests.`, prdCode: `The ${n("Planner")} is writing the product's PRD from the code.`,
  references: `The ${n("Designer")} is finding references on the internet.`, read: `The ${n("Designer")} is looking at the references.`,
  design: `The ${n("Designer")} is designing the most important screens.`, style: `The ${n("Designer")} is writing down the app's look as it is now.`,
  look: `The ${n("QA")} is judging the design from its pictures.`, fix: `The ${n("Designer")} is improving the design.`, guide: `The ${n("Architect")} is writing the technical guide.`,
};
/** Who decides the plan, an answer and a release: whoever sent the request, any Product Owner, any Admin (PRD 0.78, 7.3). */
const DECIDERS = `the requester, ${withArticle(n("Owner"))} or ${withArticle(n("Admin"))}`;
/** The English line; a parked run says what its recorded failure card says. */
function line(r: RunState): string {
  const c = lineCode(r);
  if ("rootCause" in c && c.rootCause) return `The ${n("Architect")} is looking for the reason the same thing keeps failing.`;
  if ("turn" in c && c.turn) return `The ${n(c.turn)} ${TURN_LINE[c.turn]}`;
  switch (c.stage) {
    case "applying": return c.product ? "Applying the decision: putting the plan's documents in the project." : `Applying the decision: ${APPLYING[c.effect]}.`;
    case "intake": return "The Orchestrator is reading the request.";
    case "triage": return "The Orchestrator is deciding if this is a small change, by written rules.";
    case "planning": return c.piece ? PIECE_LINE[c.piece] : c.replanning ? `The ${n("Planner")} is rewriting the plan.` : `The ${n("Planner")} is writing the plan and the acceptance tests.`;
    // All of them from the start, so an escalation adds no one to name; the same for the final approval below.
    case "g1": return `Waiting on ${DECIDERS} to approve the plan.`;
    case "needsInput": return `Waiting on ${DECIDERS} to answer the question.`;
    case "building": return c.reworks ? `The ${n("Builder")} is reworking the code (rework ${c.reworks}).` : `The ${n("Builder")} is writing the code.`;
    case "ci": return "The automatic checks are running: the project's checks and tests.";
    case "qa": return `The ${n("QA")} is checking the change against the acceptance tests.`;
    case "verified": return "Waiting for the final approval: whether the work goes into the app.";
    case "merged": return c.push ? pushText(c.push.key, c.push.vars) : c.product ? "The product plan is approved; its documents are in the project." : "Added to the app after final approval.";
    case "staging": return c.ready ? "The Orchestrator is starting the test server and checking its health." : "The Orchestrator is checking the deploy settings and keys before the test server starts.";
    case "g3": return `Waiting on ${DECIDERS} for release approval: release, hold or cancel.`;
    case "releasing": return c.rollingBack ? "Production was not healthy: the Orchestrator is putting the previous version back." : "The Orchestrator is releasing to production and checking its health.";
    case "live": return c.rollingBack ? "The Orchestrator is rolling production back to the previous version." : "Live in production.";
    // True for a first release too: with no version before it, production is stopped, not put back.
    case "rolledBack": return "Rolled back: this release was taken out of production.";
    case "parked": {
      const card = [...r.log].reverse().find((e) => e.card)?.card;
      const who = c.by === "Admin" ? `the ${n(c.by)}` : withArticle(n(c.by));
      return `Paused: ${card?.what ?? "a limit or condition stopped the run."} Waiting on ${who}.`;
    }
    case "rejected":
      if (!c.closed) return "Rejected at a gate.";
      return c.afterRelease ? "Closed with the rollback unfinished: check production." : c.afterMerge ? "Closed after the change was added to the app, without a release." : "Closed without adding anything to the app.";
    case "killed": return "Stopped by the kill switch.";
  }
}

/** `now`: add when the last event happened, so a quiet run still says what it waits on and since when. */
export function statusLine(r: RunState, now?: number): string {
  const last = r.log.at(-1)?.at ?? r.at;
  return now == null ? line(r) : `${line(r)} Last event ${ago(Math.max(0, now - last))} ago.`;
}
