import { describe, expect, it } from "vitest";
import type { AdminNetworkDto } from "@starterkit/shared/contracts/aidlc-admin";
import { getT } from "../i18n";
import { backPath, boxOf, combinedDesks, drawnLines, parkPath, SHELF_Y, widthOf } from "./network-model";

const t = getT("en");
const dto = (lines: AdminNetworkDto["lines"], desks: AdminNetworkDto["desks"]): AdminNetworkDto =>
  ({ range: "30d", from: "", capped: false, cap: 2000, read: 3, unread: 0, desks, lines });
const line = (from: AdminNetworkDto["lines"][number]["from"], to: AdminNetworkDto["lines"][number]["to"], kind: AdminNetworkDto["lines"][number]["kind"], times: number, runs = times) =>
  ({ key: `${from}>${to}`, from, to, kind, times, runs });

describe("the combined network's drawing (F-B5, PRD §12.10.3)", () => {
  it("lays out only the desks a counted run reached, in a run's own columns", () => {
    expect(combinedDesks(["owner", "builder", "ci", "security", "qa"]).columns.map((c) => c.map((d) => d.id))).toEqual([["owner"], ["builder"], ["ci"], ["security", "qa"]]);
  });

  it("the most used line is the thickest; widths run from 1.5 to 8", () => {
    expect([widthOf(1, 10), widthOf(10, 10), widthOf(0, 0)]).toEqual([2, 8, 1.5]);
  });

  it("names every line in words, counts runs for a handoff and times for a send-back or a parking, most used first", () => {
    const lines = drawnLines(t, dto([line("owner", "builder", "handoff", 3), line("ci", "builder", "back", 5, 2), line("ci", "parked", "parked", 1)], ["owner", "builder", "ci"]));
    expect(lines.map((l) => [l.text, l.count])).toEqual([
      ["Automatic checks sent work back to Software Engineer", "5 times, in 2 requests"],
      ["Product Owner to Software Engineer", "3 requests"],
      ["Parked at Automatic checks", "Once, in 1 request"],
    ]);
    expect(lines.every((l) => l.d.startsWith("M "))).toBe(true);
    expect(lines[0]?.width).toBe(8);
  });

  it("a send-back leaves the check's left side and arcs at the given height; a parking leaves the right side, then drops to the shelf", () => {
    const qa = { x: 700, y: 270, r: 27 }, builder = { x: 400, y: 190, r: 33 };
    expect(backPath(qa, builder, 60)).toBe("M 673 270 C 591.1 60 400 60 400 157");
    expect(parkPath(qa, 120)).toBe(`M 727 270 H 750.4 V ${SHELF_Y}`);
  });

  it("the box follows what is drawn: low for a straight path, a little higher with two desks in a column, full once a line goes back or parks", () => {
    const line = (kind: "handoff" | "back" | "parked") => ({ key: kind, from: "ci" as const, to: kind === "parked" ? ("parked" as const) : ("builder" as const), kind, times: 1, runs: 1 });
    expect(boxOf({ desks: ["owner", "builder", "ci"], lines: [line("handoff")] })).toEqual({ w: 960, h: 170 });
    expect(boxOf({ desks: ["owner", "planner", "architect", "builder"], lines: [line("handoff")] }).h).toBe(290);
    expect(boxOf({ desks: ["owner", "builder", "ci"], lines: [line("handoff"), line("back")] }).h).toBe(SHELF_Y + 14);
    expect(boxOf({ desks: ["owner", "builder", "ci"], lines: [line("parked")] }).h).toBe(SHELF_Y + 14);
  });
});
