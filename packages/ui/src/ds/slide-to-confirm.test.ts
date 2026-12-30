import { describe, expect, it } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SLIDE_START, slide, type Slide, type SlideAction } from "./slide-to-confirm-model";
import { SlideToConfirm } from "./slide-to-confirm";

/** Runs the actions in order and counts how often it fired. */
const play = (actions: SlideAction[], locked = false) => {
  let s: Slide = SLIDE_START, fired = 0;
  for (const a of actions) { const r = slide(s, a, locked); s = r.s; if (r.fire) fired++; }
  return { s, fired };
};

describe("SlideToConfirm (design-system §5.20, PRD 0.91: press and slide to the end)", () => {
  it("locked: nothing moves and nothing fires, by pointer or keyboard", () => {
    expect(play([{ type: "press" }, { type: "move", value: 100 }, { type: "release" }, { type: "key", key: "End" }], true)).toEqual({ s: SLIDE_START, fired: 0 });
  });
  it("a press and release in place (a click) does nothing", () => {
    expect(play([{ type: "press" }, { type: "release" }])).toEqual({ s: SLIDE_START, fired: 0 });
  });
  it("let go before the end and it springs back to the start without firing", () => {
    const mid = play([{ type: "press" }, { type: "move", value: 62 }]);
    expect(mid.s.value).toBe(62);
    expect(play([{ type: "press" }, { type: "move", value: 99 }, { type: "release" }])).toEqual({ s: SLIDE_START, fired: 0 });
  });
  it("moving without a press does nothing", () => {
    expect(play([{ type: "move", value: 80 }]).s.value).toBe(0);
  });
  it("released at the end fires once, and nothing after that fires again", () => {
    const r = play([{ type: "press" }, { type: "move", value: 140 }, { type: "release" }, { type: "press" }, { type: "move", value: 100 }, { type: "release" }, { type: "key", key: "End" }]);
    expect(r.fired).toBe(1);
    expect(r.s).toMatchObject({ value: 100, fired: true });
  });
  it("keyboard: → held steps it along and fires at the end, letting go springs back, End fires at once, Home resets", () => {
    const steps = Array.from({ length: 10 }, (): SlideAction => ({ type: "key", key: "ArrowRight" }));
    expect(play(steps).fired).toBe(1);
    expect(play([...steps.slice(0, 4), { type: "key", key: "ArrowLeft" }]).s.value).toBe(30);
    expect(play([...steps.slice(0, 4), { type: "keyup", key: "ArrowRight" }])).toEqual({ s: SLIDE_START, fired: 0 });
    expect(play([{ type: "key", key: "End" }]).fired).toBe(1);
    expect(play([...steps.slice(0, 3), { type: "key", key: "Home" }]).s.value).toBe(0);
    expect(play([{ type: "key", key: "Enter" }, { type: "key", key: " " }]).fired).toBe(0);
  });
  it("reset (a failure kept in the dialog) puts the knob back at the start, ready again", () => {
    const r = play([{ type: "key", key: "End" }, { type: "reset" }, { type: "key", key: "End" }]);
    expect(r.fired).toBe(2);
  });

  const markup = (o: Partial<Parameters<typeof SlideToConfirm>[0]> = {}) => renderToStaticMarkup(h(SlideToConfirm, {
    label: "Slide to stop AI in Toko Online", ready: "Slide to stop AI", sliding: "Keep sliding", locked: false, lockedText: "Write a reason first",
    pendingText: "Stopping AI…", onConfirm: async () => undefined, ...o,
  }));
  it("is a slider from 0 to 100 with its label and the words for where it is", () => {
    const html = markup();
    expect(html).toContain('role="slider"');
    expect(html).toContain('aria-valuemin="0"');
    expect(html).toContain('aria-valuemax="100"');
    expect(html).toContain('aria-valuenow="0"');
    expect(html).toContain('aria-label="Slide to stop AI in Toko Online"');
    expect(html).toContain('aria-valuetext="Slide to stop AI"');
    expect(html).toContain("Slide to stop AI");
  });
  it("locked shows why and is disabled to assistive tech, with the knob greyed", () => {
    const html = markup({ locked: true });
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain("Write a reason first");
    expect(html).toContain('data-state="locked"');
  });
  it("reduced motion: the knob jumps back, no spring; depth from shadow tokens, no gradient", () => {
    const html = markup();
    expect(html).toContain("motion-reduce:transition-none");
    expect(html).toContain("shadow-slide-track");
    expect(html).toContain("shadow-slide-knob");
    expect(html).not.toMatch(/gradient/);
  });
});
