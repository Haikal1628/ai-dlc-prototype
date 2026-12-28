// Plain words for the three decisions in every sentence a person reads (design, 23 Dec 2026): plan approval, final
// approval, release approval; "the plan" for the Goal Baseline. Event titles too (B9): the recorded title stays in the log,
// so old runs still parse, and a screen says it in these words.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { EVENT_TEXTS, type EventTextKey } from "@starterkit/shared/aidlc/event-texts";
import { describe, expect, it } from "vitest";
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

// The two ways a request goes are said as what they mean (teks-ringkas.html part 5, PRD 12.4): a small change goes straight to
// building, a larger one gets a plan first. "Light path" and "full path" stay in the log and the code only.
describe("no path names in what people read", () => {
  const PATH = /\b(light|full)[ -]path\b|\bjalur (ringan|penuh|lengkap)\b/i;
  // A folder's full path on disk is that, not a way a request goes.
  const named = (m: Record<string, string>) => Object.entries(m).filter(([k, v]) => k !== "location.problem.fullPath" && PATH.test(v)).map(([k]) => k);
  it("fixture: both names are caught in both languages, a folder's full path is not", () => {
    expect(named({ "a.b": "Skipped on the light path", "a.c": "Lewat jalur penuh", "location.problem.fullPath": "Enter the folder's full path.", "a.d": "Small change" })).toEqual(["a.b", "a.c"]);
  });
  it("English", () => expect(named(en)).toEqual([]));
  it("Indonesian", () => expect(named(id)).toEqual([]));
  it("the log's sentences, in both languages", () => {
    expect(named(Object.fromEntries(Object.entries(LOG_WORDS).flatMap(([k, w]) => [[`${k}.en`, w.en ?? EVENT_TEXTS[k as EventTextKey]], [`${k}.id`, w.id]])))).toEqual([]);
    expect(named(Object.fromEntries(Object.entries(ROSTER_WORDS).flatMap(([k, w]) => [[`${k}.en`, w.en], [`${k}.id`, w.id]])))).toEqual([]);
  });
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

// One thing, one word (browser check, 28 Dec 2026): Indonesian keeps "Request" (glossary), the first step is Triage, the
// button to an agent's work reads the same everywhere, and a stopped request is "paused" in English.
describe("one thing, one word", () => {
  const OTHER = /^office\.|^action\.approval\.|^error\.|^side\.kill\.onRefused/; // another kind of request, or another session's block
  const has = (w: Record<string, string>, re: RegExp) => Object.keys(w).filter((k) => !OTHER.test(k) && re.test(w[k]!));
  it("Indonesian says request, never permintaan", () => expect(has(id, /permintaan/i)).toEqual([]));
  it("the log's sentences say request too", () => expect(Object.entries(LOG_WORDS).filter(([, w]) => /permintaan/i.test(w.id)).map(([k]) => k)).toEqual([]));
  it("the Triage step and See the work read the same on every screen", () => {
    expect(id["flow.triage"]).toBe(id["step.triage"]);
    expect([id["net.panel.seeWork"], id["flow.seeWork"], id["hshow.see-work.title"]]).toEqual(Array(3).fill(id["home4.seeWork"]));
  });
  it("a paused request is diparkir in Indonesian, never terhenti; every list and Help name it the same", () => {
    expect(has(id, /\bterhenti\b/i)).toEqual([]);
    for (const w of [en, id]) expect(new Set(["home4.kind.parked", "reqs.status.parked", "hword.paused.word"].map((k) => w[k as keyof typeof w])).size).toBe(1);
  });
  it("a finished change goes into the app: masuk ke aplikasi, never ditambahkan nor masuk aplikasi", () => expect(has(id, /ditambahkan ke aplikasi|masuk aplikasi/i)).toEqual([]));
  it("the AI's question has one name: Decisions, Home and the card that asks it", () => {
    for (const w of [en, id]) expect(w["decision.eyebrowQuestion"]).toBe(w["home4.kind.answer"]);
  });
  it("the automatic checks are pengecekan; pemeriksaan is a person's or QA's look at the work, or a server's health", () => {
    const LOOK = /^review\.|^admin\.q\.falsePass|^hword\.(plan|final)Approval|^board\.col\.qa$|^net\.line\.findings$|^what\.stagingUnhealthy$|^action\.report/;
    expect(has(id, /pemeriksaan/i).filter((k) => !LOOK.test(k))).toEqual([]);
    expect(Object.entries(LOG_WORDS).filter(([, w]) => /pemeriksaan otomatis/i.test(w.id)).map(([k]) => k)).toEqual([]);
  });
  it("English says paused, never parked", () => expect(has(en, /\bparked\b/i)).toEqual([]));
  it("the automatic checks, never CI (PRD l.1158); evidence.ci keeps the technical name in brackets", () => {
    for (const w of [en, id]) expect(has(w, /\bCI\b/).filter((k) => k !== "evidence.ci")).toEqual([]);
    expect(Object.entries(LOG_WORDS).filter(([k, w]) => /\bCI\b/.test(`${w.en ?? EVENT_TEXTS[k as EventTextKey]} ${w.id}`)).map(([k]) => k)).toEqual([]);
  });
  it("QA's answer is its result, never a verdict (one word in the check dialog, the log and See the work)", () => {
    const words = (w: Record<string, string>) => Object.fromEntries(Object.entries(w).map(([k, v]) => [k, v.replace(/\{\w+\}/g, "")]));
    // title.qaVerdict in English is the log's own record.
    expect(has(words(en), /verdict/i).filter((k) => k !== "title.qaVerdict")).toEqual([]);
    expect(has(words(id), /verdict/i)).toEqual([]);
    expect(Object.entries(LOG_WORDS).filter(([, w]) => /verdict/i.test(`${w.en ?? ""} ${w.id}`)).map(([k]) => k)).toEqual([]);
  });
  it("a finished change was added to the app, not merged (the English push.* lines are the log's own record)", () => {
    const words = (w: Record<string, string>) => Object.fromEntries(Object.entries(w).map(([k, v]) => [k, v.replace(/\{\w+\}/g, "")]));
    expect(has(words(en), /merg/i).filter((k) => !k.startsWith("push."))).toEqual([]);
    expect(has(words(id), /merge/i)).toEqual([]);
  });
});
