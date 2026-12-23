import { describe, expect, it } from "vitest";
import { getT } from "./i18n";
import { GLOSSARY, termPattern } from "./i18n/glossary";
import { HELP_TERMS, TIPS, VERDICTS, createTipStore, emptyNeedsAction, helpGlossary, tipFor, verdictHelp } from "./help";

/** W3 help (PRD §12 "Bantuan muncul saat relevan"): a glossary, a tip the first time a gate or verdict is met, empty states per role. */
const en = getT("en"), id = getT("id");
const BANNED = /\b(sorry|oops|simply|just|easily|successfully|utilize|in order to|N\/A)\b|!|—|–/i;

describe("glossary", () => {
  it("the PRD's five terms, in its order, each named in its glossary form and defined", () => {
    expect(HELP_TERMS).toEqual(["g1", "g2", "verifiedPr", "verdict", "parked"]);
    for (const [t, lang] of [[en, "en"], [id, "id"]] as const) {
      const g = helpGlossary(t);
      expect(g.map((x) => x.term)).toEqual(GLOSSARY.slice(0, 5).map((x) => (lang === "en" ? x.en : x.id)).map((s) => s[0]!.toUpperCase() + s.slice(1)));
      for (const x of g) expect(x.definition.length).toBeGreaterThan(20);
    }
  });
  it("says what the PRD says: who decides each gate, that G2 is always a person, where the PoC stops", () => {
    const g = Object.fromEntries(helpGlossary(en).map((x) => [x.term, x.definition]));
    expect(g.G1).toMatch(/Product Owner/);
    expect(g.G1).toMatch(/Goal Baseline/);
    // PRD 0.78: the requester decides their own G2; no "did not request" rule is left.
    expect(g.G2).toMatch(/The person who sent the request, a Product Owner or an Admin/);
    expect(g.G2).not.toMatch(/did not request/);
    expect(g.G2).toMatch(/never merges on its own/);
    expect(g["Verified PR"]).toMatch(/CI is green and QA says PASS/);
    expect(g.Parked).toMatch(/no agent works/i);
  });
  it("each verdict: what it means and what happens next; INCONCLUSIVE is never taken as PASS", () => {
    expect(VERDICTS).toEqual(["PASS", "FAIL", "INCONCLUSIVE", "BLOCKED"]);
    const v = Object.fromEntries(VERDICTS.map((k) => [k, verdictHelp(en, k)])) as Record<(typeof VERDICTS)[number], { means: string; next: string }>;
    expect(v.PASS.next).toMatch(/final approval/);
    expect(v.FAIL.next).toMatch(/rework/i);
    expect(v.INCONCLUSIVE.next).toMatch(/never counts as a pass/i);
    expect(v.BLOCKED.next).toMatch(/parked/i);
    expect(verdictHelp(id, "INCONCLUSIVE").next).not.toBe(v.INCONCLUSIVE.next);
  });
});

describe("tips the first time", () => {
  it("one tip per gate, question, parked run and verdict, in both languages", () => {
    expect(TIPS).toEqual(["g1", "g2", "question", "parked", "verdict.PASS", "verdict.FAIL", "verdict.INCONCLUSIVE", "verdict.BLOCKED"]);
    for (const k of TIPS) {
      const a = tipFor(en, k), b = tipFor(id, k);
      expect(a.title && a.text && b.title && b.text, k).toBeTruthy();
      expect(b.text, k).not.toBe(a.text);
    }
  });
  it("shown until dismissed, then never again in this browser; a broken store shows it and forgets the dismissal", () => {
    const mem = new Map<string, string>();
    const s = createTipStore({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v) });
    expect(s.shouldShow("g1")).toBe(true);
    s.dismiss("g1");
    expect(s.shouldShow("g1")).toBe(false);
    expect(s.shouldShow("g2")).toBe(true);
    expect(createTipStore({ getItem: (k) => mem.get(k) ?? null, setItem: () => {} }).shouldShow("g1")).toBe(false);
    const broken = createTipStore({ getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("full"); } });
    expect(broken.shouldShow("g1")).toBe(true);
    expect(() => broken.dismiss("g1")).not.toThrow();
    expect(broken.shouldShow("g1")).toBe(false);
  });
});

describe("empty Needs action, per role", () => {
  it("says the next step for each role the person holds, in PRD order (Q17: Owner, Member, Admin); no role reads as following", () => {
    expect(emptyNeedsAction(en, [], false)).toEqual([expect.stringMatching(/not in a project yet/)]);
    expect(emptyNeedsAction(en, ["Owner"])).toEqual([expect.stringMatching(/plan to approve/)]);
    expect(emptyNeedsAction(en, ["Member"])).toEqual([expect.stringMatching(/Send a request/)]);
    expect(emptyNeedsAction(en, ["Admin"])).toEqual([expect.stringMatching(/nobody took in time/)]);
    expect(emptyNeedsAction(en, ["Member", "Owner"])).toEqual([emptyNeedsAction(en, ["Owner"])[0], emptyNeedsAction(en, ["Member"])[0]]);
    expect(emptyNeedsAction(en, [])).toEqual([expect.stringMatching(/without deciding/)]);
  });
});

describe("the copy", () => {
  it("follows the copy guide (no banned word, exclamation or long dash) and the id glossary forms", () => {
    const texts = (t: typeof en) => [
      ...helpGlossary(t).flatMap((x) => [x.term, x.definition]),
      ...VERDICTS.flatMap((k) => Object.values(verdictHelp(t, k))),
      ...TIPS.flatMap((k) => Object.values(tipFor(t, k))),
      ...(["Requester", "Owner", "Approver", "Admin", "Observer"] as const).flatMap((r) => emptyNeedsAction(t, [r])),
    ];
    for (const s of texts(en)) expect(s).not.toMatch(BANNED);
    for (const s of texts(id)) {
      expect(s).not.toMatch(/!|—|–/);
      for (const g of GLOSSARY) for (const a of g.avoid) expect(termPattern(a).test(s), `${a} in ${s}`).toBe(false);
    }
  });
});
