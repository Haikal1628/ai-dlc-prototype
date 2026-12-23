import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";
import { html } from "./components/render.test-util";
import { RunBoard } from "./project-board";

// U5 and U14 on the project Board: a roomy card; an empty column says how a request gets there; a column that couldn't
// reach the server says nothing is lost, with Try again.
const s = vi.hoisted(() => ({ data: { items: [], total: 0, page: 1, pageSize: 10, totalCapped: false } as unknown, error: null as unknown }));
vi.mock("./use-aidlc", () => ({ useAidlcBoardColumn: () => ({ data: s.data, error: s.error, refetch: vi.fn(), isPlaceholderData: false }) }));
vi.mock("./project-runs", () => ({ runHref: (id: string) => `/aidlc/requests/${id}` }));
const render = (p: Partial<typeof s>) => { Object.assign(s, { data: { items: [], total: 0, page: 1, pageSize: 10, totalCapped: false }, error: null }, p); return html(h(RunBoard, { projectId: "p", toggle: null })); };

describe("the project Board (U5, U14)", () => {
  it("the card is roomy; an empty column says how a request gets there", () => {
    const out = render({});
    expect(out).toContain('data-card="roomy"');
    expect(out).toContain("Nothing here now");
    expect(out).toContain("A request moves into this column on its own when it reaches this step.");
  });
  it("a column that couldn't reach the server: nothing is lost, Try again", () => {
    const out = render({ data: undefined, error: new TypeError("Failed to fetch") });
    expect(out).toContain("Couldn&#x27;t reach the server");
    expect(out).toContain("Your work is safe. Nothing you did was lost.");
    expect(out).toContain("Try again");
  });
});
