"use client";

import { useSyncExternalStore } from "react";

// One shared second-hand: screens that show time left or "x seconds ago" re-render with it.
let now = 0;
const clockListeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;
function subscribeClock(l: () => void) {
  clockListeners.add(l);
  if (!timer) timer = setInterval(() => { now = Date.now(); clockListeners.forEach((c) => c()); }, 1000);
  return () => { clockListeners.delete(l); if (!clockListeners.size && timer) { clearInterval(timer); timer = undefined; } };
}
/** The current time, updated each second; 0 on the server. */
export const useNow = () => useSyncExternalStore(subscribeClock, () => now || (now = Date.now()), () => 0);
