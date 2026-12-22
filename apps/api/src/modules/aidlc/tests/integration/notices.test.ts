// F-A12 (PRD 12.4, Q28): what tells a person at once, in the app and by email: a decision waiting for them, a parked run,
// Stop AI. Only who may act on it, never the one who caused it, once however often a job retries. The run is moved
// through PgRunStore, as the worker and the decision route do.
import { beforeEach, describe, expect, it, setDefaultTimeout } from "bun:test";
import { and, eq } from "drizzle-orm";
import type { NotificationDto } from "@starterkit/shared/contracts/notifications";
import type { Page } from "@starterkit/shared/contracts/common";
import type { LogEv, RunState } from "@starterkit/shared/aidlc/run";
import { recordWith, requestRecord, type RunRecord } from "@starterkit/shared/aidlc/store";
import { call } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { clearMail, sentMail } from "../../../../kernel/mailer";
import { fanoutNotification, notificationDeliveries, notificationEvents as events, notificationItems, registerNotifications, sendEmail } from "../../../notifications";
import { spaceMembers, spaces } from "../../../spaces";
import { users } from "../../../users";
import { aidlcNotifications } from "../../notifications";
import { aidlcMemberFlags, aidlcOrg, aidlcProjects, aidlcRuns } from "../../schema";
import { PgRunStore } from "../../store";
import { aidlcFixture, onlyAnaIsAdmin, type Person } from "./fixture";

setDefaultTimeout(60_000);
registerNotifications(aidlcNotifications);
let f: Awaited<ReturnType<typeof aidlcFixture>>, projectId: string, n: number;
beforeEach(async () => {
  f = await aidlcFixture();
  await onlyAnaIsAdmin(f.ids.ana);
  await db.delete(aidlcOrg);
  clearMail();
  n = 0;
  projectId = Bun.randomUUIDv7();
  await db.insert(aidlcProjects).values({ id: projectId, spaceId: f.spaceId, name: "Tasks app", repoPath: "notices/none" });
});

const T0 = Date.now() - 3_600_000;
const store = () => new PgRunStore({ spaceId: f.spaceId, projectId });
async function request(by: Person = "rina", at = T0) {
  const out = requestRecord({ id: ++n, title: "Add a due date", text: "Show when a task is due.", requester: f.ids[by], at });
  await store().create(out.record, out.events);
  const [row] = await db.select({ id: aidlcRuns.id }).from(aidlcRuns).where(and(eq(aidlcRuns.projectId, projectId), eq(aidlcRuns.number, n)));
  return { id: row!.id, number: n };
}
/** The run saved at `stage`, entered `at`, as a step or a decision (`person`) leaves it. */
async function move(number: number, set: Partial<RunState> & { stage: RunState["stage"] }, o: { person?: Person; title?: string; at?: number } = {}) {
  const rec = (await store().load(number)) as RunRecord, at = o.at ?? T0 + rec.seq * 1000;
  const line: LogEv = { actor: o.person ? "Owner" : "Orchestrator", ...(o.person ? { person: f.ids[o.person] } : {}), title: o.title ?? "Triage: full path, risk Low", text: "Moved.", at };
  const out = recordWith(rec, { ...rec.run, applying: null, at, ...set, log: [...rec.run.log, line] });
  await store().save(out.record, out.events, rec.seq);
  return { rec, out };
}
const sent = (type: string, subject?: string) => db.select().from(events).where(and(eq(events.type, type), subject ? eq(events.subjectId, subject) : undefined)).orderBy(events.id);
const waits = (id: string) => sent("aidlc.decision_waiting", id);
const who = (ids: string[]) => (Object.keys(f.ids) as Person[]).filter((p) => ids.includes(f.ids[p])).sort();
const fan = async (e: { id: string; spaceId: string | null }) => fanoutNotification(db, { eventId: e.id, spaceId: e.spaceId });
const got = async (eventId: string) => who((await db.select({ id: notificationItems.recipientId }).from(notificationItems).where(eq(notificationItems.eventId, eventId))).map((x) => x.id));
const inbox = async (p: Person) => ((await (await call("GET", "/v1/notifications", { token: f.token[p] })).json()) as Page<NotificationDto>).items;
const stop = (token: string, on = true) => call("POST", `${f.base}/project/kill`, { token, body: { on, reason: "Wrong files." } });

describe("a decision waiting", () => {
  it.each([
    ["g1", "g1", "rina", ["ana", "owen", "rina"]],
    ["verified", "g2", "rina", ["ana", "owen", "rina"]],
    ["g3", "g3", "rina", ["ana", "owen", "rina"]],
    // Obi may not approve his own requests: the Product Owner and the Admin decide them.
    ["g1", "g1", "obi", ["ana", "owen"]],
    ["verified", "g2", "obi", ["ana", "owen"]],
    ["g3", "g3", "obi", ["ana", "owen"]],
  ] as const)("%s (%s) of a request of %s tells exactly who may decide it: %p %p", async (stage, gate, by, people) => {
    const run = await request(by);
    await move(run.number, { stage });
    const [e, ...rest] = await waits(run.id);
    expect(rest).toHaveLength(0);
    expect(who(e!.recipientIds)).toEqual([...people]);
    expect(e!.recipientIds).toHaveLength(people.length);
    expect(e!.eventKey).toContain(`:${gate}:`);
    // Every one of them sees it in the inbox: the app's Admin too, who has no row in the space.
    await fan(e!);
    expect(await got(e!.id)).toEqual([...people]);
    const [item] = await inbox("ana");
    expect(item).toMatchObject({ category: "action_required", href: `/aidlc/requests/${run.id}`, body: "#1 Add a due date, in Tasks app." });
    expect(await inbox("dimas")).toHaveLength(0);
  });

  it("an agent's question and a parked run tell exactly the people Decisions lists them for", async () => {
    for (const set of [{ stage: "needsInput", question: { text: "Which date?", options: ["Due", "Start"], blocking: true } }, { stage: "parked", parkCause: "ciLimit", from: "ci" }, { stage: "parked", parkCause: "repoMissing", from: "planning" }] as const) {
      const run = await request();
      await move(run.number, set as never);
      const [e] = await waits(run.id);
      const listed: Person[] = [];
      for (const p of Object.keys(f.ids) as Person[]) {
        const r = await call("GET", "/v1/aidlc/decisions?tab=waitingForMe&pageSize=100", { token: f.token[p] });
        if (r.status === 200 && ((await r.json()) as { items: { runId: string }[] }).items.some((x) => x.runId === run.id)) listed.push(p);
      }
      expect(listed.length).toBeGreaterThan(0);
      expect(who(e!.recipientIds)).toEqual(listed.sort());
    }
  });

  it("a run that parks with a decision's effect still pending is told too", async () => {
    const run = await request();
    await move(run.number, { stage: "parked", parkCause: "liveOff", from: "verified", applying: { kind: "merge", sha: "a", by: f.ids.rina } });
    expect(who((await waits(run.id))[0]!.recipientIds)).toEqual(["ana"]);
  });

  it("nobody is told about their own action", async () => {
    const run = await request();
    await move(run.number, { stage: "verified" });
    await move(run.number, { stage: "parked", parkCause: "ciLimit", from: "building" }, { person: "owen", title: "G2: rework requested" });
    expect(who((await waits(run.id))[1]!.recipientIds)).toEqual(["ana"]);
  });

  it("an inactive or removed member gets nothing, before or after it was sent", async () => {
    await db.update(users).set({ isActive: false }).where(eq(users.id, f.ids.owen));
    const a = await request();
    await move(a.number, { stage: "g1" });
    expect(who((await waits(a.id))[0]!.recipientIds)).toEqual(["ana", "rina"]);
    const [e] = await waits(a.id);
    await db.delete(spaceMembers).where(and(eq(spaceMembers.spaceId, f.spaceId), eq(spaceMembers.userId, f.ids.rina)));
    await fan(e!);
    expect(await got(e!.id)).toEqual(["ana"]);
  });

  it("someone who lost the right to decide, or a decision taken meanwhile: not delivered", async () => {
    const a = await request();
    await move(a.number, { stage: "g1" });
    await db.insert(aidlcMemberFlags).values({ spaceId: f.spaceId, userId: f.ids.rina, canRequest: true, canApproveOwn: false });
    const [e] = await waits(a.id);
    await fan(e!);
    expect(await got(e!.id)).toEqual(["ana", "owen"]);
    const b = await request("dimas");
    await move(b.number, { stage: "g1" });
    await move(b.number, { stage: "building" });
    await fan((await waits(b.id))[0]!);
    expect(await got((await waits(b.id))[0]!.id)).toEqual([]);
  });

  it("another space's Product Owner is not told and sees nothing", async () => {
    await db.insert(spaceMembers).values({ spaceId: f.otherSpaceId, userId: f.ids.mira, role: "aidlc_owner" });
    const run = await request();
    await move(run.number, { stage: "g1" });
    const [e] = await waits(run.id);
    await fan(e!);
    expect(e!.recipientIds).not.toContain(f.ids.mira);
    expect(await inbox("mira")).toHaveLength(0);
    const [item] = await inbox("owen");
    expect((await call("GET", `/v1/notifications/${item!.id}`, { token: f.token.mira })).status).toBe(404);
  });

  it("one wait is one notification: a retried save, a note while it waits and a fanout run twice; a new wait is a new one", async () => {
    const run = await request();
    const { rec, out } = await move(run.number, { stage: "g1" });
    expect(await store().save(out.record, out.events, rec.seq).catch((e: Error) => e.name)).toBe("StaleWrite");
    const at = ((await store().load(run.number)) as RunRecord).run.at;
    await move(run.number, { stage: "g1", at }, { title: "Same files as another run" });
    const [e, ...more] = await waits(run.id);
    expect(more).toHaveLength(0);
    await Promise.all([fan(e!), fan(e!)]);
    expect(await got(e!.id)).toEqual(["ana", "owen", "rina"]);
    expect(await db.select().from(notificationDeliveries).where(eq(notificationDeliveries.eventId, e!.id))).toHaveLength(3);
    await move(run.number, { stage: "planning" });
    await move(run.number, { stage: "g1" });
    expect(await waits(run.id)).toHaveLength(2);
  });

  it("the save and its notification commit together", async () => {
    const run = await request();
    const rec = (await store().load(run.number)) as RunRecord;
    const out = recordWith(rec, { ...rec.run, applying: null, stage: "g1", at: T0 + 9, log: [...rec.run.log, { actor: "Orchestrator", title: "Waiting for G1", text: "", at: T0 + 9 }] });
    await db.transaction(async (tx) => {
      await new PgRunStore({ spaceId: f.spaceId, projectId, on: tx }).save(out.record, out.events, rec.seq);
      throw new Error("undo");
    }).catch((e: Error) => expect(e.message).toBe("undo"));
    expect(await waits(run.id)).toHaveLength(0);
  });

  it("a gate past its time tells the app's Admins once (gate_overdue) and, parked, the others who may decide", async () => {
    const run = await request();
    await move(run.number, { stage: "verified" });
    const at = ((await store().load(run.number)) as RunRecord).run.at;
    await move(run.number, { stage: "verified", at, escalated: true }, { title: "G2 escalated", at: at + 5 });
    await move(run.number, { stage: "parked", parkCause: "g2Timeout", from: "verified", escalated: true }, { title: "Run parked" });
    const overdue = await sent("aidlc.gate_overdue", run.id);
    expect(overdue.map((e) => e.eventKey.split(":")[1])).toEqual(["escalated", "parked"]);
    await fan(overdue[1]!);
    expect(await got(overdue[1]!.id)).toEqual(["ana"]);
    const all = await waits(run.id);
    expect(all).toHaveLength(2);
    expect(who(all[1]!.recipientIds)).toEqual(["owen"]);
  });

  it("an archived space tells nobody", async () => {
    const run = await request();
    await db.update(spaces).set({ status: "archived" }).where(eq(spaces.id, f.spaceId));
    await move(run.number, { stage: "g1" });
    expect((await waits(run.id))[0]!.recipientIds).toEqual([]);
  });
});

describe("Stop AI", () => {
  it("one project: everyone in it but who stopped it, once; the lift is not told at once; a run it parks is not told again", async () => {
    const run = await request();
    expect((await stop(f.token.owen)).status).toBe(200);
    expect((await stop(f.token.owen)).status).toBe(200);
    const [e, ...rest] = await sent("aidlc.ai_stopped");
    expect(rest).toHaveLength(0);
    expect(who(e!.recipientIds)).toEqual(["ana", "dimas", "eko", "obi", "reza", "rina"]);
    await fan(e!);
    expect(await got(e!.id)).toEqual(["ana", "dimas", "eko", "obi", "reza", "rina"]);
    expect((await inbox("dimas"))[0]).toMatchObject({ title: "AI stopped in your project", body: "Owen stopped AI in Tasks app. Runs pause where they are and nothing is lost.", href: `/aidlc/projects/${projectId}` });
    await move(run.number, { stage: "parked", parkCause: "killSwitch", from: "planning" });
    expect(await waits(run.id)).toHaveLength(0);
    expect((await stop(f.token.owen, false)).status).toBe(200);
    expect(await sent("aidlc.ai_stopped")).toHaveLength(1);
  });

  it("every project: one notification per person, only whose projects are stopped, and not who stopped it", async () => {
    await db.insert(aidlcProjects).values({ id: Bun.randomUUIDv7(), spaceId: f.otherSpaceId, name: "Other app", repoPath: "notices/other" });
    await db.insert(spaceMembers).values({ spaceId: f.otherSpaceId, userId: f.ids.rina, role: "aidlc_member" });
    expect((await call("POST", "/v1/aidlc/kill", { token: f.token.ana, body: { on: true, reason: "Stop." } })).status).toBe(200);
    const [e, ...rest] = await sent("aidlc.ai_stopped_everywhere");
    expect(rest).toHaveLength(0);
    // Mira holds no AI-DLC role; Ana pressed it.
    expect(who(e!.recipientIds)).toEqual(["dimas", "eko", "obi", "owen", "reza", "rina"]);
    await fan(e!);
    expect((await inbox("rina")).map((x) => x.title)).toEqual(["AI stopped in every project"]);
    expect(await inbox("mira")).toHaveLength(0);
  });

  it("turned on again before it was delivered: nothing to tell", async () => {
    await stop(f.token.owen);
    await stop(f.token.owen, false);
    const [e] = await sent("aidlc.ai_stopped");
    await fan(e!);
    expect(await got(e!.id)).toEqual([]);
  });
});

describe("by email", () => {
  const mailAll = async (eventId: string) => {
    for (const d of await db.select().from(notificationDeliveries).where(eq(notificationDeliveries.eventId, eventId))) await sendEmail(db, { deliveryId: d.id, spaceId: d.spaceId });
  };
  it("a plain sentence and a link to the run, once each; none for who turned email off, who still has it in the app", async () => {
    const pref = (await (await call("GET", "/v1/notifications/preferences", { token: f.token.owen })).json()) as Record<string, unknown>;
    expect((await call("PUT", "/v1/notifications/preferences", { token: f.token.owen, body: { ...pref, email: false } })).status).toBe(200);
    const run = await request();
    await move(run.number, { stage: "g1" });
    const [e] = await waits(run.id);
    await fan(e!);
    await mailAll(e!.id);
    await mailAll(e!.id);
    expect(sentMail().map((m) => m.to).sort()).toEqual(["ana@example.test", "rina@example.test"]);
    const m = sentMail()[0]!;
    expect(m.subject).toBe("A plan waits for your approval");
    expect(m.text).toMatch(new RegExp(`^#1 Add a due date, in Tasks app\\.\\n\\nOpen it in the app: https?://[^ ]+/aidlc/requests/${run.id}\\n$`));
    expect(await got(e!.id)).toContain("owen");
  });
  it("a decision taken before the email went out: no email", async () => {
    const run = await request();
    await move(run.number, { stage: "g1" });
    const [e] = await waits(run.id);
    await fan(e!);
    await move(run.number, { stage: "building" });
    await mailAll(e!.id);
    expect(sentMail()).toHaveLength(0);
    expect(new Set((await db.select({ s: notificationDeliveries.status }).from(notificationDeliveries).where(eq(notificationDeliveries.eventId, e!.id))).map((x) => x.s))).toEqual(new Set(["suppressed"]));
  });
});

it("no type is left without a rule for the app's Admin, and the obsolete cost notice still reads", () => {
  expect(aidlcNotifications.map((d) => d.type).sort()).toEqual(["aidlc.ai_stopped", "aidlc.ai_stopped_everywhere", "aidlc.daily_digest", "aidlc.decision_waiting", "aidlc.gate_overdue", "aidlc.run_cost_over_cap", "aidlc.step_failed"]);
  expect(aidlcNotifications.every((d) => d.spaces)).toBe(true);
  const mailed = aidlcNotifications.filter((d) => d.email).map((d) => d.type).sort();
  expect(mailed).toEqual(["aidlc.ai_stopped", "aidlc.ai_stopped_everywhere", "aidlc.daily_digest", "aidlc.decision_waiting", "aidlc.gate_overdue"]);
});
