// Q12, Q35, Q36, PRD "Area admin": Settings / Ground rules and AI helpers. An app Admin saves the organisation's rules as
// a new version; a new request works under the newest version to its end, so a change never reaches a request already
// under way (mockup: "Changes apply to new requests"). The numbers reach the engine; extra careful areas add to the
// repository's list; a trial agent turned off is called in no project.
import { afterAll, beforeEach, describe, expect, it, setDefaultTimeout } from "bun:test";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { asc, eq } from "drizzle-orm";
import { BUILT_IN_PATHS, ruledBy } from "@starterkit/shared/aidlc/org-policy";
import { PRESETS } from "@starterkit/shared/aidlc/model";
import { limits, POLICY, type RunState } from "@starterkit/shared/aidlc/run";
import type { AidlcRunDetailDto } from "@starterkit/shared/contracts/aidlc";
import type { AdminAgentsDto, AdminPolicyDto } from "@starterkit/shared/contracts/aidlc-admin";
import { createFixture } from "@starterkit/engine/src/fixture";
import { git } from "@starterkit/engine/src/git";
import { stubAgents } from "@starterkit/engine/src/stub";
import { call, platformAdmin } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { activity } from "../../../audit";
import { aidlcPolicy, aidlcProjects, aidlcRunEvents, aidlcRuns } from "../../schema";
import { orgPoliciesOf } from "../../org-policy";
import { advanceRun } from "../../worker";
import { aidlcFixture } from "./fixture";

setDefaultTimeout(120_000);
const SCRATCH = path.resolve(import.meta.dir, "../../../../../../..", ".superpowers", "scratch");
const DIR = "aidlc-org-policy-tests";
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };
const POLICY_URL = "/v1/aidlc/admin/policy", AGENTS_URL = "/v1/aidlc/admin/agents";
let f: Awaited<ReturnType<typeof aidlcFixture>>;
let admin: string, projectId: string, repoDir: string, n = 0;
afterAll(() => rmSync(path.join(SCRATCH, DIR), { recursive: true, force: true }));
beforeEach(async () => {
  f = await aidlcFixture();
  admin = await platformAdmin();
  const repo = `${DIR}/p-${process.pid}-${n++}`;
  rmSync(path.join(SCRATCH, repo), { recursive: true, force: true });
  repoDir = path.join(SCRATCH, repo);
  await createFixture(repoDir);
  projectId = Bun.randomUUIDv7();
  await db.insert(aidlcProjects).values({ id: projectId, spaceId: f.spaceId, name: "Tasks app", repoPath: repo });
});

const json = async <T>(r: Response) => (await r.json()) as T;
const RULES = { ci: POLICY.ci, rework: POLICY.rework, replan: POLICY.replan, lightMaxFiles: POLICY.lightMaxFiles, lightMaxLines: POLICY.lightMaxLines, slaHours: 24, extraAreas: [] as { name: string; paths: string[] }[] };
const save = (o: Partial<typeof RULES> & { baseVersion: number | null }, token = admin) => call("POST", POLICY_URL, { token, body: { ...RULES, ...o } });
const send = async () => {
  const r = await call("POST", `${f.base}/runs`, { token: f.token.rina, body: LIGHT });
  expect(r.status).toBe(201);
  return (await json<{ id: string }>(r)).id;
};
const runOf = async (id: string) => ((await db.select().from(aidlcRuns).where(eq(aidlcRuns.id, id)))[0]!.record as { run: RunState }).run;
const eventsOf = async (id: string) => JSON.stringify((await db.select({ e: aidlcRunEvents.event }).from(aidlcRunEvents).where(eq(aidlcRunEvents.runId, id)).orderBy(asc(aidlcRunEvents.seq))).map((x) => x.e));
async function drain(id: string, agents = () => stubAgents()) {
  for (let i = 0; i < 40; i++) if (!(await advanceRun(db, { spaceId: f.spaceId, runId: id }, { agents })).more) return;
  throw new Error("the run did not settle");
}

describe("Settings / Ground rules (Q12, Q35)", () => {
  it("an app Admin reads and saves them; a Product Owner, a Member and nobody signed in can't", async () => {
    expect((await call("GET", POLICY_URL, {})).status).toBe(401);
    for (const who of ["rina", "obi"] as const) {
      expect((await call("GET", POLICY_URL, { token: f.token[who] })).status, who).toBe(403);
      expect((await save({ baseVersion: null }, f.token[who])).status, who).toBe(403);
    }
    expect(await json<AdminPolicyDto>(await call("GET", POLICY_URL, { token: admin }))).toEqual({ ...RULES, version: null, savedAt: null, savedByName: null });
  });

  it("each save is a new version with who and when, recorded with before and after; the same rules add nothing", async () => {
    const r = await save({ baseVersion: null, ci: 1, extraAreas: [{ name: "Reports", paths: ["reports/"] }] });
    expect(r.status).toBe(200);
    expect(await json<AdminPolicyDto>(r)).toMatchObject({ version: 1, ci: 1, extraAreas: [{ name: "Reports", paths: ["reports/"] }], savedByName: expect.any(String) });
    expect((await save({ baseVersion: 1, ci: 1, extraAreas: [{ name: "Reports", paths: ["reports/"] }] })).status).toBe(200);
    expect(await db.select({ v: aidlcPolicy.version }).from(aidlcPolicy)).toEqual([{ v: 1 }]);
    const [entry, ...rest] = await db.select().from(activity).where(eq(activity.action, "aidlc.policy_save"));
    expect(rest).toHaveLength(0);
    expect(entry).toMatchObject({ targetId: "org-1", before: { ci: POLICY.ci, extraAreas: [] }, after: { ci: 1, extraAreas: [{ name: "Reports", paths: ["reports/"] }] } });
    // A saved version never changes (a run keeps it): the database refuses an update.
    const err = await db.update(aidlcPolicy).set({ ci: 3 }).catch((e: unknown) => e);
    expect(String((err as { cause?: Error }).cause?.message ?? err)).toMatch(/append-only/);
    // Nor goes: a run names its version to its end.
    const gone = await db.delete(aidlcPolicy).catch((e: unknown) => e);
    expect(String((gone as { cause?: Error }).cause?.message ?? gone)).toMatch(/append-only/);
    expect(await db.select({ v: aidlcPolicy.version }).from(aidlcPolicy)).toEqual([{ v: 1 }]);
    // A version a run names that is not there fails closed instead of reading other rules.
    const of = await db.transaction((tx) => orgPoliciesOf(tx, ["org-1", "org-9", "aidlc-policy-2"]));
    expect(of("org-1")?.ci).toBe(1);
    expect(of("aidlc-policy-2")).toBeNull();
    expect(() => of("org-9")).toThrow(/missing/);
  });

  it("a save made on an older version is 409 and changes nothing; values out of range and repeated areas are 400", async () => {
    expect((await save({ baseVersion: null, ci: 1 })).status).toBe(200);
    const stale = await save({ baseVersion: null, ci: 3 });
    expect(stale.status).toBe(409);
    expect((await json<AdminPolicyDto>(await call("GET", POLICY_URL, { token: admin }))).ci).toBe(1);
    expect((await save({ baseVersion: 1, ci: 9 })).status).toBe(400);
    expect((await save({ baseVersion: 1, lightMaxLines: 401 })).status).toBe(400);
    expect((await save({ baseVersion: 1, extraAreas: [{ name: "A", paths: ["a/"] }, { name: "a", paths: ["b/"] }] })).status).toBe(400);
    expect((await call("POST", POLICY_URL, { token: admin, body: { ...RULES, baseVersion: 1, dayCapUsd: 10 } })).status).toBe(400);
  });

  it("a change applies to new requests only: a request under way keeps its rules, a new one works under the new version in the engine", async () => {
    const before = await send();
    expect((await runOf(before)).policyVersion).not.toMatch(/^org-/);
    // The stub's change is more than one line: past a one-line limit the engine moves a light request to the full path.
    expect((await save({ baseVersion: null, lightMaxLines: 1 })).status).toBe(200);
    const after = await send();
    expect((await runOf(after)).policyVersion).toBe("org-1");
    await drain(before);
    await drain(after);
    expect(await eventsOf(before)).not.toContain("past the light-path limit");
    expect((await runOf(before)).triage?.path).toBe("light");
    expect(await eventsOf(after)).toContain("past the light-path limit of 1");
    expect((await runOf(after)).triage?.path).toBe("full");
  });

  it("no limit parks a request (Alvien, 29 Dec 2026): sent back under saved rules of no rework and no replan, it goes on", async () => {
    expect((await save({ baseVersion: null, rework: 0, replan: 0 })).status).toBe(200);
    const id = await send();
    await drain(id);
    const at = await runOf(id);
    expect(at.stage).toBe("verified");
    expect((await call("POST", `${f.base}/runs/${id}/decisions`, { token: f.token.owen, body: { gate: "g2", choice: "rework", reason: "The label is still wrong.", sha: at.reviewSha } })).status).toBe(200);
    const d = await json<AidlcRunDetailDto>(await call("GET", `${f.base}/runs/${id}`, { token: f.token.owen }));
    expect(d.stage).not.toBe("parked");
    // What the screen computes from the detail: the same counts the server sent, and no maximum on the checks and send-backs (a small change has no plan to redo).
    expect(limits(d.run as unknown as RunState, ruledBy(d.rules))).toEqual(d.limits);
    expect(d.limits).toMatchObject({ ci: { max: null }, rework: { used: 1, max: null }, replan: { used: 0 } });
  });

  it("an old request without a version of the rules reads the built-in numbers on its screen", async () => {
    const id = await send();
    const d = await json<AidlcRunDetailDto>(await call("GET", `${f.base}/runs/${id}`, { token: f.token.owen }));
    expect(d.rules).toEqual({ ci: POLICY.ci, rework: POLICY.rework, replan: POLICY.replan });
  });

  it("an extra careful area adds to the repository's list and calls the Security Engineer; the built-in ones stay", async () => {
    await db.update(aidlcProjects).set({ agentRoles: ["Security"] }).where(eq(aidlcProjects.id, projectId));
    expect((await save({ baseVersion: null, extraAreas: [{ name: "Goodbyes", paths: ["src/farewell.ts"] }] })).status).toBe(200);
    const id = await send();
    await drain(id);
    const at = await runOf(id);
    if (at.stage === "g1") {
      expect((await call("POST", `${f.base}/runs/${id}/decisions`, { token: f.token.rina, body: { gate: "g1", choice: "approve", reason: "", version: at.baselineVersion } })).status).toBe(200);
      await drain(id);
    }
    expect(await eventsOf(id)).toContain("high-risk path src/farewell.ts");
    const actors = (await db.select({ e: aidlcRunEvents.event }).from(aidlcRunEvents).where(eq(aidlcRunEvents.runId, id))).map((x) => (x.e as { actor: string }).actor);
    expect(actors).toContain("Security");
  });

  it("a repository's own list never takes a built-in area away: a change under auth calls the Security Engineer though the list names only docs/", async () => {
    const file = path.join(repoDir, ".aidlc/project.json");
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), highRiskPaths: ["docs/"] }, null, 2) + "\n");
    await git(repoDir, "commit", "-qam", "Careful areas: docs only");
    await db.update(aidlcProjects).set({ agentRoles: ["Security"] }).where(eq(aidlcProjects.id, projectId));
    const id = await send();
    const agents = () => stubAgents({ builds: [{ "src/auth/session.ts": "export const signedIn = (token: string): boolean => token.length > 0;\n" }] });
    await drain(id, agents);
    const at = await runOf(id);
    if (at.stage === "g1") {
      expect((await call("POST", `${f.base}/runs/${id}/decisions`, { token: f.token.rina, body: { gate: "g1", choice: "approve", reason: "", version: at.baselineVersion } })).status).toBe(200);
      await drain(id, agents);
    }
    expect(await eventsOf(id)).toContain("high-risk path auth");
    const actors = (await db.select({ e: aidlcRunEvents.event }).from(aidlcRunEvents).where(eq(aidlcRunEvents.runId, id))).map((x) => (x.e as { actor: string }).actor);
    expect(actors).toContain("Security");
  });

  it("the organisation's deadline is a new project's default; an old one is unchanged", async () => {
    expect((await save({ baseVersion: null, slaHours: 8, extraAreas: [{ name: "Billing", paths: ["billing/"] }] })).status).toBe(200);
    expect((await db.select({ h: aidlcProjects.slaHours }).from(aidlcProjects).where(eq(aidlcProjects.id, projectId)))[0]!.h).toBe(24);
    const made = await call("POST", "/v1/aidlc/projects", { token: admin, body: { name: `Reports ${process.pid}`, location: null } });
    expect(made.status).toBe(201);
    const { project: body } = await json<{ project: { slaHours: number; defaults: { policyVersion: string; highRiskPaths: string[] } } }>(made);
    expect(body).toMatchObject({ slaHours: 8, defaults: { policyVersion: "org-1" } });
    // The default careful areas a project's Settings shows: the six built-in ones and the Admin's.
    expect(body.defaults.highRiskPaths).toEqual([...BUILT_IN_PATHS, "billing/"]);
  });
});

describe("Settings / AI helpers (Q36, Q37)", () => {
  const sw = (agent: string, on: boolean, baseVersion: number | null, token = admin) => call("POST", AGENTS_URL, { token, body: { agent, on, baseVersion } });

  it("an app Admin reads the switches, what each agent thinks with and the AI coding tool; nobody else", async () => {
    expect((await call("GET", AGENTS_URL, {})).status).toBe(401);
    expect((await call("GET", AGENTS_URL, { token: f.token.rina })).status).toBe(403);
    expect((await sw("Security", false, null, f.token.rina)).status).toBe(403);
    const d = await json<AdminAgentsDto>(await call("GET", AGENTS_URL, { token: admin }));
    expect(d).toMatchObject({ version: null, agentsOff: [], settings: PRESETS.balanced, compare: [] });
  });

  it("a trial agent turned off is called in no project for a new request; a request under way keeps its team; recorded", async () => {
    await db.update(aidlcProjects).set({ agentRoles: ["Security"] }).where(eq(aidlcProjects.id, projectId));
    const before = await send();
    const r = await sw("Security", false, null);
    expect(r.status).toBe(200);
    expect(await json<AdminAgentsDto>(r)).toMatchObject({ version: 1, agentsOff: ["Security"] });
    const after = await send();
    expect((await runOf(before)).roles).toEqual(["Security"]);
    expect((await runOf(after)).roles).toBeUndefined();
    // The Ground rules stay as they were; turning it off again adds nothing; on again is a new version.
    expect((await json<AdminPolicyDto>(await call("GET", POLICY_URL, { token: admin }))).ci).toBe(POLICY.ci);
    expect((await sw("Security", false, 1)).status).toBe(200);
    expect((await json<AdminAgentsDto>(await sw("Security", true, 1))).version).toBe(2);
    expect(await db.select({ a: activity.after }).from(activity).where(eq(activity.action, "aidlc.agent_switch")).orderBy(asc(activity.at), asc(activity.id))).toEqual([{ a: { agent: "Security", on: false } }, { a: { agent: "Security", on: true } }]);
    expect((await sw("Builder", false, 2)).status).toBe(400);
    expect((await sw("Designer", false, 1)).status).toBe(409);
  });

  // PRD 19.7, M-1 and M-3.
  const models = (settings: unknown, baseVersion: number | null, token = admin) => call("POST", `${AGENTS_URL}/models`, { token, body: { settings, baseVersion } });
  it("each agent's model and effort: an app Admin sets all six as a new version, recorded with the agents that changed; the same again adds nothing", async () => {
    expect((await models(PRESETS.saver, null, f.token.rina)).status).toBe(403);
    expect((await models({ ...PRESETS.saver, QA: { model: "gpt-x", effort: "high" } }, null)).status).toBe(400);
    expect((await models({ ...PRESETS.saver, QA: { model: "claude-opus-5-5", effort: "huge" } }, null)).status).toBe(400);
    expect((await models({ Builder: PRESETS.saver.Builder }, null)).status).toBe(400);
    expect((await models(PRESETS.balanced, null)).status).toBe(200);
    expect(await db.select().from(aidlcPolicy)).toHaveLength(0);
    expect(await json<AdminAgentsDto>(await models(PRESETS.saver, null))).toMatchObject({ version: 1, settings: PRESETS.saver });
    expect(await json<AdminAgentsDto>(await models(PRESETS.saver, 1))).toMatchObject({ version: 1 });
    expect((await models(PRESETS.strongest, null)).status).toBe(409);
    const was = "claude-opus-5-5, medium";
    expect(await db.select({ before: activity.before, after: activity.after }).from(activity).where(eq(activity.action, "aidlc.agent_models")))
      .toEqual([{ before: { Builder: was, Architect: was, Designer: was }, after: { Builder: "claude-sonnet-5-6, high", Architect: "claude-sonnet-5-6, medium", Designer: "claude-sonnet-5-6, high" } }]);
    // The Ground rules and the switches keep them, and the Ground rules' entry says nothing of them.
    expect((await save({ baseVersion: 1, ci: 1 })).status).toBe(200);
    expect(await json<AdminAgentsDto>(await sw("Security", false, 2))).toMatchObject({ version: 3, settings: PRESETS.saver });
    expect(JSON.stringify(await db.select({ a: activity.after }).from(activity).where(eq(activity.action, "aidlc.policy_save")))).not.toContain("sonnet");
  });

  it("a request works to its end with the models it began with; the next one takes the new ones", async () => {
    await db.update(aidlcProjects).set({ live: true }).where(eq(aidlcProjects.id, projectId));
    const seen: Record<string, unknown[]> = {}, before = await send();
    const step = (id: string) => advanceRun(db, { spaceId: f.spaceId, runId: id }, { live: true, liveAgents: async (_dir, settings) => { (seen[id] ??= []).push(settings); return stubAgents(); } });
    await step(before);
    expect((await models(PRESETS.saver, null)).status).toBe(200);
    while ((await step(before)).more);
    // One request at a time in a project: the first one makes room.
    await db.update(aidlcRuns).set({ stage: "killed" }).where(eq(aidlcRuns.id, before));
    const after = await send();
    await step(after);
    expect(seen[before]!.length).toBeGreaterThan(1);
    expect(seen[before]!.every((s) => !s || !Object.keys(s).length)).toBe(true);
    expect(seen[after]).toEqual([PRESETS.saver]);
  });

  it("the retry after a red CI is named by the models and efforts the request works with", async () => {
    await db.update(aidlcProjects).set({ live: true }).where(eq(aidlcProjects.id, projectId));
    const broken = { "src/greet.ts": "export function greet(name: string): string {\n  return `Hi`;\n}\n" };
    const retried = async () => {
      const id = await send();
      for (let i = 0; i < 40; i++) if (!(await advanceRun(db, { spaceId: f.spaceId, runId: id }, { live: true, liveAgents: async () => stubAgents({ builds: [broken, {}] }) })).more) break;
      const titles = (await runOf(id)).log.map((e) => e.title);
      await db.update(aidlcRuns).set({ stage: "killed" }).where(eq(aidlcRuns.id, id));
      return titles.filter((x) => x === "Retry at high effort" || x === "The Software Engineer tries again");
    };
    expect(await retried()).toEqual(["Retry at high effort"]);
    expect((await models(PRESETS.saver, null)).status).toBe(200);
    expect(await retried()).toEqual(["The Software Engineer tries again"]);
  });
});
