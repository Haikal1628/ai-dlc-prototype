import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";
import { html } from "../components/render.test-util";
import { NetworkCard } from "./network-card";

// Design's check at 1440 (Results, "Where work gets stuck"): a roomy card like its neighbours, the lead line behind an
// info button instead of after the title.
const q = vi.hoisted(() => ({ data: undefined as unknown, error: null as unknown }));
vi.mock("next/navigation", () => ({ usePathname: () => "/aidlc/admin/metrics", useRouter: () => ({ replace: () => undefined }), useSearchParams: () => new URLSearchParams() }));
vi.mock("./use-admin-insights", () => ({ useAdminNetwork: () => ({ ...q, isFetching: false, isPlaceholderData: false, refetch: () => undefined }) }));
const st = { range: "30d", projectId: null } as never;

describe("Where work gets stuck", () => {
  it("is a roomy card whose lead line sits behind an info button, not after a middot", () => {
    q.data = { desks: [], lines: [], read: 0, unread: 0 };
    const out = html(h(NetworkCard, { st }));
    expect(out).toContain('data-card="roomy"');
    expect(out).not.toContain(">·</span>");
    expect(out).not.toContain("Every request in this range on one drawing.");
  });
  it("couldn't reach the server: the centred error in a roomy card, nothing is lost", () => {
    q.data = undefined; q.error = new TypeError("fetch failed");
    const out = html(h(NetworkCard, { st }));
    q.error = null;
    expect(out).toContain('data-card="roomy"');
    expect(out).toContain("Your work is safe. Nothing you did was lost.");
  });
});
