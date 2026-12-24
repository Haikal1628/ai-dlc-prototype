// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inApp } from "./components/render.test-util";
import { draftFor, draftStore, dropDraft, readDrafts, writeDraft, type RequestDraft } from "./new-request-draft";
import { NewRequestDialog } from "./new-request-dialog";
import { toast } from "@starterkit/ui/ui/toast";

const who = vi.hoisted(() => ({ id: "u1" }));
const sent = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined }) }));
vi.mock("@/lib/client/auth-context", () => ({ useAuth: () => ({ user: { id: who.id, roles: [] } }) }));
vi.mock("@/lib/client/api", async (own) => ({ ...(await own<object>()), api: sent.api }));
vi.mock("./use-aidlc", () => ({ useAidlcMemberFaces: () => ({ data: { items: [] } }), useAidlcPartMatch: () => ({ data: undefined }) }));
vi.mock("@/components/lazy-confirm", async () => ({ LazyConfirmActionDialog: (await import("@starterkit/ui/ds/confirm-action-dialog")).ConfirmActionDialog }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const DAY = 86_400_000, NOW = Date.UTC(2026, 11, 23, 3, 42);
const me = { user: "u1", start: "" };
const d = (o: Partial<RequestDraft> = {}): RequestDraft => ({ project: "p1", opened: "p1", text: "Refuse an email without an @ sign", title: null, at: NOW, ...o });

beforeEach(() => { localStorage.clear(); who.id = "u1"; sent.api.mockReset(); });

describe("request drafts in the browser (PRD 0.92)", () => {
  it("one per person, starting words and project; another account never reads it", () => {
    writeDraft(localStorage, me, d());
    writeDraft(localStorage, me, d({ project: "p2", at: NOW + 1 }));
    writeDraft(localStorage, { user: "u1", start: "Fix: greeting" }, d({ text: "Fix: greeting again" }));
    expect(readDrafts(localStorage, me, NOW).map((x) => x.project)).toEqual(["p2", "p1"]);
    expect(readDrafts(localStorage, { user: "u1", start: "Fix: greeting" }, NOW).map((x) => x.text)).toEqual(["Fix: greeting again"]);
    expect(readDrafts(localStorage, { user: "u2", start: "" }, NOW)).toEqual([]);
    dropDraft(localStorage, me, "p2");
    expect(readDrafts(localStorage, me, NOW).map((x) => x.project)).toEqual(["p1"]);
  });
  it("expires seven days after the last change and is then deleted, whoever wrote it", () => {
    writeDraft(localStorage, me, d({ at: NOW - 7 * DAY + 1 }));
    writeDraft(localStorage, { user: "u2", start: "" }, d({ at: NOW - 7 * DAY }));
    expect(readDrafts(localStorage, me, NOW)).toHaveLength(1);
    expect(localStorage.length).toBe(1);
  });
  it("an unreadable draft is dropped; other keys are left alone", () => {
    writeDraft(localStorage, me, d());
    const key = localStorage.key(0)!;
    for (const raw of ["{", "null", "[]", '{"text":1}', JSON.stringify(d({ text: " " })), JSON.stringify({ ...d(), at: "x" })]) {
      localStorage.setItem(key, raw);
      localStorage.setItem("theme", "dark");
      expect(readDrafts(localStorage, me, NOW), raw).toEqual([]);
      expect(localStorage.getItem(key), raw).toBeNull();
    }
    expect(localStorage.getItem("theme")).toBe("dark");
  });
  it("no storage, or one that throws, keeps nothing and never throws", () => {
    const boom = () => { throw new Error("blocked"); };
    const bad = { getItem: boom, setItem: boom, removeItem: boom, key: boom, length: 1 };
    for (const s of [null, bad]) {
      expect(readDrafts(s, me, NOW)).toEqual([]);
      expect(writeDraft(s, me, d())).toBe(false);
      expect(() => dropDraft(s, me, "p1")).not.toThrow();
    }
    const get = vi.spyOn(window, "localStorage", "get").mockImplementation(boom);
    expect(draftStore()).toBeNull();
    get.mockRestore();
  });
  it("opens on the project's own draft, else the one written from here, else one without a project; never a lost project", () => {
    const own = d(), moved = d({ project: "p2", opened: "p3", at: NOW + 1 }), none = d({ project: "", opened: "" });
    const all = ["p1", "p2", "p3", "p4"];
    expect(draftFor([moved, own, none], all, "p1")).toBe(own);
    expect(draftFor([moved, own, none], all, "p3")).toBe(moved);
    expect(draftFor([moved, own, none], all, "p4")).toBe(none);
    expect(draftFor([moved, own], all, "p4")).toBeNull();
    expect(draftFor([moved, own], all, null)).toBe(moved);
    expect(draftFor([moved, own], ["p1"], null)).toBe(own);
  });
});

let root: Root | undefined;
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; document.body.innerHTML = ""; vi.restoreAllMocks(); });
const projects = [{ id: "p1", spaceId: "s1", name: "Tasks app", decidesOwn: true }, { id: "p2", spaceId: "s2", name: "Invoice portal", decidesOwn: true }];
async function open(o: { initial?: string | null; initialText?: string } = {}) {
  await act(async () => root?.unmount());
  document.body.innerHTML = "";
  const onClose = vi.fn(), el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
  await act(async () => root!.render(inApp(h(NewRequestDialog, { projects, initial: "p1", onClose, ...o }))));
  return onClose;
}
const area = () => document.querySelector("textarea")!;
async function set(el: HTMLTextAreaElement | HTMLSelectElement | HTMLInputElement, value: string) {
  await act(async () => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(proto.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
}
const press = (name: string) => act(async () => { [...document.querySelectorAll("button")].find((b) => b.textContent === name)!.click(); });
const esc = () => act(async () => { document.querySelector('[role="dialog"]')!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
const TEXT = "Refuse an email without an @ sign";

describe("the New request dialog keeps its draft (PRD 0.92)", () => {
  it("Esc closes without asking; opening again brings the text back with its time, and another account sees nothing", async () => {
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    const onClose = await open();
    await set(area(), TEXT);
    await esc();
    expect(onClose).toHaveBeenCalledTimes(1);
    await open();
    expect(area().value).toBe(TEXT);
    expect(document.body.textContent).toContain("Draft from 10:42 restored");
    who.id = "u2";
    await open();
    expect(area().value).toBe("");
    expect(document.body.textContent).not.toContain("restored");
  });
  it("Cancel asks once there is text: Keep editing keeps it, Discard request deletes the draft; without text it closes", async () => {
    let onClose = await open();
    await press("Cancel");
    expect(onClose).toHaveBeenCalledTimes(1);
    onClose = await open();
    await set(area(), TEXT);
    await press("Cancel");
    expect(document.body.textContent).toContain("Discard this request?");
    expect(document.body.textContent).toContain("The text you wrote is deleted.");
    await press("Keep editing");
    expect(onClose).not.toHaveBeenCalled();
    expect(area().value).toBe(TEXT);
    await press("Cancel");
    await press("Discard request");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(localStorage.length).toBe(0);
  });
  it("Clear draft empties the dialog and the browser", async () => {
    writeDraft(localStorage, me, d({ at: Date.now() }));
    await open();
    await press("Clear draft");
    expect(area().value).toBe("");
    expect(localStorage.length).toBe(0);
    expect(document.body.textContent).not.toContain("restored");
  });
  it("another project: the text moves with it, unless that project has its own draft, which is then shown", async () => {
    await open();
    await set(area(), TEXT);
    await set(document.querySelector("select")!, "p2");
    expect(readDrafts(localStorage, me, Date.now()).map((x) => [x.project, x.opened])).toEqual([["p2", "p1"]]);
    writeDraft(localStorage, me, d({ text: "The first project's own words", at: Date.now() }));
    await set(document.querySelector("select")!, "p1");
    expect(area().value).toBe("The first project's own words");
    expect(readDrafts(localStorage, me, Date.now())).toHaveLength(2);
  });
  it("sending deletes the draft; a failed send keeps it", async () => {
    const onClose = await open();
    await set(area(), TEXT);
    await press("Continue");
    await set(document.querySelector<HTMLInputElement>('input[maxlength="120"]')!, "My own title");
    expect(readDrafts(localStorage, me, Date.now())[0]).toMatchObject({ text: TEXT, title: "My own title" });
    sent.api.mockRejectedValueOnce(new Error("down"));
    await press("Send request");
    expect(localStorage.length).toBe(1);
    sent.api.mockResolvedValueOnce({ id: "r1", number: 1 });
    await press("Send request");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(localStorage.length).toBe(0);
  });
  it("sent while the AI is stopped: the message says it waits, and where the AI is stopped", async () => {
    const said = vi.spyOn(toast, "success").mockImplementation(() => undefined);
    const send = async (aiStopped: "project" | "org" | null) => {
      await open();
      await set(area(), TEXT);
      await press("Continue");
      sent.api.mockResolvedValueOnce({ id: "r1", number: 7, aiStopped });
      await press("Send request");
      return said.mock.lastCall![0];
    };
    expect(await send(null)).toBe("Request #7 sent to Tasks app.");
    expect(await send("project")).toBe("Request #7 sent to Tasks app. The AI is stopped in this project, so the request waits and starts once the AI is turned on.");
    expect(await send("org")).toBe("Request #7 sent to Tasks app. The AI is stopped in every project, so the request waits and starts once the AI is turned on.");
  });
  it("typing during the send changes nothing: the sent draft never comes back", async () => {
    const onClose = await open();
    await set(area(), TEXT);
    await press("Continue");
    const title = () => document.querySelector<HTMLInputElement>('input[maxlength="120"]')!;
    let done = () => {};
    sent.api.mockImplementationOnce(() => new Promise((ok) => { done = () => ok({ id: "r1", number: 1 }); }));
    await press("Send request");
    expect(title().readOnly).toBe(true);
    await set(title(), "Typed while it was sent");
    await press("Edit");
    expect(document.querySelector("textarea")).toBeNull();
    expect(readDrafts(localStorage, me, Date.now())[0]!.title).toBeNull();
    await act(async () => done());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(localStorage.length).toBe(0);
  });
  /** A full disk: reading and deleting still work, writing throws. */
  function full() {
    const s = localStorage;
    return vi.spyOn(window, "localStorage", "get").mockReturnValue({
      get length() { return s.length; }, key: (i: number) => s.key(i), getItem: (k: string) => s.getItem(k), removeItem: (k: string) => s.removeItem(k),
      setItem: () => { throw new Error("quota"); }, clear: () => s.clear(),
    });
  }
  it("writes fail: another project's own draft replaces the text only after asking", async () => {
    await open();
    writeDraft(localStorage, me, d({ project: "p2", text: "Invoice portal's own words", at: Date.now() }));
    full();
    await set(area(), TEXT);
    await set(document.querySelector("select")!, "p2");
    expect(document.body.textContent).toContain("Replace your text?");
    await press("Keep editing");
    expect([area().value, document.querySelector("select")!.value]).toEqual([TEXT, "p1"]);
    await set(document.querySelector("select")!, "p2");
    await press("Replace text");
    expect([area().value, document.querySelector("select")!.value]).toEqual(["Invoice portal's own words", "p2"]);
  });
  it("the write fails while the text moves: sending still deletes the first project's draft", async () => {
    await open();
    await set(area(), TEXT);
    const quota = full();
    await set(document.querySelector("select")!, "p2");
    expect(readDrafts(localStorage, me, Date.now()).map((x) => x.project)).toEqual(["p1"]);
    await press("Continue");
    sent.api.mockResolvedValueOnce({ id: "r1", number: 1 });
    await press("Send request");
    quota.mockRestore();
    expect(localStorage.length).toBe(0);
  });
  it("a browser that keeps nothing: Esc asks first, as the footer says", async () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => { throw new Error("blocked"); });
    const onClose = await open();
    await set(area(), TEXT);
    expect(document.body.textContent).toContain("You are asked first if your text would be lost.");
    await esc();
    expect(onClose).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("Discard this request?");
  });
  it("a fix request keeps its own draft, apart from the plain one, and starts from its words again once cleared", async () => {
    writeDraft(localStorage, me, d({ at: Date.now() }));
    await open({ initialText: "Fix: greeting" });
    expect(area().value).toBe("Fix: greeting");
    await set(area(), "Fix: greeting, it should say hello");
    await open({ initialText: "Fix: greeting" });
    expect(area().value).toBe("Fix: greeting, it should say hello");
    await press("Clear draft");
    expect(area().value).toBe("Fix: greeting");
    await open();
    expect(area().value).toBe(TEXT);
  });
});
