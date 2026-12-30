// A run's attached files reach its agents through the worker and the real engine (F-A7, design ruling A): the file's
// full path is in what the Planner gets on its first step and after a re-plan, and in what the Software Engineer and QA
// get after a send-back. Stub agents only: no network, no Claude call.
import { decideG1 } from "@starterkit/shared/aidlc/run";
import { recordWith, requestRecord } from "@starterkit/shared/aidlc/store";
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { AgentInput, Agents } from "@starterkit/engine/src/agents";
import { createFixture } from "@starterkit/engine/src/fixture";
import { attachmentsBlock } from "@starterkit/engine/src/prompts";
import { stubAgents } from "@starterkit/engine/src/stub";
import { call } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { withSpace } from "../../../spaces";
import { attachmentsRoot } from "../../attachments";
import { setupProjectJob } from "../../new-project";
import { aidlcAttachments, aidlcProjects, aidlcRuns } from "../../schema";
import { reposRoot } from "../../service";
import { PgRunStore } from "../../store";
import { advanceRun, workHome } from "../../worker";
import { aidlcFixture } from "./fixture";

let f: Awaited<ReturnType<typeof aidlcFixture>>;
const made: string[] = [];
const at = (spaceId: string) => ({ spaceIds: [spaceId], userId: null });
const PDF = "%PDF-1.7\nfictional spec\n";

beforeEach(async () => { f = await aidlcFixture(); });
afterEach(() => { for (const p of made.splice(0)) rmSync(p, { recursive: true, force: true }); });

/** A project copied from a sample app on this computer, one run with one attached file (a PDF). */
async function runWithFile(att: { name: string; kind: "pdf" | "png"; bytes: Buffer } = { name: "Spec v2.pdf", kind: "pdf", bytes: Buffer.from(PDF) }) {
  const base = realpathSync(mkdtempSync(path.join(tmpdir(), "aidlc-att-")));
  const src = path.join(base, "own");
  await createFixture(src);
  made.push(base);
  const name = `at ${Math.random().toString(36).slice(2, 8)}`;
  const out = (await (await call("POST", "/v1/aidlc/projects", { token: f.token.ana, body: { name, location: src.replaceAll("\\", "/") } })).json()) as { spaceId: string; project: { id: string } };
  await setupProjectJob(db, { spaceId: out.spaceId, projectId: out.project.id, by: f.ids.ana });
  const [row] = await withSpace(at(out.spaceId), (tx) => tx.select().from(aidlcProjects).where(eq(aidlcProjects.id, out.project.id)));
  made.push(path.join(reposRoot()!, row!.repoPath), path.join(attachmentsRoot(), out.spaceId));
  const store = new PgRunStore({ spaceId: out.spaceId, projectId: out.project.id, on: db });
  const a = requestRecord({ id: 1, title: "Add a farewell message", text: "Users get a farewell message with their name when they leave.", requester: f.ids.ana, at: Date.now() });
  await store.create(a.record, a.events);
  const [run] = await withSpace(at(out.spaceId), (tx) => tx.select().from(aidlcRuns).where(and(eq(aidlcRuns.projectId, out.project.id), eq(aidlcRuns.number, 1))));
  const id = Bun.randomUUIDv7();
  mkdirSync(path.join(attachmentsRoot(), out.spaceId), { recursive: true });
  writeFileSync(path.join(attachmentsRoot(), out.spaceId, id), att.bytes);
  await withSpace(at(out.spaceId), (tx) => tx.insert(aidlcAttachments).values({
    id, spaceId: out.spaceId, uploadedBy: f.ids.ana, runId: run!.id, name: att.name, kind: att.kind, size: att.bytes.length, sha256: "0".repeat(64), attachedAt: new Date(),
  }));
  return { spaceId: out.spaceId, runId: run!.id, store, file: path.join(attachmentsRoot(), out.spaceId, id) };
}

/**
 * Stub agents that note, at each call, whether the block names the file by the run folder's full path. QA finds another
 * criterion not met each time: the same one three times asks for its root cause instead of a new plan (PRD 19.1 Q-2).
 */
function watching(seen: string[]) {
  const s = stubAgents({ qa: [{ verdict: "FAIL" }] });
  const note = (role: string, i: AgentInput) => {
    const b = attachmentsBlock(i) ?? "";
    const full = `${i.dir.replaceAll("\\", "/").replace(/\/+$/, "")}/${i.runDir}attachments/Spec v2.pdf`;
    seen.push(`${role}${i.run.replanning ? " (re-plan)" : ""} #${i.attempt}: ${b.includes(full) ? "path" : "none"}`);
  };
  const w = { ...s } as Agents;
  for (const role of ["planner", "builder", "qa"] as const) {
    const real = s[role] as (i: AgentInput) => Promise<unknown>;
    (w as unknown as Record<string, unknown>)[role] = async (i: AgentInput) => { note(role, i); return real(i); };
  }
  const judge = w.qa;
  w.qa = async (i) => {
    const out = await judge(i);
    const judged = seen.filter((x) => x.startsWith("qa")).length;
    return { ...out, findings: out.findings.map((x) => ({ ...x, criterion: `AC-${judged}` })) };
  };
  return w;
}

describe("a run with an attached file, through the worker", () => {
  it("the Planner sees the path on its first step and after a re-plan; the Software Engineer and QA after a send-back", async () => {
    const r = await runWithFile();
    const seen: string[] = [];
    const deps = { live: true, liveAgents: async () => watching(seen), agents: () => watching(seen) };
    for (let i = 0; i < 80; i++) {
      const rec = (await r.store.load(1))!;
      if (rec.run.stage === "g1") {
        const next = decideG1(rec.run, { person: f.ids.owen, role: "Owner" }, "approve", "", Date.now(), rec.run.baselineVersion ?? undefined);
        expect(next).not.toBeNull();
        const o = recordWith(rec, next!);
        await r.store.save(o.record, o.events, rec.seq);
      }
      const more = (await advanceRun(db, { spaceId: r.spaceId, runId: r.runId }, deps)).more;
      if (!more && (await r.store.load(1))!.run.stage !== "g1") break;
      if (seen.some((x) => x.startsWith("planner (re-plan)"))) break;
    }
    expect(seen.length).toBeGreaterThan(3);
    expect(seen.filter((x) => x.endsWith("none"))).toEqual([]);
    expect(seen[0]).toStartWith("planner");
    expect(seen.some((x) => x.startsWith("builder") && !x.endsWith("#1: path"))).toBe(true); // a send-back
    expect(seen.some((x) => x.startsWith("planner (re-plan)"))).toBe(true);
  }, 240_000);

  it("a working folder removed before every step is made again inside it, and the agents there still get the file's path", async () => {
    const r = await runWithFile();
    const seen: string[] = [];
    const deps = { live: true, liveAgents: async () => watching(seen), agents: () => watching(seen) };
    const [row] = await withSpace(at(r.spaceId), (tx) => tx.select({ projectId: aidlcRuns.projectId }).from(aidlcRuns).where(eq(aidlcRuns.id, r.runId)));
    let removed = false;
    for (let i = 0; i < 80 && seen.length < 2; i++) {
      // The run's folder is taken away before every step: the engine makes it again inside each one.
      const wd = path.join(workHome(row!.projectId), "run-1");
      if (existsSync(path.join(wd, ".git"))) { rmSync(wd, { recursive: true, force: true }); removed = true; }
      const rec = (await r.store.load(1))!;
      if (rec.run.stage === "g1") {
        const o = recordWith(rec, decideG1(rec.run, { person: f.ids.owen, role: "Owner" }, "approve", "", Date.now(), rec.run.baselineVersion ?? undefined)!);
        await r.store.save(o.record, o.events, rec.seq);
      }
      const more = (await advanceRun(db, { spaceId: r.spaceId, runId: r.runId }, deps)).more;
      if (!more && (await r.store.load(1))!.run.stage !== "g1") break;
    }
    expect(removed).toBe(true);
    expect(seen[0]).toBe("planner #1: path");
    expect(seen.filter((x) => x.endsWith("none"))).toEqual([]);
  }, 240_000);

  it("a photo the approved plan names becomes a file of the project, the attachment's own bytes (B8)", async () => {
    const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0xff, 0xfe, 0x0a, 0x0d, 0]), photos = [{ from: "Foto toko.png", to: "src/img/toko.png" }];
    const r = await runWithFile({ name: "Foto toko.png", kind: "png", bytes });
    const agents = stubAgents({ planSummary: { build: "A farewell.", criteria: ["AC-1 farewell names the person."], notIncluded: [], fields: ["frontend"], photos } });
    const deps = { live: true, liveAgents: async () => agents, agents: () => agents };
    const [row] = await withSpace(at(r.spaceId), (tx) => tx.select({ projectId: aidlcRuns.projectId }).from(aidlcRuns).where(eq(aidlcRuns.id, r.runId)));
    const photo = path.join(workHome(row!.projectId), "run-1", photos[0]!.to);
    let asked = false;
    for (let i = 0; i < 80; i++) {
      const rec = (await r.store.load(1))!;
      if (rec.run.stage === "g1") {
        asked = true;
        expect(rec.run.planSummary?.photos).toEqual(photos);
        expect(existsSync(photo)).toBe(false);
        const o = recordWith(rec, decideG1(rec.run, { person: f.ids.owen, role: "Owner" }, "approve", "", Date.now(), rec.run.baselineVersion ?? undefined)!);
        await r.store.save(o.record, o.events, rec.seq);
      }
      const more = (await advanceRun(db, { spaceId: r.spaceId, runId: r.runId }, deps)).more;
      if (!more && (await r.store.load(1))!.run.stage !== "g1") break;
    }
    const run = (await r.store.load(1))!.run;
    expect([asked, run.stage]).toEqual([true, "verified"]);
    expect(readFileSync(photo)).toEqual(bytes);
    expect(run.log.findLast((e) => e.evidence)?.evidence?.files.map((x) => x.path)).toContain(photos[0]!.to);
  }, 240_000);

  it("an attached file missing on the server stops the run with a reason that names it: no agent works without it", async () => {
    const r = await runWithFile();
    rmSync(r.file);
    const seen: string[] = [];
    const deps = { live: true, liveAgents: async () => watching(seen), agents: () => watching(seen) };
    for (let i = 0; i < 6; i++) if (!(await advanceRun(db, { spaceId: r.spaceId, runId: r.runId }, deps)).more) break;
    const run = (await r.store.load(1))!.run;
    expect(seen).toEqual([]);
    expect(run).toMatchObject({ stage: "parked", parkCause: "stepFailed" });
    expect(run.log.at(-1)!.text).toContain("Spec v2.pdf");
  }, 240_000);
});

