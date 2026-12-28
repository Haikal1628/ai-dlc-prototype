import { describe, expect, it } from "vitest";
import { PARK_CAUSES } from "@starterkit/shared/aidlc/run";
import { formatDate } from "@starterkit/ui/lib/format";
import { getT } from "./i18n";
import { agentsWords, careWords, causeWords, gapWords, lastFinishedWords, notLiveWords, plainLineWords, plainStepLabel, roomWords, sizeWords, waitingNames } from "./plain-words";

const en = getT("en"), id = getT("id");
const AT = Date.UTC(2026, 11, 15, 10);

/** PRD 12.4 "Bahasa awam di seluruh halaman": the status sentence names people, never an agent or a gate. */
describe("plainLineWords", () => {
  it("says who decides: you, the others by name, or someone", () => {
    const act = { kind: "wait", act: "finalApproval" } as const;
    expect(plainLineWords(en, act, { you: true, names: [] }, null)).toBe("Waiting for you to give final approval.");
    expect(plainLineWords(en, act, { you: true, names: ["Sari"] }, null)).toBe("Waiting for you or Sari to give final approval.");
    expect(plainLineWords(en, act, { you: false, names: ["Dimas", "Sari"] }, null)).toBe("Waiting for Dimas or Sari to give final approval.");
    expect(plainLineWords(en, act, { you: false, names: ["Dimas", "Sari", "Eko", "Reza"] }, null)).toBe("Waiting for Dimas, Sari or 2 others to give final approval.");
    expect(plainLineWords(en, act, { you: false, names: ["Dimas", "Eko", "Reza"] }, null)).toBe("Waiting for Dimas, Eko or 1 other to give final approval.");
    expect(plainLineWords(en, act, null, null)).toBe("Waiting for someone to give final approval.");
    expect(plainLineWords(en, { kind: "wait", act: "planApproval" }, { you: false, names: ["Owen"] }, null)).toBe("Waiting for Owen to give plan approval.");
    expect(plainLineWords(en, { kind: "wait", act: "answer" }, { you: true, names: [] }, null)).toBe("Waiting for you to answer a question.");
  });
  it("the work in progress, without naming an agent", () => {
    expect(plainLineWords(en, { kind: "sorting" }, null, null)).toBe("Sorting the request: deciding if it is a small change.");
    expect(plainLineWords(en, { kind: "planning", rewriting: false }, null, null)).toBe("The AI is writing the plan.");
    expect(plainLineWords(en, { kind: "fixing", attempt: 1, of: 2 }, null, null)).toBe("The AI is fixing a problem found by the checks (attempt 1 of 2).");
    expect(plainLineWords(en, { kind: "checks" }, null, null)).toBe("Running the automatic checks.");
    for (const s of [en, id]) for (const k of ["sorting", "building", "checks", "review"] as const) expect(plainLineWords(s, { kind: k }, null, null)).not.toMatch(/Orchestrator|Builder|QA|CI|G1|G2|Merged|Parked/);
  });
  it("the end: added on a date, rejected at which approval and by whom, stopped by whom", () => {
    expect(plainLineWords(en, { kind: "added", at: AT }, null, null)).toBe(`Added to the app on ${formatDate(AT)}.`);
    expect(plainLineWords(en, { kind: "rejected", at: "finalApproval" }, null, "Dimas")).toBe("Rejected at final approval by Dimas.");
    expect(plainLineWords(en, { kind: "rejected", at: "planApproval" }, null, null)).toBe("Rejected at plan approval.");
    expect(plainLineWords(en, { kind: "stopped" }, null, "Ana")).toBe("Stopped with the kill switch by Ana.");
    expect(plainLineWords(en, { kind: "closed" }, null, null)).toBe("Closed without adding it to the app.");
  });
  it("paused: the cause in plain words, then who decides", () => {
    expect(plainLineWords(en, { kind: "paused", cause: "budget" }, { you: false, names: ["Ana"] }, null)).toBe("Paused: the budget for this request is used up. Ana decides.");
    expect(plainLineWords(en, { kind: "paused", cause: "budget" }, { you: true, names: [] }, null)).toBe("Paused: the budget for this request is used up. You decide.");
    expect(plainLineWords(en, { kind: "paused", cause: "budget" }, { you: true, names: ["Ana"] }, null)).toBe("Paused: the budget for this request is used up. You or Ana decide.");
    expect(plainLineWords(en, { kind: "paused", cause: "killSwitch" }, null, null)).toBe("Paused: the project's kill switch is on.");
    expect(plainLineWords(en, { kind: "paused", cause: null }, null, null)).toBe("Paused: something stopped the work.");
  });
  it("every pause cause has plain words in both languages, and Indonesian is not English", () => {
    for (const c of PARK_CAUSES) {
      expect(causeWords(en, c), c).not.toMatch(/CI|QA|G1|G2|Orchestrator|Builder/);
      expect(causeWords(id, c), c).not.toBe(causeWords(en, c));
    }
    expect(plainLineWords(id, { kind: "wait", act: "finalApproval" }, { you: true, names: [] }, null)).not.toBe(plainLineWords(en, { kind: "wait", act: "finalApproval" }, { you: true, names: [] }, null));
  });
});

describe("plainStepLabel (the words under the six-step bar)", () => {
  it("names the step it is on, marks the small-change path, and says Done at the end", () => {
    const steps = (s: string[]) => ["request", "plan", "planApproval", "build", "finalApproval", "added"].map((key, i) => ({ key, state: s[i] })) as never;
    expect(plainStepLabel(en, steps(["done", "done", "done", "done", "current", "todo"]))).toBe("Final approval");
    expect(plainStepLabel(en, steps(["done", "skipped", "skipped", "current", "todo", "todo"]))).toBe("Build and check (small change)");
    expect(plainStepLabel(en, steps(["done", "skipped", "skipped", "stopped", "todo", "todo"]))).toBe("Paused at Build and check (small change)");
    expect(plainStepLabel(en, steps(["done", "done", "ended", "todo", "todo", "todo"]))).toBe("Stopped at Plan approval");
    expect(plainStepLabel(en, steps(["done", "done", "done", "done", "done", "done"]))).toBe("Done");
  });
});

describe("the project Requests tab's words (PRD 0.37)", () => {
  it("size: small or larger change; nothing before the request is sorted", () => {
    expect(sizeWords(en, "small")).toBe("Small change");
    expect(sizeWords(en, "larger")).toBe("Larger change");
    expect(sizeWords(en, null)).toBe("");
    expect(sizeWords(id, "small")).toBe("Perubahan kecil");
  });
  it("extra care names what the request touches, by category or by path", () => {
    expect(careWords(en, { category: "payments" })).toBe("Needs extra care: payments");
    expect(careWords(en, { category: "personalData" })).toBe("Needs extra care: personal data");
    expect(careWords(en, { path: "migrations" })).toBe("Needs extra care: it touches migrations");
    expect(careWords(en, {})).toBe("Needs extra care");
  });
  it("waiting on: you first, then the others by name; nobody is empty", () => {
    expect(waitingNames(en, { you: true, names: ["Dimas", "Sari"] })).toBe("You, Dimas, Sari");
    expect(waitingNames(en, { you: false, names: ["Rina"] })).toBe("Rina");
    expect(waitingNames(en, null)).toBe("");
    expect(waitingNames(en, { you: true, names: ["A", "B", "C", "D"] }, 3)).toBe("You, A, B, 2 others");
    expect(waitingNames(en, { you: true, names: ["A", "B", "C"] }, 3)).toBe("You, A, B, C");
    expect(waitingNames(id, { you: true, names: [] })).toBe("Anda");
  });
  it("room used: check rounds and what the run spent, no cap (PRD 1.27); an unknown step's cost says at least", () => {
    expect(roomWords(en, { used: 1, max: 2 }, { usd: 0.62, lowerBound: false })).toBe("Checks 1/2, $0.62");
    expect(roomWords(en, { used: 0, max: 2 }, { usd: 0, lowerBound: false })).toBe("Nothing used yet");
    expect(roomWords(en, { used: 2, max: 2 }, { usd: 1, lowerBound: true })).toBe("Checks 2/2, at least $1.00");
    expect(roomWords(id, { used: 1, max: 2 }, { usd: 0.62, lowerBound: false })).toBe("Pemeriksaan 1/2, biaya $0.62");
  });
});

describe("agentsWords (the project header and the Projects list, PRD 0.37)", () => {
  it("how many requests the AI is on and how many wait for a person; nothing running when neither", () => {
    expect(agentsWords(en, 2, 1)).toBe("2 with an agent · 1 waiting for a person");
    expect(agentsWords(en, 1, 0)).toBe("1 with an agent");
    expect(agentsWords(en, 0, 3)).toBe("3 waiting for a person");
    expect(agentsWords(en, 0, 0)).toBe("Nothing running");
    expect(agentsWords(id, 2, 1)).toBe("2 dikerjakan agent · 1 menunggu orang");
  });
});

describe("the Projects list's words (PRD 0.37)", () => {
  it("below the minimum team says a Product Owner is missing (PRD 0.78: the only rule left)", () => {
    expect(gapWords(en, { code: "owner", owners: 0, approvers: 2 })).toBe("Needs a Product Owner");
    expect(gapWords(id, { code: "owner", owners: 0, approvers: 0 })).toBe("Butuh Product Owner");
  });
  it("the last finished request: its title and how it ended, with the date", () => {
    const at = formatDate(AT);
    expect(lastFinishedWords(en, { number: 7, title: "Late fee email", stage: "merged", at: AT })).toBe(`Late fee email, added ${at}`);
    expect(lastFinishedWords(en, { number: 7, title: "Late fee email", stage: "rejected", at: AT })).toBe(`Late fee email, rejected ${at}`);
    expect(lastFinishedWords(en, { number: 7, title: "Late fee email", stage: "killed", at: AT })).toBe(`Late fee email, stopped ${at}`);
    // A released request ended well: never "stopped" (PRD 8.6).
    expect(lastFinishedWords(en, { number: 7, title: "Late fee email", stage: "live", at: AT })).toBe(`Late fee email, released ${at}`);
    expect(lastFinishedWords(en, { number: 7, title: "Late fee email", stage: "rolledBack", at: AT })).toBe(`Late fee email, rolled back ${at}`);
    expect(lastFinishedWords(en, null)).toBe("Nothing finished yet");
  });
});

describe("notLiveWords (the warning over the members, PRD 12.4)", () => {
  const RULE = "New requests can't start in this project. It needs at least 1 Product Owner.";
  it("says the rule, what the project has, what to add, and that running work carries on; no Tech Lead count (PRD 0.78)", () => {
    expect(notLiveWords(en, { code: "owner", owners: 0, approvers: 2 })).toBe(`${RULE} It has no Product Owner. Add a Product Owner to fix this. Work already running carries on.`);
    expect(notLiveWords(en, { code: "owner", owners: 0, approvers: 0 })).not.toMatch(/Tech Lead|approves their own/);
  });
});
