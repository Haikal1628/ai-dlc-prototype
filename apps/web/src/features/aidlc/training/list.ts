/**
 * The guided trainings Help offers (PRD, Help "Training"): which there are and how far a person is in each. No words and no
 * screens here, so Help carries only this; the training itself loads on its own page (/aidlc/training/<kind>).
 */
export const TRAININGS = ["request", "project", "members", "parts", "settings", "security"] as const;
export type Training = (typeof TRAININGS)[number];
export const isTraining = (v: string): v is Training => (TRAININGS as readonly string[]).includes(v);

/** `at`: the step to go on from, 0 when none is open; `done`: finished at least once. */
export interface Progress { at: number; done: boolean }
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const NONE: Progress = { at: 0, done: false };
const keyOf = (user: string, k: Training) => `aidlc:training:${user}:${k}`;

/** The browser's storage; null when it is blocked (reading the property itself may throw). */
export function progressStore(): Store | null {
  try { return window.localStorage; } catch { return null; }
}
export function readProgress(store: Store | null, user: string, k: Training): Progress {
  try {
    const x = JSON.parse(store?.getItem(keyOf(user, k)) ?? "null") as Partial<Progress> | null;
    return x && Number.isInteger(x.at) && x.at! >= 0 ? { at: x.at!, done: x.done === true } : NONE;
  } catch { return NONE; }
}
/** Kept in the person's own browser; one that refuses it only means a training starts from the beginning again. */
export function writeProgress(store: Store | null, user: string, k: Training, p: Progress): void {
  try { store?.setItem(keyOf(user, k), JSON.stringify(p)); } catch { /* not kept */ }
}
