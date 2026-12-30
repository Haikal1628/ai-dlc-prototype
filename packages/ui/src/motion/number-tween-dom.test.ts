// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NumberTween } from "./number-tween";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
afterEach(async () => { await act(async () => root?.unmount()); root = null; document.body.innerHTML = ""; vi.useRealTimers(); });
const shown = (host: HTMLElement) => host.querySelectorAll('[aria-hidden="true"]')[1]!.textContent;
const fmt = (v: number) => String(Math.round(v));

async function mount(node: ReturnType<typeof h>) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(node));
  return host;
}

describe("NumberTween countUp (PRD 12.8: data that first shows counts up once)", () => {
  it("after mount it starts from 0 and ends on the value; a later value moves from the old one, never from 0 again", async () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "performance", "Date"] });
    const host = await mount(h(NumberTween, { value: 40, format: fmt, countUp: true }));
    // The entry starts its clock at the first frame, and shows its first value on the next.
    await act(async () => { vi.advanceTimersByTime(16); });
    await act(async () => { vi.advanceTimersByTime(16); });
    expect(Number(shown(host))).toBeLessThan(40);
    await act(async () => { vi.advanceTimersByTime(300); });
    const mid = Number(shown(host));
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(40);
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(shown(host)).toBe("40");
    await act(async () => root!.render(h(NumberTween, { value: 44, format: fmt, countUp: true })));
    await act(async () => { vi.advanceTimersByTime(16); });
    expect(Number(shown(host))).toBeGreaterThanOrEqual(40);
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(shown(host)).toBe("44");
  });
  it("reduced motion: no count, the value stays", async () => {
    window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as unknown as typeof window.matchMedia;
    const host = await mount(h(NumberTween, { value: 40, format: fmt, countUp: true }));
    expect(shown(host)).toBe("40");
  });
});

describe("NumberTween countUp after a long hydration", () => {
  it("a main thread blocked past the tween's length before the first frame still shows the count, not a jump", async () => {
    window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as unknown as typeof window.matchMedia;
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "performance", "Date"] });
    // The effect reads the clock 1 s before the first frame comes (dev hydration, a slow device).
    const real = performance.now.bind(performance);
    const spy = vi.spyOn(performance, "now").mockImplementation(() => real() - 1000);
    const host = await mount(h(NumberTween, { value: 40, format: fmt, countUp: true }));
    spy.mockRestore();
    await act(async () => { vi.advanceTimersByTime(16); });
    await act(async () => { vi.advanceTimersByTime(250); });
    const mid = Number(shown(host));
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(40);
    spy.mockRestore();
  });
});
