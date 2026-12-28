import { describe, expect, it } from "vitest";
import { getT } from "./i18n";
import { type LiveSeen, liveWords } from "./live-words";

const NOW = Date.UTC(2026, 11, 28, 9, 0), MIN = 60_000;
const seen = (c: Partial<LiveSeen> = {}): LiveSeen => ({ ok: true, at: NOW, since: NOW - 60 * MIN, why: null, detail: null, restartedAt: null, ...c });
const off = { at: NOW - 5 * MIN, byName: "Owen Halim", reason: "Wrong prices." };
const say = (c: LiveSeen | null, o: typeof off | (Omit<typeof off, "byName"> & { byName: null }) | null = null, lang: "en" | "id" = "en") => liveWords(getT(lang), c, NOW, o);

describe("a live app a person turned off (PRD 8.6)", () => {
  it("off: who, when and why, and until when; nothing is wrong, also when the worker has not looked for long", () => {
    const want = { text: "Owen Halim turned the live app off 5 min ago.", help: "It stays off until someone turns it on, or until a release or a rollback.", reason: "Wrong prices.", bad: false };
    expect(say(seen({ ok: false, why: "off" }), off)).toMatchObject(want);
    expect(say(seen({ ok: false, why: "off", at: NOW - 60 * MIN }), off)).toMatchObject(want);
    expect(say(seen({ ok: false, why: "off" }), { ...off, byName: null })!.text).toBe("The live app was turned off 5 min ago.");
    expect(say(seen({ ok: false, why: "off" }), off, "id")!.text).toBe("Owen Halim mematikan aplikasi live 5 menit lalu.");
  });
  it("asked, and not done yet: the worker is at it; when nobody has looked for a while it says that nothing happened", () => {
    expect(say(seen(), off)).toMatchObject({ text: "The worker is turning the live app off.", bad: false });
    expect(say(null, { ...off, at: NOW - 1_000 })!.text).toBe("The worker is turning the live app off.");
    expect(say(seen({ at: NOW - 5 * MIN }), off)).toMatchObject({ text: "The live app is not turned off yet: the worker has not got to it.", bad: true });
    expect(say(null, off)!.bad).toBe(true);
    expect(say(seen({ ok: false, why: "off" }))).toMatchObject({ text: "The worker is starting the live app.", bad: false });
    expect(say(seen({ ok: false, why: "off", at: NOW - 5 * MIN }))).toMatchObject({ text: "The live app is not started yet: the worker has not got to it.", bad: true });
  });
  it("nobody has looked yet: nothing is said", () => {
    expect(say(null)).toBeNull();
  });
});
