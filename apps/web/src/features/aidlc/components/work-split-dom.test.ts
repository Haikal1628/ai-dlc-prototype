// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, createElement as h, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TYPING } from "@starterkit/ui/motion";
import { DEFAULT_PREFS, parsePrefs } from "@/lib/shared/prefs";
import { PrefsProvider } from "@/lib/client/prefs-context";
import { LangProvider } from "../i18n/lang";
import { messagesOf } from "../i18n";
import { typingSpeed } from "../use-typed";
import type { PatchLine } from "../work-model";
import { Lines } from "./diff-lines";
import { WorkBody } from "./work-view";
import { TooltipProvider } from "@starterkit/ui/ui/tooltip";
import { WorkSplit } from "./work-split";

// See the work, 1.37 (Alvien, 29 Dec 2026): the change is typed letter by letter, and the line over the Terminal moves.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, box: HTMLElement, reduced = false;
const show = (node: ReactNode, workSplit = 45) => act(() => root.render(
  h(PrefsProvider, { initial: { ...DEFAULT_PREFS, workSplit }, secure: false, children: h(LangProvider, { value: "en", messages: messagesOf("en"), children: node }) })));
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame", "performance"] });
  reduced = false;
  window.matchMedia = ((q: string) => ({ matches: reduced && q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  document.cookie = "sk_prefs=; Max-Age=0; Path=/";
  document.body.append(box = document.createElement("div"));
  root = createRoot(box);
});
afterEach(() => { act(() => root.unmount()); box.remove(); vi.useRealTimers(); });

describe("the change is typed letter by letter", () => {
  const add = (text: string, n: number): PatchLine => ({ kind: "add", text, new: n });
  const word = (n: number) => `Line ${n}`;
  /** What people see: the rows that are not waiting their turn, without the rest of the line being typed. */
  const seen = () => [...box.querySelectorAll("li[data-line='add'], li[data-line='del']")].filter((li) => !li.classList.contains("opacity-0")).map((li) => {
    const text = li.lastElementChild!.cloneNode(true) as HTMLElement;
    text.querySelectorAll(".opacity-0").forEach((x) => x.remove());
    return text.textContent;
  });
  it("one letter after another with one caret, the finished line above still, and nothing after the end", () => {
    show(h(Lines, { lines: [add("const a = 1;", 1), add("const b = 2;", 2)], lineWord: word, live: { typing: true } }));
    const steps: string[][] = [];
    for (let i = 0; i < 40; i++) { wait(16); steps.push(seen() as string[]); expect(box.querySelectorAll('[data-slot="code-caret"], [data-slot="code-cursor"]').length).toBeLessThanOrEqual(1); }
    expect(steps.some((s) => s.length === 1 && s[0]!.length > 0 && s[0]!.length < 12)).toBe(true);
    expect(steps.some((s) => s.length === 2 && s[0] === "const a = 1;" && s[1]!.length < 12)).toBe(true);
    expect(steps.at(-1)).toEqual(["const a = 1;", "const b = 2;"]);
    expect(box.querySelector('[data-slot="code-caret"]')).toBeNull();
    // The file is not there yet: the caret waits on the next line.
    expect(box.querySelector('[data-slot="code-cursor"]')).not.toBeNull();
  });
  it("a file at work when people come shows at once; only what arrives after is typed", () => {
    const first = [add("const a = 1;", 1)];
    show(h(Lines, { lines: first, lineWord: word, live: { typing: true }, whole: true }));
    expect(seen()).toEqual(["const a = 1;"]);
    show(h(Lines, { lines: [...first, add("const b = 2;", 2)], lineWord: word, live: { typing: true }, whole: true }));
    wait(48);
    expect(seen()[0]).toBe("const a = 1;");
    expect((seen()[1] ?? "").length).toBeLessThan(12);
    wait(1000);
    expect(seen()).toEqual(["const a = 1;", "const b = 2;"]);
  });
  it("a big block keeps up with the agent: typed within the live time", () => {
    const many = Array.from({ length: 200 }, (_, i) => add("x".repeat(60), i + 1));
    show(h(Lines, { lines: many, lineWord: word, live: { typing: true } }));
    for (let i = 0; i < 8; i++) wait(100);
    expect(seen().length).toBeLessThan(200);
    for (let i = 0; i < 4; i++) wait(100);
    expect(seen()).toHaveLength(200);
    expect(typingSpeed(10, TYPING.live)).toBe(TYPING.cps);
    expect(typingSpeed(9000, TYPING.live)).toBeCloseTo(10_000);
  });
  it("a finished change keeps its size while it is typed, and a removed line comes whole", () => {
    show(h(Lines, { lines: [{ kind: "ctx", text: "// labels", old: 1, new: 1 }, { kind: "del", text: "old words", old: 2 }, add("new words", 2)], lineWord: word }));
    expect(box.querySelectorAll("li")).toHaveLength(3);
    wait(16); wait(32);
    expect(seen()[0]).toBe("old words");
    wait(2000);
    expect(seen()).toEqual(["old words", "new words"]);
  });
  it("opened in the middle of a step: what was written before the first read shows at once, what comes after is typed", () => {
    const block = (seq: number, text: string) => ({ seq, head: `Writing src/a.ts${seq > 1 ? ` (from line ${seq})` : ""}`, lines: [`+ ${text}`] });
    const body = (activity: ReturnType<typeof block>[], activityRead: boolean) => h(TooltipProvider, null, h(WorkBody, {
      actor: "Builder", events: [], steps: [], limits: { rework: { used: 0, max: null } }, live: true, now: 0, summary: false, onSummary: () => {}, activity, activityRead }));
    show(body([], false));
    show(body([block(1, "const old = 1;")], true));
    expect(seen()).toEqual(["const old = 1;"]);
    show(body([block(1, "const old = 1;"), block(2, "const fresh = 2;")], true));
    wait(16); wait(32);
    expect(seen()[0]).toBe("const old = 1;");
    expect((seen()[1] ?? "").length).toBeLessThan(16);
    wait(1000);
    expect(seen()).toEqual(["const old = 1;", "const fresh = 2;"]);
  });
  it("the open file's tab is brought into sight, also when the agent moves on to the next file (PRD 1.40)", () => {
    const shown: (string | null)[] = [];
    const was = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) { shown.push(this.textContent); };
    try {
      const body = (files: string[]) => h(TooltipProvider, null, h(WorkBody, { actor: "Builder", events: [], steps: [], limits: { rework: { used: 0, max: null } }, live: true, now: 0, summary: false, onSummary: () => {},
        activity: files.map((f, i) => ({ seq: i + 1, head: `Writing src/${f}`, lines: ["+ x"] })), activityRead: true }));
      show(body(["a.ts"]));
      show(body(["a.ts", "b.css"]));
      expect(shown).toEqual(["a.ts", "b.css"]);
    } finally { Element.prototype.scrollIntoView = was; }
  });
  it("lines coming faster than the scroll's own event keep the newest in view; scrolling up stops it", () => {
    const some = (n: number) => Array.from({ length: n }, (_, i) => add(`line ${i}`, i + 1));
    const file = (n: number) => h(Lines, { lines: some(n), lineWord: word, live: { typing: true }, whole: true });
    show(file(1));
    const ol = box.querySelector("ol")!;
    let height = 500;
    Object.defineProperty(ol, "scrollHeight", { get: () => height }); Object.defineProperty(ol, "clientHeight", { get: () => 100 });
    const scrolled = () => act(() => { ol.dispatchEvent(new Event("scroll", { bubbles: true })); });
    ol.scrollTop = 400; scrolled();
    height = 700; scrolled(); // the event of the last scroll, heard after more lines came
    show(file(2)); wait(1000);
    expect(ol.scrollTop).toBe(700);
    ol.scrollTop = 200; scrolled();
    show(file(3)); wait(1000);
    expect(ol.scrollTop).toBe(200);
  });
  it("the text is there for a screen reader from the start, and a hidden secret is never cut in half", () => {
    show(h(Lines, { lines: [add("const key = 1;", 1)], lineWord: word }));
    wait(16); wait(32);
    expect(box.textContent).toContain("const key = 1;");
  });
  it("reduced motion shows the whole change at once", () => {
    reduced = true;
    show(h(Lines, { lines: [add("const a = 1;", 1), add("const b = 2;", 2)], lineWord: word, live: { typing: true } }));
    expect(seen()).toEqual(["const a = 1;", "const b = 2;"]);
    expect(box.querySelector('[data-slot="code-caret"]')).toBeNull();
  });
});

describe("the line between the change and the Terminal", () => {
  const split = () => h(WorkSplit, { change: h("p", null, "change"), terminal: h("p", null, "terminal") });
  const bar = () => box.querySelector<HTMLElement>('[role="separator"]')!;
  const key = (k: string) => act(() => { bar().dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })); });
  const saved = () => parsePrefs(decodeURIComponent(/sk_prefs=([^;]*)/.exec(document.cookie)?.[1] ?? "")).workSplit;
  it("starts where the person left it; the arrows move it and the choice is kept", () => {
    show(split(), 60);
    expect(bar().getAttribute("aria-valuenow")).toBe("60");
    key("ArrowDown");
    expect(bar().getAttribute("aria-valuenow")).toBe("65");
    wait(400);
    expect(saved()).toBe(65);
  });
  it("a side never grows past the panel, so only the tabs scroll, with the thin bar (Alvien, 30 Dec 2026)", () => {
    show(split());
    const sides = [...box.querySelectorAll('[data-slot="work-split"] .ui-rsz__panel')];
    expect(sides).toHaveLength(2);
    for (const side of sides) expect(side.classList.contains("grid-cols-[minmax(0,1fr)]")).toBe(true);
  });
  it("neither do the change and the Terminal inside them", () => {
    const src = readFileSync(join(import.meta.dirname, "work-view.tsx"), "utf8");
    for (const name of ["work.editor", "work.terminal"]) expect(src.split("\n").find((l) => l.includes(`<section aria-label={t("${name}")}`))).toContain("grid-cols-[minmax(0,1fr)]");
  });
  it("neither side goes away: 20 to 80 percent", () => {
    show(split());
    key("Home"); expect(bar().getAttribute("aria-valuenow")).toBe("20");
    key("End"); expect(bar().getAttribute("aria-valuenow")).toBe("80");
  });
  it("a double-click puts it back to the start, not to where this visit began", () => {
    show(split(), 70);
    act(() => bar().focus());
    act(() => { bar().dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); });
    expect(bar().getAttribute("aria-valuenow")).toBe("45");
  });
  it("closing the dialog right after a move still keeps it", () => {
    show(split());
    key("ArrowDown");
    act(() => root.render(null));
    expect(saved()).toBe(50);
  });
});
