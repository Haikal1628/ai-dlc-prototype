import { describe, expect, it } from "vitest";
import { MOOD_CHOICES, moodAt, moodLasts, readMood, writeMood } from "./office-mood";

const at = (h: number, m = 0, s = 0) => new Date(2026, 11, 31, h, m, s);

describe("the office's time of day", () => {
  it.each([[0, 0, "night"], [5, 29, "night"], [5, 30, "morning"], [9, 59, "morning"], [10, 0, "day"], [15, 29, "day"], [15, 30, "evening"], [18, 14, "evening"], [18, 15, "night"], [23, 59, "night"]] as const)(
    "at %i:%i it is %s", (h, m, mood) => expect(moodAt(at(h, m))).toBe(mood));
  it("lasts until the next one begins, over midnight too", () => {
    expect(moodLasts(at(9, 59, 30))).toBe(30_000);
    expect(moodLasts(at(18, 15))).toBe((11 * 60 + 15) * 60_000);
    for (const h of [0, 5, 8, 12, 17, 20, 23]) {
      const now = at(h, 7, 3), next = new Date(now.getTime() + moodLasts(now));
      expect(moodAt(next)).not.toBe(moodAt(now));
      expect(moodAt(new Date(next.getTime() - 1))).toBe(moodAt(now));
    }
  });
  it("the choice is remembered; anything else, or no storage at all, follows the clock", () => {
    const kept = new Map<string, string>(), store = () => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } });
    expect(readMood(store)).toBe("auto");
    for (const m of MOOD_CHOICES) { writeMood(store, m); expect(readMood(store)).toBe(m); }
    kept.set([...kept.keys()][0]!, "noon"); expect(readMood(store)).toBe("auto");
    const none = () => { throw new Error("blocked"); };
    expect(readMood(none)).toBe("auto"); expect(() => writeMood(none, "night")).not.toThrow();
  });
});
