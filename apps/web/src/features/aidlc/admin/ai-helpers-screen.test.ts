// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MODEL_IDS, PRESETS } from "@starterkit/shared/aidlc/model";
import type { AdminAgentsDto } from "@starterkit/shared/contracts/aidlc-admin";
import { ApiError } from "@/lib/client/api";
import { getT, messagesOf } from "../i18n";
import { LangProvider } from "../i18n/lang";
import { againText, compareRows, modelText, nearestPreset } from "./agent-models-model";
import { Helpers } from "./ai-helpers-screen";

const calls = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined }) }));
vi.mock("@starterkit/ui/ui/toast", () => ({ toast: { success: () => undefined, error: () => undefined } }));
vi.mock("@/lib/client/api", async (own) => ({ ...(await own<object>()), api: calls.api }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const d: AdminAgentsDto = { version: 4, agentsOff: [], settings: PRESETS.balanced, compare: [], codingTool: null };
let root: Root | null = null;
afterEach(async () => { await act(async () => root?.unmount()); root = null; document.body.innerHTML = ""; calls.api.mockReset(); });
async function mount(first: AdminAgentsDto) {
  const el = document.createElement("div"), qc = new QueryClient();
  document.body.append(el);
  root = createRoot(el);
  const render = (x: AdminAgentsDto) => act(async () => root!.render(h(QueryClientProvider, { client: qc }, h(LangProvider, { value: "en", messages: messagesOf("en"), children: h(Helpers, { d: x }) }))));
  await render(first);
  return render;
}
const buttons = () => [...document.querySelectorAll("button")];
const press = (words: string) => act(async () => buttons().find((b) => b.textContent!.includes(words))!.click());
const bar = () => document.querySelector("[data-slot=models-save]");

describe("Settings / AI helpers: each agent's model and effort (PRD 19.7)", () => {
  it("a ready-made choice fills in the cards, nothing is sent until Save, and Save sends all six on the version read", async () => {
    await mount(d);
    expect(bar()).toBeNull();
    await press("Saver");
    expect(document.querySelector("[role=radio][aria-checked=true]")!.textContent).toContain("Saver");
    expect(bar()!.textContent).toContain("3 agents changed, not saved yet");
    expect(buttons().some((b) => b.getAttribute("aria-label") === "Model of the Software Engineer: Sonnet 5.6")).toBe(true);
    expect(calls.api).not.toHaveBeenCalled();
    calls.api.mockResolvedValue({ ...d, version: 5, settings: PRESETS.saver });
    await press("Save settings");
    expect(calls.api.mock.calls[0]![0]).toBe("/api/aidlc/admin/agents/models");
    expect(JSON.parse(calls.api.mock.calls[0]![1].body)).toEqual({ baseVersion: 4, settings: PRESETS.saver });
  });
  it("Cancel takes the changes back", async () => {
    await mount(d);
    await press("Strongest");
    await press("Cancel");
    expect(bar()).toBeNull();
    expect(document.querySelector("[role=radio][aria-checked=true]")!.textContent).toContain("Balanced");
  });
  it("another Admin's version: other settings must be loaded first, a mere switch of an agent moves on under the edits", async () => {
    const render = await mount(d);
    await press("Saver");
    await render({ ...d, version: 5, agentsOff: ["Security"] });
    expect(bar()!.textContent).toContain("Save settings");
    await render({ ...d, version: 6, settings: PRESETS.strongest });
    expect(bar()!.textContent).toContain("Another Admin saved a change");
    expect(bar()!.textContent).not.toContain("Save settings");
    await press("Load the latest");
    expect(document.querySelector("[role=radio][aria-checked=true]")!.textContent).toContain("Strongest");
  });
  it("a refused save keeps the changes and says why", async () => {
    await mount(d);
    await press("Saver");
    calls.api.mockRejectedValue(new ApiError(500, "internal", "Something went wrong."));
    await press("Save settings");
    expect(bar()!.querySelector("[role=alert]")!.textContent).not.toBe("");
    expect(bar()!.textContent).toContain("3 agents changed");
  });
});

describe("the words beside a choice", () => {
  const t = getT("en");
  it("says what a set of its own differs in, a model's price and what a retry does", () => {
    const own = { ...PRESETS.saver, QA: { model: "claude-opus-5-5", effort: "high" } } as const;
    expect(nearestPreset(own)).toEqual({ preset: "saver", differs: ["QA"] });
    expect(MODEL_IDS.map((id) => modelText(t, id))).toEqual(["The strongest. $8 and $40", "Strong, the newest. $4 and $20", "Strong, the starting setting. $4 and $20", "Half the price of Opus. $2 and $10", "For light work. From $0.10 and $0.50"]);
    expect([againText(t, "medium"), againText(t, "xhigh")]).toEqual(["Goes up to high on a retry.", "Stays the same on a retry."]);
  });
  it("compares a model with the agent's most used one, and says when there is too little to compare", () => {
    const row = (model: string, requests: number, usd: number, retries: number) => ({ agent: "Builder" as const, model, requests, usd, retries });
    const notes = (...rows: ReturnType<typeof row>[]) => compareRows(t, rows).map((x) => x.note);
    expect(notes(row("a", 14, 3, 0.6), row("b", 1, 1, 1))).toEqual(["", "Only 1 request so far, not enough to compare"]);
    expect(notes(row("a", 14, 3, 0.6), row("b", 6, 1.7, 0.7), row("c", 5, 1.7, 1.3), row("d", 5, 5, 0.1), row("e", 5, 5, 0.6), row("f", 5, 3, 0.6)).slice(1))
      .toEqual(["Cheaper, about as many retries", "Cheaper, but retries more often", "More expensive, retries less often", "More expensive, without fewer retries", "Costs about the same"]);
    expect(notes(row("a", 3, 3, 0), row("b", 2, 1, 0))).toEqual(["Only 3 requests so far, not enough to compare", "Only 2 requests so far, not enough to compare"]);
  });
});
