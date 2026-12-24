// F-B3, PRD "Area admin": People and access, Users. The app's Admins list everyone who can sign in, whether they are an
// app Admin, and their role in each AI-DLC project of a space that is not archived.
import { beforeEach, describe, expect, it } from "bun:test";
import { eq } from "drizzle-orm";
import type { AdminPeoplePage } from "@starterkit/shared/contracts/aidlc-admin";
import { call } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { spaceMembers, spaces } from "../../../spaces";
import { users } from "../../../users";
import { aidlcProjectCreators, aidlcProjects } from "../../schema";
import { aidlcFixture } from "./fixture";

const URL = "/v1/aidlc/admin/people";
let f: Awaited<ReturnType<typeof aidlcFixture>>;
let shop: string, tasks: string;

const people = async (q = "") => {
  const res = await call("GET", `${URL}${q}`, { token: f.token.ana });
  expect(res.status).toBe(200);
  return (await res.json()) as AdminPeoplePage;
};
const person = (page: AdminPeoplePage, name: string) => page.items.find((x) => x.name === name);

beforeEach(async () => {
  f = await aidlcFixture();
  await db.delete(aidlcProjects);
  shop = Bun.randomUUIDv7(); tasks = Bun.randomUUIDv7();
  await db.insert(aidlcProjects).values([
    { id: shop, spaceId: f.spaceId, name: "Shop admin", repoPath: "shop" },
    { id: tasks, spaceId: f.otherSpaceId, name: "Tasks app", repoPath: "tasks" },
  ]);
  // Owen owns Shop admin and is a Member of Tasks app too, as a Member there and an Owner.
  await db.insert(spaceMembers).values([
    { spaceId: f.otherSpaceId, userId: f.ids.owen, role: "aidlc_member" }, { spaceId: f.otherSpaceId, userId: f.ids.owen, role: "aidlc_owner" },
    { spaceId: f.otherSpaceId, userId: f.ids.rina, role: "aidlc_member" },
  ]);
});

describe("who reads people", () => {
  it("signed out is 401; a Product Owner, a Member and a non-AI-DLC user are 403", async () => {
    expect((await call("GET", URL, {})).status).toBe(401);
    for (const who of ["owen", "rina", "mira"] as const) expect((await call("GET", URL, { token: f.token[who] })).status, who).toBe(403);
  });

  it("a bad filter or sort is 400 before the session is read", async () => {
    expect((await call("GET", `${URL}?status=gone`, {})).status).toBe(400);
    expect((await call("GET", `${URL}?status=off`, {})).status).toBe(400);
    expect((await call("GET", `${URL}?sort=password`, {})).status).toBe(400);
    expect((await call("GET", `${URL}?projectId=nope`, {})).status).toBe(400);
  });

  it("a Superadmin reads it too", async () => {
    expect((await call("GET", URL, { token: f.superadmin })).status).toBe(200);
  });
});

describe("the rows", () => {
  it("each person with their app-Admin role and every project, by name, Product Owner over Member", async () => {
    const page = await people("?pageSize=100");
    expect(person(page, "Owen")).toMatchObject({ adminRole: null, isActive: true, email: "owen@example.test", projects: [
      { id: shop, name: "Shop admin", role: "owner" }, { id: tasks, name: "Tasks app", role: "owner" },
    ] });
    expect(person(page, "Rina")?.projects).toEqual([{ id: shop, name: "Shop admin", role: "member" }, { id: tasks, name: "Tasks app", role: "member" }]);
    expect(person(page, "Ana")).toMatchObject({ adminRole: "Admin", projects: [] });
    expect(person(page, "Mira")?.projects).toEqual([]);
    expect(Object.keys(person(page, "Owen")!).sort()).toEqual(["adminRole", "creator", "email", "id", "isActive", "lastLoginAt", "name", "projects"]);
  });

  it("says who was let create projects", async () => {
    await db.delete(aidlcProjectCreators);
    await db.insert(aidlcProjectCreators).values({ userId: f.ids.rina, grantedBy: f.ids.ana });
    const page = await people("?pageSize=100");
    expect(person(page, "Rina")?.creator).toBe(true);
    expect(person(page, "Owen")?.creator).toBe(false);
    await db.delete(aidlcProjectCreators);
  });

  it("leaves out the projects of an archived space", async () => {
    await db.update(spaces).set({ status: "archived" }).where(eq(spaces.id, f.otherSpaceId));
    const page = await people("?pageSize=100");
    expect(person(page, "Owen")?.projects.map((x) => x.name)).toEqual(["Shop admin"]);
    expect((await people(`?projectId=${tasks}`)).items).toEqual([]);
    // Nor in the Project filter's choices.
    expect((await people(`?projectId=${tasks}`)).projects).toEqual([{ id: shop, name: "Shop admin" }]);
  });

  it("lists every AI-DLC project for the Project filter, by name, whatever the page holds", async () => {
    expect((await people("?q=nobody-matches")).projects).toEqual([{ id: shop, name: "Shop admin" }, { id: tasks, name: "Tasks app" }]);
  });

  it("filters by admin, status, project and search, and sorts on the server", async () => {
    expect((await people("?admin=admin&pageSize=100")).items.map((x) => x.name)).toContain("Ana");
    expect((await people("?admin=none&pageSize=100")).items.map((x) => x.name)).not.toContain("Ana");
    await db.update(users).set({ isActive: false }).where(eq(users.id, f.ids.eko));
    expect((await people("?status=inactive&pageSize=100")).items.map((x) => x.name)).toContain("Eko");
    expect((await people("?status=active&pageSize=100")).items.map((x) => x.name)).not.toContain("Eko");
    expect((await people(`?projectId=${tasks}`)).items.map((x) => x.name)).toEqual(["Owen", "Rina"]);
    expect((await people(`?projectId=${tasks}&sort=-name`)).items.map((x) => x.name)).toEqual(["Rina", "Owen"]);
    expect((await people("?q=obi%40example")).items.map((x) => x.name)).toEqual(["Obi"]);
    const two = await people("?pageSize=15&page=1");
    expect(two.total).toBeGreaterThan(8);
  });
});

describe("one person (GET /v1/aidlc/admin/people/:id)", () => {
  const one = (id: string, token?: string) => call("GET", `${URL}/${id}`, token === undefined ? {} : { token });
  it("is the same row as the list's", async () => {
    const res = await one(f.ids.owen, f.token.ana);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(person(await people("?pageSize=100"), "Owen")!);
  });
  it("signed out 401, anyone but an app Admin 403, an unknown or non-UUID id 404", async () => {
    expect((await one(f.ids.owen)).status).toBe(401);
    for (const who of ["owen", "rina", "mira"] as const) expect((await one(f.ids.owen, f.token[who])).status, who).toBe(403);
    expect((await one(Bun.randomUUIDv7(), f.token.ana)).status).toBe(404);
    expect((await one("nope", f.token.ana)).status).toBe(404);
  });
});
