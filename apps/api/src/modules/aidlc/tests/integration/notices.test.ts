// F-A12 (PRD 12.4, Q28): what tells a person at once, in the app and by email: a decision waiting for them, a parked run,
// Stop AI. Only who may act on it, never the one who caused it, once however often a job retries. The run is moved
// through PgRunStore, as the worker and the decision route do; the worker's sweep then reads what is stored. Nothing of it
// may stop, delay or undo Stop AI or a run's save.
import { afterEach, beforeEach, describe, expect, it, setDefaultTimeout, spyOn } from "bun:test";
import { and, eq, sql } from "drizzle-orm";
import type { NotificationDto } from "@starterkit/shared/contracts/notifications";
import type { Page } from "@starterkit/shared/contracts/common";
import type { LogEv, RunState } from "@starterkit/shared/aidlc/run";
import { recordWith, requestRecord, type RunRecord } from "@starterkit/shared/aidlc/store";
import { call } from "../../../../../test/helpers/app";
import { holdTx } from "../../../../../test/helpers/db";
import { db } from "../../../../kernel/db";
import { boss } from "../../../../kernel/jobs";
import { clearMail, sentMail } from "../../../../kernel/mailer";
import { fanoutNotification, notificationDeliveries, notificationEvents as events, notificationItems, registerNotifications, sendEmail } from "../../../notifications";
import { roles, userRoles } from "../../../rbac";
import { spaceMembers, spaces } from "../../../spaces";
import { users } from "../../../users";
import { sweepNotices } from "../../notice-sweep";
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
/** What was sent, after the worker looked. */
const sent = async (type: string, subject?: string) => { await sweepNotices(db); return stored(type, subject); };
const stored = (type: string, subject?: string) => db.select().from(events).where(and(eq(events.type, type), subject ? eq(events.subjectId, subject) : undefined)).orderBy(events.id);
const waits = (id: string) => sent("aidlc.decision_waiting", id);
const who = (ids: string[]) => (Object.keys(f.ids) as Person[]).filter((p) => ids.includes(f.ids[p])).sort();
const fan = async (e: { id: string; spaceId: string | null }) => fanoutNotification(db, { eventId: e.id, spaceId: e.spaceId });
const got = async (eventId: string) => who((await db.select({ id: notificationItems.recipientId }).from(notificationItems).where(eq(notificationItems.eventId, eventId))).map((x) => x.id));
const inbox = async (p: Person) => ((await (await call("GET", "/v1/notifications", { token: f.token[p] })).json()) as Page<NotificationDto>).items;
const stopAll = (on = true) => call("POST", "/v1/aidlc/kill", { token: f.token.ana, body: { on, reason: "Stop." } });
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
    expect(who((await waits(run.id))[0]!.recipientIds)).toEqual(["ana"]);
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
    const [e] = await waits(a.id);
    expect(who(e!.recipientIds)).toEqual(["ana", "owen", "rina"]);
    await db.insert(aidlcMemberFlags).values({ spaceId: f.spaceId, userId: f.ids.rina, canRequest: true, canApproveOwn: false });
    await fan(e!);
    expect(await got(e!.id)).toEqual(["ana", "owen"]);
    const b = await request("dimas");
    await move(b.number, { stage: "g1" });
    await sweepNotices(db);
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
    await Promise.all([sweepNotices(db), sweepNotices(db)]);
    expect(await waits(run.id)).toHaveLength(1);
    await move(run.number, { stage: "planning" });
    await move(run.number, { stage: "g1" });
    expect(await waits(run.id)).toHaveLength(2);
  });

  it("a save that is undone tells nobody", async () => {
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
    await sweepNotices(db);
    const at = ((await store().load(run.number)) as RunRecord).run.at;
    await move(run.number, { stage: "verified", at, escalated: true }, { title: "G2 escalated", at: at + 5 });
    await sweepNotices(db);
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
    expect(await waits(run.id)).toEqual([]);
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
    expect((await stopAll()).status).toBe(200);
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
    const [e] = await sent("aidlc.ai_stopped");
    await stop(f.token.owen, false);
    await fan(e!);
    expect(await got(e!.id)).toEqual([]);
    await stopAll();
    const [all] = await sent("aidlc.ai_stopped_everywhere");
    await stopAll(false);
    await fan(all!);
    expect(await got(all!.id)).toEqual([]);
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
  expect(aidlcNotifications.map((d) => d.type).sort()).toEqual(["aidlc.ai_stopped", "aidlc.ai_stopped_everywhere", "aidlc.daily_digest", "aidlc.decision_waiting", "aidlc.gate_overdue", "aidlc.run_cost_over_cap", "aidlc.runs_waiting", "aidlc.step_failed"]);
  expect(aidlcNotifications.every((d) => d.spaces)).toBe(true);
  const mailed = aidlcNotifications.filter((d) => d.email).map((d) => d.type).sort();
  expect(mailed).toEqual(["aidlc.ai_stopped", "aidlc.ai_stopped_everywhere", "aidlc.daily_digest", "aidlc.decision_waiting", "aidlc.gate_overdue", "aidlc.runs_waiting"]);
});

/** Every notice breaks: its audience throws, or the queue is down. */
const BROKEN = {
  "an audience that throws": () => {
    const was = aidlcNotifications.map((d) => [d, d.audience] as const);
    for (const d of aidlcNotifications) d.audience = async () => { throw new Error("broken"); };
    return () => { for (const [d, a] of was) d.audience = a; };
  },
  "a queue that is down": async () => {
    const spy = spyOn(await boss(), "send").mockImplementation((async () => { throw new Error("down"); }) as never);
    return () => spy.mockRestore();
  },
};
describe.each(Object.keys(BROKEN) as (keyof typeof BROKEN)[])("%s", (how) => {
  let mend: () => void = () => {};
  afterEach(() => mend());
  it("stops neither switch, on or off, nor a run's save, and the notice is made on a later look", async () => {
    const run = await request();
    mend = await BROKEN[how]();
    expect((await stop(f.token.owen)).status).toBe(200);
    expect((await stopAll()).status).toBe(200);
    await move(run.number, { stage: "g1" });
    await sweepNotices(db);
    const [x] = await db.select().from(aidlcProjects).where(eq(aidlcProjects.id, projectId));
    expect(x!.killedAt).not.toBeNull();
    expect((await db.select().from(aidlcOrg))[0]!.killedAt).not.toBeNull();
    expect((await store().load(run.number))!.run.stage).toBe("g1");
    expect(await db.select().from(events)).toHaveLength(0);
    mend();
    await sweepNotices(db);
    expect((await db.select({ t: events.type }).from(events)).map((e) => e.t).sort()).toEqual(["aidlc.ai_stopped", "aidlc.ai_stopped_everywhere", "aidlc.decision_waiting"]);
    mend = await BROKEN[how]();
    expect((await stop(f.token.owen, false)).status).toBe(200);
    expect((await stopAll(false)).status).toBe(200);
  });
});
it("the switches and a run's save never touch a notification: they go through while its tables are locked", async () => {
  const run = await request();
  const hold = await holdTx((tx) => tx.execute(sql`lock table notification_events, notification_items in access exclusive mode`));
  try {
    await move(run.number, { stage: "g1" });
    expect((await stop(f.token.owen)).status).toBe(200);
    expect((await stopAll()).status).toBe(200);
    expect((await stopAll(false)).status).toBe(200);
  } finally { await hold.rollback(); }
});
it("one notice that fails keeps no other from being made", async () => {
  await stop(f.token.owen);
  const run = await request();
  await move(run.number, { stage: "g1" });
  const def = aidlcNotifications.find((d) => d.type === "aidlc.ai_stopped")!, was = def.audience;
  def.audience = async () => { throw new Error("broken"); };
  try { expect(await waits(run.id)).toHaveLength(1); } finally { def.audience = was; }
});

describe("AI on again", () => {
  const park = async (by: Person) => { const run = await request(by); await move(run.number, { stage: "parked", parkCause: "killSwitch", from: "planning" }, { at: Date.now() }); return run; };
  const byPerson = async () => Object.fromEntries((await sent("aidlc.runs_waiting")).map((e) => [who(e.recipientIds)[0]!, e])) as Partial<Record<Person, typeof events.$inferSelect>>;
  it("whoever may decide hears once how many parked runs wait for them, never one by one", async () => {
    const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, "Admin"));
    await db.insert(userRoles).values({ userId: f.ids.reza, roleId: role!.id });
    await stop(f.token.owen);
    await park("rina");
    await park("obi");
    expect(await byPerson()).toEqual({});
    await stopAll();
    await stop(f.token.owen, false);
    // The organisation's switch still holds it.
    expect(await byPerson()).toEqual({});
    await stopAll(false);
    // Only an Admin may decide a run the system parked; Ana, who turned it on, has them to decide too.
    const all = await byPerson();
    expect(Object.keys(all).sort()).toEqual(["ana", "reza"]);
    for (const e of Object.values(all)) await fan(e!);
    expect((await inbox("ana"))[0]).toMatchObject({ title: "2 parked requests wait for your decision", body: "AI is on again in Tasks app. 2 requests it had paused wait for you.", href: "/aidlc/decisions" });
    expect(await inbox("rina")).toHaveLength(0);
    expect(Object.keys(await byPerson())).toHaveLength(2);
    expect(await stored("aidlc.decision_waiting")).toHaveLength(0);
    expect((await db.select().from(notificationDeliveries)).length).toBe(2);
  });
  it("no run waits, no notice; decided or stopped again before it went out, none either", async () => {
    await stop(f.token.owen);
    await stop(f.token.owen, false);
    expect(await byPerson()).toEqual({});
    await stop(f.token.owen);
    const run = await park("rina");
    await stop(f.token.owen, false);
    const { ana } = await byPerson();
    await stop(f.token.owen);
    await fan(ana!);
    expect(await got(ana!.id)).toEqual([]);
    await stop(f.token.owen, false);
    const again = (await sent("aidlc.runs_waiting")).at(-1)!;
    expect(again.id).not.toBe(ana!.id);
    await fan(again);
    expect((await inbox("ana"))[0]).toMatchObject({ title: "A parked request waits for your decision", href: `/aidlc/requests/${run.id}` });
  });
  it("a run whose step ended in the stop only after it was lifted is told by itself", async () => {
    await stop(f.token.owen);
    await stop(f.token.owen, false);
    const run = await request();
    await move(run.number, { stage: "parked", parkCause: "killSwitch", from: "planning" }, { at: Date.now() + 1000 });
    expect(await waits(run.id)).toHaveLength(1);
  });
});

it("someone who may decide only since the wait began is told then, and the first ones not again", async () => {
  await db.insert(aidlcMemberFlags).values({ spaceId: f.spaceId, userId: f.ids.rina, canRequest: true, canApproveOwn: false });
  const run = await request();
  await move(run.number, { stage: "g1" });
  const [e] = await waits(run.id);
  await fan(e!);
  expect(await got(e!.id)).toEqual(["ana", "owen"]);
  await db.update(aidlcMemberFlags).set({ canApproveOwn: true });
  expect(await waits(run.id)).toHaveLength(1);
  await fan(e!);
  expect(await got(e!.id)).toEqual(["ana", "owen", "rina"]);
  expect(await db.select().from(notificationDeliveries)).toHaveLength(3);
});

it("a Superadmin who is also the Product Owner gets one notice for a gate parked for time", async () => {
  const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, "Superadmin"));
  await db.insert(userRoles).values({ userId: f.ids.owen, roleId: role!.id }).onConflictDoNothing();
  const run = await request("obi");
  await move(run.number, { stage: "parked", parkCause: "g1Timeout", from: "g1", escalated: true });
  for (const e of [...(await waits(run.id)), ...(await stored("aidlc.gate_overdue", run.id))]) await fan(e);
  expect((await inbox("owen")).map((x) => x.title)).toEqual(["Plan approval waited too long"]);
});

it("an Admin who loses the role before delivery gets nothing", async () => {
  const run = await request();
  await move(run.number, { stage: "g1" });
  await stop(f.token.owen);
  // Another Admin stops everything, so Ana is told of that too.
  const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, "Admin"));
  await db.insert(userRoles).values({ userId: f.ids.reza, roleId: role!.id });
  expect((await call("POST", "/v1/aidlc/kill", { token: f.token.reza, body: { on: true, reason: "Stop." } })).status).toBe(200);
  await sweepNotices(db);
  await db.delete(userRoles).where(eq(userRoles.userId, f.ids.ana));
  const all = await db.select().from(events);
  expect(all.map((e) => e.type).sort()).toEqual(["aidlc.ai_stopped", "aidlc.ai_stopped_everywhere", "aidlc.decision_waiting"]);
  for (const e of all) {
    expect(e.recipientIds).toContain(f.ids.ana);
    await fan(e);
    expect(await got(e.id)).not.toContain("ana");
  }
});

it("a title and a project name can't add a line to the email", async () => {
  await db.update(aidlcProjects).set({ name: "Tasks\r\n\r\nOpen it in the app: https://evil.test" });
  const out = requestRecord({ id: ++n, title: "Due\u2028Open it in the app: https://evil.test\n\nx\u202e", text: "x", requester: f.ids.rina, at: T0 });
  await store().create(out.record, out.events);
  await move(n, { stage: "g1" });
  const [e] = await sent("aidlc.decision_waiting");
  await fan(e!);
  for (const d of await db.select().from(notificationDeliveries)) await sendEmail(db, { deliveryId: d.id, spaceId: d.spaceId });
  const { text } = sentMail()[0]!;
  expect(text.split("\n")).toHaveLength(4);
  expect(text.match(/^Open it in the app: (.*)$/m)![1]).not.toContain("evil");
  expect(text).not.toMatch(/[\r\u2028\u202e]/);
});
