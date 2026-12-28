import { buildReady, ciResult, decideG1, effectApplied, humanReview, intakeDone, newRun, planReady, qaResult, triaged, type ReviewLabel } from "@starterkit/shared/aidlc/run";
import { describe, expect, it } from "vitest";
import { getT } from "./i18n";
import { titleWords } from "./title-words";
import { storedText } from "./stored-text";

// PRD 11.1: the check of QA's result in the request's Activity, in plain words in both languages.
const en = getT("en"), id = getT("id");
const T = 1_800_000_000_000, M = { cost: 0, ms: 1 };
const verified = () => {
  const g1 = planReady(triaged(intakeDone(newRun({ id: 1, title: "Export monthly report to CSV", text: "Admins download it as CSV.", requester: "Rina", at: T }), T), T), T, M);
  const b = effectApplied(decideG1(g1, { person: "Rina", role: "Owner" }, "approve", "", T)!, { kind: "lock", sha: "d".repeat(40) }, T);
  return qaResult(ciResult(buildReady(b, T, M), true, T, 500), "PASS", T, M);
};
const entry = (label: ReviewLabel, blind: boolean, note = "") => humanReview(verified(), { person: "Rina", role: "Approver" }, { label, blind, note, verdictSeq: 9 }, T)!.log.at(-1)!;

describe("a check of QA's result in the activity", () => {
  it("every label, blind or not, reads as a known sentence in both languages: no recorded English left in Indonesian", () => {
    for (const label of ["confirmed", "acGap", "qaMissed", "retracted"] as const) for (const blind of [true, false]) {
      const e = entry(label, blind);
      expect(storedText(en, e.text), `${label} ${blind}`).not.toMatch(/\{\w+\}|undefined/);
      const said = storedText(id, e.text);
      expect(said, `${label} ${blind}`).not.toMatch(/Confirmed|Defect|Retracted|Blind|QA's verdict|No note|\{\w+\}/);
    }
    expect(titleWords(id, "Human review").text).toBe("Ditinjau oleh orang");
  });

  it("keeps what the person wrote as written", () => {
    expect(storedText(id, entry("qaMissed", true, "The CSV has no header row.").text)).toContain("The CSV has no header row.");
  });
});
