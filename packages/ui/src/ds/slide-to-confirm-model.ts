/**
 * The state of a SlideToConfirm (design-system §5.20): where the knob is (0 to 100), whether it is held, and whether it
 * fired. Pure, so the rules are tested without a browser: a click alone does nothing, letting go before the end springs
 * back, reaching the end fires once, a locked slider never moves.
 */
export interface Slide { value: number; held: boolean; fired: boolean }
export type SlideAction =
  | { type: "press" } | { type: "move"; value: number } | { type: "release" }
  | { type: "key"; key: string } | { type: "keyup"; key: string } | { type: "reset" };

export const SLIDE_START: Slide = { value: 0, held: false, fired: false };
/** One → step: holding the key repeats it, about a second from start to end. */
export const SLIDE_STEP = 10;
const END: Slide = { value: 100, held: false, fired: true };
const clamp = (v: number) => Math.min(100, Math.max(0, v));
const KEYS: Record<string, (v: number) => number> = {
  ArrowRight: (v) => v + SLIDE_STEP, ArrowUp: (v) => v + SLIDE_STEP, ArrowLeft: (v) => v - SLIDE_STEP, ArrowDown: (v) => v - SLIDE_STEP,
  Home: () => 0, End: () => 100,
};

export function slide(s: Slide, a: SlideAction, locked: boolean): { s: Slide; fire: boolean } {
  if (a.type === "reset") return { s: SLIDE_START, fire: false };
  if (locked || s.fired) return { s, fire: false };
  switch (a.type) {
    case "press": return { s: { ...s, held: true }, fire: false };
    case "move": return { s: s.held ? { ...s, value: clamp(a.value) } : s, fire: false };
    case "release": return s.value >= 100 ? { s: END, fire: true } : { s: SLIDE_START, fire: false };
    case "keyup": return a.key === "ArrowRight" || a.key === "ArrowUp" ? { s: SLIDE_START, fire: false } : { s, fire: false };
    case "key": {
      const to = KEYS[a.key];
      if (!to) return { s, fire: false };
      const value = clamp(to(s.value));
      return value >= 100 ? { s: END, fire: true } : { s: { ...s, value }, fire: false };
    }
  }
}
