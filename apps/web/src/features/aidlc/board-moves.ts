"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import { useMotionLayer, usePrefersReducedMotion } from "@starterkit/ui/motion";

/** Where each request's card was last drawn on the Board: its column and its place in the grid (a glide leaves both as they are). */
export type CardPlaces = Map<string, { column: string; x: number; y: number }>;
export interface PlacedCard { id: string; x: number; y: number }

/**
 * The cards that came to `column` from another one since its last draw, with how far back each one was, and `places`
 * brought up to date. A card on the first draw, on another page of the column or already here has not moved. Each column
 * reads on its own, so for a moment a card can stand in both: the column it came to owns its place from then on.
 */
export function cardsMoved(places: CardPlaces, column: string, before: ReadonlySet<string>, cards: readonly PlacedCard[]): { id: string; dx: number; dy: number }[] {
  const moved: { id: string; dx: number; dy: number }[] = [];
  for (const { id, x, y } of cards) {
    const last = places.get(id);
    if (before.has(id)) {
      if (last?.column === column) places.set(id, { column, x, y });
      continue;
    }
    if (last && last.column !== column) moved.push({ id, dx: last.x - x, dy: last.y - y });
    places.set(id, { column, x, y });
  }
  return moved;
}

/**
 * U13: a card whose request went to another step glides there from the column it left. The deferred motion layer's spring
 * plays it; under reduced motion, or before that layer has loaded, the card is simply in its new place.
 */
export function useCardMoves(places: RefObject<CardPlaces>, column: string, lane: RefObject<HTMLElement | null>): void {
  const before = useRef<ReadonlySet<string>>(new Set());
  const kit = useMotionLayer(), reduced = usePrefersReducedMotion();
  useLayoutEffect(() => {
    const cards = new Map([...(lane.current?.querySelectorAll<HTMLElement>("[data-run]") ?? [])].map((el) => [el.dataset.run!, el]));
    const moved = cardsMoved(places.current, column, before.current, [...cards].map(([id, el]) => ({ id, x: el.offsetLeft, y: el.offsetTop })));
    before.current = new Set(cards.keys());
    // Not stopped on the next draw (the lanes redraw with the clock): a card's own glide ends by itself.
    if (kit && !reduced) for (const m of moved) kit.flip(cards.get(m.id)!, m.dx, m.dy);
  });
}
