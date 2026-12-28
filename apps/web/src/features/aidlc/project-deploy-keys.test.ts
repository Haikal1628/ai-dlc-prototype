// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AidlcProjectDto, DeployKeysDto } from "@starterkit/shared/contracts/aidlc";
import { ApiError } from "@/lib/client/api";
import { inApp } from "./components/render.test-util";
import { DeployKeys } from "./project-deploy-keys";

// Kontrak G3 section 6: the keys a release needs, filled in on the project's Settings. A value only goes in.
const calls = vi.hoisted(() => ({ api: vi.fn(), ok: vi.fn() }));
vi.mock("@starterkit/ui/ui/toast", () => ({ toast: { success: calls.ok, error: vi.fn() } }));
vi.mock("@/lib/client/api", async (own) => ({ ...(await own<object>()), api: calls.api }));
vi.mock("@/components/lazy-confirm", async () => ({ LazyConfirmActionDialog: (await import("@starterkit/ui/ds/confirm-action-dialog")).ConfirmActionDialog }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const URL = "/api/spaces/s/aidlc/project/deploy-keys";
type Key = DeployKeysDto["keys"][number];
const k = (name: string, x: Partial<Key> = {}): Key => ({ name, needed: true, from: null, at: null, byName: null, ...x });
const filled = (x: Partial<Key> = {}): Partial<Key> => ({ from: "app", at: new Date(Date.now() - 330_000).toISOString(), byName: "Ana Kusuma", ...x });
const dto = (x: Partial<DeployKeysDto> = {}): DeployKeysDto => ({ settings: "ok", keys: [k("DEPLOY_TOKEN"), k("DB_URL", filled())], waiting: [], mayEdit: true, ...x });
const LIVE = { run: 7, runId: "r", ours: true, check: null, off: null };
let root: Root, box: HTMLElement;
beforeEach(() => { vi.clearAllMocks(); box = document.createElement("div"); document.body.append(box); root = createRoot(box); });
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; });
async function show(answer: DeployKeysDto | Error, o: { lang?: "en" | "id"; liveApp?: object | null } = {}) {
  if (answer instanceof Error) calls.api.mockRejectedValue(answer); else calls.api.mockResolvedValue(answer);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const project = { id: "p", name: "Tasks app", archived: false, liveApp: o.liveApp ?? null } as unknown as AidlcProjectDto;
  await act(async () => root.render(inApp(h(QueryClientProvider, { client }, h(DeployKeys, { space: "s", project })), o.lang ?? "en")));
  await vi.waitFor(() => expect(box.querySelector("[data-key], button, p.max-w-prose")).toBeTruthy());
}
const text = () => document.body.textContent ?? "";
const row = (name: string) => box.querySelector(`[data-key="${name}"]`)!;
const button = (label: string) => [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent)!.trim() === label);
const press = (label: string) => act(async () => { button(label)!.click(); });
const set = (el: HTMLInputElement | HTMLTextAreaElement, v: string) => act(async () => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el) as object, "value")!.set!.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true }));
});
const field = () => document.querySelector<HTMLInputElement>('[role="dialog"] input')!;

describe("the deploy keys on a project's Settings", () => {
  it("says which keys the deploy needs, which are set, by whom and when", async () => {
    await show(dto({ keys: [k("DEPLOY_TOKEN"), k("DB_URL", filled()), k("MAIL_KEY", { from: "file" }), k("OLD_KEY", filled({ needed: false, byName: null }))] }));
    expect(calls.api).toHaveBeenCalledWith(URL);
    expect(row("DEPLOY_TOKEN").textContent).toContain("Not set");
    expect(row("DB_URL").textContent).toContain("Filled in by Ana Kusuma, 5 min ago");
    expect(row("MAIL_KEY").textContent).toContain("Filled in through a file on the server");
    expect(row("OLD_KEY").textContent).toContain("A rollback to an earlier version may still use it.");
    // Only what this page holds can be removed here.
    expect(["DEPLOY_TOKEN", "DB_URL", "MAIL_KEY"].map((n) => !!button(`Actions for ${n}`))).toEqual([false, true, false]);
  });

  it("an Admin fills one in: the value is hidden, sent once and gone from the page; the answer is shown", async () => {
    await show(dto());
    await press("Fill in DEPLOY_TOKEN");
    expect(field().type).toBe("password");
    // A browser must not fill its own saved password in here.
    expect(field().autocomplete).toBe("new-password");
    await press("Save key");
    expect(text()).toContain("Enter the value.");
    await set(field(), "abc");
    await press("Save key");
    expect(text()).toContain("Enter at least 4 characters.");
    expect(calls.api).toHaveBeenCalledTimes(1);
    await set(field(), "  s3cret-Value-1 ");
    calls.api.mockResolvedValue(dto({ keys: [k("DEPLOY_TOKEN", filled()), k("DB_URL", filled())] }));
    await press("Save key");
    expect(calls.api).toHaveBeenCalledWith(URL, { method: "PUT", body: JSON.stringify({ name: "DEPLOY_TOKEN", value: "s3cret-Value-1" }) });
    await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
    expect(row("DEPLOY_TOKEN").textContent).toContain("Filled in by Ana Kusuma");
    expect(calls.ok).toHaveBeenCalledWith("DEPLOY_TOKEN is set.");
    expect(document.documentElement.outerHTML).not.toContain("s3cret-Value-1");
  });

  it("a pasted value with several lines keeps them; a refusal keeps what was typed", async () => {
    await show(dto());
    await press("Fill in DEPLOY_TOKEN");
    const e = new Event("paste", { bubbles: true, cancelable: true });
    Object.assign(e, { clipboardData: { getData: () => "-----BEGIN KEY-----\r\nabc\r\n-----END KEY-----\r\n" } });
    await act(async () => { field().dispatchEvent(e); });
    const area = document.querySelector("textarea")!, pem = "-----BEGIN KEY-----\nabc\n-----END KEY-----";
    expect(e.defaultPrevented).toBe(true);
    expect(area.value).toBe(pem);
    expect(text()).toContain("This value has several lines");
    calls.api.mockRejectedValue(new ApiError(409, "space_archived", "This project is archived."));
    await press("Save key");
    expect(calls.api).toHaveBeenLastCalledWith(URL, { method: "PUT", body: JSON.stringify({ name: "DEPLOY_TOKEN", value: pem }) });
    await vi.waitFor(() => expect(text()).toContain("This project is archived."));
    expect(document.querySelector("textarea")!.value).toBe(pem);
  });

  it("replacing says what a running live app does; one that is off or not there says nothing about it", async () => {
    await show(dto(), { liveApp: LIVE });
    await press("Replace DB_URL");
    expect(text()).toContain("The live app keeps the old value until it starts again");
    await press("Cancel");
    await press("Fill in DEPLOY_TOKEN");
    expect(text()).not.toContain("keeps the old value");
  });

  it("removing says what happens without it, and sends null", async () => {
    await show(dto(), { liveApp: LIVE });
    await act(async () => { button("Actions for DB_URL")!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 })); button("Actions for DB_URL")!.click(); });
    await vi.waitFor(() => expect(document.querySelector('[role="menuitem"]')).toBeTruthy());
    await act(async () => { (document.querySelector('[role="menuitem"]') as HTMLElement).click(); });
    await vi.waitFor(() => expect(text()).toContain("Remove DB_URL?"));
    expect(text()).toContain("The next release stops until the key is filled in again.");
    expect(text()).toContain("The live app can't start again without it.");
    await act(async () => { ([...document.querySelectorAll('[role="dialog"] button, [role="alertdialog"] button')].find((b) => b.textContent!.trim() === "Remove key") as HTMLElement).click(); });
    expect(calls.api).toHaveBeenCalledWith(URL, { method: "PUT", body: JSON.stringify({ name: "DB_URL", value: null }) });
  });

  it("whoever may not fill them in sees the state and who can", async () => {
    await show(dto({ mayEdit: false }));
    expect(row("DEPLOY_TOKEN").textContent).toContain("Not set");
    expect(text()).toContain("Only an Admin can fill these in.");
    expect(document.querySelectorAll("button")).toHaveLength(0);
  });

  it("a request that stopped for a missing key is named, and that it can go on once every key is set", async () => {
    const waiting = [{ id: "r3", number: 3 }, { id: "r5", number: 5 }];
    await show(dto({ waiting }));
    expect(text()).toContain("A release waits for the keys that are not set.");
    expect([...box.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")])).toEqual([["Open request #3", "/aidlc/requests/r3"], ["Open request #5", "/aidlc/requests/r5"]]);
    await act(async () => root.unmount());
    root = createRoot(box);
    await show(dto({ waiting, keys: [k("DB_URL", filled())] }), { lang: "id" });
    expect(text()).toContain("Semua kunci sudah diisi.");
  });

  it.each([
    [{ settings: "none", keys: [] }, "This project has no deploy settings yet."], [{ settings: "broken", keys: [] }, "The deploy settings are not valid"],
    [{ settings: "unreadable", keys: [] }, "The server can't read the project's folder"], [{ keys: [] }, "The deploy settings name no key"],
    [{ keys: [k("OLD_KEY", filled({ needed: false }))] }, "The deploy settings name no key"],
  ] as const)("nothing to fill in says why (%#)", async (x, said) => {
    await show(dto(x as unknown as Partial<DeployKeysDto>));
    expect(text()).toContain(said);
  });

  it("a failed load says so and can be tried again", async () => {
    await show(new ApiError(500, "internal", "Something went wrong."));
    expect(text()).toContain("The deploy keys could not be loaded");
    calls.api.mockResolvedValue(dto());
    await act(async () => { box.querySelector("button")!.click(); });
    await vi.waitFor(() => expect(row("DB_URL")).toBeTruthy());
  });
});
