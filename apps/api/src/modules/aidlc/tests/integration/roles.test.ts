// DEC-066: the aidlc permissions and the space roles the PRD's project roles map to exist after the migration, and the
// seed recreates them in an emptied database (resetData).
import { describe, expect, it } from "bun:test";
import { eq, inArray } from "drizzle-orm";
import { AIDLC_ROLE_PERMS, AIDLC_SPACE_ROLES } from "@starterkit/shared/aidlc/space-roles";
import { resetData } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { permissions, rolePermissions, roles } from "../../../rbac/schema";

const KEYS = Object.keys(AIDLC_SPACE_ROLES);

describe("aidlc permissions and space roles", () => {
  it("the catalog holds aidlc.view and aidlc.manage, and the five aidlc space roles exist with their space permissions", async () => {
    await resetData();
    const perms = await db.select({ name: permissions.name }).from(permissions).where(inArray(permissions.name, ["aidlc.view", "aidlc.manage"]));
    expect(perms.map((p) => p.name).sort()).toEqual(["aidlc.manage", "aidlc.view"]);
    const rows = await db.select({ key: roles.key, permission: rolePermissions.permission }).from(roles)
      .leftJoin(rolePermissions, eq(rolePermissions.roleId, roles.id)).where(inArray(roles.key, KEYS));
    const got: Record<string, string[]> = {};
    for (const r of rows) (got[r.key] ??= []).push(...(r.permission ? [r.permission] : []));
    for (const k of KEYS) got[k]!.sort();
    expect(got).toEqual(Object.fromEntries(Object.entries(AIDLC_ROLE_PERMS).map(([k, v]) => [k, [...v].sort()])));
  });
});
