// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ArrivalFocus, arrivalTarget, markNavigation, mayMove } from "./arrival-focus";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let path = "/";
vi.mock("next/navigation", () => ({ usePathname: () => path }));

describe("ArrivalFocus", () => {
  let root: Root | null = null;
  const frames = () => act(async () => { for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r)); });
  /** The page at `to` in another route group, whose layout builds the whole shell anew. */
  async function open(to: string) {
    history.replaceState(null, "", to);
    path = to;
    const old = root;
    if (old) await act(async () => old.unmount());
    document.body.innerHTML = `<button id="menu"></button><div id="shell"></div><main id="content"><h1 tabindex="-1">${to}</h1></main>`;
    root = createRoot(document.getElementById("shell")!);
    await act(async () => root!.render(h(ArrivalFocus)));
    await frames();
  }
  const focused = () => document.activeElement?.tagName;
  afterEach(async () => { await act(async () => root?.unmount()); root = null; });

  it("a document load leaves focus where the browser starts; a page in another route group gets it on its heading", async () => {
    await open("/aidlc");
    expect(focused()).toBe("BODY");
    markNavigation("/users");
    await open("/users");
    expect(focused()).toBe("H1");
  });
  it("Back into another route group leaves focus alone", async () => {
    await open("/me");
    history.replaceState(null, "", "/aidlc");
    window.dispatchEvent(new PopStateEvent("popstate"));
    await open("/aidlc");
    expect(focused()).toBe("BODY");
  });
});

describe("arrivalTarget", () => {
  it("is the live page's h1, never the leaving page, a held shape or anything outside the content", () => {
    document.body.innerHTML = `
      <div data-frozen-holder><h1 id="copy">Old</h1></div>
      <main id="content">
        <div inert aria-hidden="true"><h1 id="leaving">Old</h1></div>
        <div data-held><h1 id="held">Shape</h1></div>
        <div data-page><h1 id="live" tabindex="-1">Users</h1></div>
      </main>`;
    expect(arrivalTarget()?.id).toBe("live");
  });

  it("is null while the new page has no heading yet (a route loading shape)", () => {
    document.body.innerHTML = `<main id="content"><div role="status" aria-label="Loading page"></div></main>`;
    expect(arrivalTarget()).toBeNull();
  });
});

describe("mayMove", () => {
  it("moves from the body, from inside the leaving page and from what had focus when code asked for this route", () => {
    document.body.innerHTML = `<button id="trigger"></button><div inert><button id="old"></button></div>`;
    const trigger = document.getElementById("trigger");
    expect(mayMove(document.body, "/users")).toBe(true);
    expect(mayMove(document.getElementById("old"), "/users")).toBe(true);
    expect(mayMove(trigger, "/users", trigger)).toBe(true);
  });

  it("moves from the link the user followed: its own address is the route that committed", () => {
    document.body.innerHTML = `<a id="users" href="/users?role=Viewer"></a>`;
    expect(mayMove(document.getElementById("users"), "/users")).toBe(true);
  });

  it("keeps focus on a link elsewhere, another control or a field (nothing stored decides it)", () => {
    document.body.innerHTML = `<a id="roles" href="/roles"></a><button id="search"></button><input id="field">`;
    for (const id of ["roles", "search", "field"]) expect(mayMove(document.getElementById(id), "/users")).toBe(false);
  });

  it("with a mark, only what had focus then moves: a second link to the same page the user tabbed to keeps focus (B5)", () => {
    document.body.innerHTML = `<a id="parent" href="/workflows"></a><a id="child" href="/workflows"></a>`;
    const parent = document.getElementById("parent");
    expect(mayMove(parent, "/workflows", parent)).toBe(true);
    expect(mayMove(document.getElementById("child"), "/workflows", parent)).toBe(false);
    expect(mayMove(document.getElementById("child"), "/workflows")).toBe(true); // no mark: the address decides
  });
});
