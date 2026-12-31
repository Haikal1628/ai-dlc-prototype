// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AidlcProductDto } from "@starterkit/shared/contracts/aidlc";
import { inApp } from "./components/render.test-util";
import { NewPlanDialog } from "./new-plan-dialog";

const calls = vi.hoisted(() => ({ api: vi.fn(), ok: vi.fn(), close: vi.fn() }));
let product: AidlcProductDto | undefined;
vi.mock("@starterkit/ui/ui/toast", () => ({ toast: { success: calls.ok, error: vi.fn() } }));
vi.mock("@/lib/client/api", async (own) => ({ ...(await own<object>()), api: calls.api }));
vi.mock("./use-product", () => ({ useProduct: () => ({ data: product, isError: false }) }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const base: AidlcProductDto = { from: null, why: null, agentsOff: [], plan: null, requests: [] };
let root: Root;
beforeEach(() => { vi.clearAllMocks(); calls.api.mockResolvedValue({ id: "r", number: 4, aiStopped: null }); const box = document.createElement("div"); document.body.append(box); root = createRoot(box); });
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; });
const open = (p: AidlcProductDto | undefined) => { product = p; return act(async () => root.render(inApp(h(NewPlanDialog, { projects: [{ id: "p", spaceId: "s", name: "Shop" }], initial: null, onClose: calls.close })))); };
const send = () => act(async () => document.querySelector<HTMLButtonElement>('button[type="submit"]')!.click());
const words = () => document.querySelector("textarea");
const body = () => JSON.parse((calls.api.mock.calls[0]![1] as { body: string }).body) as Record<string, string>;

it("a project with code: no field the AI would ignore, only what the plan is made from", async () => {
  await open({ ...base, from: "code" });
  expect(words()).toBeNull();
  expect(document.body.textContent).toContain("The code itself does not change.");
  await send();
  expect([calls.api.mock.calls[0]![0], body().title, body().product]).toEqual(["/api/spaces/s/aidlc/runs", "Shop", "code"]);
  expect(calls.ok).toHaveBeenCalledWith("The AI is making the plan of Shop.");
  expect(calls.close).toHaveBeenCalledOnce();
});
it("a project without code is planned from the words written here, once there are enough", async () => {
  await open({ ...base, from: "idea" });
  await send();
  expect(calls.api).not.toHaveBeenCalled();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(words()!, "Patients queue from their phone.");
    words()!.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await send();
  expect(body()).toEqual({ title: "Shop", text: "Patients queue from their phone.", product: "idea" });
});
it("a project that already has a plan, or whose answer is not in yet, sends nothing and says why", async () => {
  await open({ ...base, why: "made" });
  await send();
  expect(document.body.textContent).toContain("This project already has an approved plan.");
  await open(undefined);
  await send();
  expect(document.body.textContent).toContain("Checking this project.");
  expect(calls.api).not.toHaveBeenCalled();
});
it("the kind chosen for the new app goes with its plan, and is not asked for one with code", async () => {
  await open({ ...base, from: "code" });
  expect(document.querySelector('select[id$="-build"]')).toBeNull();
  await open({ ...base, from: "idea" });
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(words()!, "Patients queue from their phone.");
    words()!.dispatchEvent(new Event("input", { bubbles: true }));
    const kind = document.querySelector<HTMLSelectElement>('select[id$="-build"]')!;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(kind, "mobile");
    kind.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await send();
  expect(body().buildWith).toBe("mobile");
});
