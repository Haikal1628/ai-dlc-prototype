// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inApp } from "./components/render.test-util";
import { getT } from "./i18n";
import { KillDialog } from "./kill-dialog";
import { ApiError } from "@/lib/client/api";
import { allState, chosenOf, firstChoice, killWords, toggleAll, toggleOne, type KillChoice, type KillTarget } from "./kill-model";

const calls = vi.hoisted(() => ({ api: vi.fn(), ok: vi.fn(), bad: vi.fn() }));
vi.mock("@starterkit/ui/ui/toast", () => ({ toast: { success: calls.ok, error: calls.bad } }));
vi.mock("@/lib/client/api", async (own) => ({ ...(await own<object>()), api: calls.api }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const p = (id: string, name: string, o: Partial<KillTarget> = {}): KillTarget => ({ id, spaceId: `s-${id}`, name, running: 0, stopped: false, parts: [], ...o });
const TASKS = p("a", "Tasks app", { running: 5 }), INVOICE = p("b", "Invoice portal", { running: 1, parts: ["Billing", "Reports"] }), KLINIK = p("c", "Klinik Melati");
const three = [TASKS, INVOICE, KLINIK], stopped = [TASKS, INVOICE, { ...KLINIK, stopped: true }];
const t = getT("en");
const c = (...ids: string[]) => ({ ids, all: false }), ALL = { ids: [], all: true };

describe("what Stop AI stops (Q61, mockup stop-pilih)", () => {
  it("opens with the picker's project ticked; nothing for All projects or one already stopped", () => {
    expect(firstChoice(three, "a")).toEqual(c("a"));
    expect(firstChoice(three, null)).toEqual(c());
    expect(firstChoice(stopped, "c")).toEqual(c());
  });
  it("the words follow the choice: one, two, several, every project", () => {
    const say = (x: Parameters<typeof killWords>[2], org = true, rows = three) => { const w = killWords(t, rows, x, org); return [w.title, w.impact, w.label]; };
    expect(say(c("a"))).toEqual(["Stop AI in Tasks app?", "5 requests in progress pause. Finished work is kept. A step the AI is in the middle of starts over later.", "Slide to stop AI in Tasks app"]);
    expect(say(c("a", "b"))).toEqual(["Stop AI in 2 projects?", "6 requests in progress pause in Tasks app and Invoice portal. Finished work is kept. A step the AI is in the middle of starts over later.", "Slide to stop AI in 2 projects"]);
    expect(say(c("a", "b", "c"))[1]).toBe("6 requests in progress pause in 3 projects. Finished work is kept. A step the AI is in the middle of starts over later.");
    expect(say(ALL, true, stopped)).toEqual(["Stop AI in every project?", "6 requests in progress pause. New requests wait until someone turns AI on. Finished work is kept. A step the AI is in the middle of starts over later.", "Slide to stop AI in every project"]);
    expect(say(c("a", "b", "c"), false)[0]).toBe("Stop AI in every project you manage?");
    expect(say(c("c"))[1]).toBe("No request is in progress now. Nothing is lost.");
    expect(say(c("b"))[1]).toBe("1 request in progress pauses. Finished work is kept. A step the AI is in the middle of starts over later.");
    expect(killWords(t, three, c(), true).any).toBe(false);
  });
  it("a sentence too long for the track stays the slider's name; the track says Slide to stop AI", () => {
    const w = killWords(t, [p("x", "A project with a very long name indeed")], c("x"), false);
    expect([w.ready, w.label]).toEqual(["Slide to stop AI", "Slide to stop AI in A project with a very long name indeed"]);
  });
  it("the organisation's switch only by its own row: ticking every project one by one stays that many projects", () => {
    const every = ["a", "b", "c"].reduce<KillChoice>((x, id) => toggleOne(three, x, id), c());
    expect([allState(three, every, true), every.all]).toEqual(["mixed", false]);
    expect(allState(three, every, false)).toBe(true);
    expect(toggleAll(three, every, true)).toEqual(ALL);
    expect(toggleAll(three, ALL, true)).toEqual(c());
    expect(toggleOne(three, ALL, "b")).toEqual(c("a", "c"));
    expect(toggleAll(stopped, c(), false)).toEqual(c("a", "b"));
    expect(chosenOf(stopped, ALL).map((x) => x.id)).toEqual(["a", "b"]);
  });
});

let root: Root | undefined;
/** What Home answers after a failure: the spaces whose AI is stopped, the organisation's switch, or no answer at all. */
let home: { stopped: string[]; org?: boolean; gone?: string[] } | null;
let post: (path: string) => unknown;
beforeEach(() => {
  home = { stopped: [] };
  post = () => ({});
  calls.ok.mockReset(); calls.bad.mockReset();
  calls.api.mockReset().mockImplementation(async (path: string, init?: { method?: string }) => {
    if (init?.method === "POST") return post(path);
    if (!home) throw new TypeError("Failed to fetch");
    const state = home;
    return { orgKill: { on: !!state.org }, projects: three.filter((x) => !state.gone?.includes(x.spaceId)).map((x) => ({ spaceId: x.spaceId, kill: state.stopped.includes(x.spaceId) ? { at: "", byName: null, reason: "" } : null })) };
  });
});
afterEach(async () => { await act(async () => root?.unmount()); document.body.innerHTML = ""; });
async function open(targets: readonly KillTarget[], o: { org?: boolean; orgOn?: boolean; selected?: string | null; all?: boolean } = {}) {
  const onClose = vi.fn(), el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
  await act(async () => root!.render(inApp(h(KillDialog, { targets, org: true, orgOn: false, selected: null, onClose, ...o }))));
  return onClose;
}
const box = (name: string) => document.querySelector<HTMLButtonElement>(`[role="checkbox"][aria-label="${name}"]`)!;
const press = (name: string) => act(async () => box(name).click());
const why = (value: string) => act(async () => {
  const el = document.querySelector<HTMLInputElement>('input[maxlength="500"]')!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
});
const slider = () => document.querySelector('[role="slider"]')!;
const slide = () => act(async () => { slider().dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true })); });
const sent = () => calls.api.mock.calls.filter(([, init]) => (init as { method?: string } | undefined)?.method === "POST").map(([path, init]) => [path, JSON.parse((init as { body: string }).body)]);

describe("the Stop AI dialog", () => {
  it("locked until a project is ticked and a reason written; then one call per ticked project", async () => {
    const onClose = await open(three);
    expect(slider().getAttribute("aria-valuetext")).toBe("Choose a project first");
    await press("Tasks app");
    expect(slider().getAttribute("aria-valuetext")).toBe("Write a reason first");
    await slide();
    expect(calls.api).not.toHaveBeenCalled();
    await press("Invoice portal");
    await why(" Wrong database ");
    await slide();
    const body = { on: true, reason: "Wrong database" };
    expect(sent()).toEqual([["/api/spaces/s-a/aidlc/project/kill", body], ["/api/spaces/s-b/aidlc/project/kill", body]]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it("All projects is the organisation's switch, one call; someone else's row is Every project you manage, a call each", async () => {
    await open(three);
    await press("All projects");
    await why("Outage");
    await slide();
    expect(sent().map(([path]) => path)).toEqual(["/api/aidlc/kill"]);
    await act(async () => root!.unmount());
    calls.api.mockClear();
    await open(three, { org: false });
    expect(box("All projects")).toBeNull();
    await press("Every project you manage");
    await why("Outage");
    await slide();
    expect(sent()).toHaveLength(3);
  });
  it("opened with all (Settings' card): All projects is ticked, the organisation's switch in one call; without the organisation's right it is not", async () => {
    await open(three, { all: true });
    expect(box("All projects").getAttribute("aria-checked")).toBe("true");
    await why("Outage");
    await slide();
    expect(sent().map(([path]) => path)).toEqual(["/api/aidlc/kill"]);
    await act(async () => root!.unmount());
    await open(three, { org: false, all: true });
    expect(box("Every project you manage").getAttribute("aria-checked")).toBe("false");
  });
  it("some fail: the dialog stays, says which stopped and which did not, and keeps only those ticked", async () => {
    post = (path) => { if (path.includes("s-b")) throw new TypeError("Failed to fetch"); return {}; };
    home = { stopped: ["s-a"] };
    const onClose = await open(three);
    await press("Tasks app");
    await press("Invoice portal");
    await why("Outage");
    await slide();
    expect(onClose).not.toHaveBeenCalled();
    expect(document.querySelector('[role="alert"]')!.textContent).toBe("AI stopped in: Tasks app. AI did not stop in: Invoice portal. Try again.");
    expect([box("Tasks app"), box("Invoice portal")].map((x) => x.getAttribute("aria-checked"))).toEqual(["false", "true"]);
  });
  const alert = () => document.querySelector('[role="alert"]')?.textContent;
  async function stopTwo() {
    const onClose = await open(three);
    await press("Tasks app");
    await press("Invoice portal");
    await why("Outage");
    await slide();
    return onClose;
  }
  it("a refused project shows the server's reason, never Try again", async () => {
    post = (path) => { if (path.includes("s-b")) throw new ApiError(409, "space_archived", "This space is archived, so its data can't change."); return {}; };
    home = { stopped: ["s-a"] };
    await stopTwo();
    expect(alert()).toBe("AI stopped in: Tasks app. AI did not stop in: Invoice portal. This space is archived, so its data can't change.");
  });
  it("a lost answer: what Home then reads as stopped counts as stopped", async () => {
    post = () => { throw new TypeError("Failed to fetch"); };
    home = { stopped: ["s-a", "s-b"] };
    expect(await stopTwo()).toHaveBeenCalledTimes(1);
  });
  it("a lost answer and no fresh state: it says so instead of claiming nothing stopped", async () => {
    post = (path) => { if (path.includes("s-b")) throw new TypeError("Failed to fetch"); return {}; };
    home = null;
    expect(await stopTwo()).not.toHaveBeenCalled();
    expect(alert()).toBe("AI stopped in: Tasks app. Could not confirm whether AI stopped in: Invoice portal. Check your connection, then try again.");
  });
  it("the organisation's switch after a failure: closed when it is on after all, said plainly when off or unknown", async () => {
    post = () => { throw new ApiError(500, "internal", "The server hit an unexpected error."); };
    const run = async (h1: typeof home) => {
      await act(async () => root?.unmount());
      document.body.innerHTML = "";
      home = h1;
      const onClose = await open(three);
      await press("All projects");
      await why("Outage");
      await slide();
      return [onClose.mock.calls.length, alert()];
    };
    expect(await run({ stopped: [], org: true })).toEqual([1, undefined]);
    expect(await run({ stopped: [] })).toEqual([0, "AI was not stopped: the switch for all projects is still off. The server hit an unexpected error."]);
    expect(await run(null)).toEqual([0, "Could not confirm whether AI stopped. Check your connection, then try again."]);
  });
  const lift = () => [...document.querySelectorAll("button")].find((b) => b.textContent === "Turn on AI");
  it("a stopped project's row turns its AI back on in one press; a failure shows in the dialog", async () => {
    const onClose = await open(stopped);
    let done = () => {};
    post = () => new Promise((ok) => { done = () => ok({}); });
    await act(async () => lift()!.click());
    expect(lift()!.getAttribute("aria-busy")).toBe("true");
    await act(async () => done());
    expect(sent()).toEqual([["/api/spaces/s-c/aidlc/project/kill", { on: false, reason: "Turned on without a note." }]]);
    expect(alert()).toBeUndefined();
    post = () => { throw new ApiError(403, "forbidden", "Your role doesn't allow this."); };
    home = { stopped: ["s-c"] };
    await act(async () => lift()!.click());
    expect(alert()).toBe("AI is still stopped in Klinik Melati. Your role doesn't allow this.");
    expect(onClose).not.toHaveBeenCalled();
  });
  const later = () => { let end = (_e?: unknown) => {}; post = () => new Promise((ok, no) => { end = (e) => (e ? no(e) : ok({})); }); return (e?: unknown) => act(async () => { end(e); await new Promise((r) => setTimeout(r, 40)); }); };
  it("Turn on AI leaves the focus where the person moved it; from the gone button it goes to the project's box", async () => {
    await open(stopped);
    const reason = document.querySelector<HTMLInputElement>('input[maxlength="500"]')!;
    let end = later();
    lift()!.focus();
    await act(async () => lift()!.click());
    reason.focus();
    await end();
    expect(document.activeElement).toBe(reason);
    end = later();
    lift()!.focus();
    await act(async () => lift()!.click());
    await end();
    expect(document.activeElement).toBe(box("Klinik Melati"));
  });
  it("a refused Turn on is a miss when the project left the person's Home; a lost one there is not confirmed", async () => {
    await open(stopped);
    home = { stopped: [], gone: ["s-c"] };
    post = () => { throw new ApiError(403, "forbidden", "Your role doesn't allow this."); };
    await act(async () => lift()!.click());
    expect(alert()).toBe("Turning on AI was refused in Klinik Melati. Your role doesn't allow this.");
    post = () => { throw new TypeError("Failed to fetch"); };
    await act(async () => lift()!.click());
    expect(alert()).toBe("Could not confirm whether AI is on in Klinik Melati. Check your connection, then try again.");
    expect(calls.ok).not.toHaveBeenCalled();
  });
  it("Turn on AI announces its result; a failure after the dialog closed is a toast", async () => {
    await open(stopped);
    await act(async () => lift()!.click());
    expect(calls.ok.mock.calls).toEqual([["AI turned on in Klinik Melati."]]);
    const end = later();
    home = { stopped: ["s-c"] };
    await act(async () => lift()!.click());
    await act(async () => root!.unmount());
    await end(new ApiError(403, "forbidden", "Your role doesn't allow this."));
    expect(calls.bad.mock.calls).toEqual([["AI is still stopped in Klinik Melati. Your role doesn't allow this."]]);
  });
  it("two projects turn on at the same time, each with its own pending state and failure", async () => {
    await open(three.map((x) => ({ ...x, stopped: x.id !== "a" })));
    const lifts = () => [...document.querySelectorAll("button")].filter((b) => b.textContent === "Turn on AI");
    const ends: (() => void)[] = [];
    post = () => new Promise((_, no) => { ends.push(() => no(new ApiError(409, "space_archived", "Archived."))); });
    home = { stopped: ["s-b", "s-c"] };
    for (const b of lifts()) await act(async () => b.click());
    expect(sent().map(([path]) => path)).toEqual(["/api/spaces/s-b/aidlc/project/kill", "/api/spaces/s-c/aidlc/project/kill"]);
    expect(lifts().map((b) => b.getAttribute("aria-busy"))).toEqual(["true", "true"]);
    await act(async () => ends[0]!());
    expect(lifts().map((b) => b.getAttribute("aria-busy"))).toEqual([null, "true"]);
    await act(async () => ends[1]!());
    expect([...document.querySelectorAll('[role="alert"]')].map((x) => x.textContent)).toEqual(["AI is still stopped in Invoice portal. Archived.", "AI is still stopped in Klinik Melati. Archived."]);
  });
  it("a refused stop stays refused when the organisation's switch came on meanwhile", async () => {
    post = (path) => { if (path.includes("s-b")) throw new ApiError(403, "forbidden", "Your role doesn't allow this."); return {}; };
    home = { stopped: ["s-a", "s-b", "s-c"], org: true };
    expect(await stopTwo()).not.toHaveBeenCalled();
    expect(alert()).toBe("AI stopped in: Tasks app. The stop was refused for: Invoice portal. Your role doesn't allow this.");
  });
  it("no Turn on AI beside a running project, nor while the organisation's switch is what stops them", async () => {
    await open(three);
    expect(lift()).toBeUndefined();
    await act(async () => root!.unmount());
    await open(stopped, { orgOn: true });
    expect(lift()).toBeUndefined();
  });
  it("a stopped or idle project's count reads 0 running", async () => {
    await open([{ ...TASKS, stopped: true }, KLINIK]);
    expect([...document.querySelectorAll('[data-slot="kill-project"]')].map((x) => x.textContent!.includes("0 running"))).toEqual([true, true]);
  });
  it("a stopped project says so and can't be ticked; its words show parts or the whole app", async () => {
    await open(stopped, { selected: "a" });
    expect(box("Tasks app").getAttribute("aria-checked")).toBe("true");
    await press("Klinik Melati");
    expect(box("Klinik Melati").getAttribute("aria-checked")).toBe("false");
    const text = document.body.textContent!;
    for (const x of ["What to stop", "1 of 3 chosen", "AI already stopped", "Billing, Reports", "Whole app", "Stop AI in Tasks app?"]) expect(text).toContain(x);
    expect(document.querySelector('input[type="search"]')).toBeNull();
  });
  it("more than six projects: a search field over the list, and a ticked project stays ticked while hidden", async () => {
    await open(Array.from({ length: 7 }, (_, i) => p(`p${i}`, `Project ${i}`)));
    await press("Project 1");
    const find = document.querySelector<HTMLInputElement>('input[type="search"]')!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(find, "ject 4"); find.dispatchEvent(new Event("input", { bubbles: true })); });
    expect(document.querySelectorAll('[data-slot="kill-project"]')).toHaveLength(1);
    expect(document.body.textContent).toContain("Stop AI in Project 1?");
  });
});
