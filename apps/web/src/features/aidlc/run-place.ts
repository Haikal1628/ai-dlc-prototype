import { AGENTS, assigned, type Agent, type RunState, type Stage } from "@starterkit/shared/aidlc/run";

/**
 * Where a run's work stands when its own fields no longer say: the stepper, the role rail and the network read the run
 * through `placed`, so they agree. Everything here comes from the run or its log, nothing is assumed:
 * - parked, rejected or killed while a question was open: the stage that asked it (`resume`), not "needs input";
 * - killed while parked, which overwrites the stage it was parked at: the last stage the log entered;
 * - rejected or killed, which drops whose turn it was: the first agent of that stage without its result in the log;
 * - a recorded run, which keeps only its log: the path and the agent list as the log wrote them.
 */
const ENTERS: readonly [RegExp, Stage][] = [
  [/^(Live|Roll back asked)$/, "live"], [/^G3 released$/, "releasing"], [/^Waiting for G3$/, "g3"], [/^Deploy readiness checked$/, "staging"],
  [/^Merged$/, "merged"], [/^Verified PR/, "verified"], [/^CI green$/, "qa"], [/^((Fix|Code and self-tests) pushed|Synced with main)/, "ci"],
  [/^(Retry at high effort|Rework \d|G1 approved|Replan ready|G2: rework requested \()/, "building"],
  [/^(Replan \d|Manual replan|Rerouted to|Moved to the full path|G1: changes requested|Triage: full)/, "planning"],
  [/^Triage: light/, "building"], [/^Waiting for G1$/, "g1"],
];
/** The last stage the log entered, with the entry that did; null for a log with none. */
function entered(r: RunState): { stage: Stage; i: number } | null {
  for (let i = r.log.length - 1; i >= 0; i--) {
    const title = r.log[i]!.title;
    if (title === "Blocking question for the Owner" && r.resume) return { stage: r.resume, i };
    const hit = ENTERS.find(([re]) => re.test(title));
    if (hit) return { stage: hit[1], i };
  }
  return null;
}
/** The agents of a working stage in order, by what started it: a retry goes straight to its last one, a replan to the first. */
function agentsFrom(stage: Stage, title: string): readonly Agent[] {
  if (stage === "planning") return /^(Replan|Manual replan)/.test(title) ? ["Planner"] : /^G1:/.test(title) ? ["Planner", "Architect"] : ["BusinessAnalyst", "Planner", "Architect"];
  if (stage === "building") return title === "G1 approved" ? ["Designer", "TestAutomation", "Builder"] : ["Builder"];
  return stage === "qa" ? ["Security", "QA"] : [];
}
const RESULT = /(ready|no blocking finding)$/;

export function placed(run: RunState): RunState {
  const listed = run.roster ? undefined : run.log.findLast((e) => e.roster)?.roster;
  const path = run.triage ? undefined : run.log.reduce<"light" | "full" | null>((p, e) =>
    /^Triage: (light|full) path/.test(e.title) ? (e.title.startsWith("Triage: light") ? "light" : "full") : /^(Rerouted to|Moved to) the full path/.test(e.title) ? "full" : p, null);
  const r: RunState = { ...run, ...(listed ? { roster: listed } : {}), ...(path ? { triage: { path, risk: "Medium", rule: "" } } : {}) };
  if (r.stage !== "parked" && r.stage !== "rejected" && r.stage !== "killed") return r;
  const last = entered(r);
  const from = r.from === "needsInput" ? r.resume ?? r.from : r.from === "parked" ? last?.stage ?? r.from : r.from;
  if (r.turn || !last || last.stage !== from) return { ...r, from };
  const done = new Set(r.log.slice(last.i + 1).filter((e) => RESULT.test(e.title)).map((e) => e.actor));
  const turn = agentsFrom(last.stage, r.log[last.i]!.title).find((a) => assigned(r, a) && !done.has(a));
  return { ...r, from, ...(turn ? { turn } : {}) };
}
/** A recorded run as the network shows it: nothing moves and no one is waited on; it stands where its log ends. */
export function recordedAt(run: RunState): RunState {
  if (["merged", "live", "rolledBack", "rejected", "killed"].includes(run.stage)) return run;
  return { ...run, stage: "killed", from: run.stage === "intake" ? entered(run)?.stage ?? "intake" : run.stage };
}

/** The agents of today (PRD 1.06): six. */
export const SIX: readonly Agent[] = AGENTS.filter((a) => a !== "BusinessAnalyst" && a !== "TestAutomation");
/** The two retired roles and who does their job since PRD 1.06: an old run may still have one at work. */
export const TOOK_OVER = { BusinessAnalyst: "Planner", TestAutomation: "Builder" } as const satisfies Partial<Record<Agent, Agent>>;
