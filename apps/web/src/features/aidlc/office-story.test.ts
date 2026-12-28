import { describe, expect, it } from "vitest";
import { askQuestion, buildReady, ciResult, decideParked, gateTimeout, humanReview, qaResult, securityResult, type RunState } from "@starterkit/shared/aidlc/run";
import { getT } from "./i18n";
import { liveWords } from "./live-words";
import { folderTag, playable, releaseNow, storyLines, storyOf, tableWords, takenBack, tellOf, type Beat, type Story } from "./office-story";
import { ADMIN, askedBack, atCi, atG1, atQa, building, designing, FIRST, firstMerged, FULL, green, type Hand, live, M, merged, moves, PO, rolledBack, SEV, start, tell, verified } from "./office-story.test-util";

/** The office's folder through a run's real life (PRD §12.12.4). */
const t = getT("en"), id = getT("id");

describe("storyOf: the folder follows the log", () => {
  it("the whole way of a larger change, from the plan on the table to the archive", () => {
    const { story, log } = tell(merged());
    expect(moves(story)).toEqual([
      "planner>table", // laid down while everyone sits there; the Solution Architect reads it at the same table
      "assign", "architect>architect", "architect>designer", "designer>builder", "builder>rack", "checks", "builder>builder", "builder>security", "security>qa", "qa>table", "qa>qa", "qa>archive",
    ]);
    expect(story.folder).toEqual({ at: "archive", by: "qa" });
    const seqs = story.beats.map((b) => b.seq);
    expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
    for (const b of story.beats) expect(log.some((e) => e.seq === b.seq)).toBe(true);
  });

  it("a new app designed before its plan is approved: the design is made at the table, and only the building is given out", () => {
    const { story } = tell(firstMerged(), FIRST);
    expect(moves(story)).toEqual(["planner>table", "assign", "designer>designer", "designer>builder", "builder>rack", "checks", "builder>builder", "builder>security", "security>qa", "qa>table", "qa>qa", "qa>archive"]);
    expect(story.beats.find((b) => b.kind === "assign")).toMatchObject({ to: ["builder"] });
  });

  it("the giver says their own last line of the log, only where someone takes the folder from them", () => {
    const { story, log } = tell(atQa()), said = storyLines(t, log, story);
    const lines = story.beats.flatMap((b) => (b.kind === "carry" && b.line !== null ? [[b.by, said[b.line]]] : []));
    expect(lines).toEqual([
      ["architect", "Architecture review ready"], ["designer", "Screen design ready"], ["builder", "Code and its own tests handed in"],
      ["security", "Security review: no blocking finding"],
    ]);
    expect(said[story.beats.find((b) => b.kind === "checks")!.seq]).toBe("Automatic checks passed");
  });

  it("work given out: a line to the UI/UX Designer only when they are on the run; a small change goes straight to building", () => {
    const { log, scene } = tell(designing());
    const to = (designer: boolean) => storyOf(log, { scene, designer }).beats.flatMap((b) => (b.kind === "assign" ? [b.to] : []));
    expect(to(true)).toEqual([["designer", "builder"]]);
    expect(to(false)).toEqual([["builder"]]);
    const small = tell(start("Fix a typo", "Wrong label"), []);
    expect(small.scene.light).toBe(true);
    expect(small.story.beats).toEqual([{ kind: "assign", seq: expect.any(Number), to: ["builder"] }]);
    expect(small.story.folder).toBeNull();
  });
});

describe("the branches of the storyboard (§12.12.4)", () => {
  it("rework: the QA Engineer brings the findings to the Software Engineer, with the round on the folder", () => {
    const r = qaResult(atQa(), "FAIL", 11, M);
    const { story, net, scene } = tell(r, [...FULL, [/^Rework 1/, "QA", "Builder"]]);
    expect(moves(story).at(-1)).toBe("qa>builder");
    expect(story.folder).toEqual({ at: "builder", by: "qa" });
    expect(scene.table).toBe("dim"); // never to the round table
    expect(folderTag(t, story, net, { parked: false })).toEqual({ text: "Send-back 1 of 2", tone: "down" });
  });

  it("failed checks: the folder comes back from the rack with its round", () => {
    const { story, net } = tell(ciResult(atCi(), false, 9, 100));
    expect(moves(story).slice(-3)).toEqual(["builder>rack", "checks", "builder>builder"]);
    expect(folderTag(id, story, net, { parked: false })!.tone).toBe("down");
    expect(folderTag(t, story, net, { parked: false })!.text).toMatch(/1 of 2/);
  });

  it("security: findings go back to the Software Engineer, the rest goes on to the QA Engineer", () => {
    const r = securityResult(green(), { ...SEV, High: 1 }, 10, M);
    expect(moves(tell(r, [...FULL.slice(0, 4), [/^Rework 1/, "Security", "Builder"]]).story).at(-1)).toBe("security>builder");
  });

  it("a question calls everyone to the table with the Owner's chair lit; the folder stays where the work is", () => {
    const { story, scene } = tell(askQuestion(building(), "Builder", { text: "Which date?", options: ["Sent", "Paid"], blocking: true }, 8));
    expect(scene).toMatchObject({ chair: "owner", turn: "owner", table: "turn", shelved: false });
    expect(scene.who.builder.place).toBe("table");
    expect(scene.who.qa.place).toBe("table");
    expect(story.folder!.at).toBe("builder");
  });

  it("an unclear review stops the run: the folder goes to the table with the cause, the person's chair lit", () => {
    const { story, scene, net } = tell(qaResult(atQa(), "INCONCLUSIVE", 11, M));
    expect(story.folder).toEqual({ at: "table", by: "qa" });
    expect(scene.chair).not.toBeNull();
    expect(folderTag(t, story, net, { parked: true, cause: "inconclusive" })).toEqual({ text: "The review could not tell whether it works", tone: "wait" });
  });

  it("time out at the plan approval: the folder on the waiting shelf, the chair dark, nobody at the table, still someone's decision", () => {
    const r = gateTimeout(gateTimeout(atG1(), 20), 30);
    expect(r.parkCause).toBe("g1Timeout");
    const { story, scene } = tell(r);
    expect(story.folder).toEqual({ at: "shelf", by: "architect" });
    expect(scene).toMatchObject({ shelved: true, chair: null, table: "dim" });
    expect(scene.turn).not.toBeNull();
    expect(Object.values(scene.who).some((w) => w.place === "table")).toBe(false);
  });

  it("picked up again after a pause: the one at work takes the folder from the table", () => {
    let r = atCi();
    for (let i = 0; i < 9 && r.stage !== "parked"; i++) r = r.stage === "ci" ? ciResult(r, false, 20 + i, 100) : buildReady(r, 20 + i, M);
    expect(tell(r).story.folder!.at).toBe("table");
    const on = decideParked(r, PO, "resume", "", 40) ?? decideParked(r, ADMIN, "resume", "", 40);
    expect(on!.stage).toBe("building");
    expect(tell(on!).story.folder).toEqual({ at: "builder", by: "builder" });
  });

  it("the release lamp turns red once the release is taken back, and only then", () => {
    const l = (...titles: string[]) => titles.map((title) => ({ title }));
    expect(takenBack(l("Merged", "Live"))).toBe(false);
    expect(takenBack(l("Merged", "Live", "Production not healthy", "Rolling back"))).toBe(true);
    expect(takenBack(l("Live", "Rolling back", "Rolled back", "Test server stopped"))).toBe(true);
    expect(takenBack(l("G1 approved"))).toBe(false);
    // The same through run.ts: live, asked back by the Owner, and back on the version before it.
    expect([live(), askedBack(), rolledBack()].map((r) => [r.stage, tell(r).scene.release])).toEqual([["live", "live"], ["live", "back"], ["rolledBack", "back"]]);
    // The lamp's line is about the same event as its colour: asked back by a person, nothing says "Rolling back".
    const says = (r: RunState) => { const x = tell(r); return tellOf(t, r, x.log, x.net, x.scene)!.release?.text; };
    expect(askedBack().log.slice(-2).map((e) => e.title)).toEqual(["Live", "Roll back asked"]);
    expect([merged(), live(), askedBack(), rolledBack()].map(says)).toEqual(["Added to the app", "Live", "Roll back asked", "Rolled back"]);
    // Taking a release back moves no folder: it stays filed.
    expect(tell(rolledBack()).story.folder).toEqual(tell(live()).story.folder);
  });
});

describe("the release lamp once live: how the version in production is doing now (PRD 8.6, §12.12.7a)", () => {
  const NOW = 10_000_000, seen = { ok: true, at: NOW - 60_000, since: NOW - 600_000, why: null, detail: null, restartedAt: null };
  const off = { at: NOW - 300_000, byName: "Rina", reason: "Maintenance" };
  const lamp = (d: Parameters<typeof releaseNow>[1]) => releaseNow(t, d, NOW);
  it("nobody looked, or another version is in production: the log's own word stays", () => {
    expect([lamp(undefined), lamp({}), lamp({ liveCheck: null, liveOff: null })]).toEqual([null, null, null]);
  });
  it("green while it answers, red when it doesn't, dark once a person turned it off; always in the page's own words", () => {
    const bad = { ...seen, ok: false, why: "unhealthy" as const };
    expect(lamp({ liveCheck: seen, liveOff: null })).toMatchObject({ lamp: "live", text: liveWords(t, seen, NOW)!.text });
    expect(lamp({ liveCheck: bad, liveOff: null })).toMatchObject({ lamp: "down", text: liveWords(t, bad, NOW)!.text });
    expect(lamp({ liveCheck: { ...bad, why: "off" }, liveOff: off })).toMatchObject({ lamp: "off", text: "Rina turned the live app off 5 min ago." });
    // Being turned off or on again: not up, by a person's choice.
    expect([lamp({ liveCheck: seen, liveOff: off })!.lamp, lamp({ liveCheck: { ...bad, why: "off" }, liveOff: null })!.lamp]).toEqual(["off", "off"]);
    // Asked, but the worker has not got to it.
    expect([lamp({ liveCheck: { ...seen, at: NOW - 9e6 }, liveOff: off })!.lamp, lamp({ liveCheck: { ...bad, why: "off", at: NOW - 9e6 }, liveOff: null })!.lamp]).toEqual(["off", "off"]);
  });
  it("dark, never red, once nobody has looked for a while: it says since when, whatever the last look found", () => {
    for (const ok of [true, false]) {
      const old = { ...seen, ok, why: ok ? null : "unhealthy" as const, at: NOW - 600_000 };
      expect(lamp({ liveCheck: old, liveOff: null })).toMatchObject({ lamp: "off", text: t("liveNow.stale", { ago: "10 min ago" }) });
    }
  });
  it("the same state keeps its key as time goes, so its line isn't typed again", () => {
    const a = lamp({ liveCheck: seen, liveOff: null })!, b = releaseNow(t, { liveCheck: { ...seen, at: NOW + 60_000 }, liveOff: null }, NOW + 60_000)!;
    expect(b.key).toBe(a.key);
    expect(lamp({ liveCheck: { ...seen, ok: false, why: "failed" }, liveOff: null })!.key).not.toBe(a.key);
  });
});

describe("a person's check of the QA Engineer's result", () => {
  it("given days later it moves nobody, and neither the folder nor its label", () => {
    for (const r of [verified(), merged()]) {
      const checked = humanReview(r, ADMIN, { label: "qaMissed", blind: true, note: "Totals are off." }, 9e8)!;
      const was = tell(r), now = tell(checked);
      expect(now.log).toHaveLength(was.log.length + 1);
      expect({ ...now.story, last: 0 }).toEqual({ ...was.story, last: 0 });
      expect(playable([], now.story, was.story.last)).toEqual({ beats: [], skip: null });
      expect(now.scene).toEqual(was.scene);
      expect(folderTag(t, now.story, now.net, { parked: false })).toEqual(folderTag(t, was.story, was.net, { parked: false }));
    }
  });
});

describe("playable: what is still to show", () => {
  const carry = (seq: number, by: "builder" | "qa" | "security", to: "builder" | "qa" | "rack" | "table" | "security"): Beat => ({ kind: "carry", seq, by, to, line: null });
  const story = (...beats: Beat[]): Story => ({ beats, folder: null, verdict: null, last: 99 });
  it("only what is newer than the last one known", () => {
    expect(playable([], story(carry(1, "builder", "rack"), carry(5, "qa", "table")), 3).beats).toEqual([carry(5, "qa", "table")]);
  });
  it("no stop at the giver's own desk on the way to someone else", () => {
    expect(playable([], story(carry(4, "builder", "builder"), carry(5, "builder", "qa")), 0).beats).toEqual([carry(5, "builder", "qa")]);
    expect(playable([], story(carry(4, "builder", "builder"), carry(5, "qa", "table")), 0).beats).toHaveLength(2);
  });
  it("a long queue keeps its last two walks and says where the folder was left", () => {
    const all = [carry(1, "builder", "rack"), { kind: "checks", seq: 2 } as Beat, carry(3, "builder", "security"), carry(4, "security", "qa"), carry(5, "qa", "table")];
    expect(playable([], story(...all), 0)).toEqual({ beats: all.slice(3), skip: "security" });
  });
});

describe("what lies open on the round table", () => {
  const says = (r: RunState, hands?: readonly Hand[]) => tableWords(t, r, tell(r, hands).scene);
  it("the kind of change and why while the plan is made and approved, then the question asked; nothing at any other time", () => {
    expect(says(atG1())).toEqual({ title: "Larger change", text: expect.stringMatching(/\w/) });
    expect(says(building())).toBeNull();
    expect(says(askQuestion(building(), "Builder", { text: "Which date?", options: ["Sent", "Paid"], blocking: true }, 8))).toEqual({ title: "A question for the Owner", text: "Which date?" });
    // Those two are on the folder's own label.
    expect(says(qaResult(atQa(), "INCONCLUSIVE", 11, M))).toBeNull();
    expect(says(qaResult(atQa(), "PASS", 11, M))).toBeNull();
  });
});
