// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AdminPolicyDto } from "@starterkit/shared/contracts/aidlc-admin";
import { aidlcAdminPolicy } from "@/lib/shared/queries";
import { messagesOf } from "../i18n";
import { LangProvider } from "../i18n/lang";
import { RulesForm } from "./ground-rules-screen";

const calls = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined }) }));
vi.mock("@starterkit/ui/ui/toast", () => ({ toast: { success: () => undefined, error: () => undefined } }));
vi.mock("@/lib/client/api", async (own) => ({ ...(await own<object>()), api: calls.api }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const v4: AdminPolicyDto = { ci: 2, rework: 2, replan: 1, lightMaxFiles: 3, lightMaxLines: 100, slaHours: 24, version: 4, savedAt: "2026-12-23T01:00:00.000Z", savedByName: "Ana Kusuma", extraAreas: [] };
let root: Root | null = null;
afterEach(async () => { await act(async () => root?.unmount()); root = null; document.body.innerHTML = ""; calls.api.mockReset(); });

/** The form as the screen renders it, with the screen's data still at `latest` (a refetch that never lands). */
async function mount(latest: AdminPolicyDto) {
  const qc = new QueryClient();
  const el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
  const render = (d: AdminPolicyDto) => act(async () => root!.render(h(QueryClientProvider, { client: qc }, h(LangProvider, { value: "en", messages: messagesOf("en"), children: h(RulesForm, { d, reload: async () => undefined }) }))));
  await render(latest);
  return { qc, render };
}
const type = (id: string, value: string) => act(async () => {
  const el = document.querySelector<HTMLInputElement>(`#${id}`)!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
});
const save = () => act(async () => { document.querySelector<HTMLButtonElement>('button[type="submit"]')!.click(); });
const versionLine = () => document.querySelector("form p.text-body-sm.text-fg-3")!.textContent;

describe("Ground rules form after a save (re-review)", () => {
  it("keeps the version it saved while the screen's data still holds the older one, and puts it in the cache", async () => {
    calls.api.mockResolvedValue({ ...v4, lightMaxFiles: 4, version: 5 });
    const { qc, render } = await mount(v4);
    await type("ground-rules-lightMaxFiles", "4");
    await save();
    expect(versionLine()).toContain("Version 5");
    expect(qc.getQueryData<AdminPolicyDto>(aidlcAdminPolicy().key)?.version).toBe(5);
    await render(v4);
    expect(versionLine()).toContain("Version 5");
    expect(document.querySelector('[role="alert"]')).toBeNull();
    // The next save is made on the version it saved, not the stale one.
    calls.api.mockResolvedValue({ ...v4, lightMaxFiles: 1, version: 6 });
    await type("ground-rules-lightMaxFiles", "1");
    await save();
    expect(JSON.parse(calls.api.mock.calls.at(-1)![1].body).baseVersion).toBe(5);
  });
  it("a later version adopts at once while nothing is edited; with edits it waits behind a notice", async () => {
    const { render } = await mount(v4);
    await render({ ...v4, version: 5, ci: 4 });
    expect(versionLine()).toContain("Version 5");
    await type("ground-rules-lightMaxFiles", "2");
    await render({ ...v4, version: 6, ci: 4 });
    expect(versionLine()).toContain("Version 5");
    expect(document.querySelector<HTMLInputElement>("#ground-rules-lightMaxFiles")!.value).toBe("2");
    expect(document.body.textContent).toContain("Version 6");
  });
});
