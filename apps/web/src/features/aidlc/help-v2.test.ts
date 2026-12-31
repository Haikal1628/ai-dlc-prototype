import { describe, expect, it } from "vitest";
import { getT } from "./i18n";
import { HELP_STEPS, helpGuides, helpPage, helpQuestions, helpRole, helpSearch, helpSteps, helpWordGroups, helpWords, OFTEN_ASKED, opensHelp, type HelpPage } from "./help-v2";
import { GUIDES, QUESTIONS, WORDS } from "./i18n/help-text";

// Help v2 (PRD 12, mockup .superpowers/scratch/review/help-v2.html; who decides per PRD 0.78).
const en = getT("en"), id = getT("id");
const PAGES: readonly HelpPage[] = ["home", "decisions", "decision", "requests", "request", "plans", "security", "projects", "project", "people", "insights", "audit", "settings"];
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
    expect(helpPage("/aidlc/projects/01a28217-10c9-77c9-afdf-32e8ae1052b1")).toBe("project");
    expect(helpPage("/users")).toBe("people");
    expect(helpPage("/aidlc/admin/costs")).toBe("insights");
    expect(helpPage("/aidlc/admin/audit")).toBe("audit");
    expect(helpPage("/aidlc/admin/agents")).toBe("settings");
    expect(helpPage("/me")).toBeNull();
  });
});

describe("Questions", () => {
  it("On this page: two or three questions for each page; Often asked: the ones people ask most, less any the page already asks (Q48)", () => {
    for (const p of PAGES) {
      const q = helpQuestions(en, p);
      expect(q.page.length).toBeGreaterThanOrEqual(2);
      expect(q.page.length).toBeLessThanOrEqual(3);
      // By question, not key: Projects' own "who" (who is in a project) is another question than Often asked's "who".
      const asked = new Set(q.page.map((x) => x.question));
      const most = helpQuestions(en, null).often;
      expect(most.map((x) => x.key)).toEqual(OFTEN_ASKED.map((k) => `often.${k}`));
      expect(q.often.map((x) => x.key)).toEqual(most.filter((x) => !asked.has(x.question)).map((x) => x.key));
    }
    expect(helpQuestions(en, null).page).toEqual([]);
  });
  it("the decision card asks what am I deciding, what if I'm not sure, what happens after I approve; Show me points at its buttons", () => {
    const q = helpQuestions(en, "decision").page;
    expect(q.map((x) => x.question)).toEqual(["What am I deciding here?", "What if I'm not sure?", "What happens after I approve?"]);
    expect(q[0]!.showMe.map((s) => s.anchor)).toEqual(["decide-approve", "decide-changes", "decide-reject"]);
  });
  it("every answer is two or three sentences, in both languages, with no banned word", () => {
    for (const t of [en, id]) for (const p of PAGES) {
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
    const who = helpQuestions(en, "home").often.find((x) => x.key === "often.who")!.answer;
    expect(who).toMatch(/The person who sent a request/);
    expect(who).toMatch(/Product Owner/);
    expect(who).toMatch(/Admin/);
    const all = [...OFTEN_ASKED].length && PAGES.flatMap((p) => {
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
    expect(QUESTIONS.en["often.who"][1]).not.toMatch(/release is decided by/);
    expect(mine("Owner")).toEqual(["request", "planApproval", "finalApproval", "releaseApproval"]);
    expect(mine("Admin")).toEqual(["request", "planApproval", "finalApproval", "releaseApproval"]);
    const plan = helpSteps(en, "Member").find((s) => s.key === "planApproval")!;
    expect(plan.who).toMatch(/You, for your own request/);
    expect(helpSteps(en, "Owner").find((s) => s.key === "finalApproval")!.who).toMatch(/you as Product Owner/);
    expect(helpSteps(en, "Admin").find((s) => s.key === "build")!.who).toBe("AI");
  });
});

describe("Guides (a lay reader does it step by step, Alvien, 31 Dec 2026)", () => {
  const all = (t: typeof en, page: HelpPage | null = null) => { const g = helpGuides(t, "Admin", page); return [...(g.page ? [g.page] : []), ...g.groups.flatMap((x) => x.guides)]; };
  it("covers what a person does here, each guide once, the open page's first", () => {
    const keys = ["start", "journey", "request", "watch", "decide", "paused", "project", "plan", "people", "live", "github", "security", "stop"];
    expect(all(en).map((g) => g.key)).toEqual(keys);
    for (const p of PAGES) expect([...all(en, p).map((g) => g.key)].sort(), p).toEqual([...keys].sort());
    expect(helpGuides(en, "Member", "security").page!.key).toBe("security");
    expect(helpGuides(en, "Member", "projects").page!.key).toBe("project");
  });
  it("short steps in plain words, the same ones in both languages", () => {
    for (const k of Object.keys(GUIDES.en) as (keyof typeof GUIDES.en)[]) expect(GUIDES.id[k].steps.length, k).toBe(GUIDES.en[k].steps.length);
    for (const t of [en, id]) for (const g of all(t)) {
      expect(g.steps.length, g.key).toBeLessThanOrEqual(8);
      for (const x of [g.name, g.lead ?? "", g.note ?? "", ...g.steps.flatMap((s) => [s.name, s.text])]) { expect(x, g.key).not.toMatch(BANNED); expect(x, g.key).not.toMatch(/[{}]/); expect(x.length, x).toBeLessThanOrEqual(170); }
    }
  });
  it("names every button, menu and tab as the screen does: a key of the catalog, never typed out", () => {
    const text = JSON.stringify([GUIDES, QUESTIONS, WORDS]);
    for (const [, at, k] of text.matchAll(/\{(@?)([\w.]+)\}/g)) if (!at && k !== "app") for (const t of [en, id]) expect(t(k as never), k).toBeTruthy();
    // The English names the Indonesian answers used to give buttons that read otherwise on the page.
    const inId = [...all(id).flatMap((g) => g.steps.map((s) => s.text)), ...PAGES.flatMap((p) => helpQuestions(id, p).page.map((x) => x.answer)), ...helpQuestions(id, null).often.map((x) => x.answer)].join(" ");
    expect(inId).not.toMatch(/New request|See the work|Decisions|\bFlow\b|\bActivity\b|Roll back|Send back/);
  });
  it("each guide opens the page it starts on; People and access only for an Admin, who can open it", () => {
    const link = (role: "Admin" | "Member", k: string) => helpGuides(en, role, null).groups.flatMap((g) => g.guides).find((g) => g.key === k)!.link;
    expect(link("Member", "security")).toEqual({ href: "/aidlc/security", page: "Security" });
    expect(link("Admin", "people")?.href).toBe("/users");
    expect(link("Member", "people")).toBeNull();
  });
  it("security: the person replaces a leaked secret; the Software Engineer repairs, not the Security Engineer", () => {
    for (const t of [en, id]) {
      expect(GUIDES[t.lang].security.note).toMatch(/yourself|sendiri/);
      expect(helpQuestions(t, "security").page.find((x) => x.key === "security.fix")!.answer).toMatch(/Software Engineer.*Security Engineer (only checks|hanya memeriksa)/);
    }
  });
});

describe("Words and search", () => {
  it("plain word first, the technical name after it", () => {
    const w = helpWords(en);
    expect(w.map((x) => `${x.word} · ${x.tech}`)).toEqual(expect.arrayContaining(["Plan approval · G1", "Final approval · G2", "Release approval · G3", "Paused · parked", "Independent review · QA verdict"]));
    for (const x of helpWords(id)) expect(x.meaning.length).toBeGreaterThan(20);
  });
  it("in groups, the AI team by the names the pages use; found by the technical name too", () => {
    expect(helpWordGroups(id).map((g) => g.label)).toEqual(["Dasar", "Persetujuan dan pengecekan", "Kode dan rilis", "Keamanan", "Tim AI"]);
    expect(helpWordGroups(id).at(-1)!.words.map((w) => w.word)).toEqual(["Analis Sistem", "Arsitek Solusi", "Desainer UI/UX", "Software Engineer", "QA Engineer", "Security Engineer"]);
    for (const [q, key] of [["xss", "weakSpot"], ["cve", "riskyLibrary"], ["staging", "testServer"]] as const) expect(helpSearch(id, null, "Member", q).words.map((x) => x.key)).toEqual([key]);
    expect(new Set(helpWords(en).map((w) => w.key)).size).toBe(helpWords(en).length);
  });
  it("no spending limit to explain (PRD 1.27): no cost cap word, and the cost answer names none", () => {
    expect(helpWords(en).map((x) => x.tech)).not.toContain("cost cap");
    for (const t of [en, id]) expect(helpQuestions(t, null).often.find((x) => x.key === "often.cost")!.answer).not.toMatch(/\bcap\b|\bbatas/i);
  });
  it("one search covers questions, steps and words, case ignored; empty finds nothing", () => {
    const r = helpSearch(en, "home", "Admin", "release");
    expect(r.words.map((x) => x.tech)).toContain("G3");
    expect(r.guides.map((x) => x.key)).toEqual(expect.arrayContaining(["journey", "live"]));
    expect(r.questions.map((x) => x.key)).toContain("often.undo");
    expect(helpSearch(en, "home", "Admin", "G1").words.map((x) => x.tech)).toEqual(["G1"]);
    const none = helpSearch(en, "home", "Admin", "  ");
    expect(none.questions.length + none.guides.length + none.words.length).toBe(0);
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
  it("every answer is at most 160 characters, in both languages", () => {
    for (const t of [en, id]) for (const p of [null, ...PAGES]) {
      const qs = helpQuestions(t, p);
      for (const x of [...qs.page, ...qs.often]) expect(x.answer.length, `${p}:${x.key}`).toBeLessThanOrEqual(160);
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
