import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.SESSION_SECRET = "s".repeat(40);
  process.env.INTERNAL_API_TOKEN = "i".repeat(40);
});
const jar = vi.hoisted(() => new Map<string, string>());
const path = vi.hoisted(() => ({ value: null as string | null }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined), set: () => undefined }),
  headers: async () => new Headers(path.value ? { "x-pathname": path.value } : {}),
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Error(`redirect:${to}`); },
  notFound: () => { throw new Error("not-found"); },
}));

import type { PermissionName } from "@starterkit/shared/permissions";
import { fakeApi, pathOf, sealCookie, TEST_CSRF, TEST_TOKEN } from "@/test/session";
import { guardedTitle, openSpace, requirePagePermission, spaceIdOf } from "./page-guard";
import { APP_ADMIN_PAGE } from "@/lib/shared/nav";

const user = { id: "0199f0a0-0000-7000-8000-000000000001", name: "Viewer User", username: "viewer", email: "viewer@example.com" };
/** The API's /v1/auth/context: `perms` for TEST_TOKEN, 401 for any other bearer. */
const contextApi = (perms: PermissionName[], u: Record<string, unknown> = user) => fakeApi((r) => (r.headers.get("authorization") === `Bearer ${TEST_TOKEN}`
  ? Response.json({ user: u, permissions: perms, grantablePermissions: [...perms, "member.manage"] })
  : Response.json({ error: { code: "unauthenticated", message: "Sign in to continue." } }, { status: 401 })));

beforeEach(() => {
  jar.clear();
  path.value = null;
});
afterEach(() => vi.unstubAllGlobals());

describe("requirePagePermission", () => {
  it("no session → sign-in that returns to the requested internal path, without asking the API", async () => {
    const seen = contextApi([]);
    path.value = "/users?page=2";
    await expect(requirePagePermission("user.view")).rejects.toThrow("redirect:/login?next=%2Fusers%3Fpage%3D2");
    await sealCookie(jar, { challenge: "pending" }); // a sign-in waiting for its second factor is not signed in
    await expect(requirePagePermission(null)).rejects.toThrow(/^redirect:/);
    expect(seen).toEqual([]);
  });

  it("external, traversal or missing paths fall back to plain /login", async () => {
    for (const p of ["//evil.com", "/\\evil", "/a/..//evil", null]) {
      path.value = p;
      await expect(requirePagePermission(null), String(p)).rejects.toThrow(/^redirect:\/login$/);
    }
  });

  it("a session the API no longer knows (ended, expired, user deactivated: 401) → sign-in", async () => {
    contextApi(["user.view"]);
    await sealCookie(jar, { token: "ended", csrf: TEST_CSRF });
    await expect(requirePagePermission(null)).rejects.toThrow(/^redirect:/);
  });

  it("the API down → an error, not the sign-in page", async () => {
    fakeApi(() => Response.json({ error: { code: "internal", message: "x" } }, { status: 500 }));
    await sealCookie(jar);
    await expect(requirePagePermission(null)).rejects.toThrow("auth context answered 500");
  });

  it("missing permission → not found", async () => {
    contextApi(["user.view", "audit.view"]);
    await sealCookie(jar);
    await expect(requirePagePermission("role.create")).rejects.toThrow("not-found");
    await expect(requirePagePermission("member.manage")).rejects.toThrow("not-found");
  });

  it("allowed: the API's user and permissions, the cookie's csrf token; one context call with the session token", async () => {
    const seen = contextApi(["user.view", "audit.view"]);
    await sealCookie(jar);
    expect(await requirePagePermission("user.view")).toEqual({ user, perms: ["user.view", "audit.view"], grantablePermissions: ["user.view", "audit.view", "member.manage"], csrf: TEST_CSRF });
    expect(seen.map(pathOf)).toEqual(["/v1/auth/context"]);
  });
});

describe("the starter modules while the deployment hides them (STARTER_MODULES unset)", () => {
  const ALL = ["user.view", "role.view", "permission.view", "audit.view", "project.view", "workflow.view", "integration.view", "space.view"] as PermissionName[];
  it("/ opens AI-DLC Home, also right after sign-in (the sign-in lands on /)", async () => {
    contextApi(ALL);
    await sealCookie(jar);
    path.value = "/";
    await expect(requirePagePermission(null)).rejects.toThrow("redirect:/aidlc");
  });
  it("a starter module's page and every page below it is Page not found, whatever the permissions; its title names nothing", async () => {
    contextApi(ALL);
    await sealCookie(jar);
    for (const p of ["/approvals", "/approvals?mine=1", "/projects/new", "/spaces", "/spaces/0199f0a0-0000-7000-8000-000000000009/members", "/workflows/rules", "/integrations/calls", "/permissions", "/ds/forms"]) {
      path.value = p;
      await expect(requirePagePermission(null), p).rejects.toThrow("not-found");
      expect(await guardedTitle("Somewhere"), p).toEqual({ title: "Page not found" });
    }
  });
  it("Users, Roles, Activity log, the sign-in log, the account pages and AI-DLC stay", async () => {
    contextApi(ALL);
    await sealCookie(jar);
    for (const p of ["/users", "/users/new", "/roles", "/audit/activity", "/audit/auth", "/me", "/me/security", "/aidlc", "/aidlc/projects", "/aidlc/help", "/aidlc/requests/0199f0a0-0000-7000-8000-000000000009"]) {
      path.value = p;
      await expect(requirePagePermission(null), p).resolves.toMatchObject({ csrf: TEST_CSRF });
    }
  });
});

describe("the sign-in log (Q38): the Sign-ins segment of App activity, in either deployment", () => {
  const at = async (starter: boolean) => {
    vi.resetModules();
    process.env.STARTER_MODULES = starter ? "true" : "";
    try { return await import("./page-guard"); } finally { delete process.env.STARTER_MODULES; }
  };
  it("opens with audit.view and is Page not found without it, whether the starter modules show or not", async () => {
    for (const starter of [false, true]) {
      const guard = await at(starter);
      path.value = "/audit/auth";
      contextApi(["audit.view"]);
      await sealCookie(jar);
      await expect(guard.requirePagePermission("audit.view"), `starter ${starter}`).resolves.toMatchObject({ csrf: TEST_CSRF });
      contextApi(["user.view"]);
      await expect(guard.requirePagePermission("audit.view"), `starter ${starter}`).rejects.toThrow("not-found");
      expect(await guard.guardedTitle("Sign-in log"), `starter ${starter}`).toEqual({ title: "Page not found" });
    }
  });
});

describe("a password an admin set (mustChangePassword)", () => {
  it("every page but Security sends the user to Security; Security itself opens", async () => {
    contextApi(["user.view"], { ...user, mustChangePassword: true });
    await sealCookie(jar);
    for (const p of ["/", "/users?page=2", "/me", null]) {
      path.value = p;
      await expect(requirePagePermission(null), String(p)).rejects.toThrow("redirect:/me/security");
    }
    path.value = "/me/security?tab=x";
    expect((await requirePagePermission(null)).user).toMatchObject({ mustChangePassword: true });
  });
});

describe("openSpace and spaceIdOf", () => {
  const id = "0199f0a0-0000-7000-8000-00000000000c";
  it("the id of a /spaces/<id>/… path, nothing elsewhere", () => {
    expect(spaceIdOf(`/spaces/${id}/members?q=a`)).toBe(id);
    expect(spaceIdOf(`/spaces/${id}`)).toBe(id);
    for (const p of ["/spaces", "/spaces/", "/users/x"]) expect(spaceIdOf(p), p).toBeNull();
  });
  it("the space for a caller the API lets in; null for 403 and 404; another answer throws", async () => {
    await sealCookie(jar);
    const seen = fakeApi(() => Response.json({ id, name: "Ops", roles: ["viewer"], roleNames: ["Space viewer"], can: [] }));
    expect(await openSpace(id)).toMatchObject({ id, roles: ["viewer"] });
    expect(await openSpace(id.toUpperCase())).toMatchObject({ id });
    expect(seen.map(pathOf)).toEqual([`/v1/spaces/${id}`, `/v1/spaces/${id}`]);
    for (const status of [403, 404]) {
      fakeApi(() => Response.json({ error: { code: "x", message: "x" } }, { status }));
      expect(await openSpace(`${id.slice(0, -1)}${status % 10}`), String(status)).toBeNull();
    }
    fakeApi(() => Response.json({ error: { code: "internal", message: "x" } }, { status: 500 }));
    await expect(openSpace(`${id.slice(0, -1)}9`)).rejects.toThrow("answered 500");
  });
});

describe("the AI-DLC admin pages (Q9): the app's Admins only, by role", () => {
  it("Admin and Superadmin open them; anyone else, whatever their permissions, gets Page not found and a title that names nothing", async () => {
    for (const roles of [["Viewer"], ["Maker", "Approver"]]) {
      contextApi(["user.view", "audit.view", "role.view"], { ...user, roles });
      await sealCookie(jar);
      path.value = "/aidlc/admin/metrics";
      await expect(requirePagePermission(APP_ADMIN_PAGE)).rejects.toThrow("not-found");
      expect(await guardedTitle("Insights")).toEqual({ title: "Page not found" });
    }
    for (const roles of [["Admin"], ["Superadmin"]]) {
      contextApi([], { ...user, roles });
      await sealCookie(jar);
      path.value = "/aidlc/admin/metrics";
      await expect(requirePagePermission(APP_ADMIN_PAGE)).resolves.toMatchObject({ user: { roles } });
      expect(await guardedTitle("Insights")).toEqual({ title: "Insights" });
    }
  });
});

describe("guardedTitle", () => {
  it("names the page only for a viewer who may open it", async () => {
    contextApi(["user.view", "audit.view"]);
    await sealCookie(jar);
    path.value = "/roles";
    expect(await guardedTitle("Roles")).toEqual({ title: "Page not found" });
    path.value = "/users/x/edit";
    expect(await guardedTitle("Edit user")).toEqual({ title: "Page not found" });
    path.value = "/users?page=2";
    expect(await guardedTitle("Users")).toEqual({ title: "Users" });
    contextApi(["role.view"]);
    path.value = "/roles";
    expect(await guardedTitle("Roles")).toEqual({ title: "Roles" });
  });
});
