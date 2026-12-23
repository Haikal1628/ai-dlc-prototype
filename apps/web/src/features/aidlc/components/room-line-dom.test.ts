// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { RoomLine } from "./room-line";
import { inApp } from "./render.test-util";
import { roomLeft } from "../room-left";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; document.body.innerHTML = ""; });
const L = (ci: number, rework: number) => roomLeft({ ci: { used: ci, max: 2 }, rework: { used: rework, max: 2 }, replan: { used: 0, max: 1 } });

describe("Room left: a counter that goes up pulses once (U13, Q33)", () => {
  it("nothing moves on first paint; a test fix or a send-back used makes only its own number pop", async () => {
    const el = document.createElement("div");
    document.body.append(el);
    root = createRoot(el);
    const popping = () => [...el.querySelectorAll('[data-slot="room-count"]')].filter((x) => x.classList.contains("animate-pop")).map((x) => x.getAttribute("data-kind"));
    await act(async () => root!.render(inApp(h(RoomLine, { rooms: L(0, 0) }))));
    expect(popping()).toEqual([]);
    await act(async () => root!.render(inApp(h(RoomLine, { rooms: L(1, 0) }))));
    expect(popping()).toEqual(["ci"]);
    await act(async () => root!.render(inApp(h(RoomLine, { rooms: L(1, 1) }))));
    expect(popping()).toEqual(["rework"]);
    // A refetch with the same counts replays nothing.
    await act(async () => root!.render(inApp(h(RoomLine, { rooms: L(1, 1) }))));
    expect(popping()).toEqual(["rework"]);
  });
});
