import { describe, expect, it } from "vitest";
import { askQuestion, intakeDone, newRun, triaged, withSuggestion, type Question } from "./run";

/** A suggested answer on an agent's question (PRD 12.13 item 3, pesanan C2). */
const Q: Question = { text: "Which date format?", options: ["DD/MM/YYYY", "YYYY-MM-DD"], blocking: true };
const WHY = "The report already sorts dates this way.";

describe("withSuggestion", () => {
  it("keeps a suggestion that names an option with a one-line reason", () => {
    expect(withSuggestion({ ...Q, suggested: 1, suggestedWhy: ` ${WHY} `, changesScope: false })).toEqual({ ...Q, suggested: 1, suggestedWhy: WHY });
  });
  it("drops it on a question that changes the scope or a locked test, and when it names no option or gives no reason", () => {
    for (const bad of [{ suggested: 0, suggestedWhy: WHY, changesScope: true }, { suggested: 2, suggestedWhy: WHY }, { suggested: -1, suggestedWhy: WHY },
      { suggested: 0.5, suggestedWhy: WHY }, { suggested: 0 }, { suggested: 0, suggestedWhy: "  " }, { suggested: 0, suggestedWhy: "two\nlines" }, { suggestedWhy: WHY },
      { suggested: 0, suggestedWhy: "abc\u202edef" }, { suggested: 0, suggestedWhy: "one\u2028line" }]) {
      expect(withSuggestion({ ...Q, ...bad } as Question)).toEqual(Q);
    }
    const twins = { ...Q, options: ["Same", "Same"] };
    expect(withSuggestion({ ...twins, suggested: 0, suggestedWhy: WHY })).toEqual(twins);
  });
  it("is applied where the question is stored: the run waits with it, the scope flag is not kept", () => {
    const r = triaged(intakeDone(newRun({ id: 1, title: "Export", text: "CSV.", requester: "Rina", at: 1 }), 1), 1);
    expect(askQuestion(r, "Planner", { ...Q, suggested: 0, suggestedWhy: WHY, changesScope: false }, 2).question).toEqual({ ...Q, suggested: 0, suggestedWhy: WHY });
    expect(askQuestion(r, "Planner", { ...Q, suggested: 0, suggestedWhy: WHY, changesScope: true }, 2).question).toEqual(Q);
    // The log says it too (review C2): the events, not only the record.
    expect(askQuestion(r, "Planner", { ...Q, suggested: 1, suggestedWhy: WHY, changesScope: false }, 2).log.at(-1)!.text).toContain(`AI suggests "YYYY-MM-DD": ${WHY}`);
    expect(askQuestion(r, "Planner", { ...Q, suggested: 1, suggestedWhy: WHY, changesScope: true }, 2).log.at(-1)!.text).not.toContain("AI suggests");
  });
});
