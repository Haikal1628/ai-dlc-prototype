import { describe, expect, it } from "vitest";
import { ADMIN_ROLE, mayGiveAdmin, withAdmin } from "./admin-role";

describe("withAdmin (the product's Admin switch)", () => {
  it("adds Admin and keeps the other roles as they were", () => {
    expect(withAdmin(["Viewer", "Maker"], true)).toEqual(["Viewer", "Maker", ADMIN_ROLE]);
  });
  it("removes Admin only", () => {
    expect(withAdmin(["Viewer", ADMIN_ROLE, "Maker"], false)).toEqual(["Viewer", "Maker"]);
  });
  it("never doubles Admin, and leaves a person with no role with none", () => {
    expect(withAdmin([ADMIN_ROLE, "Viewer"], true)).toEqual(["Viewer", ADMIN_ROLE]);
    expect(withAdmin([], false)).toEqual([]);
  });
  it("keeps Superadmin, which the form never gives or takes", () => {
    expect(withAdmin(["Superadmin"], false)).toEqual(["Superadmin"]);
  });
});

describe("mayGiveAdmin", () => {
  it("an Admin or a Superadmin may; anyone else may not", () => {
    expect(mayGiveAdmin([ADMIN_ROLE])).toBe(true);
    expect(mayGiveAdmin(["Superadmin"])).toBe(true);
    expect(mayGiveAdmin(["Viewer", "Maker"])).toBe(false);
    expect(mayGiveAdmin([])).toBe(false);
  });
});
