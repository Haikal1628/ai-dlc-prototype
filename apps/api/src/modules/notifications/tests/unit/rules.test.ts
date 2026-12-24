import { describe, expect, it } from "bun:test";
import { defuseLinks, retryAt, smtpFailure, nextAllowedAt } from "../../rules";

describe("notification delivery rules", () => {
  it("never retries an ambiguous SMTP DATA failure blindly", () => {
    expect(smtpFailure({ code: "ETIMEDOUT", command: "DATA" })).toBe("unknown");
    expect(smtpFailure({ code: "ECONNECTION", command: "CONN" })).toBe("retry");
    expect(smtpFailure({ responseCode: 450 })).toBe("retry");
    expect(smtpFailure({ responseCode: 550 })).toBe("failed");
    expect(smtpFailure(new Error("private provider text"))).toBe("unknown");
  });
  it("bounds exponential jitter and exhausts the actual outbound attempt budget", () => {
    const now = new Date("2026-12-06T00:00:00Z");
    expect(retryAt(1, now, () => 0.5)?.getTime()).toBe(now.getTime() + 15000);
    expect(retryAt(7, now, () => 1)?.getTime()).toBeLessThanOrEqual(now.getTime() + 1800000);
    expect(retryAt(8, now)).toBeNull();
  });
  it("quiet hours cross midnight in the recipient's timezone", () => {
    const p = { quietStart: "22:00", quietEnd: "07:00", timeZone: "Asia/Jakarta" };
    expect(nextAllowedAt(p, new Date("2026-12-06T16:00:00Z")).toISOString()).toBe("2026-12-07T00:00:00.000Z");
    expect(nextAllowedAt(p, new Date("2026-12-06T01:00:00Z")).toISOString()).toBe("2026-12-06T01:00:00.000Z");
  });
  it("quiet hours follow daylight saving rather than adding a fixed UTC offset", () => {
    expect(nextAllowedAt({ quietStart: "22:00", quietEnd: "07:00", timeZone: "America/New_York" }, new Date("2026-03-08T06:30:00Z")).toISOString()).toBe("2026-03-08T11:00:00.000Z");
  });
});

it.each([
  ["See https://evil.test/a?b=1 now", "See evil[.]test/a?b=1 now"],
  ["HTTP://EVIL.TEST", "EVIL[.]TEST"], ["www.evil.co.id", "www[.]evil[.]co[.]id"], ["evil.test.", "evil[.]test."], ["hthttps://tps://evil.test", "evil[.]test"],
  ["//evil.test", "evil[.]test"], ["a@evil.test", "a@evil[.]test"], ["mailto:a@evil.test", "a@evil[.]test"], ["http://10.0.0.1/x", "10[.]0[.]0[.]1/x"], ["evil\u3002test", "evil[.]test"], ["4shared.1st.test", "4shared[.]1st[.]test"],
  // Hidden characters, dots that only look like one, and slashes that hide a scheme.
  ["evil\u200b.test", "evil[.]test"], ["evil.\u2060test", "evil[.]test"], ["ev\u00adil\u2024test", "evil[.]test"], ["evil\ufe52test", "evil[.]test"], ["ma//ilto:a@evil", "a@evil"], ["x/mailto:/evil", "xevil"], ["ma\u200bilto:a@evil", "a@evil"],
  ["Family \u{1f468}\u200d\u{1f469}\u200d\u{1f467} view\uff1a ok", "Family \u{1f468}\u200d\u{1f469}\u200d\u{1f467} view\uff1a ok"],
  // What reads as text stays as it was written.
  ["#3 Add a due date, in Tasks app. Version 1.5, 10:30 AM.", "#3 Add a due date, in Tasks app. Version 1.5, 10:30 AM."], ["Note: fix A/B and and/or...", "Note: fix A/B and and/or..."],
])("defuseLinks(%j)", (from, to) => { expect(defuseLinks(from)).toBe(to); });
