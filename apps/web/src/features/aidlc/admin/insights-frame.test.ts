import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";
import { html } from "../components/render.test-util";
import { InsightsFailed, InsightsFrame, useInsightsUrl } from "./insights-frame";

// U5 (PRD l.759), U8 (Results and Spending as the grey route tabs) and U14 on Insights' frame.
vi.mock("next/navigation", () => ({ usePathname: () => "/aidlc/admin/metrics", useRouter: () => ({ replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
function Frame() {
  const url = useInsightsUrl();
  return h(InsightsFrame, { tab: "results", url, busy: false, data: { projects: [], range: "30d", capped: false, cap: 500 }, children: null });
}

describe("Insights' frame (U5, U8, U14)", () => {
  it("the tab's lead line is the page head's; 24 px between parts; Results and Spending are the grey route tabs", () => {
    const out = html(h(Frame));
    expect(out).toMatch(/^<div class="grid grid-cols-1 gap-6"/);
    expect(out).toMatch(/<header[^>]*>(?:(?!<\/header>).)*Is the AI helping\?/s);
    expect(out).toMatch(/<nav data-slot="route-tabs"[^>]*>(?:(?!<\/nav>).)*aria-current="page"[^>]*>Results</s);
  });
  it("the tabs on the left and the range on the right share one row (design's check at 1440)", () => {
    const out = html(h(Frame));
    expect(out).toMatch(/<div data-slot="insights-bar" class="flex [^"]*"><nav data-slot="route-tabs"(?:(?!<\/nav>).)*<\/nav><span class="ml-auto">(?:(?!<\/span><\/div>).)*30 days/s);
  });
  it("couldn't reach the server: the centred error, nothing is lost, Try again", () => {
    const out = html(h(InsightsFailed, { error: new TypeError("Failed to fetch"), onRetry: () => {} }));
    expect(out).toContain("Your work is safe. Nothing you did was lost.");
    expect(out).toContain("Try again");
  });
});
