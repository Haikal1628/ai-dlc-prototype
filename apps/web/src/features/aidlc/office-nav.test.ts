import { describe, expect, it } from "vitest";
import { getT } from "./i18n";
import { deskRole } from "./network";
import { arrowTo, asksLine, autoDraw, drawOf, escStep, needOf, readQuality, stageText, stageTone, stageWord, writeQuality } from "./office-nav";
import type { OfficeScene } from "./office-model";

const s = (stage: OfficeScene["stage"], turn: OfficeScene["turn"] = null) => ({ stage, turn });
const en = getT("en"), id = getT("id");

describe("the 3D office's clean navigation (PRD 12.12.7, 1.06)", () => {
  it("the title bar: one word and a dot; a person's turn is Waiting whatever the step, a paused run says Paused", () => {
    expect([stageWord(en, s("planning")), stageTone(s("planning"))]).toEqual(["Planning", "work"]);
    expect([stageWord(en, s("g1", "owner")), stageTone(s("g1", "owner"))]).toEqual(["Waiting", "wait"]);
    expect([stageWord(en, s("build", "owner")), stageTone(s("build", "owner"))]).toEqual(["Waiting", "wait"]);
    expect([stageWord(en, s("parked", "owner")), stageTone(s("parked", "owner"))]).toEqual(["Paused", "wait"]);
    expect([stageTone(s("done")), stageTone(s("ended")), stageTone(s("rest"))]).toEqual(["done", "off", "off"]);
    for (const x of ["arrival", "gather", "planning", "g1", "build", "ci", "qa", "verified", "g2", "merge", "done", "parked", "ended"] as const)
      for (const t of [en, id]) expect(stageWord(t, s(x, x === "g1" ? "owner" : x === "g2" ? "approver" : null)), x).toMatch(/^\S+$/);
  });
  it("nobody works on it: queued says so, with the worker off it waits; the dot is off and the stage is not claimed", () => {
    const h = (held: "queued" | "workerOff") => ({ ...s("build"), held });
    expect([en, id].map((t) => [stageWord(t, h("queued")), stageWord(t, h("workerOff"))])).toEqual([["Queued", "Waiting"], ["Antre", "Menunggu"]]);
    expect([stageTone(h("queued")), stageTone(h("workerOff"))]).toEqual(["off", "off"]);
    expect(stageText(en, h("queued"))).toBe("Queued");
    expect(stageText(en, s("build"))).toBe("The Software Engineer builds");
  });
  it("the line for a person names who and what for, or their role when no name is known; nothing without a turn", () => {
    const rina = { you: false, names: ["Rina"] };
    expect(needOf(en, s("g1", "owner"), rina)).toBe("Waiting for Rina's plan approval");
    expect(needOf(id, s("g1", "owner"), rina)).toBe("Menunggu persetujuan rencana Rina");
    expect(needOf(en, s("g2", "approver"), { you: true, names: [] })).toBe("Waiting for your final approval");
    expect(needOf(en, s("parked", "owner"), { you: true, names: ["Owen"] })).toBe("Waiting for the decision from you or Owen");
    expect(needOf(en, s("build", "owner"), rina)).toBe("Waiting for Rina's answer");
    expect(needOf(en, s("g1", "owner"), null)).toMatch(/^Waiting for the plan approval from the \S/);
    expect(needOf(en, s("build"), rina)).toBeNull();
  });
  it("a question and the release approval are a person's turn, never the AI at work or the release going out", () => {
    const question = { ...s("build", "owner"), asks: "question" as const }, release = { ...s("merge", "owner"), asks: "release" as const }, who = deskRole(en, { role: "Owner" });
    expect([stageText(en, question), stageText(en, release)]).toEqual([`The ${who}'s turn: answer the question`, `The ${who}'s turn: approve the release`]);
    expect([needOf(en, question, { you: false, names: ["Rina"] }), needOf(en, release, { you: false, names: ["Rina"] })]).toEqual(["Waiting for Rina's answer", "Waiting for Rina's release approval"]);
    expect([asksLine(en, question), asksLine(en, release), asksLine(en, s("build"))]).toEqual([`Waiting for an answer from the ${who}`, `Waiting for the release approval from the ${who}`, null]);
  });
  it("Esc takes back one thing at a time: the menu, Full view, the camera, the card, the area looked at, then the office", () => {
    const o = { menu: true, full: true, camera: true, card: true, area: true };
    expect(escStep(o)).toBe("menu");
    expect(escStep({ ...o, menu: false })).toBe("full");
    expect(escStep({ ...o, menu: false, full: false })).toBe("camera");
    expect(escStep({ ...o, menu: false, full: false, camera: false })).toBe("card");
    expect(escStep({ ...o, menu: false, full: false, camera: false, card: false })).toBe("area");
    expect(escStep({ menu: false, full: false, camera: false, card: false, area: false })).toBe("leave");
  });
  it("the arrow keys go round the people", () => {
    const l = ["a", "b", "c"];
    expect([arrowTo(l, "a", "ArrowDown"), arrowTo(l, "c", "ArrowRight"), arrowTo(l, "a", "ArrowUp"), arrowTo(l, "b", "Home"), arrowTo(l, "a", "End")]).toEqual(["b", "a", "c", "a", "c"]);
    expect(arrowTo(l, "a", "Enter")).toBeNull();
    expect(arrowTo([], "a", "ArrowDown")).toBeNull();
  });
  it("Quality is remembered on the device; an unknown or blocked store is Auto", () => {
    const m = new Map<string, string>(), store = () => ({ getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) });
    expect(readQuality(store)).toBe("auto");
    writeQuality(store, "low");
    expect(readQuality(store)).toBe("low");
    writeQuality(store, "still");
    expect(readQuality(store)).toBe("still");
    m.forEach((_, k) => m.set(k, "ultra"));
    expect(readQuality(store)).toBe("auto");
    const blocked = () => { throw new Error("SecurityError"); };
    expect(readQuality(blocked)).toBe("auto");
    expect(() => writeQuality(blocked, "high")).not.toThrow();
  });
  it("High: every pixel and the shadows of every frame; Low: no shadows, 1.25 pixels (PRD 12.12.7a)", () => {
    const of = (q: "high" | "low", dpr: number) => { const d = drawOf(q, dpr); return [d.ratio, d.shadowEvery]; };
    expect([of("high", 2), of("high", 1), of("low", 2), of("low", 1)]).toEqual([[2, 1], [1, 1], [1.25, 0], [1, 0]]);
  });
  it("Auto draws the shadows less often, then fewer pixels, only after a run of slow frames; a hidden tab doesn't count", () => {
    let d = drawOf("auto", 2);
    const start = d;
    expect(d.ratio).toBe(1.5);
    for (let i = 0; i < 400; i++) d = autoDraw(d, i % 3 ? 16 : 40);
    expect([d.ratio, d.shadowEvery]).toEqual([start.ratio, start.shadowEvery]);
    expect(autoDraw(start, 5_000)).toEqual(start);
    for (let i = 0; i < 46; i++) d = autoDraw(d, 40);
    expect([d.ratio, d.shadowEvery]).toEqual([1.5, 4]);
    for (let i = 0; i < 46; i++) d = autoDraw(d, 40);
    expect([d.ratio, d.shadowEvery]).toEqual([1.5, 8]);
    for (let i = 0; i < 1_000; i++) d = autoDraw(d, 40);
    expect(d.ratio).toBe(1.25);
    let one = drawOf("auto", 1);
    for (let i = 0; i < 1_000; i++) one = autoDraw(one, 40);
    expect(one.ratio).toBe(1);
  });
});
