/**
 * Whether someone is at this page. What a page asks by itself (a list read again, a live update that arrived) must not keep
 * the session of a person who left, or the idle sign-out would never come: `api()` says so with each such read.
 */
const AWAY_MS = 5 * 60_000;
let touched = Date.now();
if (typeof document !== "undefined") {
  const touch = () => { if (!document.hidden) touched = Date.now(); };
  for (const e of ["pointerdown", "pointermove", "wheel", "keydown", "visibilitychange"]) document.addEventListener(e, touch, { passive: true, capture: true });
}
export const unattended = (): boolean => Date.now() - touched > AWAY_MS;
