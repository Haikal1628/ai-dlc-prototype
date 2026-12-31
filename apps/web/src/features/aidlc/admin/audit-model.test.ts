import { describe, expect, it } from "vitest";
import type { AdminDecisionDetailDto, AdminDecisionsDto } from "@starterkit/shared/contracts/aidlc-admin";
import { getT } from "../i18n";
import { auditCards, busiestWeek, decisionSentence, gateName, roleName, SERIES_DOT, seriesName, waitedText, weekSeries, whoLine } from "./audit-model";
import { frontRows } from "./decision-panel";

const t = getT("en");
const zero = { planApproval: 0, finalApproval: 0, question: 0, paused: 0, release: 0, stopped: 0 };
const base: AdminDecisionsDto = {
  weeks: "5w", from: "2026-11-22T17:00:00.000Z", taken: 48, previous: 39, noComment: { without: 6, approvals: 31 }, against: { against: 5, withSuggestion: 38 }, escalated: 2,
  perWeek: [
    { start: "2026-11-18", total: 4, counts: { ...zero, planApproval: 2, question: 1 } },
    { start: "2026-11-25", total: 20, counts: { ...zero, finalApproval: 12, release: 8 } },
  ],
  topDeciders: [], projects: [], people: [],
};

describe("Audit / Run decisions (Q11)", () => {
  it("four cards: the count against the days before (neutral), the two diagnostics as X of Y, and the Admin decisions", () => {
    const cards = auditCards(t, base);
    expect(cards.map((c) => [c.label, c.value, c.caption])).toEqual([
      ["Decisions taken", "48", undefined],
      ["Approved without a comment", "6 of 31", "A sign of quick clicking, not a rule broken"],
      ["Went against the AI's suggestion", "5 of 38", "Decisions that had a suggestion"],
      ["Taken by an Admin after the deadline", "2", "A deadline passed, an Admin decided"],
    ]);
    expect(cards[0]?.lead).toBe("Last 30 days");
    expect(cards[0]?.delta).toEqual({ text: "+9 on the 30 before", direction: "up", good: null });
    expect(auditCards(t, { ...base, previous: 50 })[0]?.delta).toEqual({ text: "\u22122 on the 30 before", direction: "down", good: null });
  });
  it("nothing to count is said in words, never a zero of zero", () => {
    const cards = auditCards(t, { ...base, taken: 0, previous: 0, noComment: { without: 0, approvals: 0 }, against: { against: 0, withSuggestion: 0 } });
    expect(cards.map((c) => c.value)).toEqual(["0", "None yet", "None yet", "2"]);
    expect(cards[1]?.caption).toBe("No plan or final approval in these days yet");
    expect(cards[2]?.caption).toBe("No decision had a suggestion yet");
    expect(cards[0]?.delta?.direction).toBe("flat");
  });
  it("the chart's series take the app's own names, Release holding G3 and rollbacks; the busiest week is named", () => {
    // One kind, one colour: the chart's slot (0-based, --chart-N+1) is the table's dot (design: Final approval was orange and teal).
    expect(weekSeries(t, base).map((s) => `bg-chart-${s.slot + 1}`)).toEqual(Object.values(SERIES_DOT));
    expect(weekSeries(t, base).map((s) => [s.label, s.values])).toEqual([
      ["Plan approval", [2, 0]], ["Final approval", [0, 12]], ["Question from the AI", [1, 0]], ["Paused", [0, 0]], ["Release and roll back", [0, 8]], ["Stopped", [0, 0]],
    ]);
    expect(seriesName(t, "release")).toBe("Release and roll back");
    expect(busiestWeek(base)).toEqual({ start: "2026-11-25", total: 20 });
    // A stopped request is a bar too, so the note, the bars and the card count the same decisions (design).
    expect(busiestWeek({ ...base, perWeek: [{ start: "2026-11-18", total: 3, counts: { ...zero, planApproval: 2, stopped: 1 } }] })).toEqual({ start: "2026-11-18", total: 3 });
    expect(busiestWeek({ ...base, perWeek: [{ start: "2026-11-18", total: 0, counts: zero }] })).toBeNull();
  });
  it("a decision's kind, its person's role, and an Admin after the deadline", () => {
    expect(["g1", "g2", "g3", "rollback", "answer", "parked", "kill"].map((g) => gateName(t, g as never))).toEqual([
      "Plan approval", "Final approval", "Release approval", "Roll back", "Question from the AI", "Paused", "Stop this request",
    ]);
    expect([roleName(t, "Owner"), roleName(t, "Approver"), roleName(t, "Tech Lead")]).toEqual(["Product Owner", "Admin", "Tech Lead"]);
    expect(whoLine(t, { role: "Admin", roleNow: false, viaEscalation: true, slaHours: 24 })).toBe("Admin, on behalf after 24 h");
    expect(whoLine(t, { role: "Owner", roleNow: false, viaEscalation: false, slaHours: 24 })).toBe("Product Owner");
    expect(whoLine(t, { role: "Owner", roleNow: true, viaEscalation: false, slaHours: 24 })).toBe("Product Owner (now)");
    expect(whoLine(t, { role: "", roleNow: true, viaEscalation: false, slaHours: 24 })).toBe("");
    // The API names the person (the request's sender), or nothing when the log can't tell: never a guessed Admin.
    expect(whoLine(t, { role: "Requester", roleNow: false, viaEscalation: false, slaHours: 24 })).toBe("Requester");
    expect(whoLine(t, { role: "", roleNow: false, viaEscalation: false, slaHours: 24 })).toBe("");
  });
  it("the wait against the deadline, in hours or under one in minutes", () => {
    expect(waitedText(t, 19 * 3_600_000 + 10 * 60_000, 24)).toBe("19 h of 24 h");
    expect(waitedText(t, 20_000, 24)).toBe("1 min of 24 h");
  });
  it("the panel's rows: checks, review, cost alone (PRD 1.27), the suggestion, the version and the wait; a missing one says so", () => {
    const d = {
      checks: { ci: { green: true, round: 2 }, qa: { met: 4, total: 4 } }, costUsd: 0.42, costLowerBound: false, suggestion: "followed",
      boundTo: "a3f9c12", waitedMs: 3 * 3_600_000, slaHours: 24,
    } as AdminDecisionDetailDto;
    expect(frontRows(t, d).map((r) => [r.label, r.value])).toEqual([
      ["Automatic checks", "Passed, round 2"], ["Independent review", "4 of 4 goals met"], ["Cost by then", "$0.42"],
      ["AI suggestion", "Followed the AI's suggestion"], ["Version decided on", "a3f9c12"], ["Waited for a decision", "3 h of 24 h"],
    ]);
    expect(frontRows(t, { ...d, boundTo: "5e3d1c0a9b8f7e6d5c4b3a291807f6e5d4c3b2a1" })[4]?.value).toBe("5e3d1c0");
    expect(frontRows(t, { ...d, suggestion: "wentAgainst" })[3]?.value).toBe("Didn't follow the AI's suggestion");
    const bare = frontRows(t, { ...d, checks: null, boundTo: null, waitedMs: null, costLowerBound: true, suggestion: "none" });
    expect(bare.map((r) => r.value)).toEqual(["None logged", "None logged", "at least $0.42", "No suggestion", "None logged", "Nothing waited"]);
  });
  it("the panel's sentence names who did what to which request, one per outcome, a plan approval apart", () => {
    const say = (gate: Parameters<typeof decisionSentence>[1]["gate"], outcome: Parameters<typeof decisionSentence>[1]["outcome"]) => decisionSentence(t, { gate, outcome, personName: "Dimas Prakoso", number: 104 });
    expect([
      say("g1", "approved"), say("g2", "approved"), say("g2", "sentBack"), say("g1", "rejected"), say("answer", "answered"), say("parked", "tryAgain"),
      say("parked", "newPlan"), say("parked", "closed"), say("parked", "reopened"), say("g3", "releaseAsked"), say("g3", "released"), say("g3", "held"), say("g3", "cancelled"), say("rollback", "rolledBack"),
      say("kill", "stopped"), say("g2", null),
    ]).toEqual([
      "Dimas Prakoso approved the plan for #104", "Dimas Prakoso approved #104 to be added to the app", "Dimas Prakoso sent #104 back for changes",
      "Dimas Prakoso rejected #104", "Dimas Prakoso answered the AI's question on #104", "Dimas Prakoso had the AI try again on #104",
      "Dimas Prakoso asked for a new plan for #104", "Dimas Prakoso closed #104", "Dimas Prakoso reopened #104", "Dimas Prakoso asked for #104 to be released again", "Dimas Prakoso chose to release #104 to production",
      "Dimas Prakoso held the release of #104", "Dimas Prakoso cancelled the release of #104", "Dimas Prakoso asked for #104 to be rolled back",
      "Dimas Prakoso stopped the AI on #104", "Dimas Prakoso decided on #104",
    ]);
    expect(decisionSentence(getT("id"), { gate: "g1", outcome: "approved", personName: "Dimas Prakoso", number: 104 })).toBe("Dimas Prakoso menyetujui rencana #104");
    // The account was deleted since: the decision stays, and the sentence still names someone (B2).
    expect(decisionSentence(getT("en"), { gate: "g1", outcome: "approved", personName: "", number: 104 })).toBe("Deleted account approved the plan for #104");
  });
});
