import { describe, expect, it } from "vitest";
import { buildReady, ciResult, intakeDone, newRun, planReady, qaResult, triaged, withBaseline, type RunState } from "@starterkit/shared/aidlc/run";
import { getT } from "./i18n";
import { ApiError } from "@/lib/client/api";
import { aboutWords, actionWords, ageWords, choiceWords, dueLine, dueWords, kindWords, listError, stateWord } from "./lists-model";

/** The Decisions and Requests pages (PRD 12.4): every word a row shows, in English and Indonesian, from codes only. */
const T = 1_800_000_000_000, H = 3_600_000, M = { cost: 0.5, ms: 1000 };
const FULL = { title: "Export monthly report to CSV", text: "Admins download the monthly report as CSV." };
const run = newRun({ id: 1, ...FULL, requester: "rina", at: T });
const atG1 = withBaseline(planReady(triaged(intakeDone(run, T), T), T, M), "a".repeat(64));
const verified = qaResult(ciResult(buildReady(triaged(intakeDone(run, T), T), T, M), true, T, 1), "PASS", T, M);
const en = getT("en"), id = getT("id");

describe("kindWords and choiceWords", () => {
  it("the four person decisions in plain words, as the mockup names them", () => {
    expect((["g1", "g2", "answer", "parked"] as const).map((k) => kindWords(en, k))).toEqual(["Plan approval", "Final approval", "Question", "Paused"]);
    expect(kindWords(id, "g1")).not.toBe("Plan approval");
  });
  it("a stored choice in plain words (design note 2); an unknown one is shown as stored", () => {
    expect([["g1", "approve"], ["g1", "change"], ["g2", "rework"], ["g2", "reject"], ["answer", "answer"], ["parked", "resume"], ["parked", "replan"], ["parked", "close"]]
      .map(([k, c]) => choiceWords(en, k!, c!))).toEqual(["Approved", "Asked for changes", "Sent back to fix", "Rejected", "Answered", "Resumed", "Made a new plan", "Closed"]);
    expect(choiceWords(en, "g1", "later")).toBe("later");
  });
});

describe("Indonesian (design note 4)", () => {
  it("every kind and choice word differs from the English one, so none falls back to English", () => {
    for (const k of ["g1", "g2", "answer", "parked"] as const) expect(kindWords(id, k)).not.toBe(kindWords(en, k));
    for (const [k, c] of [["g1", "approve"], ["g1", "change"], ["g2", "rework"], ["answer", "answer"], ["parked", "resume"], ["parked", "replan"], ["parked", "close"]] as const)
      expect(choiceWords(id, k, c), `${k}.${c}`).not.toBe(choiceWords(en, k, c));
    expect(dueWords(id, T + 2 * H, T).text).not.toBe(dueWords(en, T + 2 * H, T).text);
  });
});

describe("actionWords", () => {
  it("a question row answers on the spot; every other row opens (mockup menu-lima)", () => {
    expect(actionWords(en, "answer")).toBe("Answer");
    for (const k of ["g1", "g2", "parked"] as const) expect(actionWords(en, k)).toBe("Open");
    expect(actionWords(id, "answer")).not.toBe(actionWords(en, "answer"));
  });
});

describe("aboutWords", () => {
  it("what the decision is about, from the run's state", () => {
    expect(aboutWords(en, "g1", atG1)).toBe("The plan is ready to check.");
    expect(aboutWords(en, "g2", verified)).toBe("Built and checked. The finished work is ready to check.");
    const asked: RunState = { ...atG1, stage: "needsInput", question: { text: "Show tax per item or as one total?", options: [], blocking: true } };
    expect(aboutWords(en, "answer", asked)).toBe("The AI asks: Show tax per item or as one total?");
    const paused: RunState = { ...verified, stage: "parked", from: "building", parkCause: "budget" };
    expect(aboutWords(en, "parked", paused)).toBe("Paused: the budget for this request is used up. Choose what happens next.");
    expect(aboutWords(en, "parked", paused)).not.toMatch(/Admin|Parked|Orchestrator/);
    expect(aboutWords(id, "g1", atG1)).not.toBe(aboutWords(en, "g1", atG1));
  });
});

describe("dueWords", () => {
  it("due in, overdue by, or none; the tone says whether it is late", () => {
    expect(dueWords(en, T + 2 * H, T)).toEqual({ text: "Due in 2 h", short: "2 h", late: false });
    expect(dueWords(en, T - 3 * H, T)).toEqual({ text: "Overdue by 3 h", short: "3 h late", late: true });
    expect(dueWords(id, T - 3 * H, T).short).toBe("telat 3 j");
    expect(dueWords(en, null, T)).toEqual({ text: "No deadline", short: null, late: false });
  });
  it("the decision card's line says what happens at the deadline: the Admins are told, then the request is paused", () => {
    const due = { at: T + 2 * H, pauses: T + 26 * H };
    expect(dueLine(en, due, T)).toEqual({ text: "Due in 2 h. After that, the Admins are told too.", late: false });
    expect(dueLine(en, due, T + 5 * H)).toEqual({ text: "Overdue by 3 h. If it still waits in 21 h, the request is paused.", late: true });
    // Past the second time the worker pauses it at its next look; no promise of when.
    expect(dueLine(en, due, T + 27 * H)).toEqual({ text: "Overdue by 25 h.", late: true });
    // A paused request stays paused: only the time.
    expect(dueLine(en, { at: T + 2 * H, pauses: null }, T).text).toBe("Due in 2 h.");
    expect(dueLine(id, due, T).text).toBe("Tenggat 2 jam lagi. Setelah itu, Admin ikut diberi tahu.");
    expect(dueLine(id, due, T + 5 * H).text).toBe("Lewat tenggat 3 jam. Jika masih menunggu 21 jam lagi, request ini diparkir.");
  });
});

/** Less text (PRD 0.57): the run header's short state word and the short age beside a clock. */
describe("less text: short words", () => {
  it("the state is a short word: the gate a person acts on, else the stage", () => {
    expect(stateWord(en, at("needsInput"))).toBe("Answer needed");
    expect(stateWord(id, at("needsInput"))).toBe("Perlu jawaban");
    expect(stateWord(en, atG1)).toBe("Plan to check");
    expect(stateWord(en, at("verified"))).toBe("Finished work to check");
    expect(stateWord(en, at("parked"))).toBe("Work stopped");
    expect(stateWord(en, at("building"))).toBe("Building");
  });
  it("an age is a number and a unit, no 'ago': now, 5 min, 15 h, 3 d", () => {
    expect(ageWords(en, 20_000)).toBe("now");
    expect(ageWords(en, 5 * 60_000)).toBe("5 min");
    expect(ageWords(en, 15 * H)).toBe("15 h");
    expect(ageWords(en, 72 * H)).toBe("3 d");
    expect(ageWords(id, 72 * H)).toBe("3 hr");
    expect(ageWords(id, 20_000)).toBe("baru saja");
  });
});
const at = (stage: RunState["stage"]): RunState => ({ ...run, stage }) as RunState;

// U14 (tampilan-kosong): a list that couldn't reach the server says so, that nothing is lost, and offers Try again; any
// other failure keeps the screen's own title and the server's words.
describe("a list that failed to load", () => {
  const retry = () => {};
  it("no answer at all, or a gateway that got none: Couldn't reach the server", () => {
    for (const e of [new TypeError("Failed to fetch"), new ApiError(502, "error", "HTTP 502"), new ApiError(503, "error", "HTTP 503"), new ApiError(504, "error", "HTTP 504")]) {
      expect(listError(en, e, "Couldn't load the requests.", retry)).toMatchObject({ title: "Couldn't reach the server", cause: "Your work is safe. Nothing you did was lost.", onRetry: retry });
    }
    expect(listError(id, new TypeError("x"), "-", retry).title).toBe("Tidak bisa menghubungi server");
  });
  it("an answer with a reason: the screen's title and the server's words", () => {
    const e = new ApiError(403, "forbidden", "You can't open this project.");
    expect(listError(en, e, "Couldn't load the requests.", retry)).toEqual({ title: "Couldn't load the requests.", cause: "You can't open this project.", onRetry: retry });
    expect(listError(en, new ApiError(500, "internal", "Something went wrong on our side."), "Couldn't load the requests.", retry).title).toBe("Couldn't load the requests.");
  });
});
