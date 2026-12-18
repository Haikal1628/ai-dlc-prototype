"use client";
import { NumberTween } from "@starterkit/ui/motion";
import { formatNumber } from "@starterkit/ui/lib/format";

/**
 * A number that counts up when its data first shows (PRD 0.70 §12.8): the server HTML holds the real value, the
 * count from 0 runs after hydration at --dur-tween and ends on the same format.ts text. A later value moves from the
 * old one (a refetch never replays the entry). Reduced motion: no count.
 */
export function Count({ value, format = formatNumber, className }: { value: number; format?: (v: number) => string; className?: string }) {
  return <NumberTween value={value} format={(v) => format(Number.isInteger(value) ? Math.round(v) : v)} countUp className={className} />;
}

/** Cards and KPI rows enter in turn (35 ms each, the 8th and later together); a list of more than 20 does not (AGENTS §8). */
export const enterIn = (n: number) => (n <= 20 ? "stagger-children" : "");

/** A list panel's count that counts up: the total, "+" when the server capped it; nothing before the first page. */
export function panelCount(total: number | undefined, capped?: boolean) {
  return total == null ? undefined : <Count value={total} format={(v) => formatNumber(v) + (capped ? "+" : "")} />;
}
