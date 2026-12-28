import { describe, expect, it } from "vitest";
import { awayProblem, projectGap, projectProblem, rolesAt, viewerFor, type Project } from "./members";
import { answerQuestion, askQuestion, blockReason, buildReady, ciResult, decideG1, decideG2, decideParked, gateTimeout, intakeDone, newRun, planReady, qaResult, triaged, type Viewer } from "./run";

const T = 1_800_000_000_000, H = 3_600_000;
const project = (over: Partial<Project> = {}): Project => ({
  members: [
    { person: "Rina", roles: ["Requester", "Owner"] },
    { person: "Dimas", roles: ["Approver"] },
    { person: "Eko", roles: ["Approver"] },
    { person: "Sari", roles: ["Admin"] },
    { person: "Lia", roles: ["Observer"] },
  ],
  delegations: [],
  ...over,
});
const atG1 = () => planReady(triaged(intakeDone(newRun({ id: 1, title: "Export monthly report to CSV", text: "Admins download it as CSV.", requester: "Rina", at: T }), T), T), T, { cost: 0, ms: 1 });

describe("project members (PRD 4.3)", () => {
  it("a project is active with at least one Owner (PRD 0.78: no second Approver needed)", () => {
    expect(projectProblem(project())).toBeNull();
    expect(projectProblem(project({ members: [{ person: "Rina", roles: ["Owner"] }] }))).toBeNull();
    expect(projectProblem(project({ members: [{ person: "Dimas", roles: ["Approver"] }, { person: "Eko", roles: ["Approver"] }] }))).toMatch(/one Owner/);
  });
  it("projectGap says the same rule as a code with the counts", () => {
    expect(projectGap(project())).toBeNull();
    expect(projectGap(project({ members: [{ person: "Rina", roles: ["Owner"] }, { person: "Dimas", roles: ["Approver"] }] }))).toBeNull();
    expect(projectGap(project({ members: [{ person: "Dimas", roles: ["Approver"] }] }))).toEqual({ code: "owner", owners: 0, approvers: 1 });
  });

  it("a delegation lends a role for its period only, and cannot be passed on", () => {
    const p = project({ delegations: [{ from: "Dimas", to: "Lia", role: "Approver", start: T, end: T + 24 * H }, { from: "Lia", to: "Budi", role: "Approver", start: T, end: T + 24 * H }] });
    expect(rolesAt(p, "Lia", T + H)).toContain("Approver");
    expect(rolesAt(p, "Lia", T + 25 * H)).not.toContain("Approver");
    expect(rolesAt(p, "Budi", T + H)).not.toContain("Approver");
    expect(rolesAt(project({ delegations: [{ from: "Rina", to: "Lia", role: "Approver", start: T, end: T + H }] }), "Lia", T)).not.toContain("Approver");
  });

  it("a lent role counts from its start up to, not at, its end", () => {
    const p = project({ delegations: [{ from: "Dimas", to: "Lia", role: "Approver", start: T, end: T + H }] });
    expect(rolesAt(p, "Lia", T - 1)).not.toContain("Approver");
    expect(rolesAt(p, "Lia", T)).toContain("Approver");
    expect(rolesAt(p, "Lia", T + H - 1)).toContain("Approver");
    expect(rolesAt(p, "Lia", T + H)).not.toContain("Approver");
  });
  it("a lent role ends when the delegate leaves the project or the lender loses the role", () => {
    const lent = [{ from: "Dimas", to: "Lia", role: "Approver" as const, start: T, end: T + 24 * H }];
    const left = project({ delegations: lent });
    left.members = left.members.filter((m) => m.person !== "Lia");
    expect(rolesAt(left, "Lia", T + H)).toEqual([]);
    const stripped = project({ delegations: lent });
    stripped.members = stripped.members.map((m) => (m.person === "Dimas" ? { ...m, roles: ["Observer"] } : m));
    expect(rolesAt(stripped, "Lia", T + H)).not.toContain("Approver");
  });
  it("separation of duties holds for a delegate: the requester cannot decide G2 of their run with a lent Approver role", () => {
    const decided = decideG1(atG1(), { person: "Rina", role: "Owner" }, "approve", "", T)!;
    const p = project({ delegations: [{ from: "Dimas", to: "Rina", role: "Approver", start: T, end: T + H }] });
    const v = viewerFor(p, "Rina", "g2", decided, T);
    expect(v).toEqual({ person: "Rina", role: "Approver" });
    expect(blockReason(v as { person: string; role: "Approver" }, decided, "g2")).toBeTruthy();
  });

  describe("awayProblem: marking oneself away and lending roles (PRD 4.4)", () => {
    const at = T, plan = (over = {}) => ({ start: T, end: T + 24 * H, delegations: [{ role: "Approver" as const, to: "Lia" }], ...over });
    it("allows an away period with or without delegations", () => {
      expect(awayProblem(project(), "Dimas", plan(), [], at)).toBeNull();
      expect(awayProblem(project(), "Dimas", plan({ delegations: [] }), [], at)).toBeNull();
    });
    it("refuses a non-member, a bad period and an overlap with the person's other away period", () => {
      expect(awayProblem(project(), "Nobody", plan(), [], at)).toBe("notMember");
      expect(awayProblem(project(), "Dimas", plan({ end: T }), [], at)).toBe("period");
      expect(awayProblem(project(), "Dimas", plan({ start: T - 48 * H, end: T - H }), [], at)).toBe("period");
      expect(awayProblem(project(), "Dimas", plan(), [{ start: T + 23 * H, end: T + 30 * H }], at)).toBe("overlap");
      expect(awayProblem(project(), "Dimas", plan(), [{ start: T + 24 * H, end: T + 30 * H }], at)).toBeNull();
    });
    it("refuses lending to oneself, to a non-member, a role not one's own, a role the delegate holds, and one role twice", () => {
      expect(awayProblem(project(), "Dimas", plan({ delegations: [{ role: "Approver", to: "Dimas" }] }), [], at)).toBe("self");
      expect(awayProblem(project(), "Dimas", plan({ delegations: [{ role: "Approver", to: "Budi" }] }), [], at)).toBe("delegateNotMember");
      expect(awayProblem(project(), "Dimas", plan({ delegations: [{ role: "Owner", to: "Lia" }] }), [], at)).toBe("notOwnRole");
      expect(awayProblem(project(), "Dimas", plan({ delegations: [{ role: "Approver", to: "Eko" }] }), [], at)).toBe("delegateHolds");
      expect(awayProblem(project(), "Dimas", plan({ delegations: [{ role: "Approver", to: "Lia" }, { role: "Approver", to: "Sari" }] }), [], at)).toBe("roleTwice");
    });
    it("a borrowed role is never lent on", () => {
      const p = project({ delegations: [{ from: "Dimas", to: "Lia", role: "Approver", start: T, end: T + 48 * H }] });
      expect(awayProblem(p, "Lia", plan({ delegations: [{ role: "Approver", to: "Sari" }] }), [], at)).toBe("notOwnRole");
    });
  });

  it("viewerFor picks the role a person decides with, or says why they cannot", () => {
    const g1 = atG1();
    expect(viewerFor(project(), "Rina", "g1", g1, T)).toEqual({ person: "Rina", role: "Owner" });
    expect(viewerFor(project(), "Lia", "g1", g1, T)).toMatch(/Lia cannot decide the plan approval/);
    // PRD 0.78: an Admin decides G1 at any time; on an escalated gate the log says it went through escalation.
    expect(viewerFor(project(), "Sari", "g1", g1, T)).toEqual({ person: "Sari", role: "Owner" });
    expect(viewerFor(project(), "Sari", "g1", gateTimeout(g1, T), T)).toEqual({ person: "Sari", role: "Admin" });
    expect(viewerFor(project(), "Dimas", "g1", g1, T)).toMatch(/Dimas cannot decide the plan approval/);
    expect(viewerFor(project(), "Nobody", "g1", g1, T)).toMatch(/not a member/);
    const decided = decideG1(g1, { person: "Rina", role: "Owner" }, "approve", "", T)!;
    // PRD 0.78: Rina requested it, so she decides G2; Dimas (a former Tech Lead, a Member now) does not.
    expect(viewerFor(project(), "Rina", "g2", decided, T)).toEqual({ person: "Rina", role: "Approver" });
    expect(viewerFor(project(), "Dimas", "g2", decided, T)).toMatch(/Dimas cannot decide the final approval/);
    expect(viewerFor(project(), "Sari", "kill", decided, T)).toEqual({ person: "Sari", role: "Admin" });
    expect(viewerFor(project(), "Rina", "request", decided, T)).toEqual({ person: "Rina", role: "Owner" });
    expect(viewerFor(project(), "Dimas", "request", decided, T)).toMatch(/a Requester, an Owner or an Admin/);
  });
});

describe("the AI's question (PRD 4.3 and 7.3): its sender, a Product Owner or an Admin answers", () => {
  const p = project({ members: [...project().members, { person: "Maya", roles: ["Member"], canApproveOwn: false }, { person: "Tono", roles: ["Member"] }] });
  const asked = (requester = "Maya") => askQuestion(triaged(intakeDone(newRun({ id: 3, title: "Fix the label text", text: "Fix the label text.", requester, at: T }), T), T), "Builder",
    { text: "Which label?", options: ["A", "B"], blocking: true }, T);
  const seat = (person: string, act: "answer" | "parked", r = asked()) => viewerFor(p, person, act, r, T);
  it("the sender answers their own, also without Can approve own requests; another Member never does", () => {
    expect(seat("Maya", "answer")).toEqual({ person: "Maya", role: "Owner" });
    expect(answerQuestion(asked(), seat("Maya", "answer") as Viewer, "A", T)).toMatchObject({ stage: "building", question: { answer: "A" } });
    expect(seat("Tono", "answer")).toBe("Tono cannot decide this question: it is decided by the requester, a Product Owner or an Admin.");
  });
  it("a Product Owner and an Admin answer anyone's; the log names an escalation only when there was one", () => {
    expect(seat("Rina", "answer")).toEqual({ person: "Rina", role: "Owner" });
    expect(seat("Sari", "answer")).toEqual({ person: "Sari", role: "Owner" });
    const late = gateTimeout(asked(), T);
    expect(seat("Sari", "answer", late)).toEqual({ person: "Sari", role: "Admin" });
    expect(answerQuestion(asked(), seat("Sari", "answer") as Viewer, "A", T)?.log.at(-1)?.viaEscalation).toBeUndefined();
    expect(answerQuestion(late, seat("Sari", "answer", late) as Viewer, "A", T)?.log.at(-1)).toMatchObject({ actor: "Admin", viaEscalation: true });
  });
  it("a question nobody answered in time parks for the same people, and each of them can start it again", () => {
    const parked = gateTimeout(gateTimeout(asked(), T), T);
    expect(parked.parkCause).toBe("questionTimeout");
    for (const who of ["Maya", "Rina", "Sari"]) {
      const v = seat(who, "parked", parked);
      expect(typeof v, who).toBe("object");
      expect(decideParked(parked, v as Viewer, "resume", "", T)?.stage, who).toBe("needsInput");
    }
    expect(seat("Tono", "parked", parked)).toMatch(/Tono cannot decide this paused request/);
  });
  it("once escalated, the Admin decides a plan approval that parked for time too, as its failure card says", () => {
    const parked = gateTimeout(gateTimeout(atG1(), T), T);
    expect(parked.log.at(-1)?.card?.next).toContain("once escalated, the project Admin");
    expect(decideParked(parked, seat("Sari", "parked", parked) as Viewer, "resume", "", T)?.stage).toBe("g1");
  });
});

describe("decision 31 revised (PRD 0.43): the Admin gives the final approval", () => {
  const atG2 = () => qaResult(ciResult(buildReady(triaged(intakeDone(newRun({ id: 2, title: "Fix the label text", text: "Fix the label text.", requester: "Rina", at: T }), T), T), T, { cost: 0, ms: 1 }), true, T, 1), "PASS", T, { cost: 0, ms: 1 });
  it("an Admin who did not ask decides G2 in the final approval seat, without an escalation", () => {
    const r = atG2();
    expect(r.escalated).toBeFalsy();
    expect(viewerFor(project(), "Sari", "g2", r, T)).toEqual({ person: "Sari", role: "Approver" });
    expect(blockReason({ person: "Sari", role: "Approver" }, r, "g2")).toBeNull();
    expect(decideG2(r, { person: "Sari", role: "Approver" }, "approve", "", T)?.log.at(-1)?.person).toBe("Sari");
  });
  it("PRD §4.3 (Admin bisa semua): an Admin may send a request, as a Requester does; an Observer still may not", () => {
    const r = atG2();
    expect(viewerFor(project(), "Sari", "request", r, T)).toEqual({ person: "Sari", role: "Owner" });
    expect(viewerFor(project(), "Dimas", "request", r, T)).toMatch(/a Requester, an Owner or an Admin/);
  });
  it("PRD 0.78: the Admin who asked approves their own request", () => {
    const p = project({ members: [...project().members, { person: "Ana", roles: ["Requester", "Admin"] }] });
    const r = { ...atG2(), requester: "Ana" };
    expect(viewerFor(p, "Ana", "g2", r, T)).toEqual({ person: "Ana", role: "Approver" });
    expect(blockReason({ person: "Ana", role: "Approver" }, r, "g2")).toBeNull();
  });
  it("closing a parked run drops a pending effect, so an ended run holds no merge to apply", () => {
    const r = { ...atG2(), stage: "parked" as const, parkCause: "liveOff" as const, from: "verified" as const, applying: { kind: "merge" as const, sha: "a".repeat(40), by: "Sari" } };
    const closed = decideParked(r, { person: "Sari", role: "Admin" }, "close", "", T);
    expect(closed?.stage).toBe("rejected");
    expect(closed?.applying ?? null).toBeNull();
    expect(decideParked(r, { person: "Sari", role: "Admin" }, "resume", "", T)?.applying?.kind).toBe("merge");
  });
  it("PRD 0.78 (Admin bisa semua): an Admin decides G1 without an escalation, and the log does not claim one", () => {
    const v = viewerFor(project(), "Sari", "g1", atG1(), T);
    expect(v).toEqual({ person: "Sari", role: "Owner" });
    expect(decideG1(atG1(), v as { person: string; role: "Owner" }, "approve", "", T)?.log.at(-1)?.viaEscalation).toBeUndefined();
  });
});
