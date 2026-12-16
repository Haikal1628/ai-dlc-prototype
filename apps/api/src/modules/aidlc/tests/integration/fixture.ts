// A space with fictional members in every AI-DLC role (Reza holds two: Requester and Approver), a member with no AI-DLC
// role, and a second space (IDOR checks). `superadmin` is the demo Superadmin, a member of neither.
import { eq } from "drizzle-orm";
import { resetData, signIn } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { spaceMembers, spaces } from "../../../spaces";
import { users } from "../../../users";

export const PEOPLE = {
  rina: ["aidlc_requester"], owen: ["aidlc_owner"], dimas: ["aidlc_approver"], eko: ["aidlc_approver"], ana: ["aidlc_admin"], obi: ["aidlc_observer"], mira: ["maker"],
  reza: ["aidlc_requester", "aidlc_approver"],
} as const;
export type Person = keyof typeof PEOPLE;

export async function aidlcFixture() {
  await resetData();
  const [admin] = await db.select({ hash: users.passwordHash }).from(users).where(eq(users.username, "admin"));
  const spaceId = Bun.randomUUIDv7(), otherSpaceId = Bun.randomUUIDv7();
  await db.insert(spaces).values([{ id: spaceId, code: "aidlc-demo", name: "AI-DLC demo" }, { id: otherSpaceId, code: "aidlc-other", name: "Other team" }]);
  const ids = {} as Record<Person, string>;
  for (const [person, roles] of Object.entries(PEOPLE) as [Person, readonly string[]][]) {
    const id = (ids[person] = Bun.randomUUIDv7());
    await db.insert(users).values({ id, name: person[0]!.toUpperCase() + person.slice(1), username: person, email: `${person}@example.test`, passwordHash: admin!.hash });
    await db.insert(spaceMembers).values(roles.map((role) => ({ spaceId, userId: id, role })));
  }
  const token = {} as Record<Person, string>;
  for (const p of Object.keys(PEOPLE) as Person[]) token[p] = await signIn(p);
  return { spaceId, otherSpaceId, ids, token, superadmin: await signIn("superadmin"), base: `/v1/spaces/${spaceId}/aidlc` };
}
