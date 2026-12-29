// @vitest-environment happy-dom
import { act, createElement as h, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AidlcProjectDto } from "@starterkit/shared/contracts/aidlc";
import { ApiError } from "@/lib/client/api";
import { inApp } from "./components/render.test-util";
import { LiveAppLine } from "./components/live-app-line";
import { ProjectCareDialog, ProjectCode } from "./project-care";
import { deleteBlock } from "./project-page";

// PRD 1.31: a project is connected to an empty GitHub repository, archived, or deleted with its name typed.
const calls = vi.hoisted(() => ({ api: vi.fn(), ok: vi.fn(), push: vi.fn(), close: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: calls.push }), usePathname: () => "/aidlc/projects/p" }));
vi.mock("@starterkit/ui/ui/toast", () => ({ toast: { success: calls.ok, error: vi.fn() } }));
vi.mock("@/lib/client/api", async (own) => ({ ...(await own<object>()), api: calls.api }));
vi.mock("@/components/lazy-confirm", async () => ({ LazyConfirmActionDialog: (await import("@starterkit/ui/ds/confirm-action-dialog")).ConfirmActionDialog }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const project = (sentTo: string | null = null): AidlcProjectDto => ({
  id: "p", name: "Landing travel", repoPath: "landing-travel", slaHours: 24, live: true, killed: null, notLive: null, agentRoles: [], orgAgentsOff: [],
  setup: { state: "ready", error: null, reason: null, source: sentTo ? "github" : "empty", sentTo }, figma: { choice: "unasked", url: null, version: null, screens: 0, last: null, beforePlan: false }, archived: false,
  settings: { highRiskPaths: null, lightMaxFiles: null, lightMaxLines: null }, defaults: { policyVersion: "1.0", highRiskPaths: [], lightMaxFiles: 3, lightMaxLines: 80 }, liveApp: null, createdAt: "2026-12-01T00:00:00Z",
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
  const app = { run: 7, runId: "r", ours: true, check: null, off: null };
  it("with a live app: archiving says that it keeps running, deleting that what it saved goes too", async () => {
    const p = { ...project(), liveApp: app };
    await show(h(ProjectCareDialog, { space: "s", project: p, action: "archive", onClose: calls.close }));
    expect(text()).toContain("The live app keeps running.");
    await show(h(ProjectCareDialog, { space: "s", project: { ...p, liveApp: { ...app, off: { at: 1, byName: null, reason: "x" } } }, action: "archive", onClose: calls.close }));
    expect(text()).not.toContain("The live app keeps running.");
    await show(h(ProjectCareDialog, { space: "s", project: p, action: "delete", onClose: calls.close }));
    expect(text()).toContain("The live app's files and everything it saved on this computer are deleted.");
    await show(h(ProjectCareDialog, { space: "s", project: project(), action: "delete", onClose: calls.close }));
    expect(text()).not.toContain("live app");
  });
  it("turning the live app off sends the reason", async () => {
    await show(h(ProjectCareDialog, { space: "s", project: { ...project(), liveApp: app }, action: "liveOff", onClose: calls.close }));
    const area = document.querySelector("textarea")!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area, "Wrong prices."); area.dispatchEvent(new Event("input", { bubbles: true })); });
    await press("Turn off the live app");
    expect(calls.api).toHaveBeenCalledWith("/api/spaces/s/aidlc/project/live", { method: "POST", body: JSON.stringify({ on: false, reason: "Wrong prices." }) });
    expect(calls.close).toHaveBeenCalled();
  });
  it("Delete waits for an Admin, and for a live app the engine runs to be off and stopped", () => {
    const off = { at: 1, byName: null, reason: "x" }, stopped = { ok: false, at: 1, since: 1, why: "off" as const, detail: null, restartedAt: null };
    expect(deleteBlock(false, null)).toBe("projectManage.deleteAdmin");
    expect(deleteBlock(true, null)).toBeNull();
    expect(deleteBlock(true, app)).toBe("projectManage.deleteLive");
    expect(deleteBlock(true, { ...app, off })).toBe("projectManage.deleteLive");
    expect(deleteBlock(true, { ...app, off, check: stopped })).toBeNull();
    // A deploy script's app runs where the script put it.
    expect(deleteBlock(true, { ...app, ours: false })).toBeNull();
  });
  it("the project's page says how the live app is only when it is not simply well, or when the project is archived", async () => {
    const well = { ok: true, at: Date.now(), since: 1, why: null, detail: null, restartedAt: null };
    await show(h(LiveAppLine, { app: { ...app, check: well } }));
    expect(text()).toBe("");
    await show(h(LiveAppLine, { app: { ...app, check: well }, always: true }));
    expect(text()).toContain("This version is live.");
    await show(h(LiveAppLine, { app: { ...app, check: { ...well, ok: false, why: "off" }, off: { at: Date.now() - 330_000, byName: "Owen Halim", reason: "Wrong prices." } } }));
    expect(text()).toContain("Owen Halim turned the live app off 5 min ago. Reason: Wrong prices. It stays off");
    expect(document.querySelector("a")!.getAttribute("href")).toBe("/aidlc/requests/r");
  });
  it("a project whose code was sent somewhere says that copy stays", async () => {
    await show(h(ProjectCareDialog, { space: "s", project: project(`${EMPTY}.git`), action: "delete", onClose: calls.close }));
    expect(text()).toContain("stays as it is");
  });
});
