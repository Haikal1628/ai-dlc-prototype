import { describe, expect, it } from "vitest";
import { EVENT_TITLES } from "./event-titles";
import { mayPushAgain, needsPush, PUSH_TEXT, pushEntry, pushOf, pushOutcome, pushText, SEND_DAYS, sendLeft } from "./source-push";

const merged = { actor: "Orchestrator" as const, title: EVENT_TITLES.merged, text: "Merged into main as abc1234.", at: 1 };
const vars = { source: "D:/work/app", sha: "abc1234", app: "App", copy: "D:/repos/app", owner: "acme", who: "Ana Kusuma" };

describe("sending a merge to the project's source (F-A5)", () => {
  it("every outcome fills its values and reads back to the same key and values", () => {
    for (const key of Object.keys(PUSH_TEXT) as (keyof typeof PUSH_TEXT)[]) {
      const text = pushText(key, vars);
      expect(text).not.toContain("{");
      expect(pushOf(text)?.key).toBe(key);
    }
    expect(pushOf(pushText("sent", vars))).toEqual({ key: "sent", vars: { source: "D:/work/app", sha: "abc1234" } });
    expect(pushOf("Something else")).toBeNull();
    // A source whose path holds " as " still reads back as reached, not sent (review M7): a sha is hex only.
    const odd = { ...vars, source: "D:/work as is/app" };
    expect(pushOf(pushText("reached", odd))).toEqual({ key: "reached", vars: { source: "D:/work as is/app", sha: "abc1234" } });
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

  it("a merge that asks whether to push needs a person; a held one was decided, and can still be pushed", () => {
    const asking = [merged, pushEntry("asking", vars, 2)], held = [...asking, pushEntry("held", { ...vars, who: "Ana" }, 3)];
    expect([asking, held].map((l) => needsPush(l))).toEqual([false, false]);
    expect([asking, held].map((l) => mayPushAgain(l))).toEqual([true, true]);
    expect([asking, held].map((l) => sendLeft(l, "https://github.com/a/b", 1, 5))).toEqual(["failed", null]);
    expect(pushOutcome(held)).toMatchObject({ key: "held", vars: { who: "Ana" } });
  });

  it("what is left: on its way until its first outcome, a person's once a send failed, nothing once it arrived or there is nowhere to send", () => {
    const D = 86_400_000, left = (log: Parameters<typeof sendLeft>[0], source: string | null = "D:/work/app", now = 5) => sendLeft(log, source, 1, now);
    expect(left([merged])).toBe("due");
    for (const key of ["dirty", "moved", "unreachable", "noCopy"] as const) expect(left([merged, pushEntry(key, vars, 2)]), key).toBe("failed");
    // A server setting or an owner in the way: no second try changes it, so nothing is asked of a person here.
    for (const key of ["sent", "reached", "githubOff", "noAccess"] as const) expect(left([merged, pushEntry(key, vars, 2)]), key).toBeNull();
    expect(left([merged], null)).toBeNull();
    expect(left([{ ...merged, title: "G2 approved" }])).toBeNull();
    // A merge from before this was built has no outcome and never gets one: the server looks back as many days as this.
    expect([left([merged], undefined, 1 + SEND_DAYS * D - 1), left([merged], undefined, 1 + SEND_DAYS * D)]).toEqual(["due", null]);
  });
});

describe("the merged request's Result words", () => {
  it("say whether the merge reached the source; with no line yet they stay 'Added to the app after final approval.'", async () => {
    const { lineCode, statusLine } = await import("./status");
    const { newRun } = await import("./run");
    const run = { ...newRun({ id: 1, title: "t", text: "t", requester: "r", at: 0 }), stage: "merged" as const, applying: null };
    expect(lineCode({ ...run, log: [merged] })).toEqual({ stage: "merged" });
    const sent = { ...run, log: [merged, pushEntry("sent", vars, 2)] };
    expect(lineCode(sent)).toEqual({ stage: "merged", push: { key: "sent", vars: { source: "D:/work/app", sha: "abc1234" } } });
    expect(statusLine(sent, 2).startsWith("Merged and sent to D:/work/app as abc1234.")).toBe(true);
    expect(statusLine({ ...run, log: [merged] }, 2).startsWith("Added to the app after final approval.")).toBe(true);
  });
});

describe("taking the source's changes into the project's main (ff only)", () => {
  it("each line reads back to its key and values; its title is Took changes from the source", async () => {
    const { TAKE_TEXT, takeEntry, takeOf } = await import("./source-push");
    for (const key of Object.keys(TAKE_TEXT) as (keyof typeof TAKE_TEXT)[]) {
      const e = takeEntry(key, { source: "D:/work/app", n: "3", app: "App" }, 9);
      expect(e.title).toBe(EVENT_TITLES.tookSource);
      expect(e.text).not.toContain("{");
      expect(takeOf(e.text)?.key).toBe(key);
    }
  });

  it("changes to the project's settings taken during a run ask the final approval again after the checks", async () => {
    const { settingsAskedAgain } = await import("./source-push");
    const { newRun, mergeAfterSync } = await import("./run");
    const base = { ...newRun({ id: 1, title: "t", text: "t", requester: "r", at: 0 }), stage: "verified" as const, verdict: "PASS" as const, reviewSha: "b".repeat(40) };
    const synced = { ...base, synced: { sha: "a".repeat(40), by: "Owen", overlap: [] as string[] } };
    const asked = settingsAskedAgain(synced);
    expect(asked.synced?.overlap).toEqual([".aidlc/project.json"]);
    expect(mergeAfterSync(asked, 1).applying).toBeFalsy();
    expect(mergeAfterSync(synced, 1).applying?.kind).toBe("merge");
    // Not synced, or already listed: unchanged.
    expect(settingsAskedAgain(base)).toBe(base);
    expect(settingsAskedAgain(asked)).toBe(asked);
  });

  it("'moved' names the copy to pull from, quoted when it has a space", () => {
    const text = pushText("moved", { source: "D:/work/app", copy: "\"D:/my repos/app\"", app: "App" });
    expect(text).toContain("git pull \"D:/my repos/app\" main");
    expect(pushOf(text)?.vars.copy).toBe("\"D:/my repos/app\"");
  });
});
