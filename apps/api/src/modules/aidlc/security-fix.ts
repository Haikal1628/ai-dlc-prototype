/**
 * "Fix selected" (PRD 19.9, K-4 to K-6 and K-11): the ticked findings of a report become one ordinary request that carries them,
 * under the same rules as any other. A check without a project gets its project now, once: the request is sent with it and
 * waits for its folder, and the next one from the same report goes to that project too. The report itself never changes.
 */
import { and, desc, eq, inArray } from "drizzle-orm";
import type { CheckLanguage, FixFinding, SecurityFixes, SecurityReport } from "@starterkit/shared/aidlc/security-check";
import { WHOLE_APP } from "@starterkit/shared/aidlc/parts";
import type { FixFindingsBody, FixFindingsDto } from "@starterkit/shared/contracts/aidlc-security";
import type { InTx } from "../../kernel/db";
import { ApiError, notFound } from "../../kernel/errors";
import { type Ctx, currentMutationActor } from "../auth";
import { isSpaceArchived, spaces, withSpace } from "../spaces";
import { makeProject } from "./new-project";
import { refuse } from "./refuse";
import { aidlcSecurityChecks as c, aidlcSecurityFixes as fx } from "./schema";
import { checkRow, readerOf, reading } from "./security-checks";
import { projectRow, sendRun } from "./service";

type Check = typeof c.$inferSelect;

/** The findings as the request carries them, in the report's order; one the report does not have is refused. */
export function chosen(check: Pick<Check, "id" | "report">, ids: readonly string[]): SecurityFixes {
  const report = check.report as SecurityReport | null;
  if (!report) throw refuse("invalid_state", "refusal.fixNotDone");
  const findings = report.findings.filter((f) => ids.includes(f.id)).map(({ id, keys, level, kind, title, effect, fix, places, morePlaces, tool, refs, library, needs }): FixFinding => ({ id, keys, level, kind, title, effect, fix, places, morePlaces, tool, refs, library, needs }));
  if (findings.length !== ids.length) throw refuse("bad_request", "refusal.fixUnknown");
  return { check: check.id, commit: report.commit, findings };
}

const WORDS: Record<CheckLanguage, { one: string; many: (n: number) => string; intro: string; more: (n: number) => string }> = {
  id: { one: "Perbaiki celah keamanan", many: (n) => `Perbaiki ${n} temuan keamanan`, intro: "Perbaiki temuan dari laporan keamanan ini, tanpa mengubah hal lain:", more: (n) => `- dan ${n} temuan lain yang ikut dibawa request ini` },
  en: { one: "Fix a security weakness", many: (n) => `Fix ${n} security findings`, intro: "Fix these findings of the security report and change nothing else:", more: (n) => `- and ${n} more that this request carries` },
};
const TITLE_MAX = 120, TEXT_MAX = 2_000;
const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}\u2026` : s);
/** What people read as the request, in the report's language. The findings in full go with the request, not in its words. */
export function requestWords(language: CheckLanguage, findings: readonly FixFinding[]): { title: string; text: string } {
  const w = WORDS[language], lines = findings.map((f) => `- ${f.id}: ${cut(f.title, 160)} (${f.places[0]?.file ?? ""}${f.places[0]?.line ? `:${f.places[0].line}` : ""})`), out = [w.intro];
  for (const [n, l] of lines.entries()) {
    const rest = lines.length - n;
    if ([...out, l, ...(rest > 1 ? [w.more(rest - 1)] : [])].join("\n").length > TEXT_MAX) { out.push(w.more(rest)); break; }
    out.push(l);
  }
  return { title: findings.length === 1 ? cut(`${w.one}: ${findings[0]!.title}`, TITLE_MAX) : w.many(findings.length), text: out.join("\n") };
}

/** The space of the project a check without one got from an earlier request, whoever made it; null: none yet. */
async function placeOf(tx: InTx, checkId: string): Promise<string | null> {
  const ids = (await tx.select({ id: spaces.id }).from(spaces)).map((x) => x.id);
  if (!ids.length) return null;
  const [was] = await withSpace({ spaceIds: ids, userId: null }, (s) => s.select({ spaceId: fx.spaceId }).from(fx).where(and(inArray(fx.spaceId, ids), eq(fx.checkId, checkId))).orderBy(desc(fx.createdAt)).limit(1), tx);
  return was?.spaceId ?? null;
}

export async function fixFindings(ctx: Ctx, id: string, b: FixFindingsBody): Promise<FixFindingsDto> {
  const who = await readerOf(ctx), { check, at } = await reading(who, async (tx) => ({ check: (await checkRow(tx, who, id)).check, at: await placeOf(tx, id) }));
  const fixes = chosen(check, b.findings), language = (check.report as SecurityReport).language, words = { ...requestWords(language, fixes.findings), part: WHOLE_APP };
  const keep = (tx: InTx, spaceId: string, runId: string) => tx.insert(fx).values({ id: Bun.randomUUIDv7(), spaceId, checkId: id, runId, findings: fixes.findings.map((f) => f.id) });
  /** The check, still there: deleted meanwhile, nothing is sent. Its lock puts two presses one after another. */
  const hold = async (tx: InTx) => { if (!(await tx.select({ id: c.id }).from(c).where(eq(c.id, id)).for("update")).length) throw notFound("security check"); };
  const spaceId = check.spaceId ?? at;
  if (spaceId) {
    if (!who.spaceIds.includes(spaceId)) throw refuse("forbidden", "refusal.fixElsewhere");
    return withSpace({ spaceIds: [spaceId], userId: who.id }, async (tx) => {
      const actor = await currentMutationActor(tx, ctx, null, "request"), x = await projectRow(tx, spaceId, true);
      await hold(tx);
      if (await isSpaceArchived(tx, spaceId)) throw new ApiError("space_archived");
      if (x.setup === "failed") throw refuse("invalid_state", "refusal.setupFailed");
      if (x.setup === "pending") throw refuse("invalid_state", "refusal.setupPendingSend");
      const { made } = await sendRun(tx, actor, x, words, fixes);
      await keep(tx, spaceId, made.id);
      return { spaceId, projectId: x.id, runId: made.id, number: made.number };
    });
  }
  const { spaceId: made, project, first } = await makeProject(ctx, { name: b.projectName ?? check.name, location: check.location }, {
    check: async (tx) => { await hold(tx); if (await placeOf(tx, id)) throw refuse("invalid_state", "refusal.fixElsewhere"); },
    send: async (tx, x) => { const { made: run } = await sendRun(tx, ctx, x, words, fixes); await keep(tx, x.spaceId, run.id); return run; },
  });
  return { spaceId: made, projectId: project.id, runId: first!.id, number: first!.number };
}
