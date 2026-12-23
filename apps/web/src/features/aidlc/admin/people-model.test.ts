import { describe, expect, it } from "vitest";
import type { UserRowDto } from "@starterkit/shared/contracts/users";
import { ADMIN_PEOPLE, USERS } from "@/lib/shared/queries";
import { fromUserRow, narrowed, peopleTable, projectLines } from "./people-model";

const user = (roles: string[]): UserRowDto => ({
  id: "u-1", name: "Rina Saputri", username: "rina", email: "rina@example.test", avatarUrl: null, isActive: true, isLdap: false,
  twoFactorEnabled: false, mustChangePassword: false, roles, connected: [], lastLoginAt: null, createdAt: "2026-12-01T00:00:00Z", permissions: [],
});

describe("People and access / Users (people-model)", () => {
  it("an app Admin reads the people list; anyone else the users list, never /api/aidlc/admin/people", () => {
    expect(peopleTable(true)).toBe(ADMIN_PEOPLE);
    expect(peopleTable(true).path).toBe("/api/aidlc/admin/people");
    expect(peopleTable(false)).toBe(USERS);
    expect(peopleTable(false).path).toBe("/api/users");
    expect(peopleTable(false).path).not.toContain("/aidlc/");
  });

  it("a users-list row: Superadmin over Admin, else none; no projects (the column is not shown)", () => {
    expect(fromUserRow(user(["Admin", "Superadmin"])).adminRole).toBe("Superadmin");
    expect(fromUserRow(user(["Viewer", "Admin"])).adminRole).toBe("Admin");
    expect(fromUserRow(user(["Viewer"]))).toMatchObject({ adminRole: null, projects: null, name: "Rina Saputri", email: "rina@example.test" });
  });

  it("projects: three, then N more until opened; never a silent cut", () => {
    const four = ["a", "b", "c", "d"];
    expect(projectLines(four, false)).toEqual({ shown: ["a", "b", "c"], more: 1 });
    expect(projectLines(four, true)).toEqual({ shown: four, more: 0 });
    expect(projectLines(["a", "b", "c"], false)).toEqual({ shown: ["a", "b", "c"], more: 0 });
    expect(projectLines([], false)).toEqual({ shown: [], more: 0 });
  });

  it("narrowed: any search or filter value", () => {
    expect(narrowed({ q: "", status: "" })).toBe(false);
    expect(narrowed({ q: "", status: "off" })).toBe(true);
  });
});
