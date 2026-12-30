import { describe, expect, it } from "vitest";
import { projectGap, projectProblem, viewerCode, viewerFor, type Project } from "./members";
import { blockCode, buildReady, ciResult, decideG1, decideG2, intakeDone, newRun, planReady, qaResult, separationCode, triaged, type Viewer } from "./run";

// PRD 0.78 (kontrak-agent-0.79.md §1, design 18 Dec 2026): no waiting on each other. The requester decides G1 and G2 of
// their own request whatever their role; the project's Product Owners (Owner) and Admins may decide any request; a
// Member (Requester, Approver, Observer) never decides someone else's. Separation of duties is gone, with no switch.
const T = 1_800_000_000_000;
const team: Project = {
  members: [
    { person: "Mira", roles: ["Requester"] },
    { person: "Dimas", roles: ["Approver"] },
    { person: "Rina", roles: ["Owner"] },
    { person: "Sari", roles: ["Admin"] },
    { person: "Lia", roles: ["Observer"] },
  ],
  delegations: [],
};
// The full path reaches G1; a small change (light path) goes straight to the build and G2.
const run = (requester: string, title: string) => newRun({ id: 1, title, text: title, requester, at: T });
const atG1 = (requester: string) => planReady(triaged(intakeDone(run(requester, "Export monthly report to CSV"), T), T), T, { cost: 0, ms: 1 });
const atG2 = (requester: string) => qaResult(ciResult(buildReady(triaged(intakeDone(run(requester, "Fix the label text"), T), T), T, { cost: 0, ms: 1 }), true, T, 1), "PASS", T, { cost: 0, ms: 1 });
const as = (person: string, act: "g1" | "g2", r: ReturnType<typeof atG1>) => viewerCode(team, person, act, r, T);

describe("PRD 0.78: the requester decides their own request", () => {
  it("a Member approves G1 and G2 of their own run", () => {
    const g1 = atG1("Mira");
    const v1 = as("Mira", "g1", g1) as Viewer;
    expect("code" in v1).toBe(false);
    expect(blockCode(v1, g1, "g1")).toBeNull();
    expect(decideG1(g1, v1, "approve", "", T)?.stage).not.toBe("g1");
    const g2 = atG2("Mira");
    const v2 = as("Mira", "g2", g2) as Viewer;
    expect("code" in v2).toBe(false);
    expect(blockCode(v2, g2, "g2")).toBeNull();
    expect(decideG2(g2, v2, "approve", "", T)).not.toBeNull();
  });
  it("a Member never decides someone else's request, a former Tech Lead included", () => {
    for (const person of ["Mira", "Dimas", "Lia"]) {
      expect(as(person, "g1", atG1("Rina"))).toMatchObject({ code: "needsRole" });
      expect(as(person, "g2", atG2("Rina"))).toMatchObject({ code: "needsRole" });
    }
  });
  it("a Product Owner and an Admin decide anyone's request, their own included", () => {
    for (const person of ["Rina", "Sari"]) for (const requester of ["Mira", person]) {
      const g1 = atG1(requester), g2 = atG2(requester);
      const v1 = as(person, "g1", g1) as Viewer, v2 = as(person, "g2", g2) as Viewer;
      expect(blockCode(v1, g1, "g1"), `${person} G1 of ${requester}`).toBeNull();
      expect(blockCode(v2, g2, "g2"), `${person} G2 of ${requester}`).toBeNull();
    }
  });
  it("a refused Member is told who decides, not a role they may already hold", () => {
    expect(viewerFor(team, "Dimas", "g2", atG2("Rina"), T)).toBe("Dimas cannot decide the final approval: it is decided by the requester, a Product Owner or an Admin.");
    expect(viewerFor(team, "Mira", "g1", atG1("Rina"), T)).toBe("Mira cannot decide the plan approval: it is decided by the requester, a Product Owner or an Admin.");
  });
  it("the seat in the log keeps its meaning: G1 as Owner, G2 as Approver", () => {
    expect((as("Mira", "g1", atG1("Mira")) as Viewer).role).toBe("Owner");
    expect((as("Mira", "g2", atG2("Mira")) as Viewer).role).toBe("Approver");
  });
  it("separation of duties is gone: deciding G1 then G2, or the requester's own G2, is allowed", () => {
    const g2 = atG2("Rina");
    expect(separationCode({ person: "Rina", role: "Approver" }, g2)).toBeNull();
    expect(separationCode({ person: "Rina", role: "Approver" }, g2, { ...g2Policy, soloDeveloper: false })).toBeNull();
  });
  it("a project needs one Product Owner, and no longer two Approvers", () => {
    const owners: Project = { members: [{ person: "Rina", roles: ["Owner"] }], delegations: [] };
    expect(projectProblem(owners)).toBeNull();
    expect(projectGap(owners)).toBeNull();
    expect(projectGap({ members: [{ person: "Mira", roles: ["Requester"] }], delegations: [] })).toMatchObject({ code: "owner" });
  });
  it("the Verified PR event no longer says who may not decide", () => {
    const line = atG2("Rina").log.find((e) => e.title === "Verified PR: waiting for G2")!.text;
    expect(line).not.toMatch(/did not request|solo developer/i);
  });
});
const g2Policy = { version: "x", ci: 3, rework: 2, replan: 1, gateTimeoutMs: 1, lightMaxFiles: 1, lightMaxLines: 1 };
