import { describe, expect, it } from "vitest";
import { getT } from "./i18n";
import { GLOSSARY, termPattern } from "./i18n/glossary";
import { createTipStore, emptyNeedsAction, TIPS, verdictHelp, VERDICTS } from "./help";
import { en as EN } from "./i18n/en";
import { id as ID } from "./i18n/id";

/** W3 help (PRD §12 "Bantuan muncul saat relevan"): a glossary, a tip the first time a gate or verdict is met, empty states per role. */
const en = getT("en"), id = getT("id");
const BANNED = /\b(sorry|oops|simply|just|easily|successfully|utilize|in order to|N\/A)\b|!|—|–/i;

describe("texts that never showed are gone (Q48, PRD 1140)", () => {
  it("no tip.* and no help.def.* words in either catalog; the decision tips that show live under ui.run.tip", () => {
    for (const cat of [EN, ID]) expect(Object.keys(cat).filter((k) => k.startsWith("tip.") || k.startsWith("help.def."))).toEqual([]);
    for (const cat of [EN, ID]) expect(Object.keys(cat).filter((k) => k.startsWith("ui.run.tip.")).sort()).toEqual(
      ["dismiss", "how", ...TIPS.flatMap((x) => [`${x}.text`, `${x}.title`])].map((k) => `ui.run.tip.${k}`).sort());
  });
});

describe("verdicts", () => {
  it("each verdict: what it means and what happens next; INCONCLUSIVE is never taken as PASS", () => {
    expect(VERDICTS).toEqual(["PASS", "FAIL", "INCONCLUSIVE", "BLOCKED"]);
    const v = Object.fromEntries(VERDICTS.map((k) => [k, verdictHelp(en, k)])) as Record<(typeof VERDICTS)[number], { means: string; next: string }>;
    expect(v.PASS.next).toMatch(/final approval/);
    expect(v.FAIL.next).toMatch(/sent back/i);
    expect(v.INCONCLUSIVE.next).toMatch(/never counts as a pass/i);
    expect(v.BLOCKED.next).toMatch(/paused/i);
    expect(verdictHelp(id, "INCONCLUSIVE").next).not.toBe(v.INCONCLUSIVE.next);
  });
});

describe("a dismissed tip stays dismissed", () => {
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
  it("one sentence for whoever decides (Q48, tampilan-kosong.html), whatever roles they hold; no project and no role say why", () => {
    expect(emptyNeedsAction(en, [], false)).toMatch(/not in a project yet/);
    expect(emptyNeedsAction(en, ["Owner"])).toBe("A plan to approve, a question or a paused request shows here when it needs you.");
    for (const roles of [["Member"], ["Admin"], ["Member", "Owner"]] as const) expect(emptyNeedsAction(en, roles)).toBe(emptyNeedsAction(en, ["Owner"]));
    expect(emptyNeedsAction(en, [])).toMatch(/without deciding/);
  });
});

describe("the copy", () => {
  it("follows the copy guide (no banned word, exclamation or long dash) and the id glossary forms", () => {
    const texts = (t: typeof en) => [
      ...VERDICTS.flatMap((k) => Object.values(verdictHelp(t, k))),
      ...(["Requester", "Owner", "Approver", "Admin", "Observer"] as const).map((r) => emptyNeedsAction(t, [r])),
    ];
    for (const s of texts(en)) expect(s).not.toMatch(BANNED);
    for (const s of texts(id)) {
      expect(s).not.toMatch(/!|—|–/);
      for (const g of GLOSSARY) for (const a of g.avoid) expect(termPattern(a).test(s), `${a} in ${s}`).toBe(false);
    }
  });
});
