// Security checks (PRD 19.9, K-1 and K-9 to K-11): who may start, read and delete one, what the worker's job keeps of it, and
// what stops it, with an engine that runs nothing. No secret, address or finding here is real.
import { NO_COUNTS, type CheckFinding, type SecurityReport } from "@starterkit/shared/aidlc/security-check";
import type { RunRecord } from "@starterkit/shared/aidlc/store";
import type { FixFindingsDto, SecurityCheckDto } from "@starterkit/shared/contracts/aidlc-security";
import { afterAll, beforeAll, beforeEach, describe, expect, it, setDefaultTimeout } from "bun:test";
import { eq } from "drizzle-orm";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { call } from "../../../../../test/helpers/app";
import { asAppRole } from "../../../../../test/helpers/app-role";
import { db } from "../../../../kernel/db";
import { trySessionLock } from "../../../../kernel/locks";
import { activity } from "../../../audit";
import { spaceMembers, spaces, withSpace } from "../../../spaces";
import { aidlcOrg, aidlcProjects, aidlcRuns, aidlcSecurityActivity, aidlcSecurityChecks as checks, aidlcSecurityFixes as fixes } from "../../schema";
import { setupProjectJob } from "../../new-project";
import { checkNext, copiesRoot, KEPT_MAX, purgeSecurityActivity, securitySweep, type SecurityTools } from "../../security-job";
import { reposRoot } from "../../service";
import { PgRunStore } from "../../store";
import { aidlcFixture, placeProject } from "./fixture";

setDefaultTimeout(60_000);
const URL = "/v1/aidlc/security-checks", slug = `sec-${process.pid}`;
let f: Awaited<ReturnType<typeof aidlcFixture>>, projectId = "", base = "", folder = "", repo = "", head = "";
const git = (cwd: string, ...a: string[]) => {
  const r = Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd });
  if (r.exitCode !== 0) throw new Error(r.stderr.toString());
  return r.stdout.toString().trim();
};
const makeRepo = (dir: string, branch: string) => {
  mkdirSync(dir, { recursive: true });
  git(dir, "init", "-q", "-b", branch);
  writeFileSync(path.join(dir, "index.html"), "<p>hi</p>");
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "init");
};
beforeAll(() => {
  base = realpathSync(mkdtempSync(path.join(tmpdir(), "aidlc-sec-")));
  makeRepo(path.join(base, "shop"), "trunk");
  folder = path.join(base, "shop").replaceAll("\\", "/");
  repo = path.join(reposRoot()!, slug);
  makeRepo(repo, "main");
  head = git(repo, "rev-parse", "main");
});
afterAll(() => { for (const d of [base, repo]) rmSync(d, { recursive: true, force: true }); });
beforeEach(async () => { f = await aidlcFixture(); projectId = await placeProject(f.spaceId, { name: "Fictional shop", repoPath: slug }); });

const finding: CheckFinding = {
  id: "F-1", keys: ["k1"], level: "High", kind: "code", title: "A visitor can change the search", effect: "They read every order.", fix: "Use a parameter.",
  places: [{ file: "src/search.ts", line: 3, commit: null }], morePlaces: 0, source: "scanner", tool: "Semgrep", refs: ["CWE-89"], library: null, needs: null, exempted: false, reviewed: true,
};
const reportOf = (x: Partial<SecurityReport> = {}): SecurityReport => ({
  v: 1, language: "id", branch: "main", commit: head, files: 1, findings: [finding], dismissed: [], leftOut: { ...NO_COUNTS, Low: 2 },
  unchecked: [{ step: "code", why: "language", what: "Swift", files: 1 }], exceptions: [], scans: [], ...x,
});
type Job = Parameters<SecurityTools["check"]>[0];
const paid = { cost: 0.25, ms: 1_000, costLowerBound: false };
const tools = (x: Partial<SecurityReport> = {}, seen: Job[] = []): SecurityTools => ({ check: async (j) => { seen.push(j); await j.onStep("copy", "done"); j.onActivity("copy", { kind: "copied", files: 1, branch: "main", commit: head }); return { report: reportOf(x), ...paid }; } });
const never: SecurityTools = { check: () => { throw new Error("no check may run here"); } };
const start = (token: string, b: object) => call("POST", URL, { token, body: { language: "id", ...b } });
const started = async (token: string, b: object) => { const r = await start(token, b); expect(r.status).toBe(201); return (await r.json()) as SecurityCheckDto; };
const read = async (token: string, id: string) => (await (await call("GET", `${URL}/${id}`, { token })).json()) as SecurityCheckDto;
const work = (x: { id: string; target: SecurityCheckDto["target"] }, t: SecurityTools, o: { live?: boolean; pollMs?: number; signal?: AbortSignal } = {}) =>
  checkNext(db, { checkId: x.id, spaceId: x.target.kind === "project" ? f.spaceId : null }, { tools: t, live: true, pollMs: 20, ...o });
const all = () => withSpace({ spaceIds: [f.spaceId], userId: null }, (tx) => tx.select().from(checks));
const codeOf = async (r: Response) => ((await r.json()) as { error: { code: string; reason?: { key: string } } }).error;

describe("starting a check", () => {
  it("of a project: whoever may send it a request; it is no request, and the project's list shows it to everyone who sees the project", async () => {
    const x = await started(f.token.rina, { projectId });
    expect(x).toMatchObject({ name: "Fictional shop", state: "pending", waits: null, startedByName: "Rina", target: { kind: "project", projectId, spaceId: f.spaceId }, report: null, can: { fix: false, fixBlock: "notDone", again: false, remove: true } });
    expect(await withSpace({ spaceIds: [f.spaceId], userId: null }, (tx) => tx.select().from(aidlcRuns))).toHaveLength(0);
    const seen = async (token: string) => ((await (await call("GET", `${URL}?projectId=${projectId}`, { token })).json()) as { total: number }).total;
    expect([await seen(f.token.obi), await seen(f.token.ana), await seen(f.token.mira)]).toEqual([1, 1, 0]);
    expect((await db.select().from(activity).where(eq(activity.targetId, x.id))).map((a) => a.action)).toEqual(["aidlc.security_check"]);
  });
  it("is refused to who may not send requests (403), and to who can't see the project as if there were none (404)", async () => {
    const obi = await start(f.token.obi, { projectId });
    expect([obi.status, (await codeOf(obi)).reason?.key]).toEqual([403, "refusal.checkProject"]);
    expect((await start(f.token.mira, { projectId })).status).toBe(404);
    expect(await all()).toHaveLength(0);
  });
  it("one at a time: a second press on the same project starts nothing", async () => {
    await started(f.token.rina, { projectId });
    const two = await Promise.all([start(f.token.owen, { projectId }), start(f.token.dimas, { projectId })]);
    expect(two.map((r) => r.status)).toEqual([409, 409]);
    expect((await codeOf(two[0]!)).reason?.key).toBe("refusal.checkGoing");
    expect(await all()).toHaveLength(1);
  });
  it("of a folder, whatever its default branch is called: only by who may create projects, and no project is made", async () => {
    const no = await start(f.token.rina, { location: folder });
    expect([no.status, (await codeOf(no)).reason?.key]).toEqual([403, "refusal.checkFolder"]);
    // The same words for a folder that is not there: nobody learns here what this computer has.
    expect((await codeOf(await start(f.token.rina, { location: `${base.replaceAll("\\", "/")}/nothing` }))).reason?.key).toBe("refusal.checkFolder");
    const x = await started(f.token.ana, { location: folder });
    expect([x.name, x.target]).toEqual(["shop", { kind: "folder", location: folder }]);
    expect(await withSpace({ spaceIds: [f.spaceId], userId: null }, (tx) => tx.select({ id: aidlcProjects.id }).from(aidlcProjects))).toHaveLength(1);
    expect(git(folder, "log", "--oneline", "--all").split("\n")).toHaveLength(1);
  });
  it("of any address by somebody in no AI-DLC project is refused before the address is read", async () => {
    const r = await start(f.token.mira, { location: "https://github.com/fictional/nothing" });
    expect([r.status, (await codeOf(r)).reason?.key]).toEqual([403, "refusal.checkMembers"]);
  });
  it("needs a project or a place, not both and not neither; a location that is none is a 400", async () => {
    for (const b of [{}, { projectId, location: folder }, { location: "ssh://x" }]) expect((await start(f.token.ana, b)).status).toBe(400);
  });
});

describe("a check without a project", () => {
  it("is read by who started it and the app's Admins; to anyone else it is not there", async () => {
    const x = await started(f.token.ana, { location: folder });
    await db.update(checks).set({ startedBy: f.ids.rina }).where(eq(checks.id, x.id));
    const status = async (token: string) => (await call("GET", `${URL}/${x.id}`, { token })).status;
    expect([await status(f.token.rina), await status(f.token.ana), await status(f.superadmin), await status(f.token.owen), await status(f.token.mira)]).toEqual([200, 200, 200, 404, 404]);
    for (const [method, url] of [["GET", `${URL}/${x.id}/activity`], ["DELETE", `${URL}/${x.id}`]] as const) expect((await call(method, url, { token: f.token.owen })).status).toBe(404);
    expect((await call("POST", `${URL}/${x.id}/again`, { token: f.token.owen, body: { language: "id" } })).status).toBe(404);
    expect(((await (await call("GET", URL, { token: f.token.owen })).json()) as { total: number }).total).toBe(0);
  });
  it("its report stays readable to who may not create projects, and names who could go on (K-11)", async () => {
    const x = await started(f.token.ana, { location: folder });
    await db.update(checks).set({ startedBy: f.ids.rina }).where(eq(checks.id, x.id));
    expect(await work(x, tools({ branch: "main" }))).toBe("done");
    const mine = await read(f.token.rina, x.id);
    expect(mine.report?.findings).toHaveLength(1);
    expect(mine.can).toMatchObject({ fix: false, fixBlock: "createNotAllowed", again: false, remove: true });
    expect(mine.can.fixBy).toContain("Ana");
  });
});

describe("what it looks for", () => {
  it("everything, always: no kind can be chosen or left out", async () => {
    for (const kinds of [["code"], ["code", "secret", "library"], []]) expect((await start(f.token.rina, { projectId, kinds })).status).toBe(400);
    const x = await started(f.token.rina, { projectId }), seen: Job[] = [];
    expect(x.kinds).toEqual(["code", "secret", "library"]);
    expect(await work(x, tools({}, seen))).toBe("done");
    expect(seen[0]).not.toHaveProperty("kinds");
  });
  it("an older check of some kinds still says so, and once more it looks for everything", async () => {
    const x = await started(f.token.rina, { projectId }), left = { step: "secrets", why: "notChosen", what: null, files: null } as const;
    await work(x, tools({ unchecked: [left] }));
    await withSpace({ spaceIds: [f.spaceId], userId: null }, (tx) => tx.update(checks).set({ kinds: ["code", "library"] }).where(eq(checks.id, x.id)));
    // Left out on purpose is not a part that could not be checked, and the report still names it.
    expect(await read(f.token.rina, x.id)).toMatchObject({ kinds: ["code", "library"], unchecked: 0, report: { unchecked: [left] } });
    const again = (b: object) => call("POST", `${URL}/${x.id}/again`, { token: f.token.rina, body: { language: "id", ...b } });
    expect((await again({ kinds: ["code"] })).status).toBe(400);
    expect(((await (await again({})).json()) as SecurityCheckDto).kinds).toEqual(["code", "secret", "library"]);
  });
});

describe("Fix selected (K-4, K-11)", () => {
  const second: CheckFinding = { ...finding, id: "F-2", keys: ["k2"], level: "Low", title: "An old library" };
  const fix = (token: string, id: string, b: object) => call("POST", `${URL}/${id}/fix`, { token, body: b });
  const runs = (spaceId: string) => withSpace({ spaceIds: [spaceId], userId: null }, (tx) => tx.select().from(aidlcRuns));
  const kept = (spaceId: string) => withSpace({ spaceIds: [spaceId], userId: null }, (tx) => tx.select().from(fixes));

  it("the ticked findings become one ordinary request that carries them; the report keeps them all", async () => {
    const x = await started(f.token.rina, { projectId });
    expect(await codeOf(await fix(f.token.rina, x.id, { findings: ["F-1"] }))).toMatchObject({ code: "invalid_state", reason: { key: "refusal.fixNotDone" } });
    await work(x, tools({ findings: [finding, second] }));
    expect((await fix(f.token.rina, x.id, { findings: [] })).status).toBe(400);
    expect(await codeOf(await fix(f.token.rina, x.id, { findings: ["F-1", "F-9"] }))).toMatchObject({ code: "bad_request", reason: { key: "refusal.fixUnknown" } });
    expect(await runs(f.spaceId)).toHaveLength(0);
    const r = await fix(f.token.rina, x.id, { findings: ["F-1"] });
    expect(r.status).toBe(201);
    const made = (await r.json()) as FixFindingsDto;
    expect(made).toMatchObject({ spaceId: f.spaceId, projectId, number: 1 });
    const [run] = await runs(f.spaceId);
    expect(run!.id).toBe(made.runId);
    expect((run!.record as RunRecord).run.fixes).toMatchObject({ check: x.id, commit: head, findings: [{ id: "F-1", keys: ["k1"] }] });
    expect(await kept(f.spaceId)).toMatchObject([{ checkId: x.id, runId: made.runId, findings: ["F-1"] }]);
    const after = await read(f.token.rina, x.id);
    expect(after.report!.findings.map((y) => y.id)).toEqual(["F-1", "F-2"]);
    expect(after.fixes).toMatchObject([{ runId: made.runId, findings: ["F-1"] }]);
  });
  it("is refused to who may not send the project a request, and to who can't see the report as if there were none", async () => {
    const x = await started(f.token.rina, { projectId });
    await work(x, tools());
    // Obi reads the report but may not send requests; Mira is in the space without an AI-DLC role.
    const status = async (token: string, id: string) => (await fix(token, id, { findings: ["F-1"] })).status;
    expect([await status(f.token.obi, x.id), await status(f.token.mira, x.id), await status(f.token.rina, Bun.randomUUIDv7())]).toEqual([403, 404, 404]);
    expect((await read(f.token.obi, x.id)).can).toMatchObject({ fix: false, fixBlock: "requestNotAllowed" });
    expect(await runs(f.spaceId)).toHaveLength(0);
    expect(await kept(f.spaceId)).toHaveLength(0);
    // The Product Owner may, though somebody else started the check.
    expect(await status(f.token.owen, x.id)).toBe(201);
  });
  it("of a place without a project: the project is made then, once, and the next request goes to it", async () => {
    const source = path.join(base, "till");
    makeRepo(source, "main");
    const x = await started(f.token.ana, { location: source.replaceAll("\\", "/") }), name = `Fix ${process.pid}`;
    await work(x, tools({ findings: [finding, second] }));
    // Two presses at once: one project, one request.
    const both = await Promise.all([1, 2].map(() => fix(f.token.ana, x.id, { findings: ["F-1"], projectName: name })));
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    const made = (await both.find((r) => r.status === 201)!.json()) as FixFindingsDto;
    try {
      expect(await runs(made.spaceId)).toHaveLength(1);
      // Its folder is not there yet: the request waits, and a second one is not taken.
      expect((await codeOf(await fix(f.token.ana, x.id, { findings: ["F-2"] }))).reason?.key).toBe("refusal.setupPendingSend");
      await setupProjectJob(db, { spaceId: made.spaceId, projectId: made.projectId, by: f.ids.ana });
      const next = (await (await fix(f.token.ana, x.id, { findings: ["F-2"] })).json()) as FixFindingsDto;
      expect(next).toMatchObject({ spaceId: made.spaceId, projectId: made.projectId, number: 2 });
      expect(await kept(made.spaceId)).toHaveLength(2);
      // Who sees the request but may not read the check it came from is given no way to it.
      await db.insert(spaceMembers).values({ spaceId: made.spaceId, userId: f.ids.rina, role: "aidlc_member" });
      const open = async (token: string) => ((await (await call("GET", `/v1/spaces/${made.spaceId}/aidlc/runs/${made.runId}`, { token })).json()) as { checkOpen?: boolean }).checkOpen;
      expect([await open(f.token.ana), await open(f.token.rina)]).toEqual([true, false]);
    } finally { rmSync(path.join(reposRoot()!, `fix-${process.pid}`), { recursive: true, force: true }); }
  });
  it("of a place whose repository brings runs along: the request sent with the project moves behind them, its log too", async () => {
    const source = path.join(base, "worked"), name = `Worked ${process.pid}`;
    makeRepo(source, "main");
    mkdirSync(path.join(source, ".aidlc/runs/3"), { recursive: true });
    writeFileSync(path.join(source, ".aidlc/runs/3/request.md"), "# An older request\n");
    git(source, "add", "-A"); git(source, "commit", "-q", "-m", "runs");
    const x = await started(f.token.ana, { location: source.replaceAll("\\", "/") });
    await work(x, tools({ findings: [finding, second] }));
    const made = (await (await fix(f.token.ana, x.id, { findings: ["F-1"], projectName: name })).json()) as FixFindingsDto;
    try {
      await setupProjectJob(db, { spaceId: made.spaceId, projectId: made.projectId, by: f.ids.ana });
      const [run] = await runs(made.spaceId);
      expect([run!.id, run!.number, (run!.record as RunRecord).run.id]).toEqual([made.runId, 4, 4]);
      const { events } = await new PgRunStore({ spaceId: made.spaceId, projectId: made.projectId }).events(4);
      expect(events.length).toBeGreaterThan(0);
      expect(events.every((e) => e.run === 4)).toBe(true);
      expect((await (await fix(f.token.ana, x.id, { findings: ["F-2"] })).json()) as FixFindingsDto).toMatchObject({ number: 5 });
    } finally { rmSync(path.join(reposRoot()!, `worked-${process.pid}`), { recursive: true, force: true }); }
  });
});

describe("the job", () => {
  it("keeps the steps, the terminal and the report, with what it cost; a second run of the same job does nothing", async () => {
    const x = await started(f.token.rina, { projectId }), jobs: Job[] = [];
    expect(await work(x, tools({}, jobs))).toBe("done");
    expect(jobs[0]).toMatchObject({ source: { kind: "folder", branch: "main" }, language: "id", agent: true });
    expect(path.dirname(jobs[0]!.dir)).toBe(copiesRoot());
    const y = await read(f.token.obi, x.id);
    expect(y).toMatchObject({ state: "done", failure: null, counts: { Low: 2, Medium: 0, High: 1, Critical: 0 }, unchecked: 1, codeMoved: false, cost: { usd: 0.25, lowerBound: false }, can: { fix: false, fixBlock: "requestNotAllowed", again: false, remove: false } });
    expect(y.can.fixBy).toContain("Owen");
    expect(y.steps[0]).toEqual({ step: "copy", state: "done" });
    const lines = (await (await call("GET", `${URL}/${x.id}/activity`, { token: f.token.obi })).json()) as { items: { seq: number; what: unknown }[] };
    expect(lines.items).toEqual([expect.objectContaining({ seq: 1, step: "copy", what: { kind: "copied", files: 1, branch: "main", commit: head } })]);
    expect(((await (await call("GET", `${URL}/${x.id}/activity?after=1`, { token: f.token.obi })).json()) as { total: number }).total).toBe(0);
    expect(await work(x, never)).toBeNull();
  });
  it("waits while AI is stopped, everywhere or in the project, and says which", async () => {
    const x = await started(f.token.rina, { projectId });
    await db.insert(aidlcOrg).values({ killedAt: new Date(), killReason: "test" }).onConflictDoUpdate({ target: aidlcOrg.id, set: { killedAt: new Date(), killReason: "test" } });
    expect([await work(x, never), (await read(f.token.rina, x.id)).waits]).toEqual([null, "orgStopped"]);
    await db.update(aidlcOrg).set({ killedAt: null });
    await withSpace({ spaceIds: [f.spaceId], userId: null }, (tx) => tx.update(aidlcProjects).set({ killedAt: new Date() }));
    expect([await work(x, never), (await read(f.token.rina, x.id)).waits]).toEqual([null, "projectStopped"]);
    await withSpace({ spaceIds: [f.spaceId], userId: null }, (tx) => tx.update(aidlcProjects).set({ killedAt: null }));
    expect(await work(x, tools())).toBe("done");
  });
  it("of a project archived meanwhile: it does not start and says why", async () => {
    const x = await started(f.token.rina, { projectId });
    await db.update(spaces).set({ status: "archived" }).where(eq(spaces.id, f.spaceId));
    expect([await work(x, never), (await read(f.token.rina, x.id)).waits]).toEqual([null, "archived"]);
    expect((await call("DELETE", `${URL}/${x.id}`, { token: f.token.rina })).status).toBe(204);
    expect(await all()).toHaveLength(0);
  });
  it("AI stopped half way stops the agent alone; with the worker's live switch off the agent is not asked at all", async () => {
    const x = await started(f.token.rina, { projectId }), jobs: Job[] = [];
    const slow: SecurityTools = { check: async (j) => {
      await withSpace({ spaceIds: [f.spaceId], userId: null }, (tx) => tx.update(aidlcProjects).set({ killedAt: new Date() }));
      await new Promise((r) => { j.aiOff.addEventListener("abort", r); });
      expect(j.signal.aborted).toBe(false);
      return { report: reportOf(), ...paid };
    } };
    expect(await work(x, slow)).toBe("done");
    await withSpace({ spaceIds: [f.spaceId], userId: null }, (tx) => tx.update(aidlcProjects).set({ killedAt: null }));
    expect(await work(await started(f.token.rina, { projectId }), tools({}, jobs), { live: false })).toBe("done");
    expect(jobs[0]!.agent).toBe(false);
  });
  it("deleted while it goes: it stops, and nothing of it is left", async () => {
    const x = await started(f.token.rina, { projectId });
    const slow: SecurityTools = { check: async (j) => {
      j.onActivity("copy", { kind: "refused" });
      expect((await call("DELETE", `${URL}/${x.id}`, { token: f.token.owen })).status).toBe(204);
      await new Promise((r) => { j.signal.addEventListener("abort", r); });
      throw j.signal.reason;
    } };
    expect(await work(x, slow)).toBeNull();
    expect([await all(), await withSpace({ spaceIds: [f.spaceId], userId: null }, (tx) => tx.select().from(aidlcSecurityActivity))]).toEqual([[], []]);
  });
  it("one left by a worker that died, or that throws, is failed with why and may be started again", async () => {
    const x = await started(f.token.rina, { projectId });
    await withSpace({ spaceIds: [f.spaceId], userId: null }, (tx) => tx.update(checks).set({ state: "running", startedAt: new Date() }).where(eq(checks.id, x.id)));
    // Another worker still at it: this one leaves it alone.
    await trySessionLock(db.$client, "aidlcSecurity", x.id, async () => { expect(await work(x, never)).toBeNull(); });
    expect((await read(f.token.rina, x.id)).state).toBe("running");
    expect(await work(x, never)).toBe("failed");
    expect(await read(f.token.rina, x.id)).toMatchObject({ state: "failed", failure: "interrupted", cost: { lowerBound: true }, can: { again: true } });
    const again = await call("POST", `${URL}/${x.id}/again`, { token: f.token.rina, body: { language: "en" } });
    expect(again.status).toBe(201);
    const y = (await again.json()) as SecurityCheckDto;
    expect(await work(y, never)).toBe("failed");
    expect((await read(f.token.rina, y.id)).failure).toBe("failed");
    expect(await all()).toHaveLength(2);
  });
  it("the terminal keeps so many lines and says that the rest is not there; its lines go after a week, the report stays", async () => {
    const x = await started(f.token.rina, { projectId });
    expect(await work(x, { check: async (j) => { for (let i = 0; i < KEPT_MAX + 50; i++) j.onActivity("review", { kind: "answering" }); return { report: reportOf(), ...paid }; } })).toBe("done");
    const page = (await (await call("GET", `${URL}/${x.id}/activity?after=${KEPT_MAX - 1}`, { token: f.token.rina })).json()) as { items: unknown[] };
    expect(page.items).toEqual([expect.objectContaining({ seq: KEPT_MAX, what: { kind: "shortened" } })]);
    expect(await purgeSecurityActivity(db)).toBe(0);
    expect(await purgeSecurityActivity(db, new Date(Date.now() + 8 * 86_400_000))).toBe(KEPT_MAX);
    expect((await read(f.token.rina, x.id)).report).not.toBeNull();
  });
  it("the sweep removes a copy no check works on, and only its own folders", async () => {
    const x = await started(f.token.rina, { projectId }), copies = path.join(base, "copies"), left = Bun.randomUUIDv7();
    for (const n of [x.id, left, "someone-elses"]) mkdirSync(path.join(copies, n), { recursive: true });
    await securitySweep(db, copies);
    expect([x.id, left, "someone-elses"].map((n) => existsSync(path.join(copies, n)))).toEqual([true, false, true]);
  });
  it("the sweep and the purge work as the app's own database role", async () => {
    await started(f.token.rina, { projectId });
    await db.transaction(async (tx) => { await asAppRole(tx); await securitySweep(tx, path.join(base, "none")); });
    expect(await db.transaction(async (tx) => { await asAppRole(tx); return purgeSecurityActivity(tx); })).toBe(0);
  });
});

it("deleting: who started it, the project's Product Owner or an Admin; anyone else who reads it is refused", async () => {
  const x = await started(f.token.rina, { projectId });
  const no = await call("DELETE", `${URL}/${x.id}`, { token: f.token.dimas });
  expect([no.status, (await codeOf(no)).reason?.key]).toEqual([403, "refusal.checkRemove"]);
  expect((await call("DELETE", `${URL}/${x.id}`, { token: f.token.owen })).status).toBe(204);
  expect((await call("GET", `${URL}/${x.id}`, { token: f.token.rina })).status).toBe(404);
});

it("the database itself hides a project's check outside its space, and shows one without a project", async () => {
  await started(f.token.rina, { projectId });
  const other = await started(f.token.ana, { location: folder });
  const seen = await db.transaction(async (tx) => { await asAppRole(tx); return withSpace({ spaceIds: [f.otherSpaceId], userId: null }, (s) => s.select({ id: checks.id }).from(checks), tx); });
  expect(seen.map((x) => x.id)).toEqual([other.id]);
});
