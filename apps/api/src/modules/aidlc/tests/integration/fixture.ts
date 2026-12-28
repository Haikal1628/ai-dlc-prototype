// A space with fictional people in every AI-DLC role (Q17): Owen the Product Owner; Rina, Dimas, Eko and Reza Members;
// Obi a Member with both permissions off (he only watches); Ana the app's Admin (the global role Admin, no space row);
// Mira a member with no AI-DLC role; and a second space (IDOR checks). `superadmin` is the demo Superadmin, a member of neither.
import { and, eq, ne } from "drizzle-orm";
import { resetData, signIn } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { firstTime } from "../../../notifications";
import { roles as roleTable, userRoles } from "../../../rbac";
import { spaceMembers, spaces, withSpace } from "../../../spaces";
import { NOTICES_FROM } from "../../notice-types";
import { aidlcMemberFlags, aidlcProjects } from "../../schema";
import { users } from "../../../users";

export const PEOPLE = {
  rina: ["aidlc_member"], owen: ["aidlc_owner"], dimas: ["aidlc_member"], eko: ["aidlc_member"], ana: [], obi: ["aidlc_member"], mira: ["maker"],
  reza: ["aidlc_member"],
} as const;
export type Person = keyof typeof PEOPLE;

/** Leaves Ana the only app Admin: the demo seed gives others that role too, and an audience is then the fixture's people. */
export async function onlyAnaIsAdmin(ana: string): Promise<void> {
  const [admin] = await db.select({ id: roleTable.id }).from(roleTable).where(eq(roleTable.name, "Admin"));
  await db.delete(userRoles).where(and(eq(userRoles.roleId, admin!.id), ne(userRoles.userId, ana)));
}

export async function aidlcFixture() {
  await resetData();
  const [admin] = await db.select({ hash: users.passwordHash }).from(users).where(eq(users.username, "admin"));
  const spaceId = Bun.randomUUIDv7(), otherSpaceId = Bun.randomUUIDv7();
  await db.insert(spaces).values([{ id: spaceId, code: "aidlc-demo", name: "AI-DLC demo" }, { id: otherSpaceId, code: "aidlc-other", name: "Other team" }]);
  const ids = {} as Record<Person, string>;
  for (const [person, roles] of Object.entries(PEOPLE) as [Person, readonly string[]][]) {
    const id = (ids[person] = Bun.randomUUIDv7());
    await db.insert(users).values({ id, name: person[0]!.toUpperCase() + person.slice(1), username: person, email: `${person}@example.test`, passwordHash: admin!.hash });
    if (roles.length) await db.insert(spaceMembers).values(roles.map((role) => ({ spaceId, userId: id, role })));
  }
  const [appAdmin] = await db.select({ id: roleTable.id }).from(roleTable).where(eq(roleTable.name, "Admin"));
  await db.insert(userRoles).values({ userId: ids.ana, roleId: appAdmin!.id });
  await withSpace({ spaceIds: [spaceId], userId: null }, (tx) => tx.insert(aidlcMemberFlags).values({ spaceId, userId: ids.obi, canRequest: false, canApproveOwn: false }));
  // An installation that has looked for notices for long: what a test makes is news.
  await firstTime(db, NOTICES_FROM, new Date(0));
  const token = {} as Record<Person, string>;
  for (const p of Object.keys(PEOPLE) as Person[]) token[p] = await signIn(p);
  return { spaceId, otherSpaceId, ids, token, superadmin: await signIn("superadmin"), base: `/v1/spaces/${spaceId}/aidlc` };
}

/** A project in a space that is there already, as one made before the test: New project (its own test) makes a space with it. */
export async function placeProject(spaceId: string, x: { name: string; repoPath: string; slaHours?: number }): Promise<string> {
  const id = Bun.randomUUIDv7();
  await db.insert(aidlcProjects).values({ id, spaceId, live: true, ...x });
  return id;
}
