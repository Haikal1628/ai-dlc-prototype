// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AidlcDesignDto } from "@starterkit/shared/contracts/aidlc";
import { DESIGN_STATES, DESIGN_THEMES } from "@starterkit/shared/aidlc/figma";
import { aidlcRunDesign } from "@/lib/shared/queries";
import { inApp } from "./render.test-util";
import DesignCard from "./design-card";
import DesignViewer from "./design-viewer";
import type { DesignNotes, DesignSpotAt } from "../design-notes";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const KEYS = DESIGN_THEMES.flatMap((m) => [`design-system/${m}`, ...["cart", "pay"].flatMap((s) => DESIGN_STATES.map((x) => `${s}/${x}-${m}`))]);
const done: AidlcDesignDto = {
  id: "d1", state: "done", basis: "app", begun: true, keptVersion: "Before v1.0.1", commit: "a", laterApp: false, reason: null, mayRetry: false, version: "1.0.1",
  screens: [{ id: "cart", name: "Cart" }, { id: "pay", name: "Payment" }], notInCode: ["cart/stale"],
  check: { done: true, loose: [], unsure: [], contrastUnsure: [], controls: 0, contrast: [] },
  pictures: KEYS.map((key) => ({ id: key.replace("/", "_"), key, width: 1440, height: 900 })), createdAt: "2026-12-28T00:00:00Z", finishedAt: "2026-12-28T00:04:00Z",
};
let root: Root | undefined, el: HTMLElement, renders = 0;
beforeEach(() => { el = document.createElement("div"); document.body.append(el); root = createRoot(el); window.history.replaceState(null, "", "/aidlc/requests/r"); });
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const card = async (design: AidlcDesignDto | null, agentOff = false) => {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  qc.setQueryData(aidlcRunDesign("s", "r").key, { design });
  await act(async () => root!.render(inApp(h(QueryClientProvider, { key: ++renders, client: qc }, h(DesignCard, { space: "s", id: "r", project: "Kasir", figmaUrl: "https://www.figma.com/design/x", agentOff })))));
  return el.textContent ?? "";
};
const button = (name: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === name || b.getAttribute("aria-label") === name);

describe("the design on a run page", () => {
  it("none asked for: nothing", async () => { expect(await card(null)).toBe(""); });
  it("each state reads as itself: waiting, drawing, not needed and failed never look alike", async () => {
    const seen = [];
    for (const state of ["pending", "running", "skipped", "failed"] as const) seen.push(await card({ ...done, state, pictures: [], begun: false, reason: state === "failed" ? "stopped" : null }));
    expect(seen.map((x) => [x.includes("waits to be drawn"), x.includes("is drawing the design"), x.includes("No new design needed"), x.includes("was not updated")])).toEqual([
      [true, false, false, false], [false, true, false, false], [false, false, true, false], [false, false, false, true]]);
    expect(seen[2]).not.toContain("Try again");
  });
  it("failed: who may manage tries again by one POST; others read who can", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: string, i?: RequestInit) => { calls.push(`${i?.method ?? "GET"} ${u}`); return new Response("{}", { status: 202 }); }));
    const failed = { ...done, state: "failed" as const, pictures: [], reason: "stopped" };
    expect(await card(failed)).toContain("Product Owner can try again");
    expect(button("Try again")).toBeUndefined();
    expect(await card({ ...failed, mayRetry: true })).toContain('The version "Before v1.0.1" in Figma is the file as it was before.');
    await act(async () => button("Try again")!.click());
    expect(calls.filter((c) => c.startsWith("POST"))).toEqual(["POST /api/spaces/s/aidlc/runs/r/design/retry"]);
  });
  it("merged while Figma or its agent was off: said as that, never as no design needed", async () => {
    const text = await card({ ...done, state: "skipped", pictures: [], reason: "off" });
    expect([text.includes("The design was not drawn"), text.includes("was off when this request was added"), text.includes("No new design needed")]).toEqual([true, true, false]);
  });
  it("the UI/UX Designer off: what waits or failed says nothing is drawn until it is on, and offers no Try again", async () => {
    const off = "Nothing is drawn until the UI/UX Designer is turned on.";
    const waits = await card({ ...done, state: "pending", pictures: [] }, true);
    expect([waits.includes(off), waits.includes("starts on its own")]).toEqual([true, false]);
    const failed = await card({ ...done, state: "failed", pictures: [], reason: "stopped", mayRetry: true }, true);
    expect([failed.includes(off), failed.includes("can try again"), button("Try again")]).toEqual([true, false, undefined]);
    expect(await card(done, true)).not.toContain(off);
  });
  it("done: the design system and each screen, opened by address; a later app is said", async () => {
    expect(await card(done)).not.toContain("other requests");
    expect([...el.querySelectorAll("img")].map((x) => x.getAttribute("src"))).toEqual(["design-system_light", "cart_data-light", "pay_data-light"].map((p) => `/api/spaces/s/aidlc/designs/d1/pictures/${p}`));
    await act(async () => button("Open large: Cart, with data")!.click());
    expect(window.location.search).toBe("?design=cart.data");
    expect(await card({ ...done, laterApp: true })).toContain("changes from other requests may be in them too");
  });
});

describe("a new app: the design is approved with its plan", () => {
  const show = async (design: AidlcDesignDto | null, plan: "waiting" | "part", all: DesignNotes = {}) => {
    const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    qc.setQueryData(aidlcRunDesign("s", "r").key, { design, plan: plan === "waiting" ? "waiting" : "ready" });
    await act(async () => root!.render(inApp(h(QueryClientProvider, { key: ++renders, client: qc }, h(DesignCard, { space: "s", id: "r", project: "Kasir", figmaUrl: null, agentOff: false, plan, notes: { all, set: () => {}, remove: () => {} } })))));
    return el.textContent ?? "";
  };
  it("waiting: not asked for yet, and the design of the plan before it, both read as waiting; then as being drawn", async () => {
    for (const d of [null, done]) expect(await show(d, "waiting")).toContain("The design waits to be drawn");
    const text = await show({ ...done, state: "running", pictures: [] }, "waiting");
    expect([text.includes("is drawing the design"), text.includes("The plan is approved together with it.")]).toEqual([true, true]);
  });
  it("a design made for a plan and not finished says nothing once that plan is decided", async () => {
    for (const state of ["pending", "failed", "skipped"] as const) expect(await card({ ...done, basis: "design", state, pictures: [] })).toBe("");
    expect(await card({ ...done, basis: "design" })).toContain("The design");
  });
  it("a part of the Decision card: no card of its own, a mark on the screen with a note", async () => {
    expect(await show(done, "part", { "cart.loading": "Too dark" })).toContain("The design");
    expect(el.querySelector("h4")?.textContent).toBe("The design");
    expect([button("Open large: Cart, with data")!.textContent!.includes("Your note"), button("Open large: Payment, with data")!.textContent!.includes("Your note")]).toEqual([true, false]);
  });
});

describe("the viewer", () => {
  let at: DesignSpotAt | null, moves: (DesignSpotAt | null)[];
  const show = async (x: DesignSpotAt | null, design = done) => {
    at = x;
    await act(async () => root!.render(inApp(h(DesignViewer, { space: "s", design, project: "Kasir", figmaUrl: null, theme: "light", at, onAt: (y) => { moves.push(y); }, onClose: () => {}, returnFocus: () => null }))));
  };
  const text = () => document.querySelector("[role=dialog]")!.textContent!;
  const press = (key: string, on: Element = document.activeElement!) => act(async () => { on.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); });
  beforeEach(() => { moves = []; });

  it("the board: a row for each screen with its five states, then the design system; dark swaps every picture", async () => {
    await show(null);
    expect([...document.querySelectorAll("tbody tr")].map((r) => [r.querySelector("th")!.textContent, r.querySelectorAll("img").length])).toEqual([["Cart", 5], ["Payment", 5], ["Design system", 1]]);
    expect(button("Open large: Cart, old data. Not in the app")).toBeDefined();
    await act(async () => button("Dark")!.click());
    expect([...document.querySelectorAll("img")].every((x) => x.getAttribute("src")!.endsWith("dark"))).toBe(true);
  });
  it("large: the keyboard is on the picture, the arrow keys move, and going back lands on the picture left", async () => {
    await show(null);
    await show({ screen: "cart", state: "stale" });
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Cart, old data");
    expect(text()).toContain("The app doesn't have this state yet.");
    await press("ArrowLeft"); await press("ArrowDown"); await press("ArrowRight");
    expect(moves).toEqual([{ screen: "cart", state: "error" }, { screen: "pay", state: "data" }]);
    await show(null);
    expect(document.activeElement?.getAttribute("data-spot")).toBe("cart.stale");
  });
  it("both themes side by side; zoomed in, the arrow keys only scroll", async () => {
    await show({ screen: "cart", state: "data" });
    await act(async () => button("Both")!.click());
    expect([...document.querySelectorAll("figure img")].map((x) => x.getAttribute("alt"))).toEqual(["Cart, with data, light", "Cart, with data, dark"]);
    await act(async () => button("Zoom in")!.click());
    expect(button("Fit")!.getAttribute("aria-pressed")).toBe("true");
    await press("ArrowRight", document.querySelector("[aria-label='Cart, with data']")!);
    expect(moves).toEqual([]);
  });
  it("a note on each picture, only for who decides: saving again changes it, and what was typed is kept when the picture is left", async () => {
    await show({ screen: "cart", state: "data" });
    expect(document.querySelector("[data-slot=design-notes]")).toBeNull();
    const set: [string, string][] = [], removed: string[] = [];
    const withNotes = (x: DesignSpotAt | null, all: DesignNotes) => act(async () => root!.render(inApp(h(DesignViewer, { space: "s", design: done, project: "Kasir", figmaUrl: null, theme: "light", at: x,
      notes: { all, set: (k, v) => { set.push([k, v]); }, remove: (k) => { removed.push(k); } }, onAt: (y) => { moves.push(y); }, onClose: () => {}, returnFocus: () => null }))));
    await withNotes({ screen: "cart", state: "loading" }, {});
    const box = document.querySelector<HTMLInputElement>("#design-note")!;
    expect([document.querySelector("label[for=design-note]")!.textContent, text().includes("No notes yet")]).toEqual(["Note on Cart, loading", true]);
    const write = (v: string) => act(async () => {
      const now = document.querySelector<HTMLInputElement>("#design-note")!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(now, v);
      now.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await write("  ");
    await act(async () => button("Save note")!.click());
    await write(" Too dark ");
    await act(async () => button("Save note")!.click());
    expect([set, document.activeElement === box]).toEqual([[["cart.loading", "Too dark"]], true]);
    await press("ArrowRight", box);
    expect(moves).toEqual([]);
    await withNotes({ screen: "cart", state: "loading" }, { "cart.loading": "Too dark", "gone.data": "An older screen" });
    expect([text().includes("Too dark"), text().includes("1 note"), text().includes("An older screen")]).toEqual([true, true, false]);
    await act(async () => button("Remove")!.click());
    expect([removed, document.querySelector<HTMLInputElement>("#design-note")!.value]).toEqual([["cart.loading"], ""]);
    // Another picture: its field holds its own note. Left with something typed and not saved, that is saved to it.
    await withNotes({ screen: "pay", state: "data" }, { "pay.data": "Bigger total" });
    expect(document.querySelector<HTMLInputElement>("#design-note")!.value).toBe("Bigger total");
    await write("Bigger total and change");
    await withNotes(null, { "pay.data": "Bigger total" });
    expect(set.at(-1)).toEqual(["pay.data", "Bigger total and change"]);
    await withNotes(null, { "cart.loading": "Too dark" });
    expect(button("Open large: Cart, loading. Your note")).toBeDefined();
  });
  it("a picture that can't be loaded says so and can be asked for again", async () => {
    await show({ screen: "cart", state: "data" });
    await act(async () => { document.querySelector("figure img")!.dispatchEvent(new Event("error")); });
    expect(text()).toContain("This picture couldn't be loaded.");
    await act(async () => button("Try again")!.click());
    expect(document.querySelectorAll("figure img")).toHaveLength(1);
  });
});
