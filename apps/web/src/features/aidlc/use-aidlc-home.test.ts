// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AIDLC_KEY } from "@/lib/shared/queries";
import { useAidlcReadAgain } from "./use-aidlc-home";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Home, Decisions, Requests and Projects: no stream to follow, so the page asks again on its own (nobody reloads it). */
describe("useAidlcReadAgain", () => {
  let root: Root, asked: ReturnType<typeof vi.fn>, hidden = false, online = true;
  const wait = (seconds: number) => act(async () => { await vi.advanceTimersByTimeAsync(seconds * 1000); });
  const look = async (away: boolean) => { hidden = away; await act(async () => { document.dispatchEvent(new Event("visibilitychange")); }); };
  beforeEach(async () => {
    vi.useFakeTimers();
    hidden = false; online = true;
    vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
    vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
    const client = new QueryClient();
    asked = vi.fn(async () => undefined);
    client.invalidateQueries = asked as unknown as typeof client.invalidateQueries;
    const Page = () => { useAidlcReadAgain(30); return null; };
    root = createRoot(document.body.appendChild(document.createElement("div")));
    await act(async () => root.render(h(QueryClientProvider, { client }, h(Page))));
  });
  afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; vi.useRealTimers(); vi.restoreAllMocks(); });

  it("asks for every AI-DLC read again each 30 seconds, without cutting one under way, and stops with the page", async () => {
    await wait(29);
    expect(asked).not.toHaveBeenCalled();
    await wait(1);
    expect(asked.mock.calls).toEqual([[{ queryKey: AIDLC_KEY }, { cancelRefetch: false }]]);
    await wait(60);
    expect(asked).toHaveBeenCalledTimes(3);
    await act(async () => root.render(null));
    await wait(90);
    expect(asked).toHaveBeenCalledTimes(3);
  });

  it("asks nothing in a tab nobody looks at, and at once when they come back; quick switching asks nothing twice", async () => {
    await look(true);
    await wait(120);
    expect(asked).not.toHaveBeenCalled();
    await look(false);
    expect(asked).toHaveBeenCalledTimes(1);
    await look(true); await wait(5); await look(false);
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it("waits while offline or while a dialog or a menu is open, so nothing moves under what someone is doing", async () => {
    online = false;
    await wait(30);
    online = true;
    const open = document.body.appendChild(document.createElement("div"));
    open.setAttribute("role", "dialog");
    await wait(30);
    open.setAttribute("role", "menu"); open.dataset.state = "open";
    await wait(30);
    expect(asked).not.toHaveBeenCalled();
    open.remove();
    await wait(30);
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it("goes on beside a panel that is no modal (Help): it stays open while someone works", async () => {
    const help = document.body.appendChild(document.createElement("section"));
    help.setAttribute("role", "dialog"); help.setAttribute("aria-modal", "false");
    await wait(30);
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it("a page nobody touches stops asking after half an hour, so its session can end; the first touch asks at once", async () => {
    await wait(30 * 60);
    const before = asked.mock.calls.length;
    expect(before).toBe(60);
    await wait(60 * 60);
    expect(asked).toHaveBeenCalledTimes(before);
    await act(async () => { document.dispatchEvent(new Event("pointermove")); });
    expect(asked).toHaveBeenCalledTimes(before + 1);
    await wait(60);
    expect(asked).toHaveBeenCalledTimes(before + 3);
  });

  it.each(["home", "decisions", "requests", "projects"])("the %s page asks again every half minute", (page) => {
    expect(readFileSync(path.join(import.meta.dirname, `${page}-screen.tsx`), "utf8")).toMatch(/^ {2}useAidlcReadAgain\(30\);$/m);
  });
});
