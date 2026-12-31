/**
 * The time of day in the 3D office (PRD §12.12.7a): the light follows the clock on this computer, as the clock on the
 * office's wall does, or stays at the one the viewer chose. Pure, so the hours are tested without a canvas; office/light.ts
 * says what each looks like.
 */
export const MOODS = ["morning", "day", "evening", "night"] as const;
export type Mood = (typeof MOODS)[number];
export const MOOD_CHOICES = ["auto", ...MOODS] as const;
export type MoodChoice = (typeof MOOD_CHOICES)[number];

/** From which minute of the day each begins; before the first it is still night. */
const FROM: readonly (readonly [minute: number, mood: Mood])[] = [[5 * 60 + 30, "morning"], [10 * 60, "day"], [15 * 60 + 30, "evening"], [18 * 60 + 15, "night"]];
export function moodAt(now: Date): Mood {
  const minute = now.getHours() * 60 + now.getMinutes();
  return FROM.findLast(([from]) => minute >= from)?.[1] ?? "night";
}
/** Milliseconds until the next one begins. */
export function moodLasts(now: Date): number {
  const minute = now.getHours() * 60 + now.getMinutes(), next = FROM.find(([from]) => from > minute)?.[0] ?? 24 * 60 + FROM[0]![0];
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, next).getTime() - now.getTime();
}

const KEY = "aidlc.office.mood";
type Store = Pick<Storage, "getItem" | "setItem">;
// Storage may be blocked or full: the choice then lasts as long as the office is open.
export function readMood(store: () => Store): MoodChoice {
  try { const m = store().getItem(KEY); return MOOD_CHOICES.find((x) => x === m) ?? "auto"; } catch { return "auto"; }
}
export function writeMood(store: () => Store, m: MoodChoice): void {
  try { store().setItem(KEY, m); } catch { /* see above */ }
}
