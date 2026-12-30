import { describe, expect, it } from "vitest";
import type { AdminNetworkDto } from "@starterkit/shared/contracts/aidlc-admin";
import { getT } from "../i18n";
import { placesOf } from "../network-shape";
import { backPath, boxOf, combinedDesks, drawnLines, parkPath, shelfOf, widthOf } from "./network-model";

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
      ["Paused at Automatic checks", "Once, in 1 request"],
    ]);
    expect(lines.every((l) => l.d.startsWith("M "))).toBe(true);
    expect(lines[0]?.width).toBe(8);
  });

  it("a send-back leaves the check's left side and arcs at the given height; a parking leaves the right side, then drops to the shelf", () => {
    const qa = { x: 700, y: 270, r: 27 }, builder = { x: 400, y: 190, r: 33 };
    expect(backPath(qa, builder, 60)).toBe("M 673 270 C 591.1 60 400 60 400 157");
    expect(parkPath(qa, 120, 366)).toBe("M 727 270 H 750.4 V 366");
  });

  // B4: a band stands above only for a send-back and below only for the shelf; four combinations, one desk a column or two.
  describe("the box follows what is drawn", () => {
    const one: AdminNetworkDto["desks"] = ["owner", "builder", "ci", "approver"], two: AdminNetworkDto["desks"] = ["owner", "planner", "architect", "builder", "ci", "security", "qa", "approver"];
    const go = line("owner", "builder", "handoff", 3), back = (from: "ci" | "qa") => line(from, "builder", "back", 2), park = (from: "ci" | "qa") => line(from, "parked", "parked", 1);
    /** The heights a path passes through, a curve sampled along its way (its control points overstate it). */
    const heights = (d: string) => {
      let y = 0;
      return [...d.matchAll(/([MLCV])([^MLCHV]*)/g)].flatMap(([, op, rest]) => {
        const v = rest!.trim().split(/\s+/).map(Number), from = y;
        y = v.at(-1)!;
        return op === "C" ? Array.from({ length: 21 }, (_, k) => { const u = k / 20, w = 1 - u; return w ** 3 * from + 3 * w * w * u * v[1]! + 3 * w * u * u * v[3]! + u ** 3 * y; }) : [y];
      });
    };
    for (const [name, desks, from] of [["one desk a column", one, "ci"], ["two desks in a column", two, "qa"]] as const) {
      const box = (...lines: AdminNetworkDto["lines"]) => boxOf({ desks, lines });
      it(`${name}: each band is there only with its kind of line`, () => {
        const low = box(go), withBack = box(go, back(from)), withPark = box(go, park(from)), both = box(go, back(from), park(from));
        expect(low.mid).toBe(low.h / 2);
        expect([withBack.mid > low.mid, withBack.h - withBack.mid]).toEqual([true, low.h - low.mid]);
        expect([withPark.mid, withPark.h - withPark.mid > low.h - low.mid]).toEqual([low.mid, true]);
        expect([both.mid, both.h - both.mid]).toEqual([withBack.mid, withPark.h - withPark.mid]);
        expect(both.h).toBeLessThan(380); // the one box every drawing with a send-back or a parking had before
      });
      it(`${name}: every line and circle stays inside its box, and the shelf runs under the words of the lowest desk`, () => {
        for (const lines of [[go], [go, back(from)], [go, park(from)], [go, back(from), park(from)]]) {
          const n = dto(lines, desks), b = boxOf(n);
          for (const l of drawnLines(t, n)) for (const y of heights(l.d)) { expect(y - l.width / 2, l.key).toBeGreaterThanOrEqual(0); expect(y + l.width / 2, l.key).toBeLessThanOrEqual(b.h); }
          const places = [...placesOf(combinedDesks(desks), b, b.mid).values()];
          expect(Math.min(...places.map((p) => p.y - p.r))).toBeGreaterThanOrEqual(0);
          const words = Math.max(...places.map((p) => p.y + p.r)) + 30;
          expect(lines.some((l) => l.kind === "parked") ? shelfOf(b) : b.h).toBeGreaterThanOrEqual(words);
          expect(b.h - shelfOf(b)).toBeGreaterThanOrEqual(24); // the shelf's name stands under its line, clear of every line that drops to it
        }
      });
    }
  });
});
