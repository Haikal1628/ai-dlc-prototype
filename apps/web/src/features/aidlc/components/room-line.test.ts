import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";
import { DecisionCard } from "./decision-card";
import { RoomLine } from "./room-line";
import { both, html } from "./render.test-util";
import { roomLeft } from "../room-left";

const L = (ci: number, rework: number) => roomLeft({ ci: { used: ci, max: 2 }, rework: { used: rework, max: 2 }, replan: { used: 0, max: 1 } });

describe("Room left line (PRD 0.95, Q18)", () => {
  it("each limit with its own dot, no '·' chain (PRD bar rules), in both languages", () => {
    const out = both(h(RoomLine, { rooms: L(1, 0) }));
    expect(out.en).toContain("Room left");
    expect(out.en).toContain("1 of 2 test fixes");
    expect(out.en).toContain("2 of 2 send-backs");
    expect(out.en).toContain("1 of 1 re-plan");
    expect(out.id).toContain("Sisa jatah");
    for (const s of [out.en, out.id]) expect(s).not.toContain("·");
  });
  it("a limit used up is drawn in the warning ink with its effect in words", () => {
    const out = html(h(RoomLine, { rooms: L(2, 0) }));
    expect(out).toContain("text-degraded-ink");
    expect(out).toContain("No test fixes left: the next failed check pauses the request until a person decides.");
    expect(html(h(RoomLine, { rooms: L(0, 0) }))).not.toContain("text-degraded-ink");
  });
  it("on the decision card, under its header", () => {
    const out = html(h(DecisionCard, { variant: "g2", request: "Export invoices", room: h(RoomLine, { rooms: L(0, 0) }), onDecide: vi.fn() }));
    expect(out.indexOf('data-slot="room-left"')).toBeGreaterThan(out.indexOf("</header>"));
  });
});
