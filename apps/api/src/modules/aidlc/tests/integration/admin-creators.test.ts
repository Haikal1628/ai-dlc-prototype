// "Can create projects" (PRD 0.74 "Siapa", design 23 Dec 2026): an app Admin lets one person create AI-DLC projects.
// GET and PUT /v1/aidlc/admin/creators/:id; POST /v1/aidlc/projects reads it on the next request (mayCreateProject).
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { rmSync } from "node:fs";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import type { AdminCreatorDto } from "@starterkit/shared/contracts/aidlc-admin";
import { call } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { activity } from "../../../audit";
import { spaceMembers, spaces, withSpace } from "../../../spaces";
import { users } from "../../../users";
import { aidlcProjectCreators, aidlcProjects } from "../../schema";
import { reposRoot } from "../../service";
import { aidlcFixture } from "./fixture";

let f: Awaited<ReturnType<typeof aidlcFixture>>;
const URL = (id: string) => `/v1/aidlc/admin/creators/${id}`;
const made: string[] = [];
const put = (token: string, id: string, on: boolean) => call("PUT", URL(id), { token, body: { on } });
const entries = (id: string) => db.select({ action: activity.action }).from(activity).where(and(eq(activity.targetId, id), eq(activity.targetType, "user")));
/** POST /v1/aidlc/projects with an address it refuses: 400 means mayCreateProject let the person through, 403 not. */
const tryCreate = (token: string) => call("POST", "/v1/aidlc/projects", { token, body: { name: `cp ${Math.random().toString(36).slice(2, 8)}`, location: "https://gitlab.com/a/b" } });

beforeEach(async () => {
  f = await aidlcFixture();
  await db.delete(aidlcProjectCreators);
});
afterEach(() => {
  for (const slug of made.splice(0)) rmSync(path.join(reposRoot()!, slug), { recursive: true, force: true });
});

describe("who may read and change it", () => {
  it("signed out is 401; a Product Owner, a Member and a non-AI-DLC user are 403 on both, and nothing changes", async () => {
    expect((await call("GET", URL(f.ids.rina), {})).status).toBe(401);
    expect((await put("", f.ids.rina, true)).status).toBe(401);
    for (const who of ["owen", "rina", "mira"] as const) {
      expect((await call("GET", URL(f.ids.rina), { token: f.token[who] })).status, who).toBe(403);
      expect((await put(f.token[who], f.ids.rina, true)).status, who).toBe(403);
    }
    expect(await db.select().from(aidlcProjectCreators)).toEqual([]);
  });
  it("an unknown user or a non-UUID is 404; a bad body 400", async () => {
    expect((await call("GET", URL(Bun.randomUUIDv7()), { token: f.token.ana })).status).toBe(404);
    expect((await put(f.token.ana, Bun.randomUUIDv7(), true)).status).toBe(404);
    expect((await call("GET", URL("nope"), { token: f.token.ana })).status).toBe(404);
    expect((await call("PUT", URL(f.ids.rina), { token: f.token.ana, body: { on: "yes" } })).status).toBe(400);
  });
  it("no acting on someone who outranks the actor: the app Admin on the Superadmin is 403", async () => {
    const [sa] = await db.select({ id: users.id }).from(users).where(eq(users.username, "superadmin"));
    expect((await put(f.token.ana, sa!.id, true)).status).toBe(403);
  });
});

describe("turning it on and off", () => {
  it("on lets the person create projects on their next request, off takes it away; one entry each, none when nothing changes", async () => {
    expect((await tryCreate(f.token.rina)).status).toBe(403);
    const on = await put(f.token.ana, f.ids.rina, true);
    expect(on.status).toBe(200);
    expect((await on.json()) as AdminCreatorDto).toEqual({ userId: f.ids.rina, appAdmin: false, on: true });
    expect((await tryCreate(f.token.rina)).status).toBe(400);
    expect((await put(f.token.ana, f.ids.rina, true)).status).toBe(200);
    expect((await entries(f.ids.rina)).map((x) => x.action)).toEqual(["aidlc.creator_grant"]);
    expect((await put(f.token.ana, f.ids.rina, false)).status).toBe(200);
    expect((await tryCreate(f.token.rina)).status).toBe(403);
    expect((await put(f.token.ana, f.ids.rina, false)).status).toBe(200);
    expect((await entries(f.ids.rina)).map((x) => x.action).sort()).toEqual(["aidlc.creator_grant", "aidlc.creator_revoke"]);
    const read = (await (await call("GET", URL(f.ids.rina), { token: f.token.ana })).json()) as AdminCreatorDto;
    expect(read).toEqual({ userId: f.ids.rina, appAdmin: false, on: false });
  });
  it("an app Admin always may: read as on, and a change is 409 with the reason, nothing written", async () => {
    const read = (await (await call("GET", URL(f.ids.ana), { token: f.token.ana })).json()) as AdminCreatorDto;
    expect(read).toEqual({ userId: f.ids.ana, appAdmin: true, on: true });
    const r = await put(f.token.ana, f.ids.ana, false);
    expect(r.status).toBe(409);
    expect(((await r.json()) as { error: { message: string } }).error.message).toBe("Admins can always create projects.");
    expect(await entries(f.ids.ana)).toEqual([]);
  });
  it("an inactive user can be turned off, never on", async () => {
    await db.insert(aidlcProjectCreators).values({ userId: f.ids.dimas, grantedBy: f.ids.ana });
    await db.update(users).set({ isActive: false }).where(eq(users.id, f.ids.dimas));
    const again = await put(f.token.ana, f.ids.dimas, true);
    expect(again.status).toBe(409);
    expect(((await again.json()) as { error: { message: string } }).error.message).toBe("This user is turned off. Turn them on before letting them create projects.");
    expect((await put(f.token.ana, f.ids.dimas, false)).status).toBe(200);
    const r = await put(f.token.ana, f.ids.dimas, true);
    expect(r.status).toBe(409);
    expect(await db.select().from(aidlcProjectCreators)).toEqual([]);
  });
  it("taking it away leaves the projects the person made, with them as its Product Owner (PRD 0.74)", async () => {
    await put(f.token.ana, f.ids.rina, true);
    const name = `cp ${Math.random().toString(36).slice(2, 8)}`;
    made.push(name.replace(" ", "-"));
    const r = await call("POST", "/v1/aidlc/projects", { token: f.token.rina, body: { name, location: null } });
    expect(r.status).toBe(201);
    const { spaceId } = (await r.json()) as { spaceId: string };
    await put(f.token.ana, f.ids.rina, false);
    expect((await db.select().from(spaces).where(eq(spaces.id, spaceId))).length).toBe(1);
    const projects = await withSpace({ spaceIds: [spaceId], userId: null }, (tx) => tx.select().from(aidlcProjects).where(eq(aidlcProjects.spaceId, spaceId)));
    expect(projects.length).toBe(1);
    const owner = await db.select().from(spaceMembers).where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, f.ids.rina), eq(spaceMembers.role, "aidlc_owner")));
    expect(owner.length).toBe(1);
  });
});
