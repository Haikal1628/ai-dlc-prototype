// Q11, PRD "Area admin": Audit / Run decisions. The app's Admins read every decision a person took on the AI's work: four
// cards, decisions per week by kind, who decided most, a server list with its CSV, and one decision for the side panel.
import { beforeEach, describe, expect, it } from "bun:test";
import { jakartaDayStart } from "@starterkit/shared/aidlc/caps";
import { makeEvent, type EventKind } from "@starterkit/shared/aidlc/events";
import { appDate } from "@starterkit/ui/lib/format";
import { eq } from "drizzle-orm";
import type { AdminDecisionDetailDto, AdminDecisionPage, AdminDecisionsDto } from "@starterkit/shared/contracts/aidlc-admin";
import { call, platformAdmin } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { aidlcDecisions, aidlcProjects, aidlcRunEvents, aidlcRuns } from "../../schema";
import { aidlcFixture } from "./fixture";

const SUMMARY = "/v1/aidlc/admin/decisions/summary";
const LIST = "/v1/aidlc/admin/decisions";
const DAY = 86_400_000, HOUR = 3_600_000;
let f: Awaited<ReturnType<typeof aidlcFixture>>;
let admin: string;
let shop: string, tasks: string;
const today = () => jakartaDayStart(Date.now());

/** A run with its events (titles at the given times) and, per decision, the row the decision route writes. */
async function run(i: {
  projectId: string; spaceId?: string; number: number; title?: string; source?: "live" | "simulation";
  events?: { at: number; title: string; text?: string; kind?: string; cost?: number; person?: string; evidence?: unknown }[];
  decisions?: { seq: number; gate: string; choice: string; person: string; role?: string; roleAt?: string; reason?: string; followed?: boolean | null; via?: boolean; at: number; boundTo?: string }[];
}) {
  const id = Bun.randomUUIDv7(), spaceId = i.spaceId ?? f.spaceId;
  const events = i.events ?? [];
  const log = events.map((e) => ({ actor: e.kind === "decision" ? "Owner" : "Orchestrator", title: e.title, text: e.text ?? "", at: e.at, ...(e.cost ? { cost: e.cost } : {}), ...(e.evidence ? { evidence: e.evidence } : {}) }));
  const last = Math.max(Date.now() - DAY, ...events.map((e) => e.at));
  await db.insert(aidlcRuns).values({
    id, spaceId, projectId: i.projectId, number: i.number, title: i.title ?? `Request ${i.number}`, requester: f.ids.rina, stage: "merged",
    source: i.source ?? "simulation", seq: events.length, record: { run: { log, from: null, costLowerBound: false, totals: { ci: 0, reworks: 0, replans: 0 } } },
    createdAt: new Date(last), updatedAt: new Date(last),
  });
  if (events.length) {
    await db.insert(aidlcRunEvents).values(events.map((e, k) => ({
      spaceId, runId: id, seq: k + 1, at: new Date(e.at),
      event: makeEvent({ run: i.number, seq: k + 1, at: e.at, actor: e.kind === "decision" ? "Owner" : "Orchestrator", kind: (e.kind ?? "step") as EventKind, title: e.title, text: e.text ?? "", policyVersion: "1", ...(e.person ? { person: e.person } : {}) }),
    })));
  }
  for (const x of i.decisions ?? []) {
    await db.insert(aidlcDecisions).values({
      id: Bun.randomUUIDv7(), spaceId, runId: id, seq: x.seq, gate: x.gate, choice: x.choice, personId: x.person, role: x.role ?? "Owner", roleAt: x.roleAt ?? null,
      boundTo: x.boundTo ?? null, reason: x.reason ?? "", viaEscalation: x.via ?? false, followedRecommendation: x.followed ?? null, decidedAt: new Date(x.at),
    });
  }
  return id;
}

beforeEach(async () => {
  f = await aidlcFixture();
  await db.delete(aidlcProjects);
  admin = await platformAdmin();
  shop = Bun.randomUUIDv7(); tasks = Bun.randomUUIDv7();
  await db.insert(aidlcProjects).values([
    { id: shop, spaceId: f.spaceId, name: "Shop admin", repoPath: "shop", runCapCents: 50, slaHours: 24 },
    { id: tasks, spaceId: f.otherSpaceId, name: "Tasks app", repoPath: "tasks" },
  ]);
});

const json = async <T>(url: string) => (await (await call("GET", url, { token: admin })).json()) as T;
const decisionId = async (runId: string) => (await db.select({ id: aidlcDecisions.id }).from(aidlcDecisions).where(eq(aidlcDecisions.runId, runId)))[0]!.id;

describe("who reads Audit / Run decisions", () => {
  it("signed out is 401; a Product Owner, a Member, a Member with no permissions and a non-AI-DLC user 403, on every route and the CSV", async () => {
    const one = `${LIST}/${Bun.randomUUIDv7()}`;
    for (const url of [SUMMARY, LIST, `${LIST}?format=csv`, one]) {
      expect((await call("GET", url, {})).status).toBe(401);
      for (const who of ["owen", "rina", "obi", "mira"] as const) expect((await call("GET", url, { token: f.token[who] })).status, `${url} ${who}`).toBe(403);
    }
  });
  it("403 before any read; an Admin naming an unknown project or decision is 404, a non-UUID id too; a bad query 400 before the session", async () => {
    const q = `${LIST}?projectId=${Bun.randomUUIDv7()}`;
    expect((await call("GET", q, { token: f.token.owen })).status).toBe(403);
    expect((await call("GET", q, { token: f.token.ana })).status).toBe(404);
    expect((await call("GET", `${LIST}/${Bun.randomUUIDv7()}`, { token: f.token.ana })).status).toBe(404);
    expect((await call("GET", `${LIST}/not-a-uuid`, { token: f.token.ana })).status).toBe(404);
    expect((await call("GET", `${LIST}/not-a-uuid`, { token: f.token.owen })).status).toBe(403);
    expect((await call("GET", `${SUMMARY}?weeks=3w`, {})).status).toBe(400);
    expect((await call("GET", `${LIST}?kind=path`, {})).status).toBe(400);
    expect((await call("GET", `${LIST}?outcome=maybe`, {})).status).toBe(400);
  });
  it("the global Admin and the Superadmin read it, across both spaces", async () => {
    const t = today();
    await run({ projectId: shop, number: 1, decisions: [{ seq: 1, gate: "g2", choice: "approve", person: f.ids.owen, at: t + HOUR }] });
    await run({ projectId: tasks, spaceId: f.otherSpaceId, number: 2, decisions: [{ seq: 1, gate: "g1", choice: "approve", person: f.ids.rina, at: t + HOUR }] });
    for (const token of [admin, f.token.ana, f.superadmin]) {
      const page = (await (await call("GET", LIST, { token })).json()) as AdminDecisionPage;
      expect(page.items.map((x) => x.number).sort()).toEqual([1, 2]);
    }
  });
});

describe("the summary", () => {
  it("counts the period and the one before, approvals without a comment, went against the suggestion and Admin after the deadline", async () => {
    const t = today(), p = f.ids.owen;
    await run({ projectId: shop, number: 1, decisions: [
      { seq: 1, gate: "g1", choice: "approve", person: p, at: t + HOUR, followed: true },
      { seq: 2, gate: "g2", choice: "approve", person: p, at: t - 2 * DAY, reason: "Checked it.", followed: false },
      { seq: 3, gate: "g2", choice: "rework", person: p, at: t - 3 * DAY, reason: "Wrong label." },
      { seq: 4, gate: "parked", choice: "resume", person: f.ids.ana, role: "Admin", at: t - 4 * DAY, via: true, followed: true },
      { seq: 5, gate: "g3", choice: "release", person: p, at: t - 5 * DAY },
      // The period before: counted for the change only.
      { seq: 6, gate: "g1", choice: "approve", person: p, at: t - 40 * DAY },
      { seq: 7, gate: "g1", choice: "approve", person: p, at: t - 70 * DAY },
    ] });
    const d = await json<AdminDecisionsDto>(SUMMARY);
    expect([d.taken, d.previous, d.escalated]).toEqual([5, 1, 1]);
    expect(d.noComment).toEqual({ without: 1, approvals: 2 });
    expect(d.against).toEqual({ against: 1, withSuggestion: 3 });
  });
  it("stacks the weeks by kind, oldest first, the last one ending today; Release takes G3 and a rollback; a stopped request its own kind, so the kinds add up to the total", async () => {
    const t = today(), p = f.ids.owen;
    await run({ projectId: shop, number: 1, decisions: [
      { seq: 1, gate: "g1", choice: "approve", person: p, at: t + HOUR },
      { seq: 2, gate: "g3", choice: "release", person: p, at: t + 2 * HOUR },
      { seq: 3, gate: "rollback", choice: "rollback", person: p, at: t + 3 * HOUR },
      { seq: 4, gate: "kill", choice: "kill", person: f.ids.ana, role: "Admin", at: t + 4 * HOUR },
      { seq: 5, gate: "answer", choice: "answer", person: p, at: t - 7 * DAY },
      { seq: 6, gate: "g1", choice: "approve", person: p, at: t - 40 * DAY },
    ] });
    const d = await json<AdminDecisionsDto>(SUMMARY);
    expect(d.perWeek).toHaveLength(5);
    expect(d.perWeek.at(-1)).toEqual({ start: appDate(t - 6 * DAY), total: 4, counts: { planApproval: 1, finalApproval: 0, question: 0, paused: 0, release: 2, stopped: 1 } });
    expect(d.perWeek.at(-2)!.counts.question).toBe(1);
    expect(d.perWeek.reduce((n, w) => n + w.total, 0)).toBe(5);
    expect((await json<AdminDecisionsDto>(`${SUMMARY}?weeks=12w`)).perWeek.reduce((n, w) => n + w.total, 0)).toBe(6);
  });
  it("lists who decided most, with the role they decided as most, and everyone who decided for the filter", async () => {
    const t = today();
    await run({ projectId: shop, number: 1, decisions: [
      { seq: 1, gate: "g1", choice: "approve", person: f.ids.owen, at: t + HOUR },
      { seq: 2, gate: "g2", choice: "approve", person: f.ids.owen, at: t + 2 * HOUR },
      { seq: 3, gate: "g2", choice: "approve", person: f.ids.ana, role: "Admin", at: t + 3 * HOUR },
      { seq: 4, gate: "g2", choice: "approve", person: f.ids.rina, role: "Member", at: t - 60 * DAY },
    ] });
    const d = await json<AdminDecisionsDto>(SUMMARY);
    expect(d.topDeciders.map((x) => [x.personId, x.role, x.count])).toEqual([[f.ids.owen, "Owner", 2], [f.ids.ana, "Admin", 1]]);
    expect(d.people.map((x) => x.id).sort()).toEqual([f.ids.ana, f.ids.owen, f.ids.rina].sort());
    expect(d.projects.map((x) => x.name)).toEqual(["Shop admin", "Tasks app"]);
  });
  it("keeps the decisions of a deleted account: the cards, who decided most, the list, the panel and the CSV agree (B2)", async () => {
    const t = today(), gone = Bun.randomUUIDv7();
    await run({ projectId: shop, number: 1, decisions: [
      { seq: 1, gate: "g1", choice: "approve", person: gone, roleAt: "Owner", at: t + HOUR },
      { seq: 2, gate: "g2", choice: "approve", person: gone, roleAt: "Owner", at: t + 2 * HOUR },
      { seq: 3, gate: "g2", choice: "approve", person: f.ids.ana, role: "Admin", at: t + 3 * HOUR },
    ] });
    const d = await json<AdminDecisionsDto>(SUMMARY), page = await json<AdminDecisionPage>(LIST);
    expect([d.taken, page.total, page.items.length]).toEqual([3, 3, 3]);
    expect(d.topDeciders.map((x) => [x.personId, x.name, x.role, x.count])).toEqual([[gone, "", "Owner", 2], [f.ids.ana, "Ana", "Admin", 1]]);
    // Named people first in the filter; picking the deleted account finds its decisions.
    expect(d.people).toEqual([{ id: f.ids.ana, name: "Ana" }, { id: gone, name: "" }]);
    const own = await json<AdminDecisionPage>(`${LIST}?personId=${gone}`);
    expect(own.items.map((x) => [x.personName, x.role])).toEqual([["", "Owner"], ["", "Owner"]]);
    expect((await json<AdminDecisionDetailDto>(`${LIST}/${own.items[0]!.id}`)).personId).toBe(gone);
    expect((await json<AdminDecisionPage>(`${LIST}?q=Ana`)).total).toBe(1);
    expect(await (await call("GET", `${LIST}?format=csv`, { token: admin })).text()).toContain(",Deleted account,Owner,");
  });
  it("names who decided by what they are, never Admin for a Product Owner on the Approver seat (design, 23 Dec 2026)", async () => {
    const t = today();
    // The log keeps the seat: Approver for a final approval, whoever held it. Owen is a Product Owner of the space,
    // Rina sent the request, Ana is an app Admin with no project role, Dimas a Member who is none of these now.
    await run({ projectId: shop, number: 1, decisions: [
      { seq: 1, gate: "g2", choice: "approve", person: f.ids.owen, role: "Approver", at: t + HOUR },
      { seq: 2, gate: "g2", choice: "approve", person: f.ids.owen, role: "Approver", at: t + 2 * HOUR },
      { seq: 3, gate: "g1", choice: "approve", person: f.ids.rina, role: "Owner", at: t + 3 * HOUR },
      { seq: 4, gate: "g2", choice: "approve", person: f.ids.ana, role: "Approver", at: t + 4 * HOUR },
      { seq: 5, gate: "kill", choice: "kill", person: f.ids.ana, role: "Admin", at: t + 5 * HOUR },
      { seq: 6, gate: "g2", choice: "approve", person: f.ids.dimas, role: "Approver", at: t + 6 * HOUR },
    ] });
    // Owen is no Product Owner in the other space: there he decided as nobody the log can name.
    await run({ projectId: tasks, spaceId: f.otherSpaceId, number: 2, decisions: [{ seq: 1, gate: "g2", choice: "approve", person: f.ids.owen, role: "Approver", at: t + 7 * HOUR }] });
    const page = await json<AdminDecisionPage>(LIST);
    expect(page.items.map((x) => [x.personName, x.gate, x.role])).toEqual([
      ["Owen", "g2", ""], ["Dimas", "g2", ""], ["Ana", "kill", "Admin"], ["Ana", "g2", "Admin"], ["Rina", "g1", "Requester"], ["Owen", "g2", "Owner"], ["Owen", "g2", "Owner"],
    ]);
    const d = await json<AdminDecisionsDto>(SUMMARY);
    expect(d.topDeciders.map((x) => [x.name, x.role, x.count])).toEqual([["Owen", "Owner", 3], ["Ana", "Admin", 2], ["Dimas", "", 1], ["Rina", "Requester", 1]]);
    const one = await json<AdminDecisionDetailDto>(`${LIST}/${page.items.at(-1)!.id}`);
    expect(one.role).toBe("Owner");
    const csv = await (await call("GET", `${LIST}?format=csv`, { token: admin })).text();
    expect(csv).toContain(",Owen,Owner (now),");
    expect(csv).not.toContain("Approver");
  });
  it("a decision that kept what the person decided as shows that, whatever they are now; an older one says it is now", async () => {
    const t = today();
    // Rina decided as the Owner then (a Product Owner at the time); she is only the request's sender now.
    await run({ projectId: shop, number: 1, decisions: [
      { seq: 1, gate: "g1", choice: "approve", person: f.ids.rina, role: "Owner", roleAt: "Owner", at: t + HOUR },
      { seq: 2, gate: "g1", choice: "approve", person: f.ids.rina, role: "Owner", at: t + 2 * HOUR },
      { seq: 3, gate: "g1", choice: "approve", person: f.ids.rina, role: "Owner", roleAt: "Owner", at: t + 3 * HOUR },
    ] });
    const page = await json<AdminDecisionPage>(LIST);
    expect(page.items.map((x) => [x.role, x.roleNow])).toEqual([["Owner", false], ["Requester", true], ["Owner", false]]);
    const d = await json<AdminDecisionsDto>(SUMMARY);
    expect(d.topDeciders.map((x) => [x.name, x.role, x.roleNow, x.count])).toEqual([["Rina", "Owner", false, 3]]);
    const csv = await (await call("GET", `${LIST}?format=csv`, { token: admin })).text();
    expect(csv).toContain(",Rina,Owner,");
    expect(csv).toContain(",Rina,Requester (now),");
  });
});

describe("All decisions", () => {
  it("lists newest first with the request, the outcome, who, the reason and the AI suggestion, whatever the run's source", async () => {
    const t = today();
    await run({ projectId: shop, number: 4, title: "Export invoices", decisions: [
      { seq: 1, gate: "g2", choice: "approve", person: f.ids.owen, at: t + HOUR, reason: "Both open fine.", followed: true },
      { seq: 2, gate: "parked", choice: "resume", person: f.ids.ana, role: "Admin", at: t + 2 * HOUR, via: true },
    ] });
    await run({ projectId: shop, number: 5, source: "live", decisions: [{ seq: 1, gate: "g1", choice: "change", person: f.ids.rina, role: "Member", at: t + 3 * HOUR, followed: false }] });
    const page = await json<AdminDecisionPage>(LIST);
    expect(page.items.map((x) => [x.number, x.gate, x.outcome, x.role, x.viaEscalation, x.suggestion])).toEqual([
      [5, "g1", "sentBack", "Requester", false, "wentAgainst"],
      [4, "parked", "tryAgain", "Admin", true, "none"],
      [4, "g2", "approved", "Owner", false, "followed"],
    ]);
    expect(page.items[0]).not.toHaveProperty("practice");
    expect(page.items[2]!.reason).toBe("Both open fine.");
    expect(page.items[2]!.projectName).toBe("Shop admin");
    expect(page.items[1]!.slaHours).toBe(24);
  });
  it("filters by project, kind, outcome, person, range and search (title, #number or the person's name)", async () => {
    const t = today();
    await run({ projectId: shop, number: 1, title: "Fix totals", decisions: [
      { seq: 1, gate: "g1", choice: "approve", person: f.ids.owen, at: t + HOUR },
      { seq: 2, gate: "g2", choice: "reject", person: f.ids.rina, at: t + 2 * HOUR },
      { seq: 3, gate: "g2", choice: "approve", person: f.ids.owen, at: t - 20 * DAY },
    ] });
    await run({ projectId: tasks, spaceId: f.otherSpaceId, number: 2, title: "Fix labels", decisions: [{ seq: 1, gate: "g2", choice: "approve", person: f.ids.owen, at: t + HOUR }] });
    const numbers = async (q: string) => (await json<AdminDecisionPage>(`${LIST}?${q}`)).items.map((x) => `${x.number}${x.gate}${x.outcome}`);
    expect(await numbers(`projectId=${tasks}`)).toEqual(["2g2approved"]);
    expect(await numbers("kind=g1")).toEqual(["1g1approved"]);
    expect(await numbers("outcome=rejected")).toEqual(["1g2rejected"]);
    expect(await numbers(`personId=${f.ids.rina}`)).toEqual(["1g2rejected"]);
    expect((await numbers("range=7d")).length).toBe(3);
    expect(await numbers("q=labels")).toEqual(["2g2approved"]);
    expect(await numbers("q=%231")).toHaveLength(3);
    const rina = (await json<AdminDecisionPage>(`${LIST}?personId=${f.ids.rina}`)).items[0]!.personName;
    expect(await numbers(`q=${encodeURIComponent(rina)}`)).toEqual(["1g2rejected"]);
  });
  it("the CSV is the filtered list as a file, its cells neutralized", async () => {
    await run({ projectId: shop, number: 8, title: "=HYPERLINK(1)", decisions: [
      { seq: 1, gate: "g2", choice: "approve", person: f.ids.owen, at: today() + HOUR, reason: "+1 looks good", followed: true },
      { seq: 2, gate: "g1", choice: "approve", person: f.ids.owen, at: today() - 20 * DAY },
    ] });
    const r = await call("GET", `${LIST}?format=csv&kind=g2`, { token: admin });
    expect(r.headers.get("content-type")).toContain("text/csv");
    expect(r.headers.get("content-disposition")).toContain("run-decisions-");
    const lines = (await r.text()).trim().split(/\r?\n/);
    expect(lines[0]).toContain("When (UTC),Request,Title,Project,Decision,Outcome,Who,Role,");
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain(",#8,'=HYPERLINK(1),Shop admin,Final approval,Approved,");
    expect(lines[1]).toContain(",'+1 looks good,Followed");
  });
});

describe("an answer to the AI's question", () => {
  it("shows the option the person picked, from its event, in the list, the panel and the CSV; other decisions have none", async () => {
    const t = today() - DAY;
    const id = await run({
      projectId: shop, number: 6, events: [
        { at: t, title: "Blocking question for the Owner" },
        { at: t + HOUR, title: "Question answered", text: '"Which list first?" Answer: Yes, overdue first.', kind: "decision", person: f.ids.owen },
        { at: t + 2 * HOUR, title: "Approved at G2", kind: "decision", person: f.ids.owen },
      ],
      decisions: [
        { seq: 2, gate: "answer", choice: "answer", person: f.ids.owen, at: t + HOUR },
        { seq: 3, gate: "g2", choice: "approve", person: f.ids.owen, at: t + 2 * HOUR },
      ],
    });
    const page = await json<AdminDecisionPage>(LIST);
    expect(page.items.map((x) => [x.gate, x.answer, x.reason])).toEqual([["g2", null, ""], ["answer", "Yes, overdue first", ""]]);
    const ids = await db.select({ id: aidlcDecisions.id, gate: aidlcDecisions.gate }).from(aidlcDecisions).where(eq(aidlcDecisions.runId, id));
    const x = await json<AdminDecisionDetailDto>(`${LIST}/${ids.find((y) => y.gate === "answer")!.id}`);
    expect(x.answer).toBe("Yes, overdue first");
    const csv = await (await call("GET", `${LIST}?format=csv&kind=answer`, { token: admin })).text();
    expect(csv).toContain(`,"Answer: Yes, overdue first",`);
  });
});

describe("one decision", () => {
  it("a closed request opened again (PRD 1.38): the time it was closed is nobody's wait", async () => {
    const t = today() - 3 * DAY, person = f.ids.owen;
    const id = await run({
      projectId: shop, number: 5, events: [
        { at: t, title: "Run parked" }, { at: t + HOUR, title: "Parked run closed", kind: "decision", person: "Owen" },
        { at: t + 40 * HOUR, title: "Request reopened", kind: "decision", person: "Owen" }, { at: t + 42 * HOUR, title: "Run resumed", kind: "decision", person: "Owen" },
      ],
      decisions: [{ seq: 2, gate: "parked", choice: "close", person, at: t + HOUR }, { seq: 3, gate: "parked", choice: "reopen", person, at: t + 40 * HOUR }, { seq: 4, gate: "parked", choice: "resume", person, at: t + 42 * HOUR }],
    });
    const ids = await db.select({ id: aidlcDecisions.id, choice: aidlcDecisions.choice }).from(aidlcDecisions).where(eq(aidlcDecisions.runId, id));
    const waited = async (choice: string) => (await json<AdminDecisionDetailDto>(`${LIST}/${ids.find((x) => x.choice === choice)!.id}`));
    expect([await waited("close"), await waited("reopen"), await waited("resume")].map((x) => [x.outcome, x.waitedMs])).toEqual([["closed", HOUR], ["reopened", null], ["tryAgain", 2 * HOUR]]);
  });

  it("shows what was in front of the person, the wait from the event that opened it, and the events around it", async () => {
    const t = today() - 3 * DAY;
    const evidence = { ci: { green: true, round: 2 }, qa: { verdict: "PASS", criteria: [{ criterion: "a", met: true, evidence: "" }, { criterion: "b", met: false, evidence: "" }] }, lockedUnchanged: true, configUnchanged: true, safety: { killSwitchOff: true, security: "passed" }, files: [], risk: "Low" };
    const id = await run({
      projectId: shop, number: 4, events: [
        { at: t, title: "Request sent" },
        { at: t + HOUR, title: "Code and self-tests pushed", cost: 0.3 },
        { at: t + 2 * HOUR, title: "Verified PR: waiting for G2", evidence },
        { at: t + 5 * HOUR, title: "Approved at G2", kind: "decision", person: "Owen" },
        { at: t + 5 * HOUR + 1, title: "Merged" },
        { at: t + 6 * HOUR, title: "Later step", cost: 0.5 },
      ],
      decisions: [{ seq: 4, gate: "g2", choice: "approve", person: f.ids.owen, at: t + 5 * HOUR, boundTo: "a3f9c12", followed: true }],
    });
    const x = await json<AdminDecisionDetailDto>(`${LIST}/${await decisionId(id)}`);
    expect(x.outcome).toBe("approved");
    expect(x.boundTo).toBe("a3f9c12");
    expect(x.checks).toEqual({ ci: { green: true, round: 2 }, qa: { met: 1, total: 2 } });
    expect([x.costUsd, x.costLowerBound]).toEqual([0.3, false]);
    expect(x).not.toHaveProperty("capUsd");
    expect(x.waitedMs).toBe(3 * HOUR);
    expect(x.around.map((e) => [e.seq, e.person, e.current])).toEqual([[1, false, false], [2, false, false], [3, false, false], [4, true, true], [5, false, false], [6, false, false]]);
  });
  it("a rollback waits on nothing; with no checks logged there are none", async () => {
    const id = await run({ projectId: shop, number: 6, events: [{ at: today() - DAY, title: "Live" }, { at: today() - DAY + HOUR, title: "Roll back asked", kind: "decision" }],
      decisions: [{ seq: 2, gate: "rollback", choice: "rollback", person: f.ids.owen, at: today() - DAY + HOUR, reason: "Wrong name." }] });
    const x = await json<AdminDecisionDetailDto>(`${LIST}/${await decisionId(id)}`);
    expect([x.outcome, x.waitedMs, x.checks]).toEqual(["rolledBack", null, null]);
  });
});
