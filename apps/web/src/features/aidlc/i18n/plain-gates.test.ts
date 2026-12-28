// Plain words for the three decisions in every sentence a person reads (design, 23 Dec 2026): plan approval, final
// approval, release approval; "the plan" for the Goal Baseline. Event titles too (B9): the recorded title stays in the log,
// so old runs still parse, and a screen says it in these words.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EVENT_TEXTS } from "@starterkit/shared/aidlc/event-texts";
import { ACTOR_NAMES } from "@starterkit/shared/aidlc/names";
import { ACTION_LABEL } from "@starterkit/shared/audit";
import { en } from "./en";
import { id } from "./id";
import { LOG_WORDS, ROSTER_WORDS } from "./log";
import { technical } from "./technical.test-util";

const CODE = /\bG[123]\b|Goal Baseline/;
// evidence.baseline: plain words first, the technical name in brackets (Alvien, 2026-12-17; components/cards.test.ts).
const KEPT = (k: string) => k === "evidence.baseline";
const coded = (m: Record<string, string>) => Object.entries(m).filter(([k, v]) => !KEPT(k) && CODE.test(v)).map(([k]) => k);

describe("no gate codes in what people read", () => {
  it("fixture: a sentence and an event title with G2 are caught, the plan's own name in brackets is not", () => {
    expect(coded({ "line.x": "Merged after G2.", "title.g2Approved": "G2 approved", "evidence.baseline": "The plan (Goal Baseline)", "a.b": "The plan" })).toEqual(["line.x", "title.g2Approved"]);
  });
  it("English", () => expect(coded(en)).toEqual([]));
  it("Indonesian", () => expect(coded(id)).toEqual([]));
});

/** What the Activity tab shows of a run's log: its own words, else the recorded sentence. */
const logShown = (lang: "en" | "id") => ({
  ...Object.fromEntries(Object.entries(EVENT_TEXTS).map(([k, text]) => [k, LOG_WORDS[k as keyof typeof LOG_WORDS]?.[lang] ?? text])),
  ...Object.fromEntries(Object.entries(ROSTER_WORDS).map(([k, w]) => [`roster.${k}`, w[lang]])),
});

describe("no technical words in what people read", () => {
  it("fixture: each word is caught in both languages; a value to fill in, the name in brackets and the verb run are not", () => {
    expect(technical({ a: "CI is running.", b: "Moved to the full path", c: "Rework 1 of 2", d: "Close this run?", e: "Merged", f: "The checks run now.", g: "Waits for #{run}.", h: "Automatic checks (CI)" }, "en")).toEqual(["a", "b", "c", "d", "e"]);
    expect(technical({ a: "Putaran CI", b: "Jalur ringan", c: "rework 1", d: "Tutup run ini?", e: "Di-merge", f: "Pemeriksaan berjalan", g: "Menunggu #{run}.", h: "Penilaian agent QA (verdict)" }, "id")).toEqual(["a", "b", "c", "d", "e"]);
  });
  for (const [lang, m] of [["en", en], ["id", id]] as const) {
    it(`the site's words (${lang})`, () => expect(technical(m, lang)).toEqual([]));
    it(`a run's log as shown (${lang})`, () => expect(technical(logShown(lang), lang)).toEqual([]));
    it(`the names of who works (${lang})`, () => expect(technical(Object.fromEntries(Object.entries(ACTOR_NAMES).map(([k, n]) => [k, n[lang]])), lang)).toEqual([]));
  }
  it("the activity log's names of AI-DLC changes", () => expect(technical(Object.fromEntries(Object.entries(ACTION_LABEL).filter(([k]) => k.startsWith("aidlc."))), "en")).toEqual([]));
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
