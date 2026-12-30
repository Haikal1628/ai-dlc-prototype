// @vitest-environment happy-dom
import { act, createElement as h, useRef } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cardsMoved, useCardMoves, type CardPlaces } from "./board-moves";

const motion = vi.hoisted(() => ({ flip: vi.fn(), reduced: false }));
vi.mock("@starterkit/ui/motion", () => ({ useMotionLayer: () => ({ flip: motion.flip }), usePrefersReducedMotion: () => motion.reduced }));

const at = (id: string, x: number, y = 0) => ({ id, x, y });

describe("which cards moved to another column (U13)", () => {
  const seen = (...ids: string[]) => new Set(ids);
  it("nothing moves on the first draw, for a new request, or when a card only shifts inside its column", () => {
    const places: CardPlaces = new Map();
    expect(cardsMoved(places, "build", seen(), [at("a", 300), at("b", 300, 90)])).toEqual([]);
    expect(cardsMoved(places, "build", seen("a", "b"), [at("b", 300)])).toEqual([]);
    expect(places.get("b")).toEqual({ column: "build", x: 300, y: 0 });
    expect(cardsMoved(places, "triage", seen(), [at("new", 0)])).toEqual([]);
  });
  it("a card that comes to another column starts from where it stood", () => {
    const places: CardPlaces = new Map([["a", { column: "build", x: 300, y: 90 }]]);
    expect(cardsMoved(places, "qa", seen(), [at("a", 420)])).toEqual([{ id: "a", dx: -120, dy: 90 }]);
  });
  it("while the old column still shows it, the card belongs to the new one and moves once", () => {
    const places: CardPlaces = new Map([["a", { column: "build", x: 300, y: 0 }]]);
    expect(cardsMoved(places, "qa", seen(), [at("a", 420)])).toHaveLength(1);
    expect(cardsMoved(places, "build", seen("a"), [at("a", 300)])).toEqual([]);
    expect(cardsMoved(places, "qa", seen("a"), [at("a", 420)])).toEqual([]);
    expect(places.get("a")!.column).toBe("qa");
  });
  it("another page of the column and back again: no move; sent back to an earlier column: a move", () => {
    const places: CardPlaces = new Map([["a", { column: "qa", x: 420, y: 0 }]]);
    expect(cardsMoved(places, "qa", seen("z"), [at("a", 420)])).toEqual([]);
    expect(cardsMoved(places, "build", seen("b"), [at("a", 300)])).toEqual([{ id: "a", dx: 120, dy: 0 }]);
  });
});

describe("the glide", () => {
  function Lane({ column, ids, places }: { column: string; ids: string[]; places: { current: CardPlaces } }) {
    const ref = useRef<HTMLUListElement>(null);
    useCardMoves(places, column, ref);
    return h("ul", { ref }, ids.map((id) => h("li", { key: id, "data-run": id })));
  }
  function Board({ build, qa }: { build: string[]; qa: string[] }) {
    const places = useRef<CardPlaces>(new Map());
    return h("div", null, h(Lane, { column: "build", ids: build, places }), h(Lane, { column: "qa", ids: qa, places }));
  }
  const play = async () => {
    const root = createRoot(document.createElement("div"));
    await act(async () => root.render(h(Board, { build: ["a", "b"], qa: [] })));
    await act(async () => root.render(h(Board, { build: ["b"], qa: ["a"] })));
    await act(async () => root.render(h(Board, { build: ["b"], qa: ["a"] })));
    await act(async () => root.unmount());
  };
  beforeEach(() => { motion.flip.mockClear(); motion.reduced = false; });
  it("only the card that changed column glides, once", async () => {
    await play();
    expect(motion.flip).toHaveBeenCalledTimes(1);
    expect((motion.flip.mock.calls[0]![0] as HTMLElement).dataset.run).toBe("a");
  });
  it("nothing glides under reduced motion", async () => {
    motion.reduced = true;
    await play();
    expect(motion.flip).not.toHaveBeenCalled();
  });
});
