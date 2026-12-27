import { describe, expect, it } from "vitest";
import { planSummaryOf, shortPlan } from "./plan-summary";
import { newRun, withBaseline, withPlanSummary } from "./run";

/** The plan in short form for the plan approval card (PRD 12.13 item 1, pesanan C1). */
const OK = { build: "Admins download the monthly report as CSV.", criteria: ["AC-1 the file opens in a spreadsheet."], notIncluded: ["PDF export."], fields: ["backend", "frontend"] };
const V = "a".repeat(64);

describe("planSummaryOf", () => {
  it("reads one that has exactly its four keys, trimmed", () => {
    expect(planSummaryOf({ ...OK, build: "  Admins download the monthly report as CSV. " })).toEqual(OK);
    expect(planSummaryOf({ ...OK, notIncluded: [], fields: [] })).toMatchObject({ notIncluded: [], fields: [] });
  });
  it("refuses anything else: a missing or extra key, no criterion, an unknown or repeated field, a line break, too long", () => {
    const { fields: _f, ...noFields } = OK;
    for (const bad of [null, "text", [], noFields, { ...OK, extra: 1 }, { ...OK, criteria: [] }, { ...OK, fields: ["mobile"] }, { ...OK, fields: ["backend", "backend"] },
      { ...OK, build: "two\nlines" }, { ...OK, build: "x".repeat(301) }, { ...OK, criteria: [""] }, { ...OK, notIncluded: [3] }, { ...OK, criteria: Array(21).fill("AC") },
      { ...OK, build: "one\u2028line" }, { ...OK, build: "abc\u202edef" }, { ...OK, criteria: ["tab\there"] }]) {
      expect(planSummaryOf(bad), JSON.stringify(bad)?.slice(0, 60)).toBeNull();
    }
  });
});

describe("the plan's photos (B8)", () => {
  const P = { from: "Hero foto.png", to: "public/images/hero.png" };
  it("are read when each names an attached picture and a plain path of the same kind; none is the same as no key", () => {
    expect(planSummaryOf({ ...OK, photos: [P, { from: "logo.jpg", to: "public/logo.jpeg" }] })?.photos).toEqual([P, { from: "logo.jpg", to: "public/logo.jpeg" }]);
    expect(planSummaryOf({ ...OK, photos: [] })).toEqual(OK);
    expect("photos" in planSummaryOf(OK)!).toBe(false);
  });
  it("refuse the whole short form when one is off: an odd path, another kind, not a picture, an extra key, the same path twice, too many", () => {
    const to = ["../hero.png", "/public/hero.png", "public/../hero.png", "C:/hero.png", "public\\hero.png", ".git/hero.png", "public/.hidden/hero.png", "public//hero.png", "public/hero.png/",
      "public/my hero.png", "public/hero.jpg", "public/hero.svg", "public/hero", "", `public/${"x".repeat(200)}.png`];
    for (const photos of [...to.map((x) => [{ from: "Hero foto.png", to: x }]), "hero.png", [null], [{ from: "Hero foto.png" }], [{ ...P, why: "x" }], [{ ...P, from: "../Hero foto.png" }],
      [{ from: "Brief.pdf", to: "public/Brief.pdf" }], [P, { ...P, to: "public/images/HERO.png" }], Array.from({ length: 6 }, (_, n) => ({ ...P, to: `public/${n}.png` }))]) {
      expect(planSummaryOf({ ...OK, photos }), JSON.stringify(photos)).toBeNull();
    }
  });
  it("reach the card with the plan version they were read with", () => {
    const r = withPlanSummary(withBaseline(newRun({ id: 1, title: "Hero", text: "Use the photo.", requester: "Rina", at: 1 }), V), planSummaryOf({ ...OK, photos: [P] }));
    expect(shortPlan(r.planSummary, V)?.photos).toEqual([P]);
    expect(shortPlan(r.planSummary, "b".repeat(64))).toBeNull();
  });
});

describe("bound to the plan version", () => {
  const run = withBaseline(newRun({ id: 1, title: "Export", text: "CSV.", requester: "Rina", at: 1 }), V);
  it("is kept with the version it was read with; the card shows it only for that version", () => {
    const r = withPlanSummary(run, planSummaryOf(OK));
    expect(r.planSummary).toEqual({ ...OK, version: V });
    expect(shortPlan(r.planSummary, V)).toEqual(OK);
    expect(shortPlan(r.planSummary, "b".repeat(64))).toBeNull();
  });
  it("none, or no plan version yet: null, and the card says the plan is not available in short form", () => {
    expect(withPlanSummary(run, null).planSummary).toBeNull();
    expect(withPlanSummary({ ...run, baselineVersion: null }, planSummaryOf(OK)).planSummary).toBeNull();
    expect(shortPlan(undefined, V)).toBeNull();
  });
});
