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
  // Less text (Q48, design 23 Dec 2026): the column's name already says the step; "Nothing here now" is enough.
  it("the card is roomy; an empty column says only Nothing here now", () => {
    const out = render({});
    expect(out).toContain('data-card="roomy"');
    expect(out).toContain("Nothing here now");
    expect(out).not.toContain("moves into this column");
  });
  it("a column that couldn't reach the server: nothing is lost, Try again", () => {
    const out = render({ data: undefined, error: new TypeError("Failed to fetch") });
    expect(out).toContain("Couldn&#x27;t reach the server");
    expect(out).toContain("Your work is safe. Nothing you did was lost.");
    expect(out).toContain("Try again");
  });
  // The mockup's lanes are tall and fill the page (design, browser check 23 Dec 2026); they ended at 135 px.
  it("each lane is at least as tall as most of the window", () => {
    const lanes = [...render({}).matchAll(/<li aria-labelledby="board-[^"]*" class="([^"]*)"/g)].map((m) => m[1]);
    expect(lanes.length).toBeGreaterThan(0);
    for (const c of lanes) expect(c).toMatch(/\bmin-h-\[60dvh\]/);
  });
});
