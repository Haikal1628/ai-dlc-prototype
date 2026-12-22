// Q17 (PRD 4.3, 1.18): drizzle/0045_aidlc_three_roles.sql maps the five old AI-DLC space roles onto Product Owner and
// Member, on a schema migrated up to the file before it and filled the way the old seed and screens left it.
import { afterEach, beforeEach, expect, it } from "bun:test";
import type { SQL } from "bun";
import { copyFile, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate } from "../../src/db/migrate";
import { migrationSchema } from "../helpers/migration-schema";

const DIR = join(import.meta.dir, "../../drizzle");
const UPGRADE = "0045_aidlc_three_roles.sql";
const BEFORE = (await readdir(DIR)).filter((file) => file.endsWith(".sql") && file < UPGRADE);
const OLD = ["aidlc_requester", "aidlc_owner", "aidlc_approver", "aidlc_admin", "aidlc_observer"];
let isolated: Awaited<ReturnType<typeof migrationSchema>>;

/** Migrates `db` with these files of drizzle/ only, so the files after the upgrade never run in this test. */
async function migrateWith(db: SQL, files: readonly string[]) {
  const dir = await mkdtemp(join(tmpdir(), "aidlc-three-roles-"));
  try {
    await Promise.all(files.map((file) => copyFile(join(DIR, file), join(dir, file))));
    return await migrate(db, dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
/** The upgrade alone, on the schema as it stood before it. */
const upgrade = (db: SQL) => migrateWith(db, [...BEFORE, UPGRADE]);

beforeEach(async () => {
  isolated = await migrationSchema();
  await migrateWith(isolated.db, BEFORE);
});
afterEach(async () => isolated.close());

const id = () => Bun.randomUUIDv7();
async function oldWorld(db: SQL) {
  const [s1, s2] = [id(), id()];
  const u = Object.fromEntries(["rina", "obi", "olga", "owen", "ana", "adi", "pak"].map((n) => [n, id()])) as Record<string, string>;
  await db`insert into spaces (id, code, name) values (${s1}, 'one', 'One'), (${s2}, 'two', 'Two')`;
  for (const [name, uid] of Object.entries(u)) await db`insert into users (id, username, email, name) values (${uid}, ${name}, ${name + "@example.test"}, ${name})`;
  await db`insert into permissions (name, position) values ('aidlc.view', 0), ('aidlc.manage', 1), ('member.manage', 2) on conflict do nothing`;
  for (const key of OLD) await db`insert into roles (id, key, name) values (${id()}, ${key}, ${"Old " + key})`;
  const admin = id();
  await db`insert into roles (id, key, name) values (${admin}, ${admin}, 'Admin')`;
  for (const who of ["ana", "adi", "pak"]) await db`insert into user_roles (user_id, role_id) values (${u[who]!}, ${admin})`;
  await db`update users set is_active = false where id = ${u.pak!}`;
  const rows: [string, string, string][] = [
    // Space one: Rina requester + approver; Obi observer only; Olga observer + owner; Owen owner; Ana (app Admin) and
    // Pak (an app Admin no longer active) project admins in a space that has an owner.
    [s1, "rina", "aidlc_requester"], [s1, "rina", "aidlc_approver"], [s1, "obi", "aidlc_observer"],
    [s1, "olga", "aidlc_observer"], [s1, "olga", "aidlc_owner"], [s1, "owen", "aidlc_owner"],
    [s1, "ana", "aidlc_admin"], [s1, "pak", "aidlc_admin"],
    // Space two: no owner; two app Admins who were project admins, and Rina a requester.
    [s2, "ana", "aidlc_admin"], [s2, "adi", "aidlc_admin"], [s2, "rina", "aidlc_requester"],
  ];
  for (const [space, who, role] of rows) await db`insert into space_members (space_id, user_id, role) values (${space}, ${u[who]!}, ${role})`;
  const [awayAna, awayRina] = [id(), id()];
  await db.begin(async (tx) => {
    await tx`select set_config('app.space_ids', ${`${s1},${s2}`}, true)`;
    const at = new Date(Date.now() + 3_600_000), to = new Date(Date.now() + 7_200_000);
    await tx`insert into aidlc_away (id, space_id, user_id, starts_at, ends_at) values (${awayAna}, ${s1}, ${u.ana!}, ${at}, ${to}), (${awayRina}, ${s1}, ${u.rina!}, ${at}, ${to})`;
    // Ana lends "Admin" (she gets no Product Owner row in space one); Rina lends Requester and Approver (both become Member).
    await tx`insert into aidlc_delegations (id, space_id, away_id, role, to_user_id) values
      (${id()}, ${s1}, ${awayAna}, 'Admin', ${u.owen!}), (${id()}, ${s1}, ${awayRina}, 'Requester', ${u.olga!}), (${id()}, ${s1}, ${awayRina}, 'Approver', ${u.obi!})`;
  });
  return { s1, s2, u, awayRina };
}

async function membership(db: SQL, space: string, u: Record<string, string>) {
  const names = Object.fromEntries(Object.entries(u).map(([n, uid]) => [uid, n]));
  const rows: { user_id: string; role: string }[] = await db`select user_id, role from space_members where space_id = ${space} order by role, user_id`;
  return rows.map((r) => `${names[r.user_id]}:${r.role}`).sort();
}

it("maps the five roles onto Product Owner and Member, with the observer's two permissions off and the lent roles moved", async () => {
  const { db } = isolated;
  const { s1, s2, u, awayRina } = await oldWorld(db);
  expect(await upgrade(db)).toEqual([UPGRADE]);

  expect(await membership(db, s1, u)).toEqual(["obi:aidlc_member", "olga:aidlc_member", "olga:aidlc_owner", "owen:aidlc_owner", "pak:aidlc_owner", "rina:aidlc_member"]);
  // Space two had no owner: one of its two app Admins keeps a Product Owner row, not both.
  expect((await membership(db, s2, u)).filter((m) => m.endsWith("aidlc_owner"))).toHaveLength(1);
  expect(await membership(db, s2, u)).toContain("rina:aidlc_member");
  expect((await db`select key from roles where key like 'aidlc%' order by key`).map((r: { key: string }) => r.key)).toEqual(["aidlc_member", "aidlc_owner"]);
  const perms = await db`select r.key, array_agg(p.permission order by p.permission) as p from role_permissions p join roles r on r.id = p.role_id where r.key like 'aidlc%' group by r.key order by r.key`;
  expect(perms).toEqual([{ key: "aidlc_member", p: ["aidlc.view"] }, { key: "aidlc_owner", p: ["aidlc.manage", "member.manage"] }]);

  await db.begin(async (tx) => {
    await tx`select set_config('app.space_ids', ${`${s1},${s2}`}, true)`;
    // A Member who was only an observer has both permissions off: Obi, and Olga (observer and owner, whose Product Owner
    // row still lets her do everything); Rina, a requester and approver, has no row (both on).
    const flags: { user_id: string; can_request: boolean; can_approve_own: boolean }[] = await tx`select user_id, can_request, can_approve_own from aidlc_member_flags`;
    expect(flags.map((x) => `${x.user_id}:${x.can_request}:${x.can_approve_own}`).sort()).toEqual([`${u.obi}:false:false`, `${u.olga}:false:false`].sort());
    // Ana's "Admin" lent nothing she still holds, so it went; Rina's two lent roles became one Member row.
    expect(await tx`select away_id, role from aidlc_delegations`).toEqual([{ away_id: awayRina, role: "Member" }]);
  });
  // Row level security is forced on the new table, under the one space_visible policy (the test role may bypass it).
  expect(await db`select c.relrowsecurity as on, c.relforcerowsecurity as forced
    from pg_class c where c.oid = 'aidlc_member_flags'::regclass`.then((r) => r.map((x: { on: boolean; forced: boolean }) => [x.on, x.forced]))).toEqual([[true, true]]);
  expect((await db`select pg_get_expr(polqual, polrelid) as q from pg_policy where polrelid = 'aidlc_member_flags'::regclass`)[0].q).toContain("space_visible");
  const bad = await db.begin(async (tx) => {
    await tx`select set_config('app.space_ids', ${s1}, true)`;
    return tx`insert into aidlc_delegations (id, space_id, away_id, role, to_user_id) values (${id()}, ${s1}, ${awayRina}, 'Approver', ${u.obi!})`;
  }).catch((e: Error) => e);
  expect(String(bad)).toContain("aidlc_delegations_role");
});

it("stops without changing anything when another role already has the new role's name", async () => {
  const { db } = isolated;
  const { s1, u } = await oldWorld(db);
  await db`insert into roles (id, key, name) select k, k::text, 'AI-DLC member' from (select ${id()}::uuid as k) x`;
  const before = await membership(db, s1, u);
  const failed = await upgrade(db).catch((e: Error) => e);
  expect(failed).toBeInstanceOf(Error);
  expect(await membership(db, s1, u)).toEqual(before);
});

it("stops when an approval workflow names an old role, so no group loses its approvers", async () => {
  const { db } = isolated;
  await oldWorld(db);
  const wf = id();
  const chain = { name: "Review", levels: [{ name: "Check", groups: [{ roles: ["space:aidlc_approver"], users: [], need: { kind: "any" } }] }] };
  await db`insert into workflows (id, name) values (${wf}, 'Review')`;
  await db`insert into workflow_versions (id, workflow_id, version, status, spec) values (${id()}, ${wf}, 1, 'published', ${JSON.stringify(chain)}::jsonb)`;
  expect(String(await upgrade(db).catch((e: Error) => e))).toContain("names an old AI-DLC role");
});
