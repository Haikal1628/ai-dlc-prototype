import { describe, expect, it } from "vitest";
import { EVENT_TITLES } from "./event-titles";
import { mayPushAgain, needsPush, PUSH_TEXT, pushEntry, pushOf, pushOutcome, pushText } from "./source-push";

const merged = { actor: "Orchestrator" as const, title: EVENT_TITLES.merged, text: "Merged into main as abc1234.", at: 1 };
const vars = { source: "D:/work/app", sha: "abc1234", app: "App" };

describe("sending a merge to the project's source (F-A5)", () => {
  it("every outcome fills its values and reads back to the same key and values", () => {
    for (const key of Object.keys(PUSH_TEXT) as (keyof typeof PUSH_TEXT)[]) {
      const text = pushText(key, vars);
      expect(text).not.toContain("{");
      expect(pushOf(text)?.key).toBe(key);
    }
    expect(pushOf(pushText("sent", vars))).toEqual({ key: "sent", vars: { source: "D:/work/app", sha: "abc1234" } });
    expect(pushOf("Something else")).toBeNull();
  });

  it("an outcome's entry: sent and reached are Pushed, GitHub off is Not sent, the rest Push failed; the commit is its version", () => {
    expect(pushEntry("sent", vars, 5, "f".repeat(40))).toMatchObject({ actor: "Orchestrator", title: EVENT_TITLES.pushed, at: 5, version: "f".repeat(40) });
    expect(pushEntry("reached", vars, 5).title).toBe(EVENT_TITLES.pushed);
    expect(pushEntry("githubOff", vars, 5).title).toBe(EVENT_TITLES.pushOff);
    expect(pushEntry("moved", vars, 5).title).toBe(EVENT_TITLES.pushFailed);
  });

  it("a merge with no outcome after it needs a send; one with an outcome doesn't; a run never merged doesn't", () => {
    expect(needsPush([merged])).toBe(true);
    expect(needsPush([merged, pushEntry("sent", vars, 2)])).toBe(false);
    expect(needsPush([merged, pushEntry("dirty", vars, 2)])).toBe(false);
    expect(needsPush([{ ...merged, title: "G2 approved" }])).toBe(false);
    // An outcome of an earlier merge is not this merge's.
    expect(needsPush([merged, pushEntry("sent", vars, 2), { ...merged, at: 3 }])).toBe(true);
  });

  it("the outcome is the last one after the merge; send again only after one that didn't reach the source", () => {
    const log = [merged, pushEntry("dirty", vars, 2), pushEntry("moved", vars, 3)];
    expect(pushOutcome(log)?.key).toBe("moved");
    expect(mayPushAgain(log)).toBe(true);
    expect(mayPushAgain([merged, pushEntry("githubOff", vars, 2)])).toBe(true);
    expect(mayPushAgain([merged, pushEntry("reached", vars, 2)])).toBe(false);
    expect(mayPushAgain([merged])).toBe(false);
  });
});

describe("the merged request's Result words", () => {
  it("say whether the merge reached the source; with no line yet they stay 'Merged after G2.'", async () => {
    const { lineCode, statusLine } = await import("./status");
    const { newRun } = await import("./run");
    const run = { ...newRun({ id: 1, title: "t", text: "t", requester: "r", at: 0 }), stage: "merged" as const, applying: null };
    expect(lineCode({ ...run, log: [merged] })).toEqual({ stage: "merged" });
    const sent = { ...run, log: [merged, pushEntry("sent", vars, 2)] };
    expect(lineCode(sent)).toEqual({ stage: "merged", push: { key: "sent", vars: { source: "D:/work/app", sha: "abc1234" } } });
    expect(statusLine(sent, 2).startsWith("Merged and sent to D:/work/app as abc1234.")).toBe(true);
    expect(statusLine({ ...run, log: [merged] }, 2).startsWith("Merged after G2.")).toBe(true);
  });
});
