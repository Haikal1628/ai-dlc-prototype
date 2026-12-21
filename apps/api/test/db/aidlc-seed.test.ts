// The AI-DLC demo (WB 6, design ruling): fictional people and a fictional company in two spaces, one project in each
// (each with a Product Owner, the one team rule since PRD 0.78), simulated runs in every state with their
// costs marked illustrative, and one recorded E3 run from its event log. Refused in production, once only.
import { beforeEach, describe, expect, it } from "bun:test";
import { count, eq, inArray } from "drizzle-orm";
import { parseTitle } from "@starterkit/shared/aidlc/event-titles";
import { projectProblem } from "@starterkit/shared/aidlc/members";
import { projectFrom } from "@starterkit/shared/aidlc/space-roles";
import { AIDLC_DEMO, ILLUSTRATIVE, seedAidlcDemo } from "../../src/db/seed/aidlc";
import { db } from "../../src/kernel/db";
import { aidlcArtifacts, aidlcDecisions, aidlcProjects, aidlcRunEvents, aidlcRuns } from "../../src/modules/aidlc";
import { spaceMembers, spaces } from "../../src/modules/spaces";
import { users } from "../../src/modules/users";
import { call, resetData, signIn } from "../helpers/app";

beforeEach(resetData);
type Rec = { run: { stage: string; parkCause?: string | null; log: { title: string; text: string }[] } };

describe("seedAidlcDemo", () => {
  it("two spaces of a fictional company, every AI-DLC role held; both projects meet the team rule (PRD 0.78: one Product Owner)", async () => {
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
      problems[s.code] = projectProblem(projectFrom([...byUser].map(([userId, r]) => ({ userId, roles: r }))));
    }
    expect(problems["aidlc-demo-tasks"]).toBeNull();
    expect(problems["aidlc-demo-invoices"]).toBeNull();
  });

  it("simulated runs in every state, costs marked illustrative; one recorded E3 run; a second seed adds nothing", async () => {
    await seedAidlcDemo({});
    const runs = await db.select().from(aidlcRuns);
    const simulated = runs.filter((r) => r.source === "simulation");
    const states = new Set(simulated.map((r) => ((r.record as Rec).run.parkCause ? `parked:${(r.record as Rec).run.parkCause}` : r.stage)));
    for (const s of ["intake", "building", "g1", "needsInput", "verified", "merged", "parked:repoMissing", "rejected", "killed"]) expect(states.has(s), s).toBe(true);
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

  it("the recorded run's log has the same sha256 on every platform (the file is checked out with LF)", async () => {
    await seedAidlcDemo({});
    const [art] = await db.select().from(aidlcArtifacts);
    expect(art).toMatchObject({ kind: "events", path: ".aidlc/runs/1/events.jsonl", sha256: "b1f030ea2b0d2f24cd4e95c3c5f3cf0430aca264e51315477a6da4bd0282f145" });
  });

  it("every event title of the seeded runs, the E3 log (schema v1) included, is a known title the web can word", async () => {
    await seedAidlcDemo();
    const titles = [...new Set((await db.select({ event: aidlcRunEvents.event }).from(aidlcRunEvents)).map((r) => (r.event as { title: string }).title))];
    expect(titles.length).toBeGreaterThan(10);
    expect(titles.filter((t) => !parseTitle(t))).toEqual([]);
  });

  it("every seeded G1, G2 or kill decision event has its decision row: person, role, what it was bound to, escalation", async () => {
    await seedAidlcDemo({});
    const events = (await db.select().from(aidlcRunEvents)).filter((e) => {
      const ev = e.event as { kind: string; title: string };
      return ev.kind === "decision" && /^(G1 |G2 |Kill switch$)/.test(ev.title);
    });
    const simulated = new Set((await db.select({ id: aidlcRuns.id }).from(aidlcRuns).where(eq(aidlcRuns.source, "simulation"))).map((r) => r.id));
    const seeded = events.filter((e) => simulated.has(e.runId));
    expect(seeded.length).toBe(3);
    const rows = await db.select().from(aidlcDecisions);
    expect(rows).toHaveLength(seeded.length);
    for (const e of seeded) {
      const ev = e.event as { title: string; person: string; viaEscalation?: boolean };
      const row = rows.find((x) => x.runId === e.runId && x.seq === e.seq);
      expect(row, ev.title).toBeDefined();
      const gate = ev.title.startsWith("G1") ? "g1" : ev.title.startsWith("G2") ? "g2" : "kill";
      expect(row).toMatchObject({ gate, personId: ev.person, viaEscalation: ev.viaEscalation === true });
      if (gate === "kill") expect(row!.role).toBe("Admin");
      else {
        expect(row!.role).toBe("Approver");
        expect(row!.boundTo).toMatch(/^[0-9a-f]{40}$/);
      }
    }
    expect(rows.map((x) => x.choice).sort()).toEqual(["approve", "kill", "reject"]);
  });

  it("the demo works through the API (PRD 0.78): the requester's and the Owner's Home have the cards; a Member's has none of others'", async () => {
    await seedAidlcDemo({});
    const home = async (who: string) => ((await (await call("GET", "/v1/aidlc/home", { token: await signIn(who) })).json()) as { needsAction: { items: { gate: string }[] } }).needsAction.items.map((c) => c.gate);
    expect(await home("owen.halim")).toContain("g1");
    expect(await home("owen.halim")).toContain("g2");
    expect(await home("rina.saputri")).toEqual(expect.arrayContaining(["g1", "g2"]));
    expect(await home("dimas.prakoso")).not.toContain("g2");
  });

  it("is refused in production", async () => {
    const e = await seedAidlcDemo({ NODE_ENV: "production" }).catch((x: unknown) => x);
    expect(String(e)).toMatch(/production/);
    expect((await db.select({ n: count() }).from(aidlcProjects))[0]!.n).toBe(0);
  });
});
