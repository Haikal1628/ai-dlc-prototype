// PRD 4.4: a member marks themselves away and lends their own roles for the period. The lent role decides like the
// lender's (PRD 0.78: a lent Product Owner role decides anyone's request); it ends with the period or early on request.
import { beforeEach, describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { buildReady, ciResult, decideG1, effectApplied, intakeDone, planReady, qaResult, triaged, withBaseline, withReviewSha, type RunState } from "@starterkit/shared/aidlc/run";
import { recordWith, requestRecord } from "@starterkit/shared/aidlc/store";
import { call } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { activity } from "../../../audit";
import { aidlcAway, aidlcDelegations, aidlcProjects, aidlcRuns } from "../../schema";
import { PgRunStore } from "../../store";
import { aidlcFixture } from "./fixture";

let f: Awaited<ReturnType<typeof aidlcFixture>>;
let projectId: string, otherProjectId: string;
beforeEach(async () => {
  f = await aidlcFixture();
  projectId = Bun.randomUUIDv7();
  otherProjectId = Bun.randomUUIDv7();
  await db.insert(aidlcProjects).values([
    { id: projectId, spaceId: f.spaceId, name: "Tasks app", repoPath: "tasks-app" },
    { id: otherProjectId, spaceId: f.otherSpaceId, name: "Other app", repoPath: "other-app" },
  ]);
});
// Route answers are read as loosely typed JSON in these tests.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = async (r: Response): Promise<any> => r.json();
const T = Date.now();
const M = { cost: 0.1, ms: 1000 };
const BASELINE = "a".repeat(64), SHA = "c".repeat(40), HEAD = "d".repeat(40);
const FULL = { title: "Export monthly report to CSV", text: "Admins download the monthly report as CSV." };

/** A run written the way the API writes one (requestRecord), its branch made, then moved on by the shared rules. */
async function place(n: number, move: (r: RunState) => RunState, o: { requester?: string; spaceId?: string; project?: string; source?: "simulation" | "live" | "recorded" } = {}) {
  const base = requestRecord({ id: n, ...FULL, requester: o.requester ?? f.ids.rina, at: T });
  const run = move(effectApplied(base.record.run, { kind: "start", sha: "b".repeat(40) }, T));
  const out = recordWith(base.record, run);
  await new PgRunStore({ spaceId: o.spaceId ?? f.spaceId, projectId: o.project ?? projectId, source: o.source }).create(out.record, [...base.events, ...out.events]);
  const [row] = await db.select({ id: aidlcRuns.id }).from(aidlcRuns).where(and(eq(aidlcRuns.projectId, o.project ?? projectId), eq(aidlcRuns.number, n)));
  return row!.id;
}
const atG1 = (r: RunState) => withBaseline(planReady(triaged(intakeDone(r, T), T), T, M), BASELINE);
const verified = (r: RunState) => {
  let x = decideG1(atG1(r), { person: f.ids.owen, role: "Owner" }, "approve", "", T)!;
  x = effectApplied(x, { kind: "lock", sha: HEAD }, T);
  return withReviewSha(qaResult(ciResult(buildReady(x, T, M), true, T, 500), "PASS", T, M), SHA);
};
const decide = (who: keyof typeof f.token, id: string, body: object) => call("POST", `${f.base}/runs/${id}/decisions`, { token: f.token[who], body });
const actions = async (action: string) => (await db.select().from(activity).where(eq(activity.action, action))).length;

const H = 3_600_000;
const away = (who: keyof typeof f.token, body: object) => call("POST", `${f.base}/away`, { token: f.token[who], body });
const period = (from = 0, to = 24) => ({ start: new Date(Date.now() + from * H).toISOString(), end: new Date(Date.now() + to * H).toISOString() });

describe("away and delegation (PRD 4.4)", () => {
  it("a member marks themselves away and lends a role; the delegate decides G2 with it; recorded", async () => {
    const g2 = await place(1, verified);
    expect((await decide("obi", g2, { gate: "g2", choice: "approve", reason: "", sha: SHA })).status).toBe(403);
    const r = await away("owen", { ...period(-1), delegations: [{ role: "Owner", to: f.ids.obi }] });
    expect(r.status).toBe(201);
    expect(await json(r)).toMatchObject({ userId: f.ids.owen, name: "Owen", endedEarlyAt: null, delegations: [{ role: "Owner", to: f.ids.obi, toName: "Obi" }] });
    expect(await actions("aidlc.away_set")).toBe(1);
    expect((await decide("obi", g2, { gate: "g2", choice: "approve", reason: "", sha: SHA })).status).toBe(200);
  });

  it("the away member stays in the pool and may still decide", async () => {
    const g2 = await place(1, verified);
    expect((await away("owen", { ...period(-1), delegations: [] })).status).toBe(201);
    expect((await decide("owen", g2, { gate: "g2", choice: "approve", reason: "", sha: SHA })).status).toBe(200);
  });

  it("Q17: a Member marks an away period; they still decide their own requests; another Member decides none of theirs", async () => {
    const g2 = await place(1, verified, { requester: f.ids.rina });
    expect((await away("rina", { ...period(-1), delegations: [] })).status).toBe(201);
    expect((await decide("dimas", g2, { gate: "g2", choice: "approve", reason: "", sha: SHA })).status).toBe(403);
    expect((await decide("rina", g2, { gate: "g2", choice: "approve", reason: "", sha: SHA })).status).toBe(200);
  });

  it("Q17: the Product Owner lends Owner to a Member, who decides anyone's request while it runs", async () => {
    const g2 = await place(1, verified, { requester: f.ids.rina });
    expect((await decide("dimas", g2, { gate: "g2", choice: "approve", reason: "", sha: SHA })).status).toBe(403);
    expect((await away("owen", { ...period(-1), delegations: [{ role: "Owner", to: f.ids.dimas }] })).status).toBe(201);
    expect((await decide("dimas", g2, { gate: "g2", choice: "approve", reason: "", sha: SHA })).status).toBe(200);
  });

  it("refuses a bad period, an overlap, a role not one's own, a role the delegate holds, a non-member delegate and a lent-on role, writing nothing", async () => {
    const bad = [
      ["dimas", { ...period(2, 1) }, /after/],
      ["dimas", { ...period(-48, -1) }, /after/],
      ["dimas", { ...period(), delegations: [{ role: "Owner", to: f.ids.obi }] }, /hold/],
      ["dimas", { ...period(), delegations: [{ role: "Member", to: f.ids.eko }] }, /already/],
      ["dimas", { ...period(), delegations: [{ role: "Member", to: f.ids.mira }] }, /member/],
      ["dimas", { ...period(), delegations: [{ role: "Member", to: f.ids.dimas }] }, /yourself/],
    ] as const;
    for (const [who, body, why] of bad) {
      const r = await away(who, body);
      expect([who, r.status]).toEqual([who, 400]);
      expect((await json(r)).error.message).toMatch(why);
    }
    expect((await away("mira", period())).status).toBe(403);
    // An old role name is no longer lent (Q17: two roles).
    expect((await away("dimas", { ...period(), delegations: [{ role: "Approver", to: f.ids.obi }] })).status).toBe(400);
    expect((await away("owen", { ...period(-1, 48), delegations: [{ role: "Owner", to: f.ids.obi }] })).status).toBe(201);
    expect((await away("owen", { ...period(24, 72) })).status).toBe(400);
    expect((await away("obi", { ...period(), delegations: [{ role: "Owner", to: f.ids.owen }] })).status).toBe(400);
    expect(await db.$count(aidlcAway)).toBe(1);
    expect(await db.$count(aidlcDelegations)).toBe(1);
    expect(await actions("aidlc.away_set")).toBe(1);
  });

  it("two away requests at once for one person: exactly one is kept", async () => {
    const both = await Promise.all([away("dimas", period()), away("dimas", period(1, 30))]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 400]);
    expect(await db.$count(aidlcAway)).toBe(1);
  });

  it("only the member ends their own away period early; the lent role ends with it; recorded; an ended one is 409", async () => {
    const g2 = await place(1, verified);
    const made = await json(await away("owen", { ...period(-1), delegations: [{ role: "Owner", to: f.ids.dimas }] }));
    const end = (who: keyof typeof f.token, id = made.id) => call("POST", `${f.base}/away/${id}/end`, { token: f.token[who] });
    expect((await end("dimas")).status).toBe(403);
    expect((await end("owen", Bun.randomUUIDv7())).status).toBe(404);
    expect((await end("owen", "nope")).status).toBe(404);
    const r = await end("owen");
    expect(r.status).toBe(200);
    expect((await json(r)).endedEarlyAt).not.toBeNull();
    expect((await end("owen")).status).toBe(409);
    expect(await actions("aidlc.away_end")).toBe(1);
    expect((await decide("dimas", g2, { gate: "g2", choice: "approve", reason: "", sha: SHA })).status).toBe(403);
  });

  it("lists the away periods not over yet to every member of the project, paged, in this space only", async () => {
    await away("dimas", { ...period(-1), delegations: [] });
    await away("eko", period(24, 48));
    const page = await json(await call("GET", `${f.base}/away?sort=start`, { token: f.token.obi }));
    expect(page.total).toBe(2);
    expect(page.items.map((a: { name: string }) => a.name)).toEqual(["Dimas", "Eko"]);
    expect((await call("GET", `/v1/spaces/${f.otherSpaceId}/aidlc/away`, { token: f.token.obi })).status).toBe(403);
    expect((await call("GET", `${f.base}/away?sort=name`, { token: f.token.obi })).status).toBe(400);
  });
});
