import { describe, expect, it } from "vitest";
import { askQuestion, answerQuestion, ciResult, buildReady, decideG1, qaResult, steps, type RunState } from "@starterkit/shared/aidlc/run";
import { ruledBy } from "@starterkit/shared/aidlc/org-policy";
import type { Network } from "./network";
import { networkFrom, type RunNetwork } from "./run-network";
import { officeOf } from "./office-model";
import { replayFrom, replayOf, replayable } from "./office-replay";
import { FIRST, M, PO, askedBack, atCi, atG1, atQa, building, firstMerged, live, logOf, merged, rolledBack, verified } from "./office-story.test-util";
import { stood } from "./run-place";

/** The replay of a whole request (PRD §12.12): made by run.ts step by step, then read back from the log alone. */
const policy = ruledBy({ ci: 2, rework: 2, replan: 1 });
const scenes = (r: RunState) => replayOf(r, false, logOf(r)).map((m) => {
  const from = replayFrom(m, policy) as { steps: ReturnType<typeof steps>; limits: Parameters<typeof networkFrom>[2]; net: Network | RunNetwork; applying: "merge" | null };
  return { ...m, scene: officeOf(from.steps, networkFrom(from.net, from.steps, from.limits), { applying: from.applying, parkCause: m.run.parkCause }) };
});
const stages = (r: RunState) => scenes(r).map((x) => x.scene.stage);
const pass = (r: RunState) => qaResult(r, "PASS", 11, M);

describe("which requests can be replayed", () => {
  it("one that is over or paused, and a recorded one; not one still under way", () => {
    expect([merged(), live(), rolledBack(), decideG1(atG1(), PO, "reject", "No.", 5)!].map((r) => replayable(r, false))).toEqual([true, true, true, true]);
    expect([building(), atG1(), verified()].map((r) => replayable(r, false))).toEqual([false, false, false]);
    expect(replayable(qaResult(atQa(), "INCONCLUSIVE", 11, M), false)).toBe(true);
  });
});

describe("the scenes of a request, from its arrival to where it ended", () => {
  it("one per step and per agent, and the last is the run itself", () => {
    const run = merged(), all = scenes(run);
    expect(all.map((x) => x.scene.stage)).toEqual(["gather", "planning", "planning", "g1", "build", "build", "ci", "qa", "qa", "g2", "merge", "done"]);
    expect(all.at(-1)!.run).toEqual(stood(run));
    expect(all.map((x) => x.log.length)).toEqual([...all.map((x) => x.log.length)].sort((a, b) => a - b));
    expect(new Set(all.map((x) => x.log.length)).size).toBe(all.length);
  });
  it("each scene is what the office showed then: the same steps, network and people as the run had", () => {
    const all = scenes(merged()), then = [atG1(), atCi(), verified()];
    for (const r of then) {
      const s = stood(r), net = networkFrom({ run: r, log: logOf(r), mine: false, recorded: false, policy, newest: true }, steps(s), { ci: { used: r.ci, max: 2 }, rework: { used: r.reworks, max: 2 }, replan: { used: r.replans, max: 1 } });
      const want = officeOf(steps(s), net), got = all.find((x) => x.scene.stage === want.stage)!.scene;
      expect({ ...got }, want.stage).toEqual({ ...want });
    }
  });
  it("only agents on the request get a scene, each once", () => {
    const turns = scenes(merged()).filter((x) => ["planning", "building", "qa"].includes(x.run.stage)).map((x) => x.run.turn);
    expect(turns).toEqual(["Planner", "Architect", "Designer", "Builder", "Security", "QA"]);
  });
  it("a new app designed before its plan is approved: the UI/UX Designer's scene comes before the approval, not after", () => {
    const r = firstMerged(), all = replayOf(r, false, logOf(r, FIRST)).map((m) => (m.run.stage === "g1" ? "g1" : m.run.turn)).filter(Boolean);
    expect(all).toEqual(["Planner", "Architect", "Designer", "g1", "Builder", "Security", "QA"]);
  });
  it("a failed check comes back with its round; a question waits for its answer in between", () => {
    const failed = ciResult(atCi(), false, 9, 100), fixed = pass(ciResult(buildReady(failed, 10, M), true, 11, 100));
    const done = replayOf({ ...fixed, stage: "killed", from: "verified" }, false, logOf(fixed)).map((m) => [m.run.stage, m.run.ci]);
    expect(done.filter(([s]) => s === "ci" || s === "building")).toEqual([["building", 0], ["building", 0], ["ci", 1], ["building", 1], ["ci", 1]]);
    const asked = askQuestion(building(), "Builder", { text: "Which date?", options: ["Sent", "Paid"], blocking: true }, 8), going = answerQuestion(asked, PO, "Sent", 9)!;
    const run = qaResult({ ...ciResult(buildReady(going, 10, M), true, 11, 100), turn: "QA" }, "INCONCLUSIVE", 12, M);
    const mid = scenes(run).find((x) => x.run.stage === "needsInput")!;
    expect([mid.scene.stage, mid.scene.asks, mid.run.question?.text]).toEqual(["build", "question", "Which date?"]);
    expect(stages(run).at(-1)).toBe("parked");
  });
  it("a pause in between says why, from its own card, and the way on follows it", () => {
    const run = qaResult(atQa(), "INCONCLUSIVE", 11, M), all = scenes(run);
    expect(all.at(-1)!.run.parkCause).toBe("inconclusive");
    // The same pause, in the middle of a longer log.
    const more = { ...run, stage: "killed" as const, parkCause: null, from: "qa" as const, log: [...run.log, { actor: "Owner" as const, person: "rina", title: "Run resumed", text: "Limits reset by a person.", at: 12 }] };
    expect(replayOf(more, false, logOf(more)).filter((m) => m.run.stage === "parked").map((m) => m.run.parkCause)).toEqual(["inconclusive"]);
  });
  it("closed and opened again, it did not end there: the pause and what came after it are played too", () => {
    const paused = qaResult(atQa(), "INCONCLUSIVE", 11, M), say = (title: string, text: string, at: number) => ({ actor: "Owner" as const, person: "rina", title, text, at });
    const ended = { ...paused, stage: "rejected" as const, closed: true, log: [...paused.log, say("Parked run closed", "Closed without a merge.", 12)] };
    const again = { ...paused, log: [...ended.log, say("Request reopened", "The request is paused again where it was closed.", 13)] };
    expect(replayOf(again, false, logOf(again)).at(-1)!.run.stage).toBe("parked");
    expect(replayOf(again, false, logOf(again)).at(-1)!.log.at(-1)!.title).toBe("Request reopened");
    expect(replayOf(ended, false, logOf(ended)).at(-1)!.log.some((e) => e.title === "Request reopened")).toBe(false);
  });
  it("released, and taken back: the lamp is green before it is red", () => {
    expect(stages(live()).slice(-2)).toEqual(["merge", "done"]);
    const back = replayOf(rolledBack(), false, logOf(rolledBack()));
    expect(back.map((m) => m.run.stage).slice(-3)).toEqual(["live", "live", "rolledBack"]);
    expect(replayable(askedBack(), false)).toBe(true);
  });
  it("only events of the log: every one is in the last scene, in order, and none is made up", () => {
    const log = logOf(merged());
    expect(scenes(merged()).at(-1)!.log).toEqual(log);
    for (const m of scenes(merged())) expect(m.log).toEqual(log.slice(0, m.log.length));
  });
});
