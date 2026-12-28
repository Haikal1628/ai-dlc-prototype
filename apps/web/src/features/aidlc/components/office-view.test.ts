import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import type { Limit, Step, StepKey, StepState } from "@starterkit/shared/aidlc/run";
import { networkOf } from "../network";
import { officeOf } from "../office-model";
import OfficeView from "./office-view";
import { OfficeStill } from "./office-still";
import { RunFlow } from "./run-flow";
import { both } from "./render.test-util";

const KEYS: StepKey[] = ["request", "triage", "planning", "g1", "building", "ci", "qa", "verified", "g2", "merge"];
const flow = (at: StepKey): Step[] => KEYS.map((key, i) => {
  const n = KEYS.indexOf(at);
  const state: StepState = i < n ? "done" : i === n ? "current" : "todo";
  return { key, label: key, actor: "Orchestrator", state };
});
const L = { ci: { used: 0, max: 2 }, rework: { used: 0, max: 2 }, replan: { used: 0, max: 1 } } satisfies Record<string, Limit>;
const scene = (at: StepKey) => officeOf(flow(at), networkOf(flow(at), L));
const none = () => {};

describe("the 3D office's still picture (FR-UI-22)", () => {
  it("one named picture; the people where the scene puts them; the lit chair at a person's turn; colours from tokens", () => {
    const { en, id } = both(h(OfficeStill, { scene: scene("g1") }));
    expect(en).toContain('role="img"');
    expect(en).toContain('aria-label="The office from above: The Owner&#x27;s turn: approve the plan"');
    expect(id).toContain('aria-label="Kantor dari atas: Giliran Owner: setujui rencana"');
    expect(en).toMatch(/data-who="owner" data-place="table" data-doing="wait"/);
    expect(en).toContain('data-slot="office-chair"');
    expect(en).toContain('data-table="turn"');
    expect(en).toContain("fill-role-se");
    expect(en).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });
  it("at work, no chair is lit and the approver is not in the room", () => {
    const { en } = both(h(OfficeStill, { scene: scene("building") }));
    expect(en).not.toContain('data-slot="office-chair"');
    expect(en).not.toContain('data-who="approver"');
    expect(en).toMatch(/data-who="builder" data-place="desk" data-doing="work"/);
  });
});

describe("OfficeView: the words outside the canvas", () => {
  it("the stage as a heading, who is where in plain words with a dot, the checks, the Now sentence and the way back", () => {
    const { en, id } = both(h(OfficeView, { scene: scene("ci"), narration: "The checks run.", onClose: none }));
    expect(en).toContain(">The automatic checks run</h3>");
    expect(en).toContain("Back to 2D");
    expect(id).toContain("Kembali ke 2D");
    expect(en).toContain("At the rack&#x27;s console · working");
    expect(en).toContain("Checks running");
    expect(en).toContain("The checks run.");
    // No WebGL here (a test process): the still picture, saying why, and the canvas's host stays hidden (FR-UI-22).
    expect(en).toContain('data-mode="noWebgl"');
    expect(en).toContain("Still view: this browser can&#x27;t draw 3D.");
    expect(id).toContain("Tampilan diam: browser ini tidak bisa menggambar 3D.");
    expect(en).toContain('data-slot="office-still"');
    expect(en).not.toMatch(/class="[^"]*\b(badge|chip)\b/);
  });
  it("two bars and nothing else over the room: the run with its state in one word, and the way to the next one", () => {
    const runs = { at: 1, total: 3, next: none, others: [{ runId: "b", name: "#2 Export" }, { runId: "c", name: "#3 Login" }], pick: none, auto: null, urgent: null };
    const { en, id } = both(h(OfficeView, { scene: scene("building"), narration: "Building.", title: "Add a due date", runs, onClose: none }));
    const slots = (s: string) => [...s.matchAll(/data-slot="(office-(?:title|tools|need|urgent|following|dash-back|card|next-run|more|full))"/g)].map((m) => m[1]);
    expect(slots(en)).toEqual(["office-title", "office-tools", "office-next-run", "office-more"]);
    expect(en).toMatch(/>Add a due date<\/span><span[^>]*>Building<\/span>/);
    expect(id).toMatch(/>Add a due date<\/span><span[^>]*>Membangun<\/span>/);
    expect(en).toContain("1 of 3");
    // Full view belongs to the 3D scene; the still picture has nothing to clear away.
    expect(en).not.toContain("office-full");
  });
  it("only a person's turn adds a line: whose approval it waits for, with the way to decide", () => {
    const wait = (waiting: { you: boolean; names: string[] } | null, open = true) =>
      both(h(OfficeView, { scene: scene("g1"), narration: "", title: "Add a due date", waiting, onOpenDecision: open ? none : undefined, onClose: none }));
    expect(wait({ you: false, names: ["Rina"] }).en).toContain("Waiting for Rina&#x27;s plan approval");
    expect(wait({ you: false, names: ["Rina"] }).id).toContain("Menunggu persetujuan rencana Rina");
    expect(wait({ you: true, names: [] }).en).toContain("Waiting for your plan approval");
    expect(wait(null).en).toMatch(/data-slot="office-need"[\s\S]*>Open decision<\/button>/);
    expect(wait(null, false).en).not.toContain("Open decision");
  });
  it("one tab stop for the people, the rest by the arrow keys", () => {
    const { en } = both(h(OfficeView, { scene: scene("g1"), narration: "", onClose: none }));
    const people = [...en.matchAll(/<button[^>]*data-who="[^"]+"[^>]*>/g)].map((m) => m[0]);
    expect(people.length).toBeGreaterThan(3);
    expect(people.filter((b) => b.includes('tabindex="0"'))).toHaveLength(1);
  });
});

describe("RunFlow: View in 3D", () => {
  it("a button beside the Stepper | Network toggle; the office is not there until it is pressed", () => {
    const { en, id } = both(h(RunFlow, { title: "Export", runRef: "#7", project: "Tasks app", light: false, now: "Building.", steps: flow("building"), limits: L, cost: { spentUsd: 0 }, stepper: null, onSeeWork: none }));
    expect(en).toMatch(/<button[^>]*data-slot="office-open"[^>]*>View in 3D<\/button>/);
    expect(id).toContain(">Lihat 3D</button>");
    expect(en).not.toContain('data-slot="office"');
  });
});
