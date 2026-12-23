// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { RoleRail } from "./role-rail-view";
import { inApp } from "./render.test-util";
import type { RailRole } from "../role-rail";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; document.body.innerHTML = ""; });
const rail: RailRole[] = [{ agent: "Planner", state: "done" }, { agent: "Builder", state: "now", task: 2, of: 4 }, { agent: "QA", state: "next" }];

describe("See the work's mini rail (v4): names on hover, focus and a click", () => {
  it("a click shows the role's name, a second click or Escape hides it; each circle is a keyboard button", async () => {
    const el = document.createElement("div");
    document.body.append(el);
    root = createRoot(el);
    await act(async () => root!.render(inApp(h(RoleRail, { rail, still: false }))));
    const btn = el.querySelector<HTMLButtonElement>('[data-agent="Builder"] button')!;
    const tip = () => el.querySelector('[data-agent="Builder"] [data-slot="role-tip"]')!;
    expect(btn.getAttribute("aria-label")).toBe("Software Engineer · Task 2 of 4");
    expect(tip().hasAttribute("data-open")).toBe(false);
    await act(async () => btn.click());
    expect([tip().hasAttribute("data-open"), btn.getAttribute("aria-expanded")]).toEqual([true, "true"]);
    await act(async () => btn.click());
    expect(tip().hasAttribute("data-open")).toBe(false);
    await act(async () => btn.click());
    await act(async () => btn.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(tip().hasAttribute("data-open")).toBe(false);
    // Only one name is open at a time.
    await act(async () => btn.click());
    await act(async () => el.querySelector<HTMLButtonElement>('[data-agent="QA"] button')!.click());
    expect(el.querySelectorAll('[data-slot="role-tip"][data-open]')).toHaveLength(1);
    // Keyboard focus shows it too (CSS group-focus-visible), so every circle is a focusable button.
    expect(el.querySelectorAll('[data-slot="role-node"] button[type="button"]')).toHaveLength(3);
    expect(tip().className).toMatch(/group-focus-visible:opacity-100/);
    expect(tip().className).toMatch(/group-hover:opacity-100/);
  });
});
