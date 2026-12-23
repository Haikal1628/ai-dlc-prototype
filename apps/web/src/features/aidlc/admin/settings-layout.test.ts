import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";
import { getT } from "../i18n";
import { html } from "../components/render.test-util";
import { historyColumns } from "./kill-history-screen";
import { LoadFailed } from "./ground-rules-screen";
import { SettingsFrame } from "./settings-frame";

// U5, U8, U14 on Settings (mockup settings-ai-helpers): the kill switch card, the grey route tabs, roomy cards 24 px apart.
const bar = vi.hoisted(() => ({ error: null as Error | null }));
vi.mock("next/navigation", () => ({ usePathname: () => "/aidlc/admin/policy", useRouter: () => ({ push: () => undefined }) }));
vi.mock("../top-bar", () => ({ useBar: () => ({ q: { data: undefined, error: bar.error, refetch: () => undefined }, projects: [] }) }));
vi.mock("../use-aidlc-kill", () => ({ useAidlcKill: () => ({}) }));
const t = getT("en");

describe("Settings in the shared layout", () => {
  it("the tabs are the grey route tabs, 24 px between parts", () => {
    const out = html(h(SettingsFrame, { tab: "rules", children: null }));
    expect(out).toContain('data-slot="route-tabs"');
    expect(out).toMatch(/class="grid gap-6"/);
    expect(out).not.toContain("gap-section");
  });
  it("the kill switch card that can't load is the centred error in a roomy card", () => {
    bar.error = new TypeError("fetch failed");
    const out = html(h(SettingsFrame, { tab: "rules", children: null }));
    bar.error = null;
    expect(out).toContain('data-card="roomy"');
    expect(out).toContain("Your work is safe. Nothing you did was lost.");
    expect(out).toContain("Try again");
  });
  it("a tab that can't load says nothing was lost, in a roomy card", () => {
    const out = html(h(LoadFailed, { error: new TypeError("fetch failed"), onRetry: () => undefined }));
    expect(out).toContain('data-card="roomy"');
    expect(out).toContain("Your work is safe. Nothing you did was lost.");
  });
  it("Kill switch history: every column but the reason has a fixed width", () => {
    expect(historyColumns(t).filter((c) => !/(?<![\w-])w-\d+\b/.test(c.className ?? "")).map((c) => c.key)).toEqual(["reason"]);
  });
});
