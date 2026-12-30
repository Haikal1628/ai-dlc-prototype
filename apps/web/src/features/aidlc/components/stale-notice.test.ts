import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import { formatTime } from "@starterkit/ui/lib/format";
import { StaleNotice } from "./stale-notice";
import { html } from "./render.test-util";

// ui-standard §3: one stale pattern on every AI-DLC data region (design, Q5 follow-up): when the kept data is from, and Refresh now.
describe("the stale notice (kept data after a failed refresh)", () => {
  it("says the server couldn't be reached, from when the data is, and offers Refresh now", () => {
    const at = Date.UTC(2026, 11, 19, 3, 7);
    const out = html(h(StaleNotice, { q: { dataUpdatedAt: at, isFetching: false, refetch: () => undefined } }));
    expect(out).toContain(`Couldn&#x27;t reach the server. Showing what we had at ${formatTime(at)}.`);
    expect(out).toContain("Refresh now");
    expect(out).toContain('role="status"');
  });
  it("the button shows it is reading while the refresh runs", () => {
    expect(html(h(StaleNotice, { q: { dataUpdatedAt: 0, isFetching: true, refetch: () => undefined } }))).toContain('aria-busy="true"');
  });
});
