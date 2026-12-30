import {
  buildReady, ciResult, decideG1, decideG2, decideG3, decideRollback, deployReadiness, designReady, effectApplied, intakeDone, newRun, planReady, productionChecked, qaResult, reviewReady,
  rosterUpdate, securityResult, stagingChecked, steps, triaged, withReviewSha,
  type ConditionalAgent, type RunState, type Viewer,
} from "@starterkit/shared/aidlc/run";
import { makeEvent, toEvents, type RunEvent } from "@starterkit/shared/aidlc/events";
import { networkOfRun } from "./network";
import { officeOf } from "./office-model";
import { storyOf, takenBack, type Story } from "./office-story";
import { stood } from "./run-place";

/** A run's life for the office's tests: the states are made by run.ts, the hand-overs as engine.ts writes them. */
export const PO: Viewer = { person: "rina", role: "Owner" }, ADMIN: Viewer = { person: "dimas", role: "Approver" };
export const M = { cost: 0.01, ms: 1000 }, SEV = { Low: 0, Medium: 0, High: 0, Critical: 0 };
const ALL: ConditionalAgent[] = ["Architect", "Designer", "Security"];
export const start = (title = "Add a date filter", text = "New filter") => triaged(intakeDone(newRun({ id: 7, title, text, requester: "rina", at: 0, roles: ALL }), 1), 2);
export const atG1 = () => reviewReady(planReady(rosterUpdate(start(), "Designer", true, 3), 3, M), 4, M);
/** A new app that works with Figma: its screens are designed before the plan is approved. */
export const firstDrawn = () => designReady(atG1first(), 5, M);
const atG1first = () => reviewReady(planReady(rosterUpdate({ ...start(), designFirst: true }, "Designer", true, 3), 3, M), 4, M);
export const firstMerged = () => { const b = effectApplied(decideG1(firstDrawn(), PO, "approve", "", 6)!, { kind: "lock", sha: "a".repeat(40) }, 6), g = ciResult(rosterUpdate(buildReady(b, 8, M), "Security", true, 9), true, 9, 100);
  return effectApplied(decideG2(qaResult(securityResult(g, SEV, 10, M), "PASS", 11, M), ADMIN, "approve", "", 12)!, { kind: "merge", sha: "b".repeat(40) }, 13, { deploy: false }); };
export const FIRST: readonly Hand[] = [[/^Goal Baseline/, "Planner", "Architect"], [/^Architecture review/, "Architect", "Designer"], [/^Acceptance tests locked/, "Designer", "Builder"], [/^CI green/, "Builder", "Security"], [/^Security review/, "Security", "QA"]];
export const designing = () => effectApplied(decideG1(atG1(), PO, "approve", "", 5)!, { kind: "lock", sha: "a".repeat(40) }, 6);
export const building = () => designReady(designing(), 7, M);
export const atCi = () => buildReady(building(), 8, M);
export const green = () => ciResult(rosterUpdate(atCi(), "Security", true, 9), true, 9, 100);
export const atQa = () => securityResult(green(), SEV, 10, M);
export const verified = () => qaResult(atQa(), "PASS", 11, M);
export const merged = () => effectApplied(decideG2(verified(), ADMIN, "approve", "", 12)!, { kind: "merge", sha: "b".repeat(40) }, 13, { deploy: false });
/** A project with a deploy: released and live, then asked back, then the version before it put back. */
const health = (target: "staging" | "production") => ({ target, url: "http://127.0.0.1:4801/health", status: 200, ms: 8, ok: true, checks: 2 });
export const atG3 = () => {
  const main = effectApplied(decideG2(withReviewSha(verified(), "c".repeat(40)), ADMIN, "approve", "", 12)!, { kind: "merge", sha: "b".repeat(40) }, 13, { deploy: true });
  return stagingChecked(deployReadiness(main, { config: true, secrets: [] }, 14), health("staging"), 15);
};
export const live = () => productionChecked(decideG3(atG3(), PO, "release", "", 16)!, health("production"), 17);
export const askedBack = () => decideRollback(live(), PO, "Wrong totals.", 18)!;
export const rolledBack = () => effectApplied(askedBack(), { kind: "rollback", sha: "e".repeat(40) }, 19);

export type Hand = readonly [after: RegExp, from: string, to: string];
export const FULL: readonly Hand[] = [
  [/^Goal Baseline/, "Planner", "Architect"], [/^Acceptance tests locked/, "Architect", "Designer"], [/^Screen design ready/, "Designer", "Builder"],
  [/^CI green/, "Builder", "Security"], [/^Security review/, "Security", "QA"],
];
/** The log with the hand-over events of the engine, each after the event it follows. */
export const logOf = (r: RunState, hands: readonly Hand[] = FULL): RunEvent[] => {
  const left = [...hands], out: RunEvent[] = [];
  for (const e of toEvents(r)) {
    out.push(e);
    const i = left.findIndex(([re]) => re.test(e.title));
    if (i < 0) continue;
    const [, from, to] = left.splice(i, 1)[0]!;
    out.push(makeEvent({ run: r.id, seq: 0, at: e.at, actor: "Orchestrator", kind: "step", title: "Work handed over", text: "", policyVersion: "p", handoff: { from: from as "QA", to: to as "QA", artifacts: [] } }));
  }
  return out.map((e, i) => ({ ...e, seq: i + 1 }));
};
export const tell = (r: RunState, hands?: readonly Hand[]) => {
  const log = logOf(r, hands), net = networkOfRun(r), scene = officeOf(steps(stood(r)), net, { parkCause: r.parkCause, back: takenBack(log) });
  return { log, net, scene, story: storyOf(log, { scene, designer: true }) };
};
export const moves = (s: Story) => s.beats.flatMap((b) => (b.kind === "carry" ? [`${b.by}>${b.to}`] : [b.kind]));
