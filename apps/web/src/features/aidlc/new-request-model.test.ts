import { describe, expect, it } from "vitest";
import { triage } from "@starterkit/shared/aidlc/run";
import { canRequest, deciders, defaultProject, readAs, steps, titleFrom } from "./new-request-model";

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

  it("who decides: Product Owners check the plan (full path only), Tech Leads the finished work; never the requester", () => {
    const members = [
      { userId: "me", name: "Rina", roles: ["aidlc_owner", "aidlc_requester"] },
      { userId: "o2", name: "Owen", roles: ["aidlc_owner"] },
      { userId: "a1", name: "Dimas", roles: ["aidlc_approver"] },
      { userId: "a2", name: "Sari", roles: ["aidlc_approver"] },
      { userId: "x", name: "Ana", roles: ["aidlc_admin"] },
    ];
    expect(deciders(members, "me", "full")).toEqual({ plan: ["Owen"], final: ["Dimas", "Sari"] });
    expect(deciders(members, "me", "light")).toEqual({ plan: [], final: ["Dimas", "Sari"] });
  });

  it("project: the one the page shows, else the top bar's, else the only one; empty on All projects with more (design ruling)", () => {
    const mine = ["p1", "p2"];
    expect(defaultProject(mine, "p2", "p1")).toBe("p2");
    expect(defaultProject(mine, null, "p1")).toBe("p1");
    expect(defaultProject(mine, null, null)).toBeNull();
    expect(defaultProject(["p1"], null, null)).toBe("p1");
    expect(defaultProject(mine, "elsewhere", null)).toBeNull();
  });

  it("a Requester, a Product Owner or an Admin of a project sends requests to it (the API's rule since 0009e51, PRD 4.3)", () => {
    expect(canRequest(["Requester"])).toBe(true);
    expect(canRequest(["Owner", "Approver"])).toBe(true);
    expect(canRequest(["Admin"])).toBe(true);
    expect(canRequest(["Approver", "Observer"])).toBe(false);
  });
});
