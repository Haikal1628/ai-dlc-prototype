import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { AGENTS, assigned, designsFirst, type Actor, type Agent, type RunState, type Stage } from "@starterkit/shared/aidlc/run";

/**
 * Where a run's work stands when its own fields no longer say. The run page's stepper, its numbers, the role rail, the
 * network, the 3D office and See the work ask here (`stood`, or `placed` without a recorded run) before they read the
 * shared `steps`; the lists of requests still read the run as it is. The one place of this correction: once the shared
 * `steps` finds these places itself, it can go. Everything here comes from the run or its log, nothing is assumed:
 * - parked, rejected or killed while a question was open: the stage that asked it (`resume`), not "needs input";
 * - killed while parked before the engine kept the stage it was parked at: the last stage the log entered, a person's resume
 *   included when the log says what it had parked for;
 * - rejected or killed, which drops whose turn it was: the first agent of that stage without its result in the log;
 * - a recorded run, which keeps only its log: the path, the agent list and the step it ends at as the log wrote them; a log
 *   that does not say where it ended has no place (`placeKnown`), and the page says that instead of claiming one.
 */
const ENTERS: readonly [RegExp, Stage][] = [
  [/^(Live|Roll back asked)$/, "live"], [/^G3 released$/, "releasing"], [/^Waiting for G3$/, "g3"], [/^Deploy readiness checked$/, "staging"],
  [/^Merged$/, "merged"], [/^Verified PR/, "verified"], [/^CI green(, app not tried)?$/, "qa"], [/^App tried$/, "merged"], [/^(App checked again$|(Fix|Code and self-tests) pushed|Synced with main)/, "ci"],
  [/^(Retry at high effort|The Software Engineer tries again|Rework \d|G1 approved|Replan ready|G2: rework requested \()/, "building"],
  [/^(Replan \d|Manual replan|Rerouted to|Moved to the full path|G1: changes requested|Triage: full)/, "planning"],
  [/^Triage: light/, "building"], [/^Waiting for G1$/, "g1"], [/^Request snapshot taken$/, "triage"], [/^Request sent$/, "intake"],
];
/**
 * Where "Run resumed" went on, from what the run had parked for (its failure card's fixed sentence, run.ts `WHAT`): a
 * stopped check goes back to the Software Engineer, a decision that no longer held is checked or decided again; anything
 * else, also a park the log does not explain, goes on where it stopped.
 */
const TO_BUILD = /^(The project's tests kept failing in CI|QA did not pass the change within|The Approver asked for more reworks|QA cannot go on without|The gate refused|This change clashes with)/;
function resumedAt(from: Stage, what: string | undefined): Stage {
  if (what && TO_BUILD.test(what)) return from === "planning" ? from : "building";
  return what === "Changed after the decision." ? (from === "verified" ? "ci" : "g1") : from;
}
/** The last stage the log entered (its first `end` entries), with the entry that did; null for a log with none. */
export function entered(r: RunState, end = r.log.length): { stage: Stage; i: number } | null {
  for (let i = end - 1; i >= 0; i--) {
    const title = r.log[i]!.title;
    if (title === "Run resumed") {
      const before = entered(r, i);
      const to = before && resumedAt(before.stage, r.log.slice(0, i).findLast((e) => e.title === "Run parked")?.card?.what);
      return to && to !== before.stage ? { stage: to, i } : before;
    }
    // Checked again without the tools: it stands where it stood when that was asked.
    if (title === "App still not tried") return entered(r, r.log.slice(0, i).findLastIndex((e) => e.title === "App checked again"));
    if (title === "Blocking question for the Owner" && r.resume) return { stage: r.resume, i };
    const hit = ENTERS.find(([re]) => re.test(title));
    if (hit) return { stage: hit[1], i };
  }
  return null;
}
/** The agents of a working stage in order, by what started it: a retry goes straight to its last one, a replan to the first (a
 * person's new plan for one G1 never approved is reviewed too). */
export function agentsFrom(stage: Stage, title: string, first: boolean): readonly Agent[] {
  const design: readonly Agent[] = ["Designer"], [before, after] = first ? [design, []] : [[], design];
  if (stage === "planning") return /^Replan/.test(title) ? ["Planner"] : /^(G1:|Manual replan)/.test(title) ? ["Planner", "Architect", ...before] : ["BusinessAnalyst", "Planner", "Architect", ...before];
  if (stage === "building") return title === "G1 approved" ? [...after, "TestAutomation", "Builder"] : ["Builder"];
  return stage === "qa" ? ["Security", "QA"] : [];
}
export const RESULT = /(ready|no blocking finding)$/;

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
  const turn = agentsFrom(last.stage, r.log[last.i]!.title, designsFirst(r)).find((a) => assigned(r, a) && !done.has(a));
  return { ...r, from, ...(turn ? { turn } : {}) };
}
/** The stages each agent and the checks work in: a later word of one from elsewhere says the log moved on unnamed. */
const WORKS: Partial<Record<Actor, Stage>> = {
  BusinessAnalyst: "planning", Planner: "planning", Architect: "planning", Designer: "building", TestAutomation: "building", Builder: "building", CI: "ci", Security: "qa", QA: "qa",
};
/** A merged, live or rolled back recorded run needs no place: every step it had is behind it. */
const OVER: readonly Stage[] = ["merged", "live", "rolledBack"];
/** The stage a recorded run's log ends in, or null when the log does not prove one. */
function endedAt(run: RunState): Stage | null {
  const last = entered(run);
  return last && run.log.slice(last.i + 1).every((e) => !WORKS[e.actor] || WORKS[e.actor] === last.stage) ? last.stage : null;
}
/**
 * A recorded run as the page shows it: nothing moves and no one is waited on; it stands where its log ends. Its own stage
 * and `from` do not say that: the API sends "recorded" for a log that ends between two waits, and an import has no `from`.
 */
function recordedAt(run: RunState): RunState {
  if (OVER.includes(run.stage)) return run;
  const from = endedAt(run);
  // A person's later word (a review) hides that it was merged; the log still says so.
  if (from === "merged") return { ...run, stage: "merged" };
  return { ...run, stage: run.stage === "rejected" ? "rejected" : "killed", from };
}
/** Whether the page may say where the run stands: always, but for a recorded run whose log does not prove it. */
export const placeKnown = (run: RunState, recorded: boolean): boolean => !recorded || OVER.includes(run.stage) || endedAt(run) !== null;
/** A run imported before its log kept the agent list: the list as its events have it. */
export function withRoster(run: RunState, events: readonly RunEvent[]): RunState {
  if (run.roster || run.log.some((e) => e.roster)) return run;
  const roster = events.findLast((e) => e.roster)?.roster;
  return roster ? { ...run, roster } : run;
}
/** The run at the step it really stands at, for everything that shows it; `recorded`: only its log was kept. */
export const stood = (run: RunState, recorded = false): RunState => placed(recorded ? recordedAt(run) : run);

/** The agents of today (PRD 1.06): six. */
export const SIX: readonly Agent[] = AGENTS.filter((a) => a !== "BusinessAnalyst" && a !== "TestAutomation");
/** The two retired roles and who does their job since PRD 1.06: an old run may still have one at work. */
export { TOOK_OVER } from "@starterkit/shared/aidlc/desks";
