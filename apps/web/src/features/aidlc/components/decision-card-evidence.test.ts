// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DecisionCard, type DecisionCardProps } from "./decision-card";
import { inApp } from "./render.test-util";

// G2's evidence loads on demand (bundle budget): Approve waits for it, so nobody approves what they could not see
// (design, 23 Dec 2026). The part is held until the test lets it go, and can fail as a missing chunk does.
const gate = vi.hoisted(() => {
  let open!: () => void;
  const ready = new Promise<void>((r) => { open = r; });
  return { ready, open, fail: false };
});
vi.mock("./g2-facts", async () => {
  await gate.ready;
  const real = await vi.importActual<typeof import("./g2-facts")>("./g2-facts");
  return {
    ...real,
    G2Facts: (p: Parameters<typeof real.G2Facts>[0]) => {
      if (gate.fail) throw Object.assign(new Error("Loading chunk 42 failed."), { name: "ChunkLoadError" });
      return real.G2Facts(p);
    },
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; document.body.innerHTML = ""; });
async function mount(p: DecisionCardProps) {
  const el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
  await act(async () => root!.render(inApp(h(DecisionCard, p))));
  return el;
}
async function until(check: () => boolean) {
  for (let i = 0; i < 100 && !check(); i++) await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  expect(check()).toBe(true);
}
const button = (el: HTMLElement, name: string) => [...el.querySelectorAll("button")].find((b) => b.textContent?.trim() === name)!;
const g2: DecisionCardProps = {
  variant: "g2", role: "Tech Lead", request: "Dimas's request: fix the date format", change: { before: "2026-12-17", after: "17/12/2026" },
  checks: [{ label: "Automatic tests", ok: true }], recommendation: { choice: "approve", because: "allChecks" }, onDecide: () => {},
};
const WAIT = "Approve when the evidence above is shown. If it doesn't load, reload the page.";

describe("G2's evidence loads on demand; Approve waits for it", () => {
  it("until the evidence shows, Approve is blocked with the reason; Ask for a fix and Reject the work stay usable", async () => {
    const decide = vi.fn();
    const el = await mount({ ...g2, onDecide: decide });
    expect(el.querySelector('[data-slot="g2-facts"]')).toBeNull();
    expect(button(el, "Approve").getAttribute("aria-disabled")).toBe("true");
    expect(el.textContent).toContain(WAIT);
    await act(async () => button(el, "Approve").click());
    expect(decide).not.toHaveBeenCalled();
    for (const name of ["Ask for a fix", "Reject the work"]) expect(button(el, name).hasAttribute("aria-disabled")).toBe(false);
    gate.open();
    await until(() => !!el.querySelector('[data-slot="g2-facts"]') && !button(el, "Approve").hasAttribute("aria-disabled"));
    expect(el.querySelector('[data-slot="g2-facts"]')?.textContent).toContain("17/12/2026");
    expect(button(el, "Approve").hasAttribute("aria-disabled")).toBe(false);
    await act(async () => button(el, "Approve").click());
    expect(decide).toHaveBeenCalledWith(expect.objectContaining({ choice: "approve" }));
  });
  it("evidence that fails to load shows the reload part, and Approve stays blocked with the reason", async () => {
    gate.fail = true;
    gate.open(); // the part's module arrives (each test may run alone); rendering it then fails as a missing chunk does
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const el = await mount(g2);
    await until(() => el.textContent!.includes("Couldn't load this part of the page"));
    err.mockRestore();
    gate.fail = false;
    expect(el.textContent).toContain("Reload page");
    expect(button(el, "Approve").getAttribute("aria-disabled")).toBe("true");
    expect(el.textContent).toContain(WAIT);
    expect(button(el, "Ask for a fix").hasAttribute("aria-disabled")).toBe(false);
  });
});
