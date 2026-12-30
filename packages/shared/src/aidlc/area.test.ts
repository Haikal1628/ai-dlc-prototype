import { describe, expect, it } from "vitest";
import { makeEvent, parseEvent } from "./events";
import { parseTitle } from "./event-titles";
import { POLICY, areaMissing, areaRefused, areaResolved, intakeDone, newRun, rerouteReason, sharedTouched, planAlsoChanges, planOnlyNames, triaged, type Area, type RunState } from "./run";
import { logEvents, requestRecord } from "./store";

/**
 * Areas (engine contract 0.79 section 3; "Parts" in the web, PRD 0.85): a request names one part of the app, the engine
 * resolves it when the run starts and the run keeps those folders to its end. Pesanan B3.
 */
const T = 1_800_000_000_000, M = { cost: 0.2, ms: 1000 };
const LIGHT = { title: "Fix typo in a label", text: "The label says Recieve." };
const CHECKOUT: Area = { id: "checkout", name: "Cart and checkout", paths: ["src/checkout/"] };
const building = (r: RunState) => triaged(intakeDone(r, T), T);

describe("a run's area (contract 3.2, 3.5)", () => {
  it("a request names an area id; app, or none, is the whole app", () => {
    expect(newRun({ id: 1, ...LIGHT, requester: "Rina", at: T, area: "checkout" }).areaId).toBe("checkout");
    expect(newRun({ id: 1, ...LIGHT, requester: "Rina", at: T, area: "app" }).areaId).toBeUndefined();
    expect(newRun({ id: 1, ...LIGHT, requester: "Rina", at: T }).areaId).toBeUndefined();
    expect(requestRecord({ id: 1, ...LIGHT, requester: "Rina", at: T, area: "checkout" }).record.run.areaId).toBe("checkout");
  });
  it("resolved at run start, kept in the run's state and on the request snapshot event", () => {
    const asked = newRun({ id: 1, ...LIGHT, requester: "Rina", at: T, area: "checkout" });
    const r = areaResolved(asked, CHECKOUT);
    expect(r.area).toEqual(CHECKOUT);
    // only the area the request named, and only once: the run keeps its start paths whatever the settings say later
    expect(areaResolved(asked, { ...CHECKOUT, id: "catalog" })).toBe(asked);
    expect(areaResolved(r, { ...CHECKOUT, paths: ["src/other/"] })).toBe(r);
    const snap = intakeDone(r, T).log.find((e) => e.title === "Request snapshot taken")!;
    expect(snap.area).toEqual(CHECKOUT);
    expect(intakeDone(newRun({ id: 2, ...LIGHT, requester: "Rina", at: T }), T).log.find((e) => e.title === "Request snapshot taken")!.area).toBeUndefined();
  });
  it("the event line carries the area and reads back; a malformed one is refused", () => {
    const r = intakeDone(areaResolved(newRun({ id: 1, ...LIGHT, requester: "Rina", at: T, area: "checkout" }), CHECKOUT), T);
    const ev = logEvents({ run: r, seq: 0, logged: 0 } as never).events.find((e) => e.title === "Request snapshot taken")!;
    expect(ev.area).toEqual(CHECKOUT);
    expect(parseEvent(JSON.parse(JSON.stringify(ev)))?.area).toEqual(CHECKOUT);
    expect(parseEvent({ ...ev, area: { id: "checkout", name: 7, paths: [] } })).toBeNull();
    expect(parseEvent({ ...ev, area: { id: "checkout", name: "x", paths: ["a", 3] } })).toBeNull();
    void makeEvent;
  });
  it("an area that is not in the settings at start refuses the run, in plain words", () => {
    const r = areaMissing({ ...newRun({ id: 1, ...LIGHT, requester: "Rina", at: T, area: "gone" }), applying: { kind: "start" } }, T);
    expect([r.stage, r.closed, r.applying ?? null]).toEqual(["rejected", true, null]);
    expect(r.log.at(-1)).toMatchObject({ title: "Area not found", text: "The area gone is not in this project's settings." });
    expect(parseTitle("Area not found")).toMatchObject({ key: "areaMissing" });
  });
});

describe("the gate's two answers about an area (contract 3.3)", () => {
  it("a change in another area goes back to the Software Engineer and counts as a rework; past the limit the run parks", () => {
    const why = "The change touches the area Product catalog, which this request is not for: src/catalog/list.ts.";
    let r = areaRefused(building(newRun({ id: 1, ...LIGHT, requester: "Rina", at: T })), why, T, M);
    expect([r.stage, r.reworks, r.totals.reworks]).toEqual(["building", 1, 1]);
    expect(r.log.map((e) => e.title).slice(-3)).toEqual(["Change refused", "Change outside the area", "Rework 1/2"]);
    expect(r.log.find((e) => e.title === "Change outside the area")!.text).toBe(why);
    expect(r.log.find((e) => e.title === "Change refused")).toMatchObject({ actor: "Builder", cost: 0.2 });
    r = areaRefused(r, why, T, M);
    r = areaRefused(r, why, T, M);
    expect([r.stage, r.parkCause]).toEqual(["parked", "qaLimit"]);
    for (const t of ["Change outside the area", "Touches shared code"]) expect(parseTitle(t), t).not.toBeNull();
  });
  it("shared code is allowed: one event with the files, and a light run moves to the full path", () => {
    const r = building(newRun({ id: 1, ...LIGHT, requester: "Rina", at: T }));
    const noted = sharedTouched(r, ["src/lib/money.ts", "db/schema.sql"], T);
    expect(noted.log.at(-1)).toMatchObject({ actor: "Orchestrator", title: "Touches shared code", text: "This change also writes shared code: src/lib/money.ts, db/schema.sql." });
    expect(sharedTouched(r, [], T)).toBe(r);
    expect(rerouteReason(r, ["src/checkout/pay.ts", "src/lib/money.ts"], 10, [], POLICY, ["src/lib/money.ts"])).toBe("The diff touches shared code (src/lib/money.ts).");
    expect(rerouteReason(r, ["src/checkout/pay.ts"], 10, [], POLICY, [])).toBeNull();
    // a high-risk path still comes first, and a full-path run is never rerouted
    expect(rerouteReason(r, ["auth/x.ts", "src/lib/money.ts"], 10, ["auth"], POLICY, ["src/lib/money.ts"])).toMatch(/high-risk/);
  });
});

describe("a plan that also changes another area (PRD 1.10, Q53)", () => {
  const pay: Area = { id: "pay", name: "Payments", paths: ["src/pay/"] };
  const atG1 = (): RunState => ({ ...areaResolved(newRun({ id: 1, title: "x", text: "y", requester: "Rina", at: T, area: "checkout" }), CHECKOUT), stage: "g1" });
  it("keeps the other areas and says it once", () => {
    const r = planAlsoChanges(atG1(), [`${CHECKOUT.paths[0]}a.ts`, "src/pay/card.ts", "docs/x.md"], [CHECKOUT, pay], T);
    expect(r.alsoAreas).toEqual([pay]);
    expect(r.log.at(-1)).toMatchObject({ title: "Plan changes another part" });
  });
  it("a rewritten plan inside its own area clears them; a whole-app run has none", () => {
    expect(planAlsoChanges({ ...atG1(), alsoAreas: [pay] }, [`${CHECKOUT.paths[0]}a.ts`], [CHECKOUT, pay], T).alsoAreas).toEqual([]);
    const whole = { ...atG1(), area: undefined };
    expect(planAlsoChanges(whole, ["src/pay/card.ts"], [pay], T)).toBe(whole);
  });
  it("another area the plan names but no task changes is kept apart, until a plan no longer has one", () => {
    const named = planOnlyNames(atG1(), ["src/pay/card.ts", `${CHECKOUT.paths[0]}a.ts`, "docs/x.md"], [CHECKOUT, pay]);
    expect([named.namedAreas, named.alsoAreas ?? [], named.log.length]).toEqual([["Payments"], [], atG1().log.length]);
    // One its tasks do change is said by planAlsoChanges, never twice.
    expect(planOnlyNames(planAlsoChanges(atG1(), ["src/pay/card.ts"], [CHECKOUT, pay], T), ["src/pay/card.ts"], [CHECKOUT, pay]).namedAreas).toBeUndefined();
    expect(planOnlyNames(named, ["docs/x.md"], [CHECKOUT, pay]).namedAreas).toEqual([]);
    const whole = { ...atG1(), area: undefined };
    expect(planOnlyNames(whole, ["src/pay/card.ts"], [pay])).toBe(whole);
  });
});
