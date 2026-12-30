// F-A12 (PRD 12.4, Q28): what tells a person at once, in the app and by email: a decision waiting for them, a parked run,
// Stop AI. Only who may act on it, never the one who caused it, once however often a job retries. The run is moved
// through PgRunStore, as the worker and the decision route do; the worker's sweep then reads what is stored. Nothing of it
// may stop, delay or undo Stop AI or a run's save.
import { afterEach, beforeEach, describe, expect, it, setDefaultTimeout, spyOn } from "bun:test";
import { and, eq, ne, sql } from "drizzle-orm";
import type { NotificationDto } from "@starterkit/shared/contracts/notifications";
import type { Page } from "@starterkit/shared/contracts/common";
import type { RunSource } from "@starterkit/shared/contracts/aidlc";
import type { LogEv, RunState } from "@starterkit/shared/aidlc/run";
import { recordWith, requestRecord, type RunRecord } from "@starterkit/shared/aidlc/store";
import { call } from "../../../../../test/helpers/app";
import { holdTx } from "../../../../../test/helpers/db";
import { db } from "../../../../kernel/db";
import { encryptSecret } from "../../../../kernel/crypto";
import { boss } from "../../../../kernel/jobs";
import { log } from "../../../../kernel/log";
import { clearMail, sentMail } from "../../../../kernel/mailer";
import { fanoutNotification, firstTime, notificationDeliveries, notificationEvents as events, notificationItems, registerNotifications, sendEmail } from "../../../notifications";
import { roles, userRoles } from "../../../rbac";
import { spaceMembers, spaces, withSpace } from "../../../spaces";
import { users } from "../../../users";
import { startNoticeSweep, sweepNotices } from "../../notice-sweep";
import { NOTICES_FROM } from "../../notice-types";
import { aidlcNotifications } from "../../notifications";
import { adminRoleIds } from "../../app-admin";
import { people } from "../../service";
import { teamsOf } from "../../teams";
import { aidlcAway, aidlcDelegations, aidlcMemberFlags, aidlcOrg, aidlcProjects, aidlcRuns } from "../../schema";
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
const store = (source: RunSource = "live") => new PgRunStore({ spaceId: f.spaceId, projectId, source });
async function request(by: Person = "rina", at = T0, source: RunSource = "live") {
  const out = requestRecord({ id: ++n, title: "Add a due date", text: "Show when a task is due.", requester: f.ids[by], at });
  await store(source).create(out.record, out.events);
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
/** The types of every notice made so far, without the mark of the first look. */
const made = async () => (await db.select({ t: events.type }).from(events).where(ne(events.type, "notifications.first_time"))).map((e) => e.t).sort();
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
    expect((await inbox("dimas"))[0]).toMatchObject({ title: "AI stopped in your project", body: "Owen stopped AI in Tasks app. Runs pause where they are and finished work is kept.", href: `/aidlc/projects/${projectId}` });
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
  it("a letter with a link to the run, once each; none for who turned email off, who still has it in the app", async () => {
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
    expect(m.subject).toBe("A plan just landed on your desk: request #1");
    expect(m.text).toMatch(new RegExp(`\\n\\n#1 Add a due date\\nIn Tasks app\\n\\nRead the plan: https?://[^ ]+/aidlc/requests/${run.id}\\n\\n`));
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

describe("one request a person stopped", () => {
  const stopOne = async (p: Person, id: string) => expect((await call("POST", `${f.base}/runs/${id}/stop`, { token: f.token[p], body: { reason: "Wrong page." } })).status).toBe(200);
  const goOn = async (p: Person, id: string) => expect((await call("POST", `${f.base}/runs/${id}/decisions`, { token: f.token[p], body: { gate: "parked", choice: "resume", reason: "" } })).status).toBe(200);

  it("whoever sent it is told who stopped it, once; nobody is asked for a decision, a Product Owner added later neither", async () => {
    const run = await request();
    await stopOne("owen", run.id);
    const [e, ...rest] = await sent("aidlc.request_stopped");
    expect(rest).toHaveLength(0);
    expect(who(e!.recipientIds)).toEqual(["rina"]);
    await fan(e!);
    expect((await inbox("rina"))[0]).toMatchObject({
      category: "activity", title: "Your request was stopped", href: `/aidlc/requests/${run.id}`,
      body: "Owen stopped #1 Add a due date, in Tasks app. Finished work is kept. A Product Owner or an Admin can let it go on.",
    });
    await db.insert(spaceMembers).values({ spaceId: f.spaceId, userId: f.ids.mira, role: "aidlc_owner" });
    await sweepNotices(db);
    expect(await made()).toEqual(["aidlc.request_stopped"]);
  });

  it("their own stop tells nobody", async () => {
    const run = await request();
    await stopOne("rina", run.id);
    await sweepNotices(db);
    expect(await made()).toEqual([]);
  });

  it("let go on before it was delivered: nothing to tell; stopped again, told again", async () => {
    const run = await request();
    await stopOne("ana", run.id);
    const [e] = await sent("aidlc.request_stopped");
    await goOn("owen", run.id);
    await fan(e!);
    expect(await got(e!.id)).toEqual([]);
    await stopOne("owen", run.id);
    const all = await sent("aidlc.request_stopped");
    expect(all).toHaveLength(2);
    await fan(all[1]!);
    expect((await inbox("rina")).map((x) => x.body)).toEqual(["Owen stopped #1 Add a due date, in Tasks app. Finished work is kept. A Product Owner or an Admin can let it go on."]);
  });

  it("closed and opened again (PRD 1.38): nobody is told once more that it was stopped, or that its time ran out", async () => {
    const run = await request(), late = await request();
    await stopOne("owen", run.id);
    await move(late.number, { stage: "parked", parkCause: "g1Timeout", from: "g1" });
    const before = [(await sent("aidlc.request_stopped")).length, (await sent("aidlc.gate_overdue")).length];
    for (const x of [run, late]) for (const [what, body] of [["decisions", { gate: "parked", choice: "close", reason: "" }], ["reopen", { reason: "" }]] as const)
      expect((await call("POST", `${f.base}/runs/${x.id}/${what}`, { token: f.token.owen, body })).status).toBe(200);
    expect([before, (await sent("aidlc.request_stopped")).length, (await sent("aidlc.gate_overdue")).length]).toEqual([[1, 1], 1, 1]);
  });

  it("whoever sent it left the project: they are not told, and the notice makes nothing fail", async () => {
    const run = await request();
    await db.delete(spaceMembers).where(and(eq(spaceMembers.spaceId, f.spaceId), eq(spaceMembers.userId, f.ids.rina)));
    await stopOne("owen", run.id);
    const [e] = await sent("aidlc.request_stopped");
    await fan(e!);
    expect(await got(e!.id)).toEqual([]);
  });
});

it("no type is left without a rule for the app's Admin, and the obsolete cost notice still reads", () => {
  expect(aidlcNotifications.map((d) => d.type).sort()).toEqual(["aidlc.ai_stopped", "aidlc.ai_stopped_everywhere", "aidlc.daily_digest", "aidlc.decision_waiting", "aidlc.gate_overdue", "aidlc.live_down", "aidlc.request_stopped", "aidlc.run_cost_over_cap", "aidlc.runs_waiting", "aidlc.step_failed"]);
  expect(aidlcNotifications.every((d) => d.spaces)).toBe(true);
  const mailed = aidlcNotifications.filter((d) => d.email).map((d) => d.type).sort();
  expect(mailed).toEqual(["aidlc.ai_stopped", "aidlc.ai_stopped_everywhere", "aidlc.daily_digest", "aidlc.decision_waiting", "aidlc.gate_overdue", "aidlc.live_down", "aidlc.request_stopped", "aidlc.runs_waiting"]);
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
    expect(await made()).toEqual([]);
    mend();
    await sweepNotices(db);
    expect(await made()).toEqual(["aidlc.ai_stopped", "aidlc.ai_stopped_everywhere", "aidlc.decision_waiting"]);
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
    expect((await inbox("ana"))[0]).toMatchObject({ title: "2 paused requests wait for your decision", body: "AI is on again in Tasks app. 2 requests it had paused wait for you.", href: "/aidlc/decisions" });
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
    expect((await inbox("ana"))[0]).toMatchObject({ title: "A paused request waits for your decision", href: `/aidlc/requests/${run.id}` });
  });
  it("a run that ends in the stop only after its lift was told is told by itself, whatever the two clocks say", async () => {
    await stop(f.token.owen);
    await park("rina");
    await stop(f.token.owen, false);
    const { ana } = await byPerson();
    for (const at of [Date.now() - 60_000, Date.now() + 60_000]) {
      const run = await request();
      await move(run.number, { stage: "parked", parkCause: "killSwitch", from: "planning" }, { at });
      expect(await waits(run.id)).toHaveLength(1);
      await sweepNotices(db);
      expect(await waits(run.id)).toHaveLength(1);
    }
    expect((await sent("aidlc.runs_waiting")).map((e) => e.id)).toEqual([ana!.id]);
  });
  it("runs parked around the lift are told once, however far the database's clock is off", async () => {
    await stop(f.token.owen);
    const a = await request(), b = await request();
    await move(a.number, { stage: "parked", parkCause: "killSwitch", from: "planning" }, { at: Date.now() - 60_000 });
    await move(b.number, { stage: "parked", parkCause: "killSwitch", from: "planning" }, { at: Date.now() + 60_000 });
    await stop(f.token.owen, false);
    const { ana } = await byPerson();
    await fan(ana!);
    expect((await inbox("ana"))[0]!.title).toBe("2 paused requests wait for your decision");
    await sweepNotices(db);
    expect(await made()).toEqual(["aidlc.runs_waiting"]);
  });
});

describe("someone who may decide only since the wait began", () => {
  const admin = async (p: Person) => {
    const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, "Admin"));
    await db.insert(userRoles).values({ userId: f.ids[p], roleId: role!.id });
  };
  const fanAll = async () => { for (const e of await db.select().from(events).where(eq(events.status, "pending"))) await fan(e); };
  it("a new Admin gets one notice for all of a project's runs, by email too, those past their time included; nobody twice", async () => {
    const g1 = [await request("obi"), await request("obi"), await request("obi")];
    for (const x of g1) await move(x.number, { stage: "g1" });
    await move(g1[1]!.number, { stage: "g1", at: T0 + 1000, escalated: true });
    await move(g1[2]!.number, { stage: "parked", parkCause: "g2Timeout", from: "verified", escalated: true });
    const own = await request("reza");
    await move(own.number, { stage: "g1" });
    await sweepNotices(db);
    await fanAll();
    await admin("reza");
    const before = (await db.select().from(events)).length;
    await Promise.all([sweepNotices(db), sweepNotices(db)]);
    await sweepNotices(db);
    const fresh = (await db.select().from(events).orderBy(events.id)).slice(before);
    expect(fresh.map((e) => [e.type, who(e.recipientIds)])).toEqual([["aidlc.runs_waiting", ["reza"]]]);
    await fanAll();
    // His own request he was told of already.
    expect((await inbox("reza"))[0]).toMatchObject({ title: "3 requests wait for your decision", body: "You may decide on them now, in Tasks app. 2 of them waited past their time.", href: "/aidlc/decisions" });
    expect(await inbox("reza")).toHaveLength(2);
    expect((await db.select().from(notificationDeliveries).where(eq(notificationDeliveries.eventId, fresh[0]!.id)))).toHaveLength(1);
    // What starts to wait after that is told by itself again.
    const next = await request("obi");
    await move(next.number, { stage: "g1" });
    expect(who((await waits(next.id))[0]!.recipientIds)).toEqual(["ana", "owen", "reza"]);
    expect(await stored("aidlc.runs_waiting")).toHaveLength(1);
  });
  it("one run is named by its link; that the first notice is still being delivered makes no second one", async () => {
    const run = await request("obi");
    await move(run.number, { stage: "g1" });
    await sweepNotices(db);
    await admin("reza");
    expect(await sent("aidlc.runs_waiting")).toHaveLength(1);
    await fanAll();
    await sweepNotices(db);
    const [e, ...more] = await sent("aidlc.runs_waiting");
    expect(more).toEqual([]);
    await fan(e!);
    expect((await inbox("reza"))[0]).toMatchObject({ title: "A request waits for your decision", body: "You may decide on it now, in Tasks app.", href: `/aidlc/requests/${run.id}` });
  });
  it("runs Stop AI had parked are in it, once", async () => {
    await stop(f.token.owen);
    const run = await request("obi");
    await move(run.number, { stage: "parked", parkCause: "killSwitch", from: "planning" });
    await stop(f.token.owen, false);
    const other = await request("obi");
    await move(other.number, { stage: "g1" });
    await sweepNotices(db);
    await fanAll();
    await admin("reza");
    await sweepNotices(db);
    const mine = (await sent("aidlc.runs_waiting")).filter((e) => e.recipientIds.includes(f.ids.reza));
    expect(mine).toHaveLength(1);
    await fan(mine[0]!);
    expect((await inbox("reza"))[0]).toMatchObject({ title: "2 requests wait for your decision" });
  });
});

describe("the first look of an installation", () => {
  const first = () => db.delete(events);
  const deliverAll = async () => { for (const e of await db.select().from(events).where(eq(events.status, "pending"))) await fan(e); };
  /** One wait, one gate past its time, one parked by a Stop AI since lifted; and Stop AI on in the organisation. */
  async function backlog() {
    const a = await request();
    await move(a.number, { stage: "g1" });
    const b = await request();
    await move(b.number, { stage: "g1", at: T0, escalated: true });
    await stop(f.token.owen);
    return { a, b };
  }
  it("what is there already goes to the inbox only; what starts after it is mailed", async () => {
    const { a } = await backlog();
    await stopAll();
    await first();
    await sweepNotices(db);
    await deliverAll();
    expect((await db.select().from(events)).map((e) => e.type).sort()).toEqual(["aidlc.ai_stopped", "aidlc.ai_stopped_everywhere", "aidlc.decision_waiting", "aidlc.decision_waiting", "aidlc.gate_overdue", "notifications.first_time"]);
    expect((await inbox("ana")).length).toBeGreaterThan(2);
    expect(await db.select().from(notificationDeliveries)).toHaveLength(0);
    await move(a.number, { stage: "verified" }, { at: Date.now() });
    await sweepNotices(db);
    await deliverAll();
    expect((await db.select().from(notificationDeliveries)).length).toBe(3);
  });
  it("a crash halfway and a second worker change nothing: the moment is kept, not taken again", async () => {
    await backlog();
    await first();
    let n = 0;
    await sweepNotices(db, { stopped: () => ++n > 2 });
    const made = (await db.select().from(events)).length;
    expect(made).toBeLessThan(5);
    const late = await request();
    await move(late.number, { stage: "g1" }, { at: Date.now() });
    await Promise.all([sweepNotices(db), sweepNotices(db)]);
    await deliverAll();
    const mailed = await db.select({ subject: events.subjectId }).from(notificationDeliveries).innerJoin(events, eq(events.id, notificationDeliveries.eventId));
    expect(mailed).toHaveLength(3);
    expect(new Set(mailed.map((x) => x.subject))).toEqual(new Set([late.id]));
    expect((await db.select().from(events)).filter((e) => e.type === "notifications.first_time")).toHaveLength(1);
  });
  it("two workers that look first in the same moment agree on it", async () => {
    await first();
    const [x, y] = await Promise.all([firstTime(db, NOTICES_FROM, new Date(5000)), firstTime(db, NOTICES_FROM, new Date(9000))]);
    expect(x).toEqual(y);
  });
  it("runs parked by a Stop AI lifted before it: inbox only", async () => {
    await stop(f.token.owen);
    const run = await request();
    await move(run.number, { stage: "parked", parkCause: "killSwitch", from: "planning" });
    await stop(f.token.owen, false);
    await first();
    expect(await sent("aidlc.runs_waiting")).toHaveLength(1);
    await deliverAll();
    expect(await inbox("ana")).toHaveLength(1);
    expect(await db.select().from(notificationDeliveries)).toHaveLength(0);
  });
  it("a gate announced under the old key, which carried the moment it was told, is not announced again; its next one is", async () => {
    const { b } = await backlog();
    const [e] = await sent("aidlc.gate_overdue", b.id);
    await db.update(events).set({ eventKey: `${b.id}:escalated:${T0 + 777}` }).where(eq(events.id, e!.id));
    expect(await sent("aidlc.gate_overdue", b.id)).toHaveLength(1);
    await move(b.number, { stage: "verified", at: Date.now(), escalated: true });
    expect(await sent("aidlc.gate_overdue", b.id)).toHaveLength(2);
  });
});

it("a simulated run never sends email, alone or in a group; the app shows it all the same", async () => {
  await db.update(aidlcMemberFlags).set({ canApproveOwn: false });
  const sim = await request("obi", T0, "simulation"), sim2 = await request("obi", T0, "simulation"), live = await request("obi");
  await move(sim.number, { stage: "g1", at: T0, escalated: true });
  await move(sim2.number, { stage: "g1" });
  await sweepNotices(db);
  const all = async () => { for (const e of await db.select().from(events).where(eq(events.status, "pending"))) await fan(e); };
  await all();
  expect(await inbox("ana")).toHaveLength(2);
  expect(await db.select().from(notificationDeliveries)).toHaveLength(0);
  await move(live.number, { stage: "g1" });
  await sweepNotices(db);
  await all();
  await db.delete(notificationDeliveries);
  const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, "Admin"));
  await db.insert(userRoles).values({ userId: f.ids.reza, roleId: role!.id });
  await sweepNotices(db);
  await all();
  expect((await inbox("reza"))[0]!.title).toBe("3 requests wait for your decision");
  const [d] = await db.select().from(notificationDeliveries);
  await sendEmail(db, { deliveryId: d!.id, spaceId: d!.spaceId });
  expect(sentMail()).toHaveLength(1);
  expect(sentMail()[0]!.subject).toBe("A request is waiting for you");
  expect(sentMail()[0]!.text).toContain(`/aidlc/requests/${live.id}`);
});

it("a worker that stops waits for the notice under way, not for the whole look", async () => {
  for (let i = 0; i < 4; i++) await move((await request()).number, { stage: "g1" });
  const def = aidlcNotifications.find((d) => d.type === "aidlc.decision_waiting")!, was = def.audience;
  let begun!: () => void, calls = 0;
  const started = new Promise<void>((r) => (begun = r));
  def.audience = async (...a) => { calls++; begun(); await Bun.sleep(200); return was(...a); };
  try {
    const end = startNoticeSweep(db);
    await started;
    await end();
    expect(calls).toBe(1);
    expect(await stored("aidlc.decision_waiting")).toHaveLength(1);
  } finally { def.audience = was; }
  expect(await sent("aidlc.decision_waiting")).toHaveLength(4);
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
  const all = await db.select().from(events).where(ne(events.type, "notifications.first_time"));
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
  const { text, html, subject } = sentMail()[0]!;
  // Greeting, heading, sentence, title and project (one line each), link, small print.
  expect(text.trim().split("\n").filter(Boolean)).toHaveLength(7);
  expect(text).not.toMatch(/^Open it in the app/m);
  expect(text.match(/^Read the plan: (.*)$/m)![1]).not.toContain("evil");
  expect(subject).not.toContain("evil");
  expect(html!.match(/https?:\/\//g)).toHaveLength(1);
  expect(html).not.toContain("evil.test");
  expect(text).not.toMatch(/[\r\u2028\u202e]/);
  // Nothing in it but the app's own address can become a link; the app shows it as it was written.
  expect(text.match(/https?:\/\//g)).toHaveLength(1);
  expect(text).toContain("evil[.]test");
  expect((await inbox("ana"))[0]!.body).toContain("https://evil.test");
});

it("many projects' teams read at once are the team each one reads by itself", async () => {
  await db.insert(spaceMembers).values({ spaceId: f.otherSpaceId, userId: f.ids.rina, role: "aidlc_owner" });
  const awayId = Bun.randomUUIDv7();
  await db.insert(aidlcAway).values({ id: awayId, spaceId: f.spaceId, userId: f.ids.owen, startsAt: new Date(Date.now() - 1000), endsAt: new Date(Date.now() + 3_600_000) } as never);
  await db.insert(aidlcDelegations).values({ id: Bun.randomUUIDv7(), awayId, spaceId: f.spaceId, role: "Owner", toUserId: f.ids.eko } as never);
  const ids = [f.spaceId, f.otherSpaceId];
  await withSpace({ spaceIds: ids, userId: null }, async (tx) => {
    const all = await teamsOf(tx, ids);
    const sorted = (t: { members: { person: string }[] }) => ({ ...t, members: [...t.members].sort((a, b) => a.person.localeCompare(b.person)) });
    for (const id of ids) expect(sorted(all.get(id)!)).toEqual(sorted((await people(tx, id, adminRoleIds)).project));
    expect(all.get(f.spaceId)!.delegations).toHaveLength(1);
  });
});

describe("told means delivered", () => {
  const roleOf = async (name: string) => (await db.select({ id: roles.id }).from(roles).where(eq(roles.name, name)))[0]!.id;
  const give = async (p: Person, name = "Admin") => { await db.insert(userRoles).values({ userId: f.ids[p], roleId: await roleOf(name) }); };
  const take = async (p: Person) => { await db.delete(userRoles).where(eq(userRoles.userId, f.ids[p])); };
  const deliver = async () => { for (const e of await db.select().from(events).where(eq(events.status, "pending"))) await fan(e); };
  const titles = async (p: Person) => (await inbox(p)).map((x) => x.title);

  it("M2: a Superadmin dropped when a gate's notice was delivered is told once he may decide; never twice while one is under way", async () => {
    await give("reza", "Superadmin");
    const run = await request("obi");
    await move(run.number, { stage: "g1", at: T0, escalated: true });
    await sweepNotices(db);
    expect((await stored("aidlc.gate_overdue", run.id))[0]!.recipientIds).toContain(f.ids.reza);
    await deliver();
    expect(await titles("reza")).toEqual([]);
    await db.update(spaceMembers).set({ role: "aidlc_owner" }).where(eq(spaceMembers.userId, f.ids.reza));
    await sweepNotices(db);
    await sweepNotices(db);
    expect(await stored("aidlc.runs_waiting")).toHaveLength(1);
    await deliver();
    await sweepNotices(db);
    await deliver();
    expect(await titles("reza")).toEqual(["A request waits for your decision"]);
  });
  it("M2: listed in a notice still being delivered is told by that one", async () => {
    const run = await request("obi");
    await move(run.number, { stage: "g1" });
    await sweepNotices(db);
    await sweepNotices(db);
    expect(await stored("aidlc.runs_waiting")).toHaveLength(0);
  });
  it("M3: added, removed before the grouped notice was delivered, added again: told then, once", async () => {
    await stop(f.token.owen);
    const parked = await request("obi");
    await move(parked.number, { stage: "parked", parkCause: "killSwitch", from: "planning" });
    await stop(f.token.owen, false);
    const run = await request("obi");
    await move(run.number, { stage: "g1" });
    await sweepNotices(db);
    await deliver();
    await give("reza");
    await sweepNotices(db);
    await take("reza");
    await deliver();
    expect(await titles("reza")).toEqual([]);
    await give("reza");
    for (let i = 0; i < 3; i++) { await Promise.all([sweepNotices(db), sweepNotices(db)]); await deliver(); }
    expect(await titles("reza")).toEqual(["2 requests wait for your decision"]);
  });
  it("M3: the same for whoever was dropped from the notice of a lift", async () => {
    await give("reza");
    await stop(f.token.owen);
    const run = await request("obi");
    await move(run.number, { stage: "parked", parkCause: "killSwitch", from: "planning" });
    await stop(f.token.owen, false);
    await sweepNotices(db);
    await take("reza");
    await deliver();
    await give("reza");
    for (let i = 0; i < 2; i++) { await sweepNotices(db); await deliver(); }
    expect(await titles("reza")).toEqual(["A request waits for your decision"]);
    expect(await titles("ana")).toHaveLength(1);
  });
  it("a notice that is dropped every time is not made for ever", async () => {
    const run = await request("obi");
    await move(run.number, { stage: "g1" });
    await sweepNotices(db);
    await deliver();
    await give("reza");
    const def = aidlcNotifications.find((d) => d.type === "aidlc.runs_waiting")!, was = def.eligible;
    def.eligible = async () => false;
    try { for (let i = 0; i < 8; i++) { await sweepNotices(db); await deliver(); } } finally { def.eligible = was; }
    expect((await stored("aidlc.runs_waiting")).length).toBeLessThan(6);
  });
});

it("M1: a stored lift notice that can't be read stops no other notice, is logged without its content, and counts as told", async () => {
  await stop(f.token.owen);
  const parked = await request("obi");
  await move(parked.number, { stage: "parked", parkCause: "killSwitch", from: "planning" });
  await stop(f.token.owen, false);
  const [old] = await sent("aidlc.runs_waiting");
  await fan(old!);
  const spy = spyOn(log, "error"), lines: string[] = [];
  spy.mockImplementation(((...a: unknown[]) => { lines.push(JSON.stringify(a)); }) as never);
  try { for (const payloadEnc of ["v2:not-a-value", encryptSecret(JSON.stringify({ projectId, project: "Secret name", personId: f.ids.ana, runs: 1, runId: parked.id }), `notification:${old!.id}:payload`)]) {
    await db.update(events).set({ payloadEnc }).where(eq(events.id, old!.id));
    const run = await request();
    await move(run.number, { stage: "g1" });
    expect(await waits(run.id)).toHaveLength(1);
    expect(await stored("aidlc.runs_waiting")).toHaveLength(1);
    expect(await waits(parked.id)).toHaveLength(0);
  } } finally { spy.mockRestore(); }
  // Once, not at every look.
  expect(lines.filter((l) => l.includes(old!.id))).toHaveLength(1);
  expect(lines.join()).not.toContain("Secret name");
});

it("M4: one broken run record keeps nobody from the notice of the others", async () => {
  const good = await request("obi"), bad = await request("obi"), worse = await request("obi");
  for (const x of [good, bad, worse]) await move(x.number, { stage: "g1" });
  await sweepNotices(db);
  for (const e of await db.select().from(events).where(eq(events.status, "pending"))) await fan(e);
  await db.update(aidlcRuns).set({ record: {} }).where(eq(aidlcRuns.id, bad.id));
  await db.update(aidlcRuns).set({ record: { run: { at: T0, stage: "g1" } } }).where(eq(aidlcRuns.id, worse.id));
  const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, "Admin"));
  await db.insert(userRoles).values({ userId: f.ids.reza, roleId: role!.id });
  const [e] = await sent("aidlc.runs_waiting");
  await fan(e!);
  expect((await inbox("reza")).map((x) => x.href)).toContain(`/aidlc/requests/${good.id}`);
});
