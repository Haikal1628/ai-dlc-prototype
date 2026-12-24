import { describe, expect, it } from "vitest";
import type { AdminResultsDto } from "@starterkit/shared/contracts/aidlc-admin";
import { getT } from "../i18n";
import { projectRows, proofRows, resultCards } from "./results-model";

const t = getT("en");
const empty: AdminResultsDto["total"] = { runs: 0, settled: 0, delivered: 0, cost: 0, costLowerBound: false, cvd: null, pass3: { tasks: 0, passed: 0 }, falsePass: { missed: 0, labelled: 0 }, waitMinutes: null };

describe("Insights / Results cards (Q9)", () => {
  it("counts read X of Y, never a percentage; cost in dollars; waiting in minutes", () => {
    const cards = resultCards(t, { ...empty, runs: 7, settled: 5, delivered: 3, cost: 9, cvd: 3, pass3: { tasks: 2, passed: 1 }, falsePass: { missed: 1, labelled: 4 }, waitMinutes: 42.4 });
    expect(cards.map((c) => c.value)).toEqual(["3 of 5", "$3.00", "1 of 2", "1 of 4", "42 min"]);
    expect(cards.map((c) => c.caption)).toEqual(["Goal not set yet", "Counts failed tries too", "Same request run 3 times, all passed", "A person checked its approvals", "Waiting on people, per finished change"]);
    expect(cards.every((c) => c.code.length > 0)).toBe(true);
  });
  it("a measure with nothing to count says so in words, never a zero", () => {
    const cards = resultCards(t, { ...empty, runs: 2 });
    expect(cards.map((c) => c.value)).toEqual([null, null, null, null, null]);
    expect(cards[0]?.caption).toBe("No request finished in this range");
  });
  it("a wait under a minute reads under 1 min, never 0 min (design, 24 s on the recorded run)", () => {
    expect(resultCards(t, { ...empty, runs: 1, waitMinutes: 0.4 })[4]?.value).toBe("under 1 min");
    expect(resultCards(t, { ...empty, runs: 1, waitMinutes: 0 })[4]?.value).toBe("under 1 min");
    expect(resultCards(t, { ...empty, runs: 1, waitMinutes: 1.2 })[4]?.value).toBe("1 min");
    expect(resultCards(getT("id"), { ...empty, runs: 1, waitMinutes: 0.4 })[4]?.value).toBe("< 1 mnt");
  });
  it("a lost step cost says the cost is a floor", () => {
    expect(resultCards(t, { ...empty, runs: 1, settled: 1, delivered: 1, cvd: 2, costLowerBound: true })[1]?.caption).toBe("At least this: a step's cost was lost");
  });
});

describe("By project rows", () => {
  it("names the step that waits longest with its share; empty measures read None yet", () => {
    const rows = projectRows(t, [
      { ...empty, runs: 1, projectId: "p1", name: "Alpha", waitLongest: { step: "finalApproval", share: 0.625 } },
      { ...empty, runs: 4, settled: 2, delivered: 2, cvd: 1.5, waitMinutes: 10, projectId: "p2", name: "Beta", waitLongest: null },
    ]);
    expect(rows[0]).toMatchObject({ requests: "1 request", made: "None yet", cost: "None yet", wait: "None yet", longest: { label: "Waiting for final approval", share: 0.625 } });
    expect(projectRows(t, [{ ...empty, runs: 1, projectId: "p3", name: "Gamma", waitLongest: { step: "releaseApproval", share: 0.5 } }])[0]?.longest?.label).toBe("Release approval");
    expect(rows[1]).toMatchObject({ requests: "4 requests", made: "2 of 2", cost: "$1.50", wait: "10 min", longest: null });
  });
});

describe("the proof layers (PRD §11.2, F-B5)", () => {
  it("L1 to L3 are not recorded in the app and say what they need; L4 counts the live pilot", () => {
    const rows = proofRows(t, { runs: 5, settled: 3, delivered: 2 });
    expect(rows.map((r) => [r.key, r.state])).toEqual([["L1", "notRecorded"], ["L2", "notRecorded"], ["L3", "notRecorded"], ["L4", "recorded"]]);
    expect(rows[1]?.text).toContain("30 to 50 real tasks");
    expect(rows[3]?.text).toBe("5 requests sent in this range: 2 added to the app, 1 stopped, 2 still going.");
  });
  it("no live request: L4 says so, one request reads in the singular", () => {
    expect(proofRows(t, { runs: 0, settled: 0, delivered: 0 })[3]).toMatchObject({ state: "empty", text: "No real request was sent in this range." });
    expect(proofRows(t, { runs: 1, settled: 1, delivered: 1 })[3]?.text).toMatch(/^1 request sent/);
  });
});
