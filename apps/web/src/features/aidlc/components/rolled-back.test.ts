import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import { getT } from "../i18n";
import { html } from "./render.test-util";
import { causeWords } from "./cause-words";
import { RolledBack } from "./rolled-back";

describe("Rolled back (PRD 8.6)", () => {
  const fix = h("button", null, "FIX");
  it("says why, the version put back, that the change is still in the app's code, and offers the fix request", () => {
    const out = html(h(RolledBack, { why: "Rina asked for it: Wrong name", sha: "0123456789abcdef", stopped: false, fix }));
    for (const s of ["Rina asked for it: Wrong name", "The version before this one", "0123456789ab", "The change is still in the app&#x27;s code.", "FIX"]) expect(out).toContain(s);
  });
  it("a first release leaves nothing in production, in both languages", () => {
    const p = { why: "x", sha: null, stopped: true, fix };
    expect(html(h(RolledBack, p))).toContain("production was stopped");
    expect(html(h(RolledBack, p), "id")).toContain("produksi dihentikan");
  });
  it("words each cause", () => {
    const t = getT("en");
    expect(causeWords(t, { code: "person", person: "u", reason: "Wrong name" }, null)).toBe("Someone asked for it: Wrong name");
    expect(causeWords(t, { code: "unhealthy", checks: 3 }, null)).toBe("Production did not pass its health check after the release (checks: 3).");
    expect(causeWords(t, { code: "failed" }, null)).toBe("The release did not finish.");
  });
});
