import { describe, expect, it } from "vitest";
import { triage } from "@starterkit/shared/aidlc/run";
import { defaultProject, whoDecides, readAs, steps, titleFrom } from "./new-request-model";

describe("New request (PRD 12.4, decision 0.25)", () => {
  it("title: the text's first sentence, without its full stop, at most 120 characters cut at a word (design ruling)", () => {
    expect(titleFrom("  The sign-up form takes an email without @. Then the mail never arrives.")).toBe("The sign-up form takes an email without @");
    expect(titleFrom("Fix the date format\nIt shows the month first.")).toBe("Fix the date format");
    expect(titleFrom("Is the export slow? It takes a minute.")).toBe("Is the export slow?");
    const long = `${"word ".repeat(40)}end.`;
    const t = titleFrom(long);
    expect(t.length).toBeLessThanOrEqual(120);
    expect(t.endsWith("word")).toBe(true);
    expect(titleFrom("   ")).toBe("");
  });

  it("read as: the kind in plain words from the rubric rule that decided the path, never asked", () => {
    expect(readAs(triage("Fix text on the login page", "The button says Sigin."))).toBe("highRisk");
    expect(readAs(triage("Add a CSV export", "Admins download the report as CSV."))).toBe("feature");
    expect(readAs(triage("Typo in the greeting label", "It says Helo."))).toBe("small");
    expect(readAs(triage("The list is broken", "When I open it, steps: 1. open the list"))).toBe("bug");
    expect(readAs(triage("The list is broken", "It just is."))).toBe("bug");
    expect(readAs(triage("Make it nicer", "Something about the page."))).toBe("unclear");
  });

  it("steps: the full path checks the plan first; the light path goes straight to building", () => {
    expect(steps("full")).toEqual(["plan", "planCheck", "build", "checks", "finalCheck"]);
    expect(steps("light")).toEqual(["build", "checks", "finalCheck"]);
  });

  it("who decides (PRD 1.09, 4.3): the requester, with the project's other Product Owners or an Admin as the backup", () => {
    const members = [
      { userId: "me", name: "Rina", roles: ["aidlc_member"] },
      { userId: "o2", name: "Owen", roles: ["aidlc_owner"] },
      { userId: "m1", name: "Dimas", roles: ["aidlc_member"] },
    ];
    const base = { members, perms: [], viewer: "me", appAdmin: false };
    expect(whoDecides({ ...base, path: "full" })).toEqual({ you: true, plan: true, owners: ["Owen"] });
    expect(whoDecides({ ...base, path: "light" })).toEqual({ you: true, plan: false, owners: ["Owen"] });
    // A project Admin with no Product Owner named: they decide, an Admin is the backup (never "nobody yet").
    expect(whoDecides({ members: [], perms: [], viewer: "a1", appAdmin: true, path: "full" })).toEqual({ you: true, plan: true, owners: [] });
  });
  it("a Member without Can approve own requests: a Product Owner decides (PRD 1.18); the flag of someone else changes nothing", () => {
    const members = [{ userId: "me", name: "Eko", roles: ["aidlc_member"] }, { userId: "o2", name: "Owen", roles: ["aidlc_owner"] }];
    const off = [{ userId: "me", canApproveOwn: false }];
    expect(whoDecides({ members, perms: off, viewer: "me", appAdmin: false, path: "full" })).toEqual({ you: false, plan: true, owners: ["Owen"] });
    expect(whoDecides({ members, perms: [{ userId: "x", canApproveOwn: false }], viewer: "me", appAdmin: false, path: "light" })).toMatchObject({ you: true });
    // A Product Owner or the app Admin always decides their own.
    expect(whoDecides({ members: [{ userId: "me", name: "Eko", roles: ["aidlc_owner"] }], perms: off, viewer: "me", appAdmin: false, path: "full" })).toMatchObject({ you: true });
    expect(whoDecides({ members, perms: off, viewer: "me", appAdmin: true, path: "full" })).toMatchObject({ you: true });
  });

  it("project: the one the page shows, else the top bar's, else the only one; empty on All projects with more (design ruling)", () => {
    const mine = ["p1", "p2"];
    expect(defaultProject(mine, "p2", "p1")).toBe("p2");
    expect(defaultProject(mine, null, "p1")).toBe("p1");
    expect(defaultProject(mine, null, null)).toBeNull();
    expect(defaultProject(["p1"], null, null)).toBe("p1");
    expect(defaultProject(mine, "elsewhere", null)).toBeNull();
  });

});
