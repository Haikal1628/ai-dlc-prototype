// A project's product plan (PRD 19.2, docs/aidlc/rancangan-agent-produk.md) as the web reads it: whether one can be made and
// from what, the approved plan's list with what was sent of it, and a plan's documents and pictures as its run holds them.
import path from "node:path";
import { and, desc, eq, inArray, isNotNull, isNull, notInArray } from "drizzle-orm";
import { runDir } from "@starterkit/shared/aidlc/events";
import type { ProductFrom, ProductProposal } from "@starterkit/shared/aidlc/product";
import { ENDED_STAGES } from "@starterkit/shared/aidlc/run";
import type { RunRecord } from "@starterkit/shared/aidlc/store";
import type { AidlcProductDto, AidlcRunProductDto } from "@starterkit/shared/contracts/aidlc";
import type { InTx } from "../../kernel/db";
import { notFound } from "../../kernel/errors";
import type { Ctx } from "../auth";
import { mergeOf } from "./designs";
import { gitEnv, SAFE_GIT } from "./new-project-check";
import { agentsFor, latestOrgPolicy, type OrgPolicy } from "./org-policy";
import { refuse } from "./refuse";
import { resolveRepo } from "./repos";
import { conditionalAgents } from "./rules";
import { aidlcProjects, aidlcRuns as r } from "./schema";
import { APP_ROOT, BUILT, inSpace, notBuiltYet, projectRow, reposRoot, runRow } from "./service";

type Project = typeof aidlcProjects.$inferSelect;
type Run = typeof r.$inferSelect;
/** The conditional agents a plan can't be made without: the technical guide and the design are theirs. */
const NEEDS = ["Architect", "Designer"] as const;
const state = (x: Run) => (x.record as RunRecord).run;
/** Its change is in the project, also when the run was closed after that. */
const inApp = (x: Run) => BUILT.includes(x.stage) || Boolean(mergeOf(state(x)));
/** Closed before its change came in: it stands in nobody's way. */
const dropped = (x: Run) => (ENDED_STAGES as readonly string[]).includes(x.stage) && !inApp(x);

/** What a plan can be made from now, or why none can, and the plan that stands. */
async function standing(tx: InTx, x: Project): Promise<{ from: ProductFrom | null; why: AidlcProductDto["why"]; plan: Run | null }> {
  const plans = await tx.select().from(r).where(and(eq(r.projectId, x.id), isNotNull(r.product))).orderBy(desc(r.number));
  const plan = plans.find((p) => !dropped(p)) ?? null;
  const none = (why: AidlcProductDto["why"]) => ({ from: null, why, plan });
  if (plan) return none(inApp(plan) ? "made" : "going");
  if (!(await notBuiltYet(tx, x))) return { from: "code", why: null, plan };
  // An idea is planned before anything else is asked for: a request at work would not know the plan.
  const [other] = await tx.select({ id: r.id }).from(r).where(and(eq(r.projectId, x.id), isNull(r.product), notInArray(r.stage, [...ENDED_STAGES]))).limit(1);
  return other ? none("started") : { from: "idea", why: null, plan };
}
/** A plan brings its own agents, whatever the project's switches say (they are for its requests); only an Admin's choice for every project keeps one away. */
export const planRoles = (x: Project, org: OrgPolicy | null) => agentsFor([...new Set([...conditionalAgents(x), ...NEEDS])], org);
const agentsOff = async (tx: InTx, x: Project) => {
  const on = planRoles(x, await latestOrgPolicy(tx));
  return NEEDS.filter((a) => !on.includes(a));
};

/** One plan at a time, and none after an approved one. */
function stands(plan: Run | null): void {
  if (plan) throw refuse("invalid_state", inApp(plan) ? "refusal.productMade" : "refusal.productGoing", { n: plan.number });
}
/** A plan may start from this now; refused in words otherwise. Read under the project row's lock, so two sends can't both pass. */
export async function planCheck(tx: InTx, x: Project, from: ProductFrom): Promise<void> {
  const s = await standing(tx, x);
  stands(s.plan);
  if (s.why === "started") throw refuse("invalid_state", "refusal.productStarted");
  if (s.from !== from) throw refuse("invalid_state", from === "idea" ? "refusal.productFrom" : "refusal.productNoCode");
  if ((await agentsOff(tx, x)).length) throw refuse("invalid_state", "refusal.productAgents");
}

/** How far each plan on a page of the Planning list is: approved or not, and how many of its requests were sent and are in the app. One read, whatever the number of plans. */
export async function planProgress(tx: InTx, plans: readonly Run[]): Promise<Map<string, { approved: boolean; requests: number; sent: number; done: number }>> {
  const made = plans.filter((x) => x.product && inApp(x)), projects = [...new Set(made.map((x) => x.projectId))];
  const rows = projects.length ? await tx.select().from(r).where(and(inArray(r.projectId, projects), isNotNull(r.productRequest))) : [];
  return new Map(plans.filter((x) => x.product).map((x) => {
    const list = inApp(x) ? state(x).product?.result?.requests ?? [] : [];
    const of = list.map(({ id }) => rows.filter((s) => s.projectId === x.projectId && s.productRequest === id && !dropped(s)));
    return [x.id, { approved: inApp(x), requests: list.length, sent: of.filter((s) => s.length).length, done: of.filter((s) => s.some(inApp)).length }];
  }));
}

/** The approved plan's list, each with the run it was sent as. */
async function listOf(tx: InTx, x: Project, plan: Run | null): Promise<AidlcProductDto["requests"]> {
  const list = plan && inApp(plan) ? state(plan).product?.result?.requests ?? [] : [];
  if (!list.length) return [];
  const sent = await tx.select().from(r).where(and(eq(r.projectId, x.id), isNotNull(r.productRequest))).orderBy(desc(r.number));
  const of = (id: string) => sent.find((s) => s.productRequest === id && !dropped(s)), done = (id: string) => { const s = of(id); return Boolean(s && inApp(s)); };
  return list.map(({ id, title, text, priority, wave, dependsOn }) => {
    const s = of(id);
    return { id, title, text, priority, wave, sent: s ? { runId: s.id, number: s.number, done: inApp(s) } : null, waitsFor: dependsOn.filter((n) => !done(n)) };
  });
}
/** A suggested request goes once: on the approved list, and not sent already unless that one was closed. */
export async function suggestedCheck(tx: InTx, x: Project, id: string): Promise<void> {
  const one = (await listOf(tx, x, (await standing(tx, x)).plan)).find((q) => q.id === id);
  if (!one) throw refuse("invalid_state", "refusal.productRequestGone");
  if (one.sent) throw refuse("invalid_state", "refusal.productRequestSent", { n: one.sent.number });
}

/** A closed plan comes back under the rules a new one starts by; a closed request of the list, not beside the one sent after it. */
export async function reopenCheck(tx: InTx, x: Project, closed: Run): Promise<void> {
  if (closed.product) await planCheck(tx, x, closed.product);
  const sent = closed.productRequest ? (await listOf(tx, x, (await standing(tx, x)).plan)).find((q) => q.id === closed.productRequest)?.sent : null;
  if (sent) throw refuse("invalid_state", "refusal.productRequestSent", { n: sent.number });
}

export function productOf(ctx: Ctx): Promise<AidlcProductDto> {
  return inSpace(ctx, async (tx) => {
    const x = await projectRow(tx, ctx.space!.id), { from, why, plan } = await standing(tx, x);
    return {
      from, why, agentsOff: await agentsOff(tx, x),
      plan: plan && { runId: plan.id, number: plan.number, from: plan.product!, approved: inApp(plan) },
      requests: await listOf(tx, x, plan),
    };
  });
}

/** The most a document or a picture of a plan may hold; the engine's gate lets far less through. */
const MAX_BYTES = 10 * 1024 * 1024;
/** One file as a commit holds it, byte for byte; null when it has none, or one that is too big. */
async function fileAt(dir: string, commit: string, file: string): Promise<Uint8Array | null> {
  const run = async (args: string[]) => {
    const p = Bun.spawn(["git", ...SAFE_GIT, ...args], { cwd: dir, windowsHide: true, env: gitEnv(), stdin: "ignore", stdout: "pipe", stderr: "ignore", timeout: 30_000 });
    const [out, exit] = await Promise.all([new Response(p.stdout).bytes(), p.exited]);
    return exit === 0 ? out : null;
  };
  const size = await run(["cat-file", "-s", `${commit}:${file}`]);
  if (!size || Number(new TextDecoder().decode(size)) > MAX_BYTES) return null;
  return run(["cat-file", "blob", `${commit}:${file}`]);
}
/** Where a plan's files are: the commit its run's branch ended at, which the project's main holds once it is approved. */
async function heldBy(ctx: Ctx, runId: string): Promise<{ dir: string; commit: string; run: ReturnType<typeof state> } | null> {
  const [row, repoPath] = await inSpace(ctx, async (tx) => [await runRow(tx, ctx.space!.id, runId), (await projectRow(tx, ctx.space!.id)).repoPath] as const);
  const rec = row.record as RunRecord, repo = resolveRepo(repoPath, reposRoot(), APP_ROOT);
  if (!rec.run.product) throw notFound("product plan");
  return rec.run.product.result && !("problem" in repo) && /^[0-9a-f]{40,64}$/.test(rec.head) ? { dir: repo.path, commit: rec.head, run: rec.run } : null;
}

/** A plan's documents as text, only of the version its approval is bound to. */
export async function runProduct(ctx: Ctx, runId: string): Promise<AidlcRunProductDto> {
  const at = await heldBy(ctx, runId);
  if (!at) return { version: null, prd: null, guide: null, design: null };
  const read = async (file: string) => { const b = await fileAt(at.dir, at.commit, file); return b && new TextDecoder().decode(b); };
  const [prd, guide, design] = await Promise.all(["docs/product/prd.md", "docs/product/architecture.md", "DESIGN.md"].map(read));
  return { version: at.run.baselineVersion ?? null, prd: prd ?? null, guide: guide ?? null, design: design ?? null };
}

/**
 * Where a plan's picture lies under its run's folder; null for any name the plan does not give. `before`: the screen as the app had
 * it when its new look was made (PRD 19.8). The ending may be left out: the web's own path to the API lets no dot through.
 */
export function pictureFile(plan: Pick<ProductProposal, "pictures" | "restyle"> | null | undefined, asked: string, of: "pictures" | "before"): string | null {
  const name = asked.endsWith(".png") ? asked : `${asked}.png`;
  return (of === "before" ? plan?.restyle?.before : plan?.pictures)?.includes(name) ? path.posix.join("product", of, name) : null;
}
/** One picture of a drawn screen: only one the plan itself names, and only ever answered as a picture. */
export async function productPicture(ctx: Ctx, runId: string, asked: string, of: "pictures" | "before" = "pictures"): Promise<Response> {
  const at = await heldBy(ctx, runId), file = pictureFile(at?.run.product!.result, asked, of);
  if (!at || !file) throw notFound("picture");
  const bytes = await fileAt(at.dir, at.commit, path.posix.join(runDir(at.run.id), file));
  // The bytes come from a folder agents wrote in: only a PNG is ever answered as one.
  if (!bytes || Buffer.from(bytes.subarray(0, 8)).toString("hex") !== "89504e470d0a1a0a") throw notFound("picture");
  return new Response(new Uint8Array(bytes), { headers: { "Content-Type": "image/png", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" } });
}
