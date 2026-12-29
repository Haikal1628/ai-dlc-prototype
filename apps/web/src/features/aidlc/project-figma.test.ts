// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AidlcProjectDto } from "@starterkit/shared/contracts/aidlc";
import { inApp } from "./components/render.test-util";
import { ProjectSettings } from "./project-settings-tab";

// Whether a project keeps its design in Figma (mockup pilihan-figma): one switch under the UI/UX Designer, saved at once.
const calls = vi.hoisted(() => ({ api: vi.fn(), ok: vi.fn(), bad: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/aidlc/projects/p" }));
vi.mock("@starterkit/ui/ui/toast", () => ({ toast: { success: calls.ok, error: calls.bad } }));
vi.mock("@/lib/client/api", async (own) => ({ ...(await own<object>()), api: calls.api }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
beforeEach(() => { vi.clearAllMocks(); calls.api.mockResolvedValue({}); const box = document.createElement("div"); document.body.append(box); root = createRoot(box); });
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; });

const open = (x: { choice: "on" | "off" | "unasked"; beforePlan?: boolean; designer?: boolean; orgOff?: boolean }) => act(async () => root.render(inApp(h(ProjectSettings, { space: "s 1", project: {
  id: "01a28217-1011-7507-86f1-57993128176c", name: "Tasks app", slaHours: 24, live: true, killed: null, notLive: null, archived: false,
  agentRoles: x.designer === false ? [] : ["Designer"], orgAgentsOff: x.orgOff ? ["Designer"] : [],
  figma: { choice: x.choice, url: null, version: null, screens: 0, last: null, beforePlan: x.beforePlan ?? false },
  settings: { highRiskPaths: null, lightMaxFiles: null, lightMaxLines: null }, defaults: { policyVersion: "1.0", highRiskPaths: [], lightMaxFiles: 3, lightMaxLines: 80 },
} as unknown as AidlcProjectDto }))));
const line = () => document.querySelector<HTMLElement>("li[data-figma]")!;
const control = () => line().querySelector<HTMLButtonElement>('[role="switch"]')!;
const press = () => act(async () => control().click());

it("stands right under the UI/UX Designer and says when the design is drawn", async () => {
  await open({ choice: "on", beforePlan: true });
  expect(line().previousElementSibling?.getAttribute("data-agent")).toBe("Designer");
  expect(control().getAttribute("aria-checked")).toBe("true");
  expect(document.getElementById(control().getAttribute("aria-describedby")!)!.textContent).toBe("The design system and the screens are drawn in Figma before you check the plan. Off: the design stays in the project's own files.");
  await open({ choice: "unasked" });
  expect(control().getAttribute("aria-checked")).toBe("false");
  expect(line().textContent).toContain("After a request is added to the app, the screens it changed are drawn in Figma.");
});

it("saves the choice alone, at once, and says what happens next", async () => {
  await open({ choice: "unasked" });
  await press();
  expect(calls.api.mock.calls).toEqual([["/api/spaces/s%201/aidlc/project", { method: "PATCH", body: JSON.stringify({ figma: "on" }) }]]);
  expect(calls.ok).toHaveBeenCalledWith("The design is kept in Figma from the next request on.");
  await open({ choice: "on" });
  await press();
  expect(JSON.parse(calls.api.mock.calls[1]![1].body)).toEqual({ figma: "off" });
  expect(calls.ok).toHaveBeenLastCalledWith("The design is no longer kept in Figma. What is already there stays.");
});

it.each([["in this project", { designer: false }], ["by an Admin, in every project", { orgOff: true }]])("with the UI/UX Designer off %s it can still be chosen, and says nothing is drawn", async (_who, off) => {
  await open({ choice: "off", ...off });
  expect(line().textContent).toContain("Nothing is drawn until the UI/UX Designer is turned on.");
  expect(control().disabled).toBe(false);
  await press();
  expect(calls.ok).toHaveBeenCalledWith("Nothing is drawn until the UI/UX Designer is turned on.");
});

it("a choice that could not be saved says so", async () => {
  await open({ choice: "on" });
  calls.api.mockRejectedValueOnce(new Error("no answer"));
  await press();
  expect(calls.bad.mock.calls[0]![0]).toContain("Couldn't change where the design is kept. Nothing changed. Try again.");
  expect(calls.ok).not.toHaveBeenCalled();
});
