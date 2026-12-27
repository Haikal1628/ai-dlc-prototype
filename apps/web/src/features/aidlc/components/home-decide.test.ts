// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AidlcHomeDto } from "@starterkit/shared/contracts/aidlc";
import { inApp } from "./render.test-util";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
const { DecideCard } = await import("./home-v4");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; document.body.innerHTML = ""; push.mockClear(); });
const card = (n: number) => ({ runId: `r${n}`, projectId: "p", projectName: "Shop", spaceId: "s", number: n, title: `Request ${n}`, gate: "g1" as const, role: "Owner", waitingMs: 60_000, risk: null, blocker: false, pool: [], yours: false });
const home = (...n: number[]) => ({ needsAction: { items: n.map(card), total: n.length, typicalWaitMs: null }, projects: [] }) as unknown as AidlcHomeDto;
const show = async (...n: number[]) => {
  if (!root) root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root!.render(inApp(h(DecideCard, { h: home(...n) }))));
};
const press = (key: string) => act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key })); });
const open = () => [...document.querySelectorAll("li[data-open]")].map((x) => x.querySelector("a")?.textContent);

describe("Home's decisions: the open card", () => {
  it("stays the one someone is on when the list, read again every half minute, changes around it", async () => {
    await show(1, 2, 3);
    expect(open()).toEqual(["Request 1"]);
    await press("j");
    expect(open()).toEqual(["Request 2"]);
    await show(9, 1, 2, 3);
    expect(open()).toEqual(["Request 2"]);
    // Decided by someone else meanwhile: the first card is open again.
    await show(9, 1, 3);
    expect(open()).toEqual(["Request 9"]);
  });

  it("stays the one that was simply on top when another comes in above it, before anyone touched the list", async () => {
    await show();
    await show(1, 2);
    expect(open()).toEqual(["Request 1"]);
    await show(9, 1, 2);
    expect(open()).toEqual(["Request 1"]);
    await press("k");
    expect(open()).toEqual(["Request 9"]);
  });

  it("J stops at the last card shown, never on one that is not on the page", async () => {
    await show(1, 2, 3, 4, 5, 6, 7, 8);
    for (let k = 0; k < 9; k++) await press("j");
    expect(open()).toEqual(["Request 6"]);
    await press("k");
    expect(open()).toEqual(["Request 5"]);
  });
});
