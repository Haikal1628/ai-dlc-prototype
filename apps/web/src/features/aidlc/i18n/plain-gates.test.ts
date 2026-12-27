// Plain words for the three decisions in every sentence a person reads (design, 23 Dec 2026): plan approval, final
// approval, release approval; "the plan" for the Goal Baseline. Event titles too (B9): the recorded title stays in the log,
// so old runs still parse, and a screen says it in these words. Kept: the Help glossary's entries for the names.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { en } from "./en";
import { id } from "./id";

const CODE = /\bG[123]\b|Goal Baseline/;
// evidence.baseline: plain words first, the technical name in brackets (Alvien, 2026-12-17; components/cards.test.ts).
const KEPT = (k: string) => /^help\.(term|def)\.g[123]$/.test(k) || k === "evidence.baseline";
const coded = (m: Record<string, string>) => Object.entries(m).filter(([k, v]) => !KEPT(k) && CODE.test(v)).map(([k]) => k);

describe("no gate codes in what people read", () => {
  it("fixture: a sentence and an event title with G2 are caught, the glossary is not", () => {
    expect(coded({ "line.x": "Merged after G2.", "title.g2Approved": "G2 approved", "help.term.g2": "G2", "a.b": "The plan" })).toEqual(["line.x", "title.g2Approved"]);
  });
  it("English", () => expect(coded(en)).toEqual([]));
  it("Indonesian", () => expect(coded(id)).toEqual([]));
});

// The triage rule is recorded in English (triage() in packages/shared); the screens that show it read it in the page's
// language: the New request check step through ruleWords, the Flow's step sentence through storedText (stored-text.ts).
describe("the triage rule reaches the screen in the page's words", () => {
  const src = (f: string) => readFileSync(join(__dirname, "..", f), "utf8");
  it("the New request check step", () => {
    expect(src("new-request-dialog.tsx")).not.toMatch(/\{read\.rule\}/);
    expect(src("new-request-dialog.tsx")).toMatch(/ruleWords\(t, read\.rule\)/);
  });
  it("the Flow's step sentence", () => {
    expect(src("components/flow-stepper.tsx")).not.toMatch(/>\{row\.sentence\}/);
    expect(src("components/flow-stepper.tsx")).toMatch(/<StoredSentence text=\{row\.sentence\} \/>/);
    expect(src("components/stored-sentence.tsx")).toMatch(/storedText/);
  });
});
