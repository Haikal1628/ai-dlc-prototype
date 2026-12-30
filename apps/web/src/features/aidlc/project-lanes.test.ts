import { describe, expect, it } from "vitest";
import type { AidlcRequestRowDto } from "@starterkit/shared/contracts/aidlc";
import { getT } from "./i18n";
import { turnWords } from "./plain-words";
import { laneRuns } from "./project-lanes";

const en = getT("en"), id = getT("id");
const row = (number: number, part: string, turn: AidlcRequestRowDto["turn"] = null) => ({ number, part: { id: part, name: part === "app" ? null : part }, turn }) as AidlcRequestRowDto;

describe("requests side by side (Q53)", () => {
  it("a lane holds its part's requests: at work first, then in line, oldest first", () => {
    const wait = { run: 12, whole: false, next: true };
    const rows = [row(11, "pay", wait), row(12, "pay"), row(13, "shop"), row(9, "pay", wait), row(16, "app", wait)];
    expect(laneRuns(rows, "pay").map((r) => r.number)).toEqual([12, 9, 11]);
    expect(laneRuns(rows, "app").map((r) => r.number)).toEqual([16]);
  });
  it("the turn in words, in both languages", () => {
    const pay = { name: "Orders and payments" }, whole = { name: null };
    expect(turnWords(en, { run: 12, whole: false, next: true }, pay)).toBe("Waits for #12 in Orders and payments.");
    expect(turnWords(en, { run: 16, whole: true, next: true }, pay)).toBe("Waits for #16, which changes the whole app.");
    expect(turnWords(en, { run: 12, whole: false, next: true }, whole)).toBe("Next in line for the whole app.");
    expect(turnWords(en, { run: 12, whole: false, next: false }, whole)).toBe("Waits for #12.");
    expect(turnWords(en, { run: 12, whole: false, next: true }, null)).toBe("Waits for #12.");
    expect(turnWords(id, { run: 12, whole: false, next: true }, pay)).toBe("Menunggu #12 di Orders and payments.");
  });
});
