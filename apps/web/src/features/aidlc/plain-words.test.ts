import { describe, expect, it } from "vitest";
import { PARK_CAUSES } from "@starterkit/shared/aidlc/run";
import { formatDate } from "@starterkit/ui/lib/format";
import { getT } from "./i18n";
import { causeWords, plainLineWords, plainStepLabel } from "./plain-words";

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
    expect(plainStepLabel(en, steps(["done", "skipped", "skipped", "current", "todo", "todo"]))).toBe("Build and check · small change");
    expect(plainStepLabel(en, steps(["done", "skipped", "skipped", "stopped", "todo", "todo"]))).toBe("Paused at Build and check · small change");
    expect(plainStepLabel(en, steps(["done", "done", "ended", "todo", "todo", "todo"]))).toBe("Stopped at Plan approval");
    expect(plainStepLabel(en, steps(["done", "done", "done", "done", "done", "done"]))).toBe("Done");
  });
});
