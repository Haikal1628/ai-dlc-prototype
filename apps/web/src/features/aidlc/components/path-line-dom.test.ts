// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { PathLine } from "./path-line";
import { inApp } from "./render.test-util";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; document.body.innerHTML = ""; });

describe("New request: the path text swaps softly when it changes (U13, Q33)", () => {
  it("no fade on first paint or on the same path; a move to the other path fades the new words in once", async () => {
    const el = document.createElement("div");
    document.body.append(el);
    root = createRoot(el);
    const box = () => el.querySelector('[data-slot="request-path"]')!;
    const show = (path: "light" | "full") => act(async () => root!.render(inApp(h(PathLine, { path }))));
    await show("light");
    expect([box().textContent, box().classList.contains("animate-fade")]).toEqual(["Small change: straight to building", false]);
    await show("light");
    expect(box().classList.contains("animate-fade")).toBe(false);
    const before = box();
    await show("full");
    expect([box().textContent, box().classList.contains("animate-fade"), box() === before]).toEqual(["Larger change: plan first", true, false]);
    expect(box().className).toContain("motion-reduce:animate-none");
  });
});
