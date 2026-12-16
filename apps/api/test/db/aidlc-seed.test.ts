// The AI-DLC demo (WB 6, design ruling): fictional people and a fictional company in two spaces, one project in each
// (the second breaks the "1 Owner, 2 Approvers" rule, so its warning shows), simulated runs in every state with their
// costs marked illustrative, and one recorded E3 run from its event log. Refused in production, once only.
import { beforeEach, describe, expect, it } from "bun:test";
import { count, eq, inArray } from "drizzle-orm";
import { projectProblem } from "@starterkit/shared/aidlc/members";
import { projectFrom } from "@starterkit/shared/aidlc/space-roles";
import { AIDLC_DEMO, ILLUSTRATIVE, seedAidlcDemo } from "../../src/db/seed/aidlc";
import { db } from "../../src/kernel/db";
import { aidlcProjects, aidlcRunEvents, aidlcRuns } from "../../src/modules/aidlc";
import { spaceMembers, spaces } from "../../src/modules/spaces";
import { users } from "../../src/modules/users";
import { call, resetData, signIn } from "../helpers/app";

beforeEach(resetData);
type Rec = { run: { stage: string; parkCause?: string | null; log: { title: string; text: string }[] } };

describe("seedAidlcDemo", () => {
  it("two spaces of a fictional company, every AI-DLC role held, one project breaking the team rule", async () => {
    await seedAidlcDemo({});
    const made = await db.select().from(spaces).where(inArray(spaces.code, AIDLC_DEMO.spaces));
    expect(made.map((s) => s.name).sort()).toEqual(["Contoh Logistik: invoice portal", "Contoh Logistik: tasks app"]);
    const people = await db.select().from(users).where(inArray(users.username, AIDLC_DEMO.people));
    expect(people).toHaveLength(AIDLC_DEMO.people.length);
    for (const u of people) expect(u.email.endsWith("@example.com")).toBe(true);
    const roles = new Set((await db.select({ role: spaceMembers.role }).from(spaceMembers).where(inArray(spaceMembers.spaceId, made.map((s) => s.id)))).map((r) => r.role));
    expect([...roles].sort()).toEqual(["aidlc_admin", "aidlc_approver", "aidlc_observer", "aidlc_owner", "aidlc_requester"]);
    const problems: Record<string, string | null> = {};
    for (const s of made) {
      const members = await db.select({ userId: spaceMembers.userId, role: spaceMembers.role }).from(spaceMembers).where(eq(spaceMembers.spaceId, s.id));
      const byUser = new Map<string, string[]>();
      for (const m of members) byUser.set(m.userId, [...(byUser.get(m.userId) ?? []), m.role]);
      problems[s.code] = projectProblem(projectFrom([...byUser].map(([userId, r]) => ({ userId, roles: r })), { highRiskApprovals: 2 }));
    }
    expect(problems["aidlc-demo-tasks"]).toBeNull();
    expect(problems["aidlc-demo-invoices"]).not.toBeNull();
  });

  it("simulated runs in every state, costs marked illustrative; one recorded E3 run; a second seed adds nothing", async () => {
    await seedAidlcDemo({});
    const runs = await db.select().from(aidlcRuns);
    const simulated = runs.filter((r) => r.source === "simulation");
    const states = new Set(simulated.map((r) => ((r.record as Rec).run.parkCause ? `parked:${(r.record as Rec).run.parkCause}` : r.stage)));
    for (const s of ["intake", "building", "g1", "needsInput", "verified", "merged", "parked:budget", "rejected", "killed"]) expect(states.has(s), s).toBe(true);
    for (const r of simulated) expect((r.record as Rec).run.log.some((e) => e.text === ILLUSTRATIVE), `run ${r.number}`).toBe(true);
    const recorded = runs.filter((r) => r.source === "recorded");
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({ stage: "merged" });
    expect((recorded[0]!.record as { recorded: { fromRun: number } } & Rec).recorded.fromRun).toBe(1);
    const events = (await db.select({ n: count() }).from(aidlcRunEvents))[0]!.n;
    await seedAidlcDemo({});
    expect((await db.select({ n: count() }).from(aidlcRuns))[0]!.n).toBe(runs.length);
    expect((await db.select({ n: count() }).from(aidlcRunEvents))[0]!.n).toBe(events);
    expect((await db.select({ n: count() }).from(aidlcProjects))[0]!.n).toBe(2);
  });

  it("the demo works through the API: the Owner's Home has the G1 card, the Approver's the G2 card", async () => {
    await seedAidlcDemo({});
    const home = async (who: string) => ((await (await call("GET", "/v1/aidlc/home", { token: await signIn(who) })).json()) as { needsAction: { items: { gate: string }[] } }).needsAction.items.map((c) => c.gate);
    expect(await home("owen.halim")).toContain("g1");
    expect(await home("dimas.prakoso")).toContain("g2");
  });

  it("is refused in production", async () => {
    const e = await seedAidlcDemo({ NODE_ENV: "production" }).catch((x: unknown) => x);
    expect(String(e)).toMatch(/production/);
    expect((await db.select({ n: count() }).from(aidlcProjects))[0]!.n).toBe(0);
  });
});
