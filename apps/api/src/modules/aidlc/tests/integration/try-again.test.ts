// An app nobody had built or tried, because its tools were not on this computer: who may approve it and how, who may have it checked
// again, what is written down, and that a request whose change is in the app's code already is open again then.
import { beforeEach, describe, expect, it, setDefaultTimeout } from "bun:test";
import { and, eq } from "drizzle-orm";
import type { RunState } from "@starterkit/shared/aidlc/run";
import { recordWith, requestRecord, type RunRecord } from "@starterkit/shared/aidlc/store";
import { call } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { activity } from "../../../audit";
import { aidlcDecisions, aidlcProjects, aidlcRuns } from "../../schema";
import { PgRunStore } from "../../store";
import { aidlcFixture } from "./fixture";

// Making the test data takes longer than bun's 5 s on a busy laptop.
setDefaultTimeout(120_000);
let f: Awaited<ReturnType<typeof aidlcFixture>>;
let projectId: string;
beforeEach(async () => {
  f = await aidlcFixture();
  projectId = Bun.randomUUIDv7();
  await db.insert(aidlcProjects).values({ id: projectId, spaceId: f.spaceId, name: "Jobs app", repoPath: "jobs-app" });
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = async (r: Response): Promise<any> => r.json();
type Who = keyof typeof f.token;
const T = Date.now() - 100_000, SHA = "c".repeat(40), NONE = { kind: "flutter" as const, missing: ["Flutter"] };
async function place(n: number, extra: Partial<RunState>) {
  const base = requestRecord({ id: n, title: `Change ${n}`, text: "t", requester: f.ids.rina, at: T });
  const out = recordWith(base.record, { ...base.record.run, stage: "verified", verdict: "PASS", reviewSha: SHA, applying: null, at: T, untried: NONE, ...extra } as RunState);
  await new PgRunStore({ spaceId: f.spaceId, projectId }).create(out.record, [...base.events, ...out.events]);
  const [row] = await db.select({ id: aidlcRuns.id }).from(aidlcRuns).where(and(eq(aidlcRuns.projectId, projectId), eq(aidlcRuns.number, n)));
  return row!.id;
}
const again = (who: Who, id: string, body: object = { reason: "" }) => call("POST", `${f.base}/runs/${id}/try-again`, { token: f.token[who], body });
const approve = (who: Who, id: string, more: object = {}) => call("POST", `${f.base}/runs/${id}/decisions`, { token: f.token[who], body: { gate: "g2", choice: "approve", reason: "", sha: SHA, ...more } });
const detail = async (who: Who, id: string) => json(await call("GET", `${f.base}/runs/${id}`, { token: f.token[who] }));
const record = async (id: string) => (await db.select({ r: aidlcRuns.record }).from(aidlcRuns).where(eq(aidlcRuns.id, id)))[0]!.r as RunRecord;

describe("an app nobody has tried", () => {
  it("is approved only by who says they know it, and the log keeps that", async () => {
    const id = await place(1, {});
    const no = await approve("rina", id);
    expect([no.status, (await json(no)).error.message]).toEqual([409, "Nobody has built or tried this app. Confirm that you know this, then approve."]);
    expect((await approve("rina", id, { untriedRead: false })).status).toBe(400);
    expect((await approve("rina", id, { untriedRead: true })).status).toBe(200);
    const { run } = await record(id);
    expect([run.applying, run.log.at(-1)!.text]).toEqual([{ kind: "merge", sha: SHA, by: f.ids.rina, untried: true }, expect.stringContaining("Approved knowing that nobody has built or tried the app. Not on this computer: Flutter.")]);
  });
  it("is checked again before or after the approval, by whoever gives it; written down", async () => {
    for (const [n, stage] of [[1, "verified"], [2, "merged"]] as const) {
      const id = await place(n, { stage });
      expect((await detail("rina", id)).viewer.tryAgain).toBe(true);
      const r = await again("rina", id, { reason: "Flutter is here." });
      expect([r.status, (await json(r)).stage]).toEqual([200, "ci"]);
      expect((await record(id)).run).toMatchObject({ stage: "ci", verdict: null, again: { stage, sha: SHA, verdict: "PASS" } });
      expect((await detail("rina", id)).viewer.tryAgain).toBe(false);
      expect((await json(await again("rina", id))).error.reason.key).toBe("refusal.tryAgainNotNow");
    }
    expect((await db.select().from(aidlcDecisions)).map((d) => [d.gate, d.choice, d.boundTo, d.reason])).toEqual(Array(2).fill(["g2", "checkAgain", SHA, "Flutter is here."]));
    expect((await db.select().from(activity).where(eq(activity.action, "aidlc.try_again"))).map((a) => a.after)).toEqual(Array(2).fill({ role: "Approver", boundTo: SHA, reason: "Flutter is here." }));
  });
  it("refused: an app that was tried, somebody without that seat, nobody signed in, a body with more in it, an unknown request", async () => {
    const tried = await place(1, { untried: undefined }), id = await place(2, {}), before = (await record(id)).seq;
    expect([(await detail("rina", tried)).viewer.tryAgain, (await again("rina", tried)).status]).toEqual([false, 409]);
    const others: [Who, number][] = [];
    for (const w of Object.keys(f.token) as Who[]) if (!((await detail(w, id)).viewer?.tryAgain)) others.push([w, (await again(w, id)).status]);
    expect(others.length).toBeGreaterThan(0);
    expect(others.filter(([, status]) => status !== 403 && status !== 404)).toEqual([]);
    expect((await call("POST", `${f.base}/runs/${id}/try-again`, { body: { reason: "" } })).status).toBe(401);
    expect([(await again("rina", id, { reason: "", x: 1 })).status, (await again("rina", Bun.randomUUIDv7())).status, (await again("rina", "x")).status]).toEqual([400, 404, 404]);
    expect((await record(id)).seq).toBe(before);
  });
});
