import { describe, expect, it } from "vitest";
import { getT } from "./i18n";
import { HELP_STEPS, helpPage, helpQuestions, helpRole, helpSearch, helpSteps, helpWords, OFTEN_ASKED, opensHelp, securitySteps } from "./help-v2";

// Help v2 (PRD 12, mockup .superpowers/scratch/review/help-v2.html; who decides per PRD 0.78).
const en = getT("en"), id = getT("id");
const BANNED = /\b(sorry|oops|simply|just|easily|successfully|utilize|in order to|N\/A)\b|!|—|–/i;

describe("helpPage: which page Help opens on", () => {
  it("names the AI-DLC page from its path", () => {
    expect(helpPage("/aidlc")).toBe("home");
    expect(helpPage("/aidlc/decisions")).toBe("decisions");
    expect(helpPage("/aidlc/requests")).toBe("requests");
    expect(helpPage("/aidlc/requests/01a28217-10c9-77c9-afdf-32e8ae1052b1")).toBe("request");
    expect(helpPage("/aidlc/projects")).toBe("projects");
    expect(helpPage("/aidlc/help")).toBeNull();
    // The decision card sits on a request's page (#decision): Help then asks the card's questions.
    expect(helpPage("/aidlc/requests/01a28217-112e-720a-b15f-8dc060803b40", { decision: true })).toBe("decision");
    expect(helpPage("/aidlc/decisions", { decision: true })).toBe("decisions");
    expect(helpPage("/users")).toBeNull();
  });
});

describe("Questions", () => {
  it("On this page: two or three questions for each page; Often asked: the PRD's five, less any the page already asks (Q48)", () => {
    for (const p of ["home", "decisions", "decision", "requests", "request", "projects"] as const) {
      const q = helpQuestions(en, p);
      expect(q.page.length).toBeGreaterThanOrEqual(2);
      expect(q.page.length).toBeLessThanOrEqual(3);
      // By question, not key: Projects' own "who" (who is in a project) is another question than Often asked's "who".
      const asked = new Set(q.page.map((x) => x.question));
      const five = helpQuestions(en, null).often;
      expect(five.map((x) => x.key)).toEqual([...OFTEN_ASKED]);
      expect(q.often.map((x) => x.key)).toEqual(five.filter((x) => !asked.has(x.question)).map((x) => x.key));
    }
    expect(helpQuestions(en, null).page).toEqual([]);
  });
  it("the decision card asks what am I deciding, what if I'm not sure, what happens after I approve; Show me points at its buttons", () => {
    const q = helpQuestions(en, "decision").page;
    expect(q.map((x) => x.question)).toEqual(["What am I deciding here?", "What if I'm not sure?", "What happens after I approve?"]);
    expect(q[0]!.showMe.map((s) => s.anchor)).toEqual(["decide-approve", "decide-changes", "decide-reject"]);
  });
  it("every answer is two or three sentences, in both languages, with no banned word", () => {
    for (const t of [en, id]) for (const p of ["home", "decisions", "decision", "requests", "request", "projects"] as const) {
      const q = helpQuestions(t, p);
      for (const x of [...q.page, ...q.often]) {
        const n = x.answer.split(/(?<=\.)\s+/).length;
        expect(n, x.question).toBeGreaterThanOrEqual(2);
        expect(n, x.question).toBeLessThanOrEqual(3);
        expect(x.answer).not.toMatch(BANNED);
        for (const s of x.showMe) expect(s.text.length).toBeGreaterThan(10);
      }
    }
  });
  it("who decides follows PRD 0.78: the requester decides their own, Product Owners and Admins can too; never 'someone else'", () => {
    const who = helpQuestions(en, "home").often.find((x) => x.key === "who")!.answer;
    expect(who).toMatch(/The person who sent a request/);
    expect(who).toMatch(/Product Owner/);
    expect(who).toMatch(/Admin/);
    const all = [...OFTEN_ASKED].length && ["home", "decisions", "decision", "requests", "request", "projects"].flatMap((p) => {
      const q = helpQuestions(en, p as never); return [...q.page, ...q.often].map((x) => x.answer);
    }).join(" ");
    expect(all).not.toMatch(/someone else|did not (request|send)|another person must|second person/i);
  });
});

describe("How it works", () => {
  it("the eight lay steps of PRD 12.5 in order", () => {
    expect(HELP_STEPS).toEqual(["request", "plan", "planApproval", "build", "finalApproval", "testServer", "releaseApproval", "live"]);
    expect(helpSteps(en, "Admin").map((s) => s.name)).toEqual(["Request", "Plan", "Plan approval", "Build and check", "Final approval", "Test server", "Release approval", "Live"]);
  });
  it("the viewer's own steps are marked: a Member decides their own request, its release included (kontrak-agent-0.79 §1)", () => {
    const mine = (r: "Admin" | "Owner" | "Member") => helpSteps(en, r).filter((s) => s.mine).map((s) => s.key);
    expect(mine("Member")).toEqual(["request", "planApproval", "finalApproval", "releaseApproval"]);
    for (const r of ["Admin", "Owner", "Member"] as const) {
      const who = (k: string) => helpSteps(en, r).find((s) => s.key === k)!.who;
      expect(who("releaseApproval"), r).toBe(who("planApproval"));
    }
    expect(en("hq.often.who.a")).not.toMatch(/release is decided by/);
    expect(mine("Owner")).toEqual(["request", "planApproval", "finalApproval", "releaseApproval"]);
    expect(mine("Admin")).toEqual(["request", "planApproval", "finalApproval", "releaseApproval"]);
    const plan = helpSteps(en, "Member").find((s) => s.key === "planApproval")!;
    expect(plan.who).toMatch(/You, for your own request/);
    expect(helpSteps(en, "Owner").find((s) => s.key === "finalApproval")!.who).toMatch(/you as Product Owner/);
    expect(helpSteps(en, "Admin").find((s) => s.key === "build")!.who).toBe("AI");
  });
});

describe("checking security and fixing what it finds (PRD 19.9)", () => {
  it("six steps for a lay reader, in both languages; the leaked secret is the person's own to replace", () => {
    expect(securitySteps(en).map((s) => s.name)).toEqual(["Choose the code", "Start the check", "Read the report", "Tick what to fix", "Approve the plan", "Approve the result"]);
    for (const t of [en, id]) {
      for (const s of securitySteps(t)) { expect(`${s.name} ${s.text}`).not.toMatch(BANNED); expect(s.text.length, s.key).toBeLessThanOrEqual(150); }
      const all = securitySteps(t).map((s) => s.text).join(" ");
      // The buttons and the menu are named as the pages name them.
      for (const k of ["nav.security", "checks.start", "checks.fixSelected"] as const) expect(all).toContain(t(k));
      expect(t("hstep.security.secretNote")).toMatch(/yourself|sendiri/);
    }
  });
  it("says who repairs: the Software Engineer, not the Security Engineer", () => {
    for (const t of [en, id]) expect(helpQuestions(t, "security").page.find((x) => x.key === "fix")!.answer).toMatch(/Software Engineer.*Security Engineer (only checks|hanya memeriksa)/);
  });
  it("its words and steps are found by the technical name too", () => {
    expect(helpSearch(id, null, "Member", "xss").words.map((x) => x.key)).toEqual(["weakSpot"]);
    expect(helpSearch(id, null, "Member", "cve").words.map((x) => x.key)).toEqual(["riskyLibrary"]);
    expect(helpSearch(id, null, "Member", "centang").security.map((x) => x.key)).toEqual(["security.pick"]);
  });
});

describe("Words and search", () => {
  it("plain word first, the technical name after it", () => {
    const w = helpWords(en);
    expect(w.map((x) => `${x.word} · ${x.tech}`)).toEqual(expect.arrayContaining(["Plan approval · G1", "Final approval · G2", "Release approval · G3", "Paused · parked", "Independent review · QA verdict"]));
    for (const x of helpWords(id)) expect(x.meaning.length).toBeGreaterThan(20);
  });
  it("no spending limit to explain (PRD 1.27): no cost cap word, and the cost answer names none", () => {
    expect(helpWords(en).map((x) => x.tech)).not.toContain("cost cap");
    for (const t of [en, id]) expect(helpQuestions(t, null).often.find((x) => x.key === "cost")!.answer).not.toMatch(/\bcap\b|\bbatas/i);
  });
  it("one search covers questions, steps and words, case ignored; empty finds nothing", () => {
    const r = helpSearch(en, "home", "Admin", "release");
    expect(r.words.map((x) => x.tech)).toContain("G3");
    expect(r.steps.map((x) => x.key)).toContain("releaseApproval");
    expect(r.questions.map((x) => x.key)).toContain("undo");
    expect(helpSearch(en, "home", "Admin", "G1").words.map((x) => x.tech)).toEqual(["G1"]);
    const none = helpSearch(en, "home", "Admin", "  ");
    expect(none.questions.length + none.steps.length + none.words.length).toBe(0);
  });
});

describe("the ? key", () => {
  const k = (key: string, x: Partial<Parameters<typeof opensHelp>[0]> = {}) => opensHelp({ key, ctrlKey: false, metaKey: false, altKey: false, tag: "BODY", editable: false, ...x });
  it("opens Help on any page, never while typing or with a modifier", () => {
    expect(k("?")).toBe(true);
    expect(k("/")).toBe(false);
    for (const tag of ["INPUT", "TEXTAREA", "SELECT"]) expect(k("?", { tag })).toBe(false);
    expect(k("?", { editable: true })).toBe(false);
    expect(k("?", { ctrlKey: true })).toBe(false);
  });
});
describe("helpRole", () => {
  it("Admin, then Product Owner, else Member; the picked project first", () => {
    const ps = [{ id: "a", roles: ["Requester"] }, { id: "b", roles: ["Owner"] }, { id: "c", roles: ["Admin"] }] as const;
    expect(helpRole(ps, "a")).toBe("Member");
    expect(helpRole(ps, "b")).toBe("Owner");
    expect(helpRole(ps, null)).toBe("Admin");
    expect(helpRole([], null)).toBe("Member");
  });
});

// Q48 (PRD 1140, less text): Help answers over 150 characters are shortened and the two pairs of twin answers merged, so
// no page lists the same question under "On this page" and again under "Often asked".
describe("Help says less (Q48)", () => {
  const PAGES = ["home", "decisions", "decision", "requests", "request", "projects"] as const;
  it("every answer is at most 150 characters, in both languages", () => {
    for (const t of [en, id]) for (const p of [null, ...PAGES]) {
      const qs = helpQuestions(t, p);
      for (const x of [...qs.page, ...qs.often]) expect(x.answer.length, `${p}:${x.key}`).toBeLessThanOrEqual(150);
    }
  });
  it("no page lists a question twice, and no two questions share an answer", () => {
    for (const p of PAGES) {
      const qs = helpQuestions(en, p);
      const all = [...qs.page, ...qs.often];
      expect(new Set(all.map((x) => x.question)).size, p).toBe(all.length);
    }
    const every = PAGES.flatMap((p) => { const qs = helpQuestions(en, p); return [...qs.page, ...qs.often]; });
    const byQuestion = new Map(every.map((x) => [x.question, x.answer]));
    const answers = [...byQuestion.values()].map((a) => a.slice(0, 40));
    expect(new Set(answers).size).toBe(answers.length);
  });
});
