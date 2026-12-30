// The aidlc tables (DEC-066): forced row level security on every one, isolation between spaces through withSpace as the
// app role, and run events that never change once written.
import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { count, eq, inArray } from "drizzle-orm";
import { asAppRole } from "../../../../../test/helpers/app-role";
import { db } from "../../../../kernel/db";
import { tablesRls } from "../../../../../test/helpers/db";
import { spaces, withSpace } from "../../../spaces";
import { aidlcProjects, aidlcRunEvents, aidlcRuns } from "../../schema";

const A = Bun.randomUUIDv7(), B = Bun.randomUUIDv7(), U = Bun.randomUUIDv7();
const TABLES = ["aidlc_projects", "aidlc_runs", "aidlc_run_events", "aidlc_decisions", "aidlc_questions", "aidlc_artifacts", "aidlc_away", "aidlc_delegations", "aidlc_parts", "aidlc_activity", "aidlc_attachments", "aidlc_deploy_keys", "aidlc_designs", "aidlc_design_pictures"];
const runOf: Record<string, string> = {};

beforeAll(async () => {
  await db.transaction((tx) => asAppRole(tx));
  await db.insert(spaces).values([A, B].map((id) => ({ id, code: `aidlc-${id.slice(-8)}`, name: `AI-DLC ${id.slice(-4)}` })));
  for (const s of [A, B]) {
    const project = Bun.randomUUIDv7(), run = Bun.randomUUIDv7();
    runOf[s] = run;
    await db.insert(aidlcProjects).values({ id: project, spaceId: s, name: "Tasks app", repoPath: "/scratch/tasks" });
    await db.insert(aidlcRuns).values({ id: run, spaceId: s, projectId: project, number: 1, title: "Fix a label", requester: U, stage: "intake", seq: 1, record: { run: { id: 1 } } });
    await db.insert(aidlcRunEvents).values({ spaceId: s, runId: run, seq: 1, at: new Date(), event: { v: 2, run: 1, seq: 1, title: "Request sent" } });
  }
});
afterAll(async () => {
  await db.delete(spaces).where(inArray(spaces.id, [A, B]));
});

describe("aidlc tables", () => {
  it("every aidlc table has row level security enabled and forced", async () => {
    const rows = await tablesRls(TABLES);
    expect(rows.map((r) => r.relname).sort()).toEqual([...TABLES].sort());
    for (const r of rows) expect([r.relname, r.relrowsecurity, r.relforcerowsecurity]).toEqual([r.relname, true, true]);
  });

  it("the app role in space A sees A's project, run and events only", async () => {
    const seen = await withSpace({ spaceIds: [A], userId: U }, async (tx) => {
      await asAppRole(tx);
      const n = async (t: typeof aidlcRuns | typeof aidlcProjects | typeof aidlcRunEvents) => (await tx.select({ n: count() }).from(t))[0]!.n;
      return [await n(aidlcProjects), await n(aidlcRuns), await n(aidlcRunEvents)];
    });
    expect(seen).toEqual([1, 1, 1]);
  });

  it("a run event never changes once written", async () => {
    const err = await db.update(aidlcRunEvents).set({ seq: 2 }).where(eq(aidlcRunEvents.runId, runOf[A]!)).catch((e) => e);
    expect(String((err as { cause?: Error }).cause?.message ?? err)).toMatch(/append-only/);
  });

  it("a project's agents are only Architect, Designer and Security: a retired role (BusinessAnalyst) is refused", async () => {
    const bad = await db.insert(aidlcProjects).values({ id: Bun.randomUUIDv7(), spaceId: A, name: "Retired", repoPath: "/x", agentRoles: ["BusinessAnalyst"] }).catch((e) => e);
    expect(bad).toBeInstanceOf(Error);
    expect(JSON.stringify((bad as { cause?: unknown }).cause ?? bad)).toContain("aidlc_projects_agent_roles");
  });

  it("one AI-DLC project per space", async () => {
    const dup = await db.insert(aidlcProjects).values({ id: Bun.randomUUIDv7(), spaceId: A, name: "Second", repoPath: "/x" }).catch((e) => e);
    expect(dup).toBeInstanceOf(Error);
  });
});
