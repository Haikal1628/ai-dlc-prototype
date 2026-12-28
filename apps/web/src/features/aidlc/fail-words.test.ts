// @vitest-environment happy-dom
import { act, createElement as h, StrictMode, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AidlcProjectDto } from "@starterkit/shared/contracts/aidlc";
import { refusal, refusalText } from "@starterkit/shared/aidlc/refusals";
import { NavWordsProvider } from "@/components/shell/nav-words";
import { api, errorText } from "@/lib/client/api";
import { inApp } from "./components/render.test-util";
import { FailWords } from "./i18n/lang";
import { ProjectCareDialog } from "./project-care";

// A failed call, from the server's answer to the words a person reads: nothing of the API client is mocked here.
const at = vi.hoisted(() => ({ path: "/aidlc/projects/p" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => at.path }));
vi.mock("@/components/lazy-confirm", async () => ({ LazyConfirmActionDialog: (await import("@starterkit/ui/ds/confirm-action-dialog")).ConfirmActionDialog }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const project = { id: "p", name: "Toko", liveApp: null, archived: false, setup: { state: "ready", error: null, reason: null, source: "empty", sentTo: null } } as unknown as AidlcProjectDto;
let root: Root, box: HTMLElement;
beforeEach(() => { at.path = "/aidlc/projects/p"; box = document.createElement("div"); document.body.append(box); root = createRoot(box); });
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; vi.unstubAllGlobals(); });
/** The part under the frame's providers, in strict mode as the development server renders it. */
const show = (part: ReactNode, lang: "en" | "id") => act(async () => root.render(h(StrictMode, null,
  inApp(h(NavWordsProvider, { words: null, starter: false, kit: null, children: [h(FailWords, { key: "f" }), h("div", { key: "p" }, part)] }), lang))));
const answer = (status: number, error: object) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error }), { status })));
const press = (label: string) => act(async () => {
  [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find((b) => b.textContent!.trim() === label)!.click();
  await new Promise((r) => setTimeout(r, 0));
});

describe("a failed call in the viewer's language", () => {
  const going = refusal("refusal.requestGoing", { n: 7 });
  it("a refused archive says the server's reason in the dialog, in Indonesian and in English", async () => {
    answer(409, { code: "invalid_state", message: refusalText(going), reason: going });
    await show(h(ProjectCareDialog, { space: "s", project, action: "archive", onClose: vi.fn() }), "id");
    await press("Arsipkan project");
    expect(document.body.textContent).toContain("Request #7 masih berjalan. Tunggu sampai selesai, atau hentikan dulu.");
    expect(document.body.textContent).not.toContain("is still going");
    await show(h(ProjectCareDialog, { space: "s", project, action: "archive", onClose: vi.fn() }), "en");
    await press("Archive project");
    expect(document.body.textContent).toContain("Request #7 is still going. Wait until it ends, or stop it first.");
  });
  it("a server that doesn't answer says so in the dialog, never the browser's own words", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await show(h(ProjectCareDialog, { space: "s", project, action: "archive", onClose: vi.fn() }), "id");
    await press("Arsipkan project");
    expect(document.body.textContent).toContain("Server tidak bisa dihubungi. Periksa koneksi Anda, lalu coba lagi.");
  });
  it("a page that stays English keeps the server's sentence, and so does everything after the shell is gone", async () => {
    answer(409, { code: "invalid_state", message: refusalText(going), reason: going });
    const said = async () => errorText(await api("/api/x").catch((e: unknown) => e));
    await show(null, "id");
    expect(await said()).toContain("masih berjalan");
    at.path = "/me";
    await show(null, "id");
    expect(await said()).toContain("is still going");
    at.path = "/aidlc";
    await show(null, "id");
    expect(await said()).toContain("masih berjalan");
    await act(async () => root.render(null));
    expect(await said()).toContain("is still going");
  });
});
