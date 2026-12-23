// The real worker process (src/worker.ts) and F-A12: it makes the notices that are missing, runs the daily summary's job on
// its schedule, and without mail settings says so by name, never by value, and does the rest of its work.
import { expect, it } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { recordWith, requestRecord, type RunRecord } from "@starterkit/shared/aidlc/store";
import { db } from "../../../../kernel/db";
import { boss, enqueue, JOB_TZ, QUEUES } from "../../../../kernel/jobs";
import { notificationDeliveries, notificationEvents as events } from "../../../notifications";
import { aidlcOrg, aidlcProjects } from "../../schema";
import { PgRunStore } from "../../store";
import { aidlcFixture } from "./fixture";

const until = async (what: string, ok: () => Promise<boolean>) => {
  for (const end = Date.now() + 60_000; Date.now() < end; await Bun.sleep(200)) if (await ok()) return;
  throw new Error(`never happened: ${what}`);
};

it("makes missing notices, runs the daily summary on its schedule, and works on without mail settings", async () => {
  const f = await aidlcFixture(), root = await mkdtemp(join(tmpdir(), "notice-worker-")), q = await boss();
  await db.delete(aidlcOrg);
  for (const name of [QUEUES.aidlcDigest, QUEUES.notificationReconcile, QUEUES.notificationEmail]) await q.deleteAllJobs(name);
  for (const [name, key] of [[QUEUES.aidlcDigest, "aidlc-digest"], [QUEUES.notificationReconcile, "notification-reconcile"]] as const) await q.unschedule(name, key);
  const projectId = Bun.randomUUIDv7(), at = Date.now() - 60_000;
  await db.insert(aidlcProjects).values({ id: projectId, spaceId: f.spaceId, name: "Tasks app", repoPath: "notices/worker" });
  const out = requestRecord({ id: 1, title: "Add a due date", text: "Show it.", requester: f.ids.rina, at }), rec = out.record as RunRecord;
  const next = recordWith(rec, { ...rec.run, applying: null, stage: "g1", at, log: [...rec.run.log, { actor: "Orchestrator", title: "Merged", text: "", at }] });
  await new PgRunStore({ spaceId: f.spaceId, projectId, source: "live" }).create(next.record, [...out.events, ...next.events]);

  const probe = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response() }), port = probe.port!;
  await probe.stop(true);
  const worker = Bun.spawn([process.execPath, "--no-env-file", "src/worker.ts"], { stdout: "pipe", stderr: "pipe", env: {
    NODE_ENV: "production", DATABASE_URL: process.env.DATABASE_URL!, DATA_ENCRYPTION_KEY: process.env.DATA_ENCRYPTION_KEY!, REPORT_ROOT: root,
    API_HOST: "127.0.0.1", WORKER_HEALTH_PORT: String(port), MAIL_TRANSPORT: "smtp", SMTP_URL: "smtp://u:hunter2-mail@mail.example.com",
  } });
  const logs = Promise.all([new Response(worker.stdout).text(), new Response(worker.stderr).text()]);
  try {
    await until("the notice of the waiting run", async () => (await db.select().from(events).where(eq(events.type, "aidlc.decision_waiting"))).length === 1);
    await until("the schedules", async () => (await q.getSchedules(QUEUES.notificationReconcile)).length === 1);
    expect((await q.getSchedules(QUEUES.aidlcDigest)).map((x) => [x.cron, x.timezone])).toEqual([["0 8 * * *", JOB_TZ]]);
    const id = await enqueue(QUEUES.aidlcDigest, {}, { key: "test" });
    await until("the summary's job", async () => (await q.getJobById(QUEUES.aidlcDigest, id!))?.state === "completed");
    expect((await db.select().from(events).where(eq(events.type, "aidlc.daily_digest"))).length).toBeGreaterThan(0);
    await until("the inbox items", async () => (await db.select().from(notificationDeliveries)).length > 0);
    // No mail settings: the emails wait, none is tried.
    expect(new Set((await db.select().from(notificationDeliveries)).map((d) => d.status))).toEqual(new Set(["pending"]));
  } finally {
    worker.kill("SIGTERM");
    await worker.exited;
    await rm(root, { recursive: true, force: true });
  }
  const output = (await logs).join("");
  expect(output).toContain("notification emails are off");
  for (const key of ["SMTP_URL", "MAIL_FROM", "APP_URL"]) expect(output).toContain(key);
  expect(output).not.toContain("hunter2");
}, 150_000);
