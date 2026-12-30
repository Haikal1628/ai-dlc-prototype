import { describe, expect, it } from "vitest";
import { backList, BACK_PATH, navPath, withFrom } from "./back-list";

// Alvien, 18 Dec 2026 (via design): a detail page has a way back to the list it came from.
describe("backList", () => {
  const RUN = "/aidlc/requests/01a28217-112e-720a-b15f-8dc060803b40";
  it("a request goes back to Requests, its G1 and G2 pages to Decisions, a project to Projects", () => {
    expect(backList(RUN, null)).toBe("requests");
    expect(backList(`${RUN}/g1`, null)).toBe("decisions");
    expect(backList(`${RUN}/g2`, null)).toBe("decisions");
    expect(backList("/aidlc/projects/01a28217-1154-7151-aa30-09a029c54b19", null)).toBe("projects");
  });
  it("the list it came from wins: a request opened from Decisions or Home goes back there", () => {
    expect(backList(RUN, "decisions")).toBe("decisions");
    expect(backList(RUN, "home")).toBe("home");
    expect(backList(`${RUN}/g2`, "requests")).toBe("requests");
  });
  it("an unknown from is ignored; a list page itself has no back", () => {
    expect(backList(RUN, "evil.com")).toBe("requests");
    expect(backList(RUN, "//evil.com")).toBe("requests");
    for (const p of ["/aidlc", "/aidlc/requests", "/aidlc/decisions", "/aidlc/projects", "/aidlc/help", "/aidlc/requests/new"]) expect(backList(p, "decisions"), p).toBeNull();
  });
  it("each list's address is fixed (never taken from the query)", () => {
    expect(BACK_PATH).toEqual({ requests: "/aidlc/requests", plans: "/aidlc/plans", security: "/aidlc/security", decisions: "/aidlc/decisions", projects: "/aidlc/projects", home: "/aidlc" });
  });
});

describe("withFrom", () => {
  it("adds from before the hash, keeping any query", () => {
    expect(withFrom("/aidlc/requests/abc#decision", "decisions")).toBe("/aidlc/requests/abc?from=decisions#decision");
    expect(withFrom("/aidlc/requests/abc", "home")).toBe("/aidlc/requests/abc?from=home");
    expect(withFrom("/aidlc/requests/abc?tab=flow", "decisions")).toBe("/aidlc/requests/abc?tab=flow&from=decisions");
  });
});

// Design, 18 Dec 2026: the sidebar follows `from`, so it agrees with the back link.
describe("navPath", () => {
  const RUN = "/aidlc/requests/01a28217-112e-720a-b15f-8dc060803b40";
  it("a detail page opened from a list marks that list in the sidebar", () => {
    expect(navPath(RUN, "decisions")).toBe("/aidlc/decisions");
    expect(navPath(RUN, "home")).toBe("/aidlc");
  });
  it("without a valid from, or off a detail page, the path itself", () => {
    expect(navPath(RUN, null)).toBe(RUN);
    expect(navPath(RUN, "https://evil.example")).toBe(RUN);
    expect(navPath("/aidlc/requests", "decisions")).toBe("/aidlc/requests");
    expect(navPath("/users", "decisions")).toBe("/users");
  });
});
