import { describe, expect, it } from "vitest";
import { closesOnEsc, enterScreen, leftScreen } from "./office-screen";

const host = (ok: boolean) => {
  const calls: string[] = [];
  return { calls, el: { requestFullscreen: () => { calls.push("request"); return ok ? Promise.resolve() : Promise.reject(new Error("denied")); } } };
};

describe("the 3D office opens full screen (PRD 0.90, §12.12.7)", () => {
  it("asks for full screen at once, in the click, and opens there when the browser agrees", async () => {
    const h = host(true);
    const p = enterScreen(h.el, { fullscreenEnabled: true });
    expect(h.calls).toEqual(["request"]); // before any await: the click's user gesture still counts
    expect(await p).toBe("full");
  });
  it("falls back to a layer over the whole window when the browser refuses or has no full screen", async () => {
    expect(await enterScreen(host(false).el, { fullscreenEnabled: true })).toBe("layer");
    const off = host(true);
    expect(await enterScreen(off.el, { fullscreenEnabled: false })).toBe("layer");
    expect(off.calls).toEqual([]);
    expect(await enterScreen({}, { fullscreenEnabled: true })).toBe("layer");
  });
  it("leaving full screen (the browser's Esc) closes the office; other changes don't", () => {
    const el = {} as Element, other = {} as Element;
    expect(leftScreen("full", { fullscreenElement: null }, el)).toBe(true);
    expect(leftScreen("full", { fullscreenElement: other }, el)).toBe(true);
    expect(leftScreen("full", { fullscreenElement: el }, el)).toBe(false);
    expect(leftScreen("layer", { fullscreenElement: null }, el)).toBe(false);
    expect(leftScreen(null, { fullscreenElement: null }, el)).toBe(false);
  });
  it("Esc closes the layer; in full screen the browser's own Esc does it, so the page never handles it twice", () => {
    expect(closesOnEsc("layer", "Escape")).toBe(true);
    expect(closesOnEsc("full", "Escape")).toBe(false);
    expect(closesOnEsc("layer", "Enter")).toBe(false);
    expect(closesOnEsc(null, "Escape")).toBe(false);
  });
});
