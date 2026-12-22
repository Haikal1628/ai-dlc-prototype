import { readFileSync } from "node:fs";
import path from "node:path";
import { and, eq, inArray } from "drizzle-orm";
import { importLog } from "@starterkit/shared/aidlc/recorded";
import {
  askQuestion, buildReady, ciResult, decideG2, effectApplied, intakeDone, kill, newRun, planReady, qaResult, systemStop, triaged, withBaseline, withReviewSha,
  type LogEv, type RunState,
} from "@starterkit/shared/aidlc/run";
import { recordWith, requestRecord } from "@starterkit/shared/aidlc/store";
import { db } from "../../kernel/db";
import { log } from "../../kernel/log";
import { aidlcArtifacts, aidlcMemberFlags, aidlcProjects, aidlcRuns, PgRunStore, recordDecision } from "../../modules/aidlc";
import { roles, userRoles } from "../../modules/rbac";
import { hashPassword } from "../../modules/auth";
import { spaceMembers, spaces, withSpace } from "../../modules/spaces";
import { users } from "../../modules/users";
import { SEED_PASSWORD } from "./demo";

/**
 * The AI-DLC demo (WB 6): a fictional company ("Contoh Logistik", contoh = example) in two spaces with one AI-DLC project
 * each, fictional people with example.com addresses holding every AI-DLC role, simulated runs in every state and one
 * recorded run imported from the E3 light run's event log (`aidlc-e3-light.events.jsonl`; its people are the fictional
 * Rina and Dimas, its costs the real E3 spend). Each project has a Product Owner, the one team rule since PRD 0.78, and
 * every decision is taken by someone PRD 0.78 allows: the requester, a Product Owner or an Admin. Simulated costs are illustrative: each such run says so in its log. No job is queued, so nothing runs
 * until someone decides; the projects' folders don't exist, so the worker would park a run as "Repository not found".
 * Refused in production; once only (skipped when a demo space exists).
 */
export const ILLUSTRATIVE = "Demo data: the costs in this run are illustrative, not real spend.";
const SPACES = { tasks: { code: "aidlc-demo-tasks", name: "Contoh Logistik: tasks app" }, invoices: { code: "aidlc-demo-invoices", name: "Contoh Logistik: invoice portal" } } as const;
const PEOPLE = {
  rina: { name: "Rina Saputri", username: "rina.saputri" },
  owen: { name: "Owen Halim", username: "owen.halim" },
  dimas: { name: "Dimas Prakoso", username: "dimas.prakoso" },
  eko: { name: "Eko Wibowo", username: "eko.wibowo" },
  ana: { name: "Ana Kusuma", username: "ana.kusuma" },
  obi: { name: "Obi Tanoto", username: "obi.tanoto" },
  sari: { name: "Sari Lestari", username: "sari.lestari" },
} as const;
type Person = keyof typeof PEOPLE;
const ROLES: Record<keyof typeof SPACES, Partial<Record<Person, string[]>>> = {
  tasks: { rina: ["aidlc_member"], owen: ["aidlc_owner"], dimas: ["aidlc_member"], eko: ["aidlc_member"], obi: ["aidlc_member"] },
  invoices: { rina: ["aidlc_member"], sari: ["aidlc_owner"], dimas: ["aidlc_member"] },
};
/** Q17: Obi only watches the tasks app (both Member permissions off); Ana is the app's Admin (the global role Admin). */
const VIEW_ONLY: Partial<Record<keyof typeof SPACES, Person[]>> = { tasks: ["obi"] };
const APP_ADMIN: Person = "ana";
export const AIDLC_DEMO = { spaces: Object.values(SPACES).map((s) => s.code), people: Object.values(PEOPLE).map((p) => p.username) };

const H = 3_600_000;
const M = (cost: number) => ({ cost, ms: 40_000 });
const LIGHT = (title: string) => ({ title, text: `${title}. Steps to reproduce: 1. Open the task list. 2. Look at the header and the first rows.` });
const FULL = (title: string) => ({ title, text: `${title}. Admins asked for it in the last review; it touches the data the reports read.` });

/** The illustrative-cost note, right after "Request sent", so the last entry (a park card, a gate) stays last. */
const marked = (r: RunState): RunState => {
  const note: LogEv = { actor: "Orchestrator", title: "Demo data", text: ILLUSTRATIVE, at: r.log[0]!.at };
  return { ...r, log: [r.log[0]!, note, ...r.log.slice(1)] };
};

export async function seedAidlcDemo(env: Record<string, string | undefined> = process.env): Promise<void> {
  if (env.NODE_ENV === "production") throw new Error("The AI-DLC demo is refused when NODE_ENV=production.");
  if ((await db.select({ id: spaces.id }).from(spaces).where(inArray(spaces.code, AIDLC_DEMO.spaces))).length) {
    log.info("aidlc demo: its spaces exist; skipped");
    return;
  }
  const hash = await hashPassword(SEED_PASSWORD);
  const id = {} as Record<Person, string>;
  const space = { tasks: Bun.randomUUIDv7(), invoices: Bun.randomUUIDv7() };
  const project = { tasks: Bun.randomUUIDv7(), invoices: Bun.randomUUIDv7() };
  await db.transaction(async (tx) => {
    for (const [k, p] of Object.entries(PEOPLE) as [Person, (typeof PEOPLE)[Person]][]) {
      id[k] = Bun.randomUUIDv7();
      await tx.insert(users).values({ id: id[k], name: p.name, username: p.username, email: `${p.username}@example.com`, passwordHash: hash });
    }
    for (const k of Object.keys(SPACES) as (keyof typeof SPACES)[]) {
      await tx.insert(spaces).values({ id: space[k], code: SPACES[k].code, name: SPACES[k].name });
      for (const [who, roles] of Object.entries(ROLES[k]) as [Person, string[]][]) {
        await tx.insert(spaceMembers).values(roles.map((role) => ({ spaceId: space[k], userId: id[who], role })));
      }
    }
    const [admin] = await tx.select({ id: roles.id }).from(roles).where(eq(roles.name, "Admin"));
    if (admin) await tx.insert(userRoles).values({ userId: id[APP_ADMIN], roleId: admin.id });
  });
  for (const [k, who] of Object.entries(VIEW_ONLY) as [keyof typeof SPACES, Person[]][]) {
    await withSpace({ spaceIds: [space[k]], userId: null }, (tx) => tx.insert(aidlcMemberFlags).values(who.map((p) => ({ spaceId: space[k], userId: id[p], canRequest: false, canApproveOwn: false }))));
  }
  // Project rows and runs are space data: written through withSpace (PgRunStore) and the module's tables.
  for (const k of Object.keys(SPACES) as (keyof typeof SPACES)[]) {
    await withSpace({ spaceIds: [space[k]], userId: null }, (tx) => tx.insert(aidlcProjects).values({
      id: project[k], spaceId: space[k], name: k === "tasks" ? "Tasks app" : "Invoice portal", repoPath: k === "tasks" ? "contoh-tasks-app" : "contoh-invoice-portal",
    }));
  }

  const now = Date.now();
  // PRD 0.78: Rina decides her own requests; Owen, the Product Owner, may decide anyone's (G2 in the Approver seat).
  const rina = id.rina, ana = { person: id.ana, role: "Admin" as const }, byRina = { person: id.rina, role: "Approver" as const }, byOwen = { person: id.owen, role: "Approver" as const };
  const base = (n: number, t: { title: string; text: string }, at: number) => newRun({ id: n, ...t, requester: rina, at });
  const verified = (r: RunState, at: number) => withReviewSha(qaResult(ciResult(buildReady(triaged(intakeDone(r, at), at), at + H / 4, M(0.42)), true, at + H / 3, 60_000), "PASS", at + H / 2, M(0.18)), "5e3d1c0a9b8f7e6d5c4b3a291807f6e5d4c3b2a1");
  const tasks: RunState[] = [];
  /** The people's decisions in these runs, written as decision rows like the decision route writes them. */
  type Seeded = { gate: "g2" | "kill"; choice: string; personId: string; role: string; boundTo: string | null; reason: string };
  const decided = new Map<number, Seeded>();
  // Merged (light): G2 approved by Rina, who asked for it, the merge applied.
  { const v = verified(base(1, LIGHT("Fix typo in the greeting label"), now - 50 * H), now - 50 * H);
    tasks.push(effectApplied(decideG2(v, byRina, "approve", "Diff and evidence read.", now - 48 * H, undefined, v.reviewSha!)!, { kind: "merge", sha: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678" }, now - 48 * H));
    decided.set(1, { gate: "g2", choice: "approve", personId: byRina.person, role: "Approver", boundTo: v.reviewSha!, reason: "Diff and evidence read." }); }
  // Waiting for G1 (full): the Goal Baseline is ready for the Owner.
  tasks.push(withBaseline(planReady(triaged(intakeDone(base(2, FULL("Export monthly report to CSV"), now - 5 * H), now - 5 * H), now - 5 * H), now - 4 * H, M(0.65)), "b".repeat(64)));
  // A blocking question for the Owner from the Planner.
  tasks.push(askQuestion(triaged(intakeDone(base(3, FULL("Add a due date to every task"), now - 3 * H), now - 3 * H), now - 3 * H), "Planner",
    { text: "Should overdue tasks move to the top of the list?", options: ["Yes, overdue first", "No, keep the current order"], blocking: true }, now - 2 * H, M(0.21)));
  // Building: the Builder is at work.
  tasks.push({ ...buildReady(triaged(intakeDone(base(4, LIGHT("Fix the task count in the header"), now - H), now - H), now - H), now - H / 2, M(0.37)), stage: "building" as const });
  // Verified: waiting for G2.
  tasks.push(verified(base(5, LIGHT("Fix the date format on the task list"), now - 7 * H), now - 7 * H));
  // Parked by the system (the repository moved), for the Admin. No cost cap parks a run (PRD 1.27: no cost limits).
  tasks.push(systemStop({ ...buildReady(triaged(intakeDone(base(6, LIGHT("Fix the sort order of done tasks"), now - 26 * H), now - 26 * H), now - 26 * H), now - 25 * H, M(0.96)), stage: "building" as const },
    "repoMissing", "No folder named tasks-app in the repositories root.", now - 25 * H));
  // Rejected at G2 by Owen, the Product Owner.
  { const v = verified(base(7, LIGHT("Fix the archive button label"), now - 30 * H), now - 30 * H);
    const why = "The label still says Archive in the menu; the change misses half the cases.";
    tasks.push(decideG2(v, byOwen, "reject", why, now - 29 * H, undefined, v.reviewSha!)!);
    decided.set(7, { gate: "g2", choice: "reject", personId: byOwen.person, role: "Approver", boundTo: v.reviewSha!, reason: why }); }
  // Stopped by the project Admin's kill switch.
  tasks.push(kill(triaged(intakeDone(base(8, FULL("Delete tasks in bulk"), now - 10 * H), now - 10 * H), now - 10 * H), ana, "Bulk deletes need a recovery plan first.", now - 9 * H)!);
  decided.set(8, { gate: "kill", choice: "kill", personId: ana.person, role: "Admin", boundTo: null, reason: "Bulk deletes need a recovery plan first." });
  const invoices = [base(1, LIGHT("Fix rounding on invoice totals"), now - H / 3)];

  const write = async (k: keyof typeof SPACES, runs: RunState[]) => {
    const store = new PgRunStore({ spaceId: space[k], projectId: project[k], on: db });
    for (const r of runs) {
      // A record nothing has been logged from yet (seq 0), holding the run in its state: every log entry becomes an event.
      const blank = { ...requestRecord({ id: r.id, title: r.title, text: r.text, requester: rina, at: r.log[0]!.at }).record, seq: 0, logged: 0 };
      const out = recordWith(blank, marked(r));
      await store.create(out.record, out.events);
      const d = k === "tasks" ? decided.get(r.id) : undefined;
      if (d) {
        await withSpace({ spaceIds: [space[k]], userId: null }, async (tx) => {
          const [row] = await tx.select({ id: aidlcRuns.id }).from(aidlcRuns).where(and(eq(aidlcRuns.projectId, project[k]), eq(aidlcRuns.number, r.id)));
          await recordDecision(tx, { spaceId: space[k], runId: row!.id, events: out.events, fallbackSeq: out.record.seq, ...d });
        });
      }
    }
  };
  await write("tasks", tasks);
  await write("invoices", invoices);

  // One recorded run: the E3 light run's own event log, read-only, as POST runs/import stores it.
  const jsonl = readFileSync(path.join(import.meta.dir, "aidlc-e3-light.events.jsonl"), "utf8");
  const sha256 = new Bun.CryptoHasher("sha256").update(jsonl).digest("hex");
  const imported = importLog(jsonl.split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l) as unknown), { id: tasks.length + 1, title: "Initials for user avatars", sha256 });
  if ("problem" in imported) throw new Error(`aidlc demo: the E3 log does not import: ${imported.problem}`);
  await new PgRunStore({ spaceId: space.tasks, projectId: project.tasks, on: db, source: "recorded" }).create(imported.record, imported.events);
  await withSpace({ spaceIds: [space.tasks], userId: null }, async (tx) => {
    const [row] = await tx.select({ id: aidlcRuns.id }).from(aidlcRuns).where(and(eq(aidlcRuns.projectId, project.tasks), eq(aidlcRuns.number, tasks.length + 1)));
    await tx.insert(aidlcArtifacts).values({ id: Bun.randomUUIDv7(), spaceId: space.tasks, runId: row!.id, kind: "events", path: `.aidlc/runs/${imported.record.recorded!.fromRun}/events.jsonl`, sha256 });
  });
  log.info("aidlc demo done (2 spaces, 9 simulated runs, 1 recorded)");
}
