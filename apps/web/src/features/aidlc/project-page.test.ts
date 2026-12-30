import { describe, expect, it } from "vitest";
import { APP_ADMIN_CAPS } from "@starterkit/shared/aidlc/app-admin";
import { STAGES } from "@starterkit/shared/aidlc/run";
import { AIDLC_ROLE_PERMS } from "@starterkit/shared/aidlc/space-roles";
import { awayBody, BOARD, lendable, managesMembers, permissionCell, permissionsBody, projectList, projectTab, projectView, yourRoles } from "./project-page";
import { getT } from "./i18n";

describe("the project page (PRD 12.4 Project)", () => {
  it("the board's eight columns follow the pipeline, and a run still under way sits in exactly one of them", () => {
    expect(BOARD.map((c) => c.id)).toEqual(["triage", "planner", "g1", "build", "qa", "g2", "release", "parked"]);
    const ended = ["merged", "live", "rolledBack", "rejected", "killed"];
    for (const s of STAGES.filter((x) => !ended.includes(x))) expect(BOARD.filter((c) => (c.stages as readonly string[]).includes(s)).map((c) => c.id)).toHaveLength(1);
    for (const s of ended) expect(BOARD.some((c) => (c.stages as readonly string[]).includes(s))).toBe(false);
    expect(BOARD.find((c) => c.id === "build")!.stages).toEqual(["building", "ci"]);
  });
  it("the tab and the Table or Board choice come from the URL; anything else is the default", () => {
    expect(projectTab(null)).toBe("runs");
    expect(projectTab("members")).toBe("members");
    expect(projectTab("settings")).toBe("settings");
    expect(projectTab("parts", false)).toBe("parts");
    expect(projectTab("nonsense")).toBe("runs");
    expect(projectTab("settings", false)).toBe("runs");
    expect(projectView(null)).toBe("table");
    expect(projectView("board")).toBe("board");
    expect(projectView("x")).toBe("table");
  });
});

describe("Mark me away (PRD 4.4)", () => {
  const start = "2026-12-18T09:00", end = "2026-12-20T17:00";
  it("sends the period as instants and only the roles lent to someone", () => {
    const b = awayBody(start, end, { Owner: "u-1" });
    expect(b).toEqual({ start: new Date(start).toISOString(), end: new Date(end).toISOString(), delegations: [{ role: "Owner", to: "u-1" }] });
  });
  it("an end not after the start, or a missing one, is a problem before anything is sent", () => {
    expect(awayBody(end, start, {})).toEqual({ problem: "period" });
    expect(awayBody(start, start, {})).toEqual({ problem: "period" });
    expect(awayBody("", end, {})).toEqual({ problem: "period" });
  });
  it("lends Owner only, and only from a Product Owner (Q17)", () => {
    expect(lendable(["aidlc_member", "space_maker", "aidlc_owner"])).toEqual(["Owner"]);
    expect(lendable(["aidlc_member"])).toEqual([]);
    expect(lendable(["space_admin"])).toEqual([]);
  });
});

describe("the Projects list (PRD 0.37)", () => {
  const p = (name: string, running: number, waiting: number) => ({ name, running, waiting, idle: !running && !waiting, archived: false });
  const rows = [p("Billing portal", 2, 1), p("HR portal", 0, 0), p("Shop admin", 1, 1), p("Logistics demo", 1, 0)];
  const names = (x: { name: string }[]) => x.map((r) => r.name);
  it("projects with nothing running go last, the rest keep their order", () => {
    expect(names(projectList(rows, "all", ""))).toEqual(["Billing portal", "Shop admin", "Logistics demo", "HR portal"]);
  });
  it("Working now and Nothing running split them; the search matches the name, any case", () => {
    expect(names(projectList(rows, "working", ""))).toEqual(["Billing portal", "Shop admin", "Logistics demo"]);
    expect(names(projectList(rows, "idle", ""))).toEqual(["HR portal"]);
    expect(names(projectList(rows, "all", "PORTAL"))).toEqual(["Billing portal", "HR portal"]);
  });
  it("counts each filter for its chip", async () => {
    const { projectCounts } = await import("./project-page");
    expect(projectCounts(rows)).toEqual({ all: 4, working: 3, idle: 1, archived: 0 });
  });
  it("an archived project is only under Archived, never under the other three (PRD 1.31)", async () => {
    const { projectCounts } = await import("./project-page");
    const all = [...rows, { ...p("Old shop", 0, 0), archived: true }];
    expect(names(projectList(all, "archived", ""))).toEqual(["Old shop"]);
    for (const f of ["all", "working", "idle"] as const) expect(names(projectList(all, f, ""))).not.toContain("Old shop");
    expect(projectCounts(all)).toEqual({ all: 4, working: 3, idle: 1, archived: 1 });
  });
});

describe("a Member's two permissions on the Members tab (PRD 4.3, 1.18)", () => {
  const on = { canRequest: true, canApproveOwn: true }, off = { canRequest: false, canApproveOwn: false };
  it("a Member reads their row; a Product Owner always can (no permissions); no AI-DLC role: nothing", () => {
    expect(permissionCell(["aidlc_member"], off)).toEqual({ kind: "member", canRequest: false, canApproveOwn: false });
    expect(permissionCell(["aidlc_member"], on)).toEqual({ kind: "member", canRequest: true, canApproveOwn: true });
    expect(permissionCell(["aidlc_owner"], undefined)).toEqual({ kind: "always" });
    expect(permissionCell(["aidlc_owner", "aidlc_member"], off)).toEqual({ kind: "always" });
    expect(permissionCell(["checker"], undefined)).toEqual({ kind: "none" });
  });
  it("a Member whose row is not in yet, or not among the first 100 found, reads unknown, never a made-up value", () => {
    expect(permissionCell(["aidlc_member"], undefined)).toEqual({ kind: "unknown" });
  });
  it("the PATCH body names only what changed; nothing changed is null", () => {
    expect(permissionsBody(on, { canRequest: false, canApproveOwn: true })).toEqual({ canRequest: false });
    expect(permissionsBody(on, off)).toEqual({ canRequest: false, canApproveOwn: false });
    expect(permissionsBody(off, off)).toBeNull();
  });
});

describe("who manages a project's members (PRD 4.3)", () => {
  it("a Product Owner by member.manage, the app's Admin by aidlc.members, a Member never", () => {
    expect(managesMembers(AIDLC_ROLE_PERMS.aidlc_owner)).toBe(true);
    expect(managesMembers(APP_ADMIN_CAPS)).toBe(true);
    expect(managesMembers(AIDLC_ROLE_PERMS.aidlc_member)).toBe(false);
    expect(managesMembers([])).toBe(false);
  });
  it("the Admin's covers everyone but themselves (the API refuses it: a row of their own would bring the space's settings)", () => {
    expect([managesMembers(APP_ADMIN_CAPS, true), managesMembers(AIDLC_ROLE_PERMS.aidlc_owner, true)]).toEqual([false, true]);
  });
});

describe("yourRoles", () => {
  it("words every role a project can hold, a Member's too (their Projects page crashed)", () => {
    const t = getT("en");
    expect(yourRoles(t, ["Member"])).toBe("Member");
    expect(yourRoles(t, ["Owner", "Admin", "Approver"])).toBe("Product Owner, Admin");
    expect(yourRoles(t, [])).toBe("Member");
  });
});
