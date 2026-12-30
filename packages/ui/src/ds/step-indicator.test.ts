import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { type IndicatorStep, Stepper, StepIndicator } from "./step-indicator";

const steps: IndicatorStep[] = [
  { id: "a", label: "Request", status: "done", meta: "09:12" },
  { id: "b", label: "Plan", status: "disabled", description: "Skipped (light path)" },
  { id: "c", label: "CI", status: "current", meta: h("span", { "data-testid": "counter" }, "CI 2/2") },
  { id: "d", label: "Review", status: "todo" },
];

describe("Stepper", () => {
  it("a step's meta (a time, a loop counter) shows beside its label, in every layout that lists steps", () => {
    for (const layout of ["vertical", "horizontal"] as const) {
      const out = renderToStaticMarkup(h(Stepper, { steps, label: "Run steps", layout }));
      expect(out).toContain("09:12");
      expect(out).toContain('data-testid="counter"');
      expect(out).toContain("Skipped (light path)");
      expect(out).toMatch(/aria-current="step"[^>]*>.*CI 2\/2/);
    }
  });

  it("words default to English and can be replaced (a translated page passes its own)", () => {
    const en = renderToStaticMarkup(h(Stepper, { steps, label: "Run steps", layout: "compact" }));
    expect(en).toContain("Step 3 of 4 · CI");
    expect(en).toContain("Next: Review");
    const id = renderToStaticMarkup(h(Stepper, { steps, label: "Langkah run", layout: "compact", words: { stepOf: (n: number, t: number) => `Langkah ${n} dari ${t}`, next: (l: string) => `Berikutnya: ${l}`, final: "Langkah terakhir" } }));
    expect(id).toContain("Langkah 3 dari 4 · CI");
    expect(id).toContain("Berikutnya: Review");
    const last = renderToStaticMarkup(h(Stepper, { steps: steps.map((s) => ({ ...s, status: s.id === "d" ? "current" as const : "done" as const })), label: "x", layout: "compact", words: { final: "Langkah terakhir" } }));
    expect(last).toContain("Langkah terakhir");
  });

  it("compact: every step done points at the last step, not the first (a merged run)", () => {
    const all = renderToStaticMarkup(h(Stepper, { steps: steps.map((s) => ({ ...s, status: "done" as const })), label: "x", layout: "compact" }));
    expect(all).toContain(`Step 4 of 4 · ${steps[3]!.label}`);
    expect(all).not.toContain("Step 1 of 4");
  });

  it("each step's status is text for a screen reader, in the caller's words when given", () => {
    const en = renderToStaticMarkup(h(StepIndicator, { steps, label: "Run steps" }));
    expect(en).toContain('<span class="sr-only"> (Current step)</span>');
    const id = renderToStaticMarkup(h(StepIndicator, { steps, label: "Langkah", words: { status: { current: "Langkah sekarang" } } }));
    expect(id).toContain(" (Langkah sekarang)");
    expect(id).toContain(" (Done)");
  });
});
