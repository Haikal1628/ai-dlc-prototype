import { describe, expect, it } from "vitest";
import { DESKTOP_MIN_WIDTH, desktopOnly } from "./desktop-only";

/** DEC-066: /aidlc is desktop only, from 1280 px; every other page keeps the phone and tablet rules (AGENTS §7). */
describe("desktopOnly", () => {
  it("is /aidlc and every page below it, nothing else", () => {
    expect(["/aidlc", "/aidlc/requests", "/aidlc/requests/3"].map(desktopOnly)).toEqual([true, true, true]);
    expect(["/", "/aidlcx", "/users", "/ds/aidlc", "/approvals"].map(desktopOnly)).toEqual([false, false, false, false, false]);
    expect(DESKTOP_MIN_WIDTH).toBe(1280);
  });
});
