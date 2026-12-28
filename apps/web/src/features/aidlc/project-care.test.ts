// @vitest-environment happy-dom
import { act, createElement as h, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AidlcProjectDto } from "@starterkit/shared/contracts/aidlc";
import { ApiError } from "@/lib/client/api";
import { inApp } from "./components/render.test-util";
import { ProjectCareDialog, ProjectCode } from "./project-care";

// PRD 1.31: a project is connected to an empty GitHub repository, archived, or deleted with its name typed.
const calls = vi.hoisted(() => ({ api: vi.fn(), ok: vi.fn(), push: vi.fn(), close: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: calls.push }), usePathname: () => "/aidlc/projects/p" }));
vi.mock("@starterkit/ui/ui/toast", () => ({ toast: { success: calls.ok, error: vi.fn() } }));
vi.mock("@/lib/client/api", async (own) => ({ ...(await own<object>()), api: calls.api }));
vi.mock("@/components/lazy-confirm", async () => ({ LazyConfirmActionDialog: (await import("@starterkit/ui/ds/confirm-action-dialog")).ConfirmActionDialog }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const project = (sentTo: string | null = null): AidlcProjectDto => ({
  id: "p", name: "Landing travel", repoPath: "landing-travel", slaHours: 24, live: true, killed: null, notLive: null, agentRoles: [], orgAgentsOff: [],
  setup: { state: "ready", error: null, source: sentTo ? "github" : "empty", sentTo }, figma: { choice: "unasked", url: null, version: null, screens: 0, last: null }, archived: false,
  settings: { highRiskPaths: null, lightMaxFiles: null, lightMaxLines: null }, defaults: { policyVersion: "1.0", highRiskPaths: [], lightMaxFiles: 3, lightMaxLines: 80 }, createdAt: "2026-12-01T00:00:00Z",
});
let root: Root, box: HTMLElement;
beforeEach(() => { vi.clearAllMocks(); calls.api.mockResolvedValue({}); box = document.createElement("div"); document.body.append(box); root = createRoot(box); });
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; });
const show = (n: ReactNode, lang: "en" | "id" = "en") => act(async () => root.render(inApp(n, lang)));
const type = (el: HTMLInputElement, v: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true }));
});
const press = (label: string) => act(async () => { [...document.querySelectorAll("button")].find((b) => b.textContent!.trim() === label)!.click(); });
const text = () => document.body.textContent ?? "";
const EMPTY = "https://github.com/new-order-aidlc/booking";

describe("where the code goes", () => {
  it("an address is sent as typed and the answer is announced; a folder is refused before the server", async () => {
    await show(h(ProjectCode, { space: "s", project: project(), githubPush: true }));
    const input = document.querySelector("input")!;
    await type(input, "https://example.com/x/y");
    await press("Connect repository");
    expect(calls.api).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(input);
    await type(input, EMPTY);
    await press("Connect repository");
    expect(calls.api).toHaveBeenCalledWith("/api/spaces/s/aidlc/project/source", { method: "POST", body: JSON.stringify({ location: EMPTY }) });
    expect(calls.ok).toHaveBeenCalledWith("Landing travel is connected. The code so far is being sent.");
  });
  it("a refusal stays under the field in the page's language", async () => {
    const { problemText } = await import("@starterkit/shared/aidlc/new-project");
    calls.api.mockRejectedValue(new ApiError(400, "bad_request", problemText("notEmpty")));
    await show(h(ProjectCode, { space: "s", project: project(), githubPush: true }), "id");
    await type(document.querySelector("input")!, EMPTY);
    await press("Hubungkan repository");
    expect(text()).toContain("Repository itu sudah berisi kode.");
  });
  it("a server that doesn't send says so; a connected project shows where, without a form", async () => {
    await show(h(ProjectCode, { space: "s", project: project(), githubPush: false }));
    expect(text()).toContain("Sending to GitHub is turned off on this server");
    await show(h(ProjectCode, { space: "s", project: project(`${EMPTY}.git`), githubPush: true }));
    expect(text()).toContain(`${EMPTY}.git`);
    expect(document.querySelector("input")).toBeNull();
    expect(text()).not.toContain("turned off");
  });
});

describe("archive and delete", () => {
  it("archive says what stays and sends it", async () => {
    await show(h(ProjectCareDialog, { space: "s", project: project(), action: "archive", onClose: calls.close }));
    expect(text()).toContain("Its requests, decisions, members and code stay.");
    await press("Archive project");
    expect(calls.api).toHaveBeenCalledWith("/api/spaces/s/aidlc/project/archive", { method: "POST", body: JSON.stringify({ archived: true }) });
    expect(calls.close).toHaveBeenCalled();
  });
  it("delete needs the name; then it goes and the list opens", async () => {
    await show(h(ProjectCareDialog, { space: "s", project: project(), action: "delete", onClose: calls.close }));
    expect(text()).toContain("The code was never sent anywhere, so it is lost with that copy.");
    await press("Delete project");
    expect(calls.api).not.toHaveBeenCalled();
    await type(document.querySelector("input")!, "Landing travel");
    await press("Delete project");
    expect(calls.api).toHaveBeenCalledWith("/api/spaces/s/aidlc/project/delete", { method: "POST", body: JSON.stringify({ name: "Landing travel" }) });
    expect(calls.push).toHaveBeenCalledWith("/aidlc/projects");
  });
  it("a project whose code was sent somewhere says that copy stays", async () => {
    await show(h(ProjectCareDialog, { space: "s", project: project(`${EMPTY}.git`), action: "delete", onClose: calls.close }));
    expect(text()).toContain("stays as it is");
  });
});
