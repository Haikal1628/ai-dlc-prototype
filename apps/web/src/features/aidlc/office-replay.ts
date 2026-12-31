import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { ENDED_STAGES, assigned, designsFirst, failureCard, limits, steps, turnOf, type ParkCause, type Policy, type Risk, type RunState, type Stage } from "@starterkit/shared/aidlc/run";
import { isDemo } from "./detail-model";
import type { OfficeFrom } from "./office-steady";
import { takenBack } from "./office-story";
import { RESULT, agentsFrom, entered, placeKnown, stood } from "./run-place";

/**
 * The replay of a whole request in the 3D office (PRD §12.12.9, decided 17 Dec 2026): the run as it stood at each of its
 * steps, read back from its own log and nothing else, one scene per step and per agent. The office then draws a scene as it
 * draws a run now, and plays the hand-overs that are new in it (office-story.ts). The last scene is the run itself.
 */
export interface Moment { run: RunState; log: readonly RunEvent[] }

/** Only a request that is over or paused is replayed, once all of its log is here: a gap would leave out a scene unsaid. */
export const replayable = (run: RunState, recorded: boolean): boolean =>
  (recorded || run.stage === "parked" || ENDED_STAGES.includes(run.stage)) && placeKnown(run, recorded);

const CAUSES: Record<ParkCause, true> = {
  ciLimit: true, qaLimit: true, reworkRequestLimit: true, inconclusive: true, blocked: true, g1Timeout: true, gate: true, questionTimeout: true, g2Timeout: true, budget: true,
  changed: true, mergeConflict: true, stepCostLimit: true, stopped: true, repoMissing: true, liveOff: true, killSwitch: true, projectNotLive: true, stepFailed: true,
  deployNotReady: true, stagingUnhealthy: true, rollbackFailed: true,
};
/** Why it was paused, from the sentence its failure card keeps for each cause; null when the log has no card. */
const causeOf = (run: RunState, what: string | undefined): ParkCause | null =>
  what ? (Object.keys(CAUSES) as ParkCause[]).find((c) => failureCard({ ...run, stage: "parked", parkCause: c }, "")?.what === what) ?? null : null;

const lastAt = (log: readonly RunEvent[], re: RegExp) => log.findLastIndex((e) => re.test(e.title));
const START = {
  stage: "intake", from: null, resume: null, turn: null, triage: null, roster: null, question: null, parkCause: null, blockedBy: null, applying: null, verdict: null, synced: null, preview: null,
  ci: 0, reworks: 0, replans: 0, replanning: false, escalated: false, closed: false,
} as const satisfies Partial<RunState>;

/** The run as it stood after these events (`log`, oldest first), its counters and agent list included. Null before its first step, and
 * while a step only waits to be closed, its last agent done: nobody has a turn then. */
function runAt(run: RunState, log: readonly RunEvent[], o: { listed: boolean; question: RunEvent | undefined }): RunState | null {
  const r: RunState = { ...run, ...START, roster: o.listed ? null : run.roster, log: [...log] as RunState["log"] };
  let agreed = false;
  for (const { title, text, roster } of log) {
    const way = /^Triage: (light|full) path, risk (High|Medium|Low)/.exec(title), n = /^(CI failed \(|Rework |G2: rework requested \(|Replan )(\d+)(?=[/)]|$)/.exec(title);
    if (way) r.triage = { path: way[1] as "light" | "full", risk: way[2] as Risk, rule: text.replace(/ (Next: System Analyst|System Analyst and G1 are skipped)[\s\S]*$/, "") };
    else if (/^(Rerouted to|Moved to) the full path$/.test(title)) r.triage = run.triage?.path === "full" ? run.triage : { path: "full", risk: r.triage?.risk ?? "Medium", rule: "" };
    if (roster) r.roster = roster;
    if (n) r[n[1]!.startsWith("CI") ? "ci" : n[1] === "Replan " ? "replans" : "reworks"] = Number(n[2]);
    if (title === "G1 approved") agreed = true;
    else if (/^(Waiting for G1|G1: changes requested|G1 approval not applied)$/.test(title)) agreed = false;
    if (/^(Run resumed|Manual replan)$/.test(title) && text.startsWith("Limits reset")) Object.assign(r, { ci: 0, reworks: 0, replans: title === "Manual replan" && agreed ? 1 : 0 });
  }
  const last = entered(r);
  if (!last) return null;
  const done = new Set(log.slice(last.i + 1).filter((e) => RESULT.test(e.title)).map((e) => e.actor));
  r.stage = last.stage;
  const turns = agentsFrom(last.stage, log[last.i]!.title, designsFirst(r));
  r.turn = turns.find((a) => !done.has(a) && assigned(r, a)) ?? null;
  if (last.stage === "verified" && lastAt(log, /^(G2 approved|Merging after the sync)$/) > Math.max(last.i, lastAt(log, /^G2 approval not applied$/))) r.applying = { kind: "merge", sha: null, by: "" };
  const asked = lastAt(log, /^Blocking question for the Owner$/), open = asked > last.i && asked > lastAt(log, /^Question answered$/);
  if (open) {
    const e = log[asked]!;
    r.resume = last.stage; r.stage = "needsInput";
    r.question = e === o.question && run.question ? run.question : { text: /^"([\s\S]*)" The run waits/.exec(e.text)?.[1] ?? e.text, options: [], blocking: true };
  }
  const paused = lastAt(log, /^Run parked$/);
  if (paused > Math.max(last.i, lastAt(log, /^(Run resumed|Manual replan)$/))) {
    r.parkCause = causeOf(run, log[paused]!.card?.what);
    r.from = r.stage; r.stage = "parked";
    if (r.parkCause === "blocked") r.blockedBy = run.blockedBy;
  }
  if (r.stage === last.stage && turns.length && !r.turn) return null;
  return r;
}

const FIRST: readonly Stage[] = ["intake", "triage"];
/** What makes another scene: another step, another agent's turn in it, a decision taken, or the release taken back. */
const sceneOf = (r: RunState): string =>
  [FIRST.includes(r.stage) ? "triage" : r.stage, r.stage === "parked" ? r.from : turnOf(r), r.applying?.kind === "merge", takenBack(r.log)].join();
/** The last word of a request that ended before its release. */
const OVER = /^(G[12] rejected|Parked run closed|Kill switch|Area not found)$/;

export function replayOf(run: RunState, recorded: boolean, events: readonly RunEvent[]): Moment[] {
  const log = [...events].sort((a, b) => a.seq - b.seq).filter((e) => !isDemo(e));
  // A closed request that was opened again (PRD 1.38), or whose version was released again (PRD 19.6), did not end there.
  const over = Math.max(lastAt(log, OVER) > lastAt(log, /^(Request reopened|Release asked again)$/) ? lastAt(log, OVER) : -1, -1), end = over < 0 ? log.length : over;
  const listed = log.some((e) => e.roster), question = log.findLast((e) => e.title === "Blocking question for the Owner");
  const out: { key: string; run: RunState; n: number }[] = [], marks: RunEvent[] = [];
  for (let i = 0; i < end; i++) {
    const e = log[i]!, last = out.at(-1);
    // An edit or a command moves no step: it belongs to the scene it happened in.
    if (e.kind === "edit" || e.kind === "command") { if (last) last.n = i + 1; continue; }
    marks.push(e);
    // The agent list is written along with the step it is for: that step is shown once its list is there.
    const r = log[i + 1]?.roster && i + 1 < end ? null : runAt(run, marks, { listed, question });
    if (!r) { if (last) last.n = i + 1; continue; }
    const key = sceneOf(r);
    if (last?.key === key) Object.assign(last, { run: r, n: i + 1 });
    else out.push({ key, run: r, n: i + 1 });
  }
  // It ends as the page shows it now, from the run itself.
  const now = stood(run, recorded), key = sceneOf(now);
  if (out.at(-1)?.key === key) out.pop();
  return [...out.map((x) => { const upTo = log.slice(0, x.n); return { run: { ...x.run, log: upTo as RunState["log"] }, log: upTo }; }), { run: now, log }];
}

/** Whose scene it is where the step's own sentence names another agent, for the log's own sentence on them (`line.turn`). */
export const guestOf = ({ run }: Moment) => {
  const a = turnOf(run);
  return a && a !== "Planner" && a !== "Builder" && a !== "QA" ? a : null;
};

/** A scene as the office reads a run. */
export const replayFrom = ({ run, log }: Moment, policy: Policy): OfficeFrom => ({
  steps: steps(stood(run)), limits: limits(run, policy), net: { run, log, mine: false, recorded: false, policy, newest: true }, applying: run.applying?.kind === "merge" ? "merge" : null,
});
