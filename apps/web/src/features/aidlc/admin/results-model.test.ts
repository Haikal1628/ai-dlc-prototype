import { describe, expect, it } from "vitest";
import type { AdminResultsDto } from "@starterkit/shared/contracts/aidlc-admin";
import { getT } from "../i18n";
import { GOALS, goalRows, projectRows, proofRows, resultCards } from "./results-model";

const t = getT("en");
const empty: AdminResultsDto["total"] = { runs: 0, settled: 0, delivered: 0, cost: 0, costLowerBound: false, cvd: null, approved: { asIs: 0, oneRound: 0 }, pass3: { tasks: 0, passed: 0, triesPassed: 0 }, falsePass: { missed: 0, labelled: 0 }, waitMinutes: null };

describe("Insights / Results cards (Q9)", () => {
  it("counts read X of Y, never a percentage; cost in dollars; waiting in minutes", () => {
    const cards = resultCards(t, { ...empty, runs: 7, settled: 5, delivered: 3, cost: 9, cvd: 3, pass3: { tasks: 2, passed: 1, triesPassed: 5 }, falsePass: { missed: 1, labelled: 4 }, waitMinutes: 42.4 });
    expect(cards.map((c) => c.value)).toEqual(["3 of 5", "$3.00", "1 of 2", "1 of 4", "42 min"]);
    expect(cards.map((c) => c.caption)).toEqual(["Of the requests that ended", "Counts failed tries too", "Same request run 3 times, all passed", "A person checked its approvals", "Waiting on people, per finished change"]);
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

// PRD §11.1: the goals Alvien set on 19 Dec 2026, next to the numbers they are about.
describe("the goals of the trial (P11)", () => {
  type M = AdminResultsDto["total"];
  const row = (m: Partial<M>, key: (typeof GOALS)[number], lang: "en" | "id" = "en") => goalRows(getT(lang), { ...empty, ...m }).find((r) => r.key === key)!;
  it("every goal says its number and how far the range is", () => {
    const rows = goalRows(t, { ...empty, runs: 12, settled: 10, delivered: 10, cost: 30, cvd: 3, approved: { asIs: 6, oneRound: 7 }, pass3: { tasks: 10, passed: 3, triesPassed: 21 }, falsePass: { missed: 1, labelled: 20 }, waitMinutes: 42 });
    expect(rows.map((r) => [r.key, r.state])).toEqual([
      ["asIs", "reached"], ["oneRound", "notReached"], ["cost", "reached"], ["oneTry", "reached"], ["allTries", "notReached"], ["missed", "reached"], ["wrongFail", "notMeasured"], ["wait", "notSet"],
    ]);
    expect(rows[0]?.text).toBe("At least 6 of 10 finished requests are approved without asking for changes. In this range: 6 of 10.");
    expect(rows[2]?.text).toBe("$13 at most, failed tries included. In this range: $3.00.");
    expect(rows[3]?.text).toContain("In this range: 21 of 30.");
    expect(rows[7]?.text).toBe("The team sets this goal after the first 10 requests. In this range: 42 min.");
  });
  it("the edge of each goal counts as reached, one short of it doesn't", () => {
    expect(row({ settled: 10, approved: { asIs: 5, oneRound: 8 } }, "asIs").state).toBe("notReached");
    expect(row({ settled: 10, approved: { asIs: 5, oneRound: 8 } }, "oneRound").state).toBe("reached");
    expect(row({ delivered: 10, cvd: 13 }, "cost").state).toBe("reached");
    expect(row({ delivered: 10, cvd: 13.01 }, "cost").state).toBe("notReached");
    expect(row({ pass3: { tasks: 20, passed: 7, triesPassed: 41 } }, "allTries").state).toBe("reached");
    expect(row({ pass3: { tasks: 20, passed: 6, triesPassed: 42 } }, "allTries").state).toBe("notReached");
    expect(row({ pass3: { tasks: 20, passed: 7, triesPassed: 41 } }, "oneTry").state).toBe("notReached");
    expect(row({ falsePass: { missed: 2, labelled: 39 } }, "missed").state).toBe("notReached");
    expect(row({ falsePass: { missed: 2, labelled: 40 } }, "missed").state).toBe("reached");
  });
  it("too few results judge no goal, however good or bad they look", () => {
    expect(row({ settled: 9, approved: { asIs: 9, oneRound: 9 } }, "asIs").state).toBe("early");
    expect(row({ settled: 9, approved: { asIs: 0, oneRound: 0 } }, "oneRound").state).toBe("early");
    expect(row({ delivered: 9, cvd: 40 }, "cost").state).toBe("early");
    expect(row({ pass3: { tasks: 9, passed: 9, triesPassed: 27 } }, "allTries").state).toBe("early");
    expect(row({ falsePass: { missed: 0, labelled: 19 } }, "missed").state).toBe("early");
  });
  it("nothing to count is said in words, never 0 of 0", () => {
    for (const r of goalRows(t, { ...empty, runs: 1 })) expect(r.text).not.toMatch(/0 of 0|null|NaN/);
    expect(row({ runs: 1 }, "asIs").text).toContain("Nothing counts in this range yet.");
  });
  it("a cost that is only a floor never reaches the goal, and still breaks it", () => {
    expect(row({ delivered: 10, cvd: 3, costLowerBound: true }, "cost")).toMatchObject({ state: "early", text: "$13 at most, failed tries included. In this range: at least $3.00, a step's cost was lost." });
    expect(row({ delivered: 10, cvd: 14, costLowerBound: true }, "cost").state).toBe("notReached");
  });
  it("reads in Indonesian", () => {
    expect(row({ settled: 10, approved: { asIs: 6, oneRound: 7 } }, "asIs", "id").text).toBe("Minimal 6 dari 10 request yang berakhir disetujui tanpa minta perubahan. Di rentang ini: 6 dari 10.");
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
