import { formatTime } from "@starterkit/ui/lib/format";
import type { AidlcRunDetailDto, AidlcRunViewerDto } from "@starterkit/shared/contracts/aidlc";
import { blockText, failureCode, impactCode, VERDICTS, type AttemptsCode, type BlockCode, type FailureCard, type FailureCode, type Role, type RunState, type Verdict } from "@starterkit/shared/aidlc/run";
import { ruledBy } from "@starterkit/shared/aidlc/org-policy";
import { withArticle } from "@starterkit/shared/aidlc/names";
import { lineCode, statusLine } from "@starterkit/shared/aidlc/status";
import { parseTitle } from "@starterkit/shared/aidlc/event-titles";
import type { T } from "./i18n";

/**
 * Content-language ruling (a) on W1: what the page derives from codes is worded in the viewer's language here; free text
 * stays as recorded, and the event log and audit keep the English source. A line worded from an English source carries
 * it as `original` (principle 11, "Show original"); in English there is nothing to show, so no original.
 */
export interface Words { text: string; original?: string }
const withOriginal = (t: T, text: string, english: string): Words => (t.lang === "en" ? { text } : { text, original: english });

/** Why the caller may not decide (the run detail's `viewer.blocked`, a shared block code). */
export function blockWords(t: T, b: BlockCode): Words {
  const role = (r: Role) => t.actor(r);
  // English needs its article ("an Admin", "a Product Owner"); Indonesian has none.
  const a = (r: Role) => (t.lang === "en" ? withArticle(role(r)) : role(r));
  const text = ((): string => {
    switch (b.code) {
      case "notAt": return t(`block.notAt.${b.d}`);
      case "alreadyDecided": return t("block.alreadyDecided", { person: b.person, time: formatTime(b.at) });
      case "applying": return t("block.applying");
      case "recorded": return t("block.recorded");
      case "wrongRole":
        // G3, a rollback and an answer: the requester, an Owner or an Admin, all named.
        return b.d === "g3" || b.d === "rollback" || b.d === "answer"
          ? t(`block.wrongRole.${b.d}`, { need: a(b.need), admin: a("Admin"), have: role(b.have) })
          : t(`block.wrongRole.${b.d}`, { need: a(b.need), have: role(b.have) });
      case "requestedRun": return t("block.requestedRun", { role: role("Approver") });
      case "decidedG1": return t("block.decidedG1");
      case "directedCode": return t("block.directedCode");
      case "reasonRequired": return t(b.act === "cancel" ? "block.reasonRequiredCancel" : b.act === "rollback" ? "block.reasonRequiredRollback" : "block.reasonRequired");
      case "baselineChanged": return t("block.baselineChanged", { version: b.version });
      case "commitChanged": return t("block.commitChanged", { sha: b.sha });
      case "notMember": return t("block.notMember");
      case "notLatestRelease": return t("block.notLatestRelease", { run: b.run });
      case "killSwitchOn": return t("block.killSwitchOn");
      case "productionBusy": return t("block.productionBusy", { run: b.run });
      case "cannotRequest": return t("block.cannotRequest", { owner: a("Owner"), admin: a("Admin") });
      case "needsRole":
        // PRD 0.78 and 1.09: G1, G2, G3, a rollback and an answer belong to the requester, a Product Owner or an Admin, whatever seat the code names.
        if (b.act === "g1" || b.act === "g2" || b.act === "g3" || b.act === "rollback" || b.act === "answer") return t("block.needsRequester");
        // The final approval is the Admin's already (decision 31 revised): escalating it names no one else.
        return b.escalated && b.role !== "Approver" ? t("block.needsRoleEscalated", { role: a(b.role), admin: role("Admin") }) : t("block.needsRole", { role: a(b.role) });
    }
  })();
  return withOriginal(t, text, blockText(b));
}

/**
 * The L1 line without its time (StatusLine adds when the last event happened). `waiting`: who may decide now, by name, as the
 * server has them; without it, by role, which is not true of every requester (Can approve own requests may be off).
 */
export function lineWords(t: T, r: RunState, waiting?: AidlcRunDetailDto["waitingFor"]): Words {
  const english = statusLine(r), names = waiting ? [...(waiting.you ? [t("line.you")] : []), ...waiting.names] : [];
  const people = names.length ? new Intl.ListFormat(t.lang, { type: "disjunction" }).format(names) : null;
  if (t.lang === "en" && !people) return { text: english };
  const c = lineCode(r), a = t.actor;
  const text = ((): string => {
    switch (c.stage) {
      case "applying": return t(`line.applying.${c.effect}`);
      case "merged": return c.push ? t(`push.${c.push.key}`, c.push.vars) : t("line.merged");
      case "intake": case "triage": case "ci": case "killed": return t(`line.${c.stage}`);
      case "planning": return t(c.replanning ? "line.replanning" : "line.planning", { actor: a("Planner") });
      case "g1": case "needsInput": case "g3": return t(`line.${c.stage}`, { who: people ?? t("line.deciders", { owner: a("Owner"), admin: a("Admin") }) });
      case "building": return c.reworks ? t("line.reworking", { actor: a("Builder"), n: c.reworks }) : t("line.building", { actor: a("Builder") });
      case "qa": return t("line.qa", { actor: a("QA") });
      case "verified": return t("line.verified"); // the sender, a Product Owner or an Admin: no one role to name
      case "parked": {
        const who = people ?? t(c.by === "Admin" ? "line.waitThe" : "line.waitA", { actor: a(c.by) });
        return t("line.parked", { what: c.cause ? whatWords(t, c.cause) : t("line.parkedUnknown"), who });
      }
      case "rejected": return t(c.closed ? (c.afterRelease ? "line.closedAfterRelease" : c.afterMerge ? "line.closedAfterMerge" : "line.closed") : "line.rejected");
      case "staging": return t(c.ready ? "line.stagingReady" : "line.staging", { actor: a("Orchestrator") });
      case "releasing": return t(c.rollingBack ? "line.releasingBack" : "line.releasing", { actor: a("Orchestrator") });
      case "live": return c.rollingBack ? t("line.liveBack", { actor: a("Orchestrator") }) : t("line.live");
      case "rolledBack": return t("line.rolledBack");
    }
  })();
  return t.lang === "en" ? { text } : { text, original: english };
}

function whatWords(t: T, cause: FailureCode["cause"]): string {
  if (cause === "reworkRequestLimit") return t("what.reworkRequestLimit", { actor: t.actor("Approver") });
  if (cause === "questionTimeout") return t("what.questionTimeout", { actor: t.actor("Builder") });
  return t(`what.${cause}`);
}
function attemptsWords(t: T, a: AttemptsCode, by: FailureCode["by"]): string {
  const left = (used: number, max: number) => (used >= max ? t("attempts.noneLeft") : t("attempts.left", { n: max - used }));
  switch (a.kind) {
    case "ci": return t("attempts.ci", { used: a.used, max: a.max, left: left(a.used, a.max), total: a.total });
    case "qa": return t("attempts.qa", { reworks: a.reworks, rework: a.rework, replans: a.replans, replan: a.replan });
    case "reworkRequest": return t("attempts.reworkRequest", { reworks: a.reworks, rework: a.rework });
    case "gate": case "budget": case "changed": case "mergeConflict": case "stepCost": return t(`attempts.${a.kind}`);
    case "systemStop": return t("attempts.systemStop", { actor: t.actor(by) });
    case "timeout": case "deploy": return t(`attempts.${a.kind}`, { actor: t.actor("Admin") });
    case "closeOnly": return t("attempts.closeOnly");
    case "default": return t("attempts.default", { reworks: a.reworks, rework: a.rework, left: left(a.reworks, a.rework), ci: a.ci, ciMax: a.ciMax });
  }
}

/**
 * The failure card in the viewer's language from its code; the cause is what the engine wrote and stays as recorded. In
 * English the recorded card is the source and is shown as it is.
 */
export function failureWords(t: T, c: FailureCode, recorded: FailureCard, outside?: string | null): { card: FailureCard; original?: FailureCard } {
  // A change the gate kept refusing for writing outside the request's part parks as qaLimit, whose sentence blames QA,
  // which never saw it (Alvien, 23 Dec 2026): it is worded from what happened, in English too.
  const away = outside ? { what: t("ui.run.outside.what"), cause: t("ui.run.outside.cause", { part: outside }) } : null;
  if (t.lang === "en") return { card: away ? { ...recorded, ...away } : recorded };
  const who = t(c.by === "Admin" ? "next.whoThe" : "next.who", { actor: t.actor(c.by) });
  const options = t(({ close: "next.optionsClose", deploy: "next.optionsDeploy", full: "next.optionsFull", light: "next.optionsLight" } as const)[c.options]);
  const impact = { notMerged: "failure.impactText", notReleased: "failure.impactNotReleased", rollbackUnfinished: "failure.impactRollbackUnfinished" } as const;
  return {
    card: {
      what: away?.what ?? whatWords(t, c.cause), cause: away?.cause ?? recorded.cause, causedBy: c.causedBy, impact: t(impact[impactCode(c.cause)]), attempts: attemptsWords(t, c.attempts, c.by),
      next: c.escalated ? t("next.textEscalated", { who, admin: t.actor("Admin"), options }) : t("next.text", { who, options }),
    },
    original: recorded,
  };
}

const ERROR_KEYS = ["invalid_state", "self_approval", "forbidden", "not_found", "space_archived", "bad_request", "rate_limited"] as const;
/**
 * An API refusal in the viewer's language: the error code picks the catalog's words, the server's English message is kept
 * as the original. In English the server's message is the more exact text, so it is shown. After a refusal the page
 * reads the run again, whose `viewer.blocked` then says exactly why, in the viewer's language.
 */
export function errorWords(t: T, e: unknown): Words {
  const code = typeof e === "object" && e && "code" in e && typeof e.code === "string" ? e.code : null;
  const message = e instanceof Error ? e.message : "";
  if (t.lang === "en" && code) return { text: message };
  const known = ERROR_KEYS.find((k) => k === code);
  return known ? { text: t(`error.${known}`), original: message } : { text: t("error.unknown"), ...(code ? { original: message } : {}) };
}

const GATES = ["g1", "g2", "g3", "answer", "parked"] as const;
export type Gate = (typeof GATES)[number];
/** What the run page may ask: the decision a run waits on, and a rollback of a live run (never waited on). */
// "release" is G3's Release choice alone (the kill switch, another run changing production).
const ACTS = [...GATES, "rollback", "release"] as const;
export type RunAct = (typeof ACTS)[number];
/** Everything the run page words from the run detail: the L1 line, the failure card of a park, why each act is blocked. */
export interface RunWords { line: Words; failure: { card: FailureCard; original?: FailureCard } | null; blocked: Record<RunAct, Words | null> }
/** The part a qaLimit stop kept writing outside of: the gate's refusal (contract 3.3) right before the park; else null. */
function outsidePart(r: RunState): string | null {
  if (r.parkCause !== "qaLimit") return null;
  const at = r.log.findLastIndex((e) => e.title === "Run parked");
  return at > 0 && r.log[at - 1]!.title === "Change outside the area" ? r.area?.name ?? null : null;
}
export function runWords(t: T, d: { run: AidlcRunDetailDto["run"]; rules: AidlcRunDetailDto["rules"]; viewer: AidlcRunViewerDto; waitingFor?: AidlcRunDetailDto["waitingFor"] }): RunWords {
  const run = d.run as unknown as RunState;
  const recorded = [...run.log].reverse().find((e) => e.card)?.card;
  const code = run.stage === "parked" ? failureCode(run, ruledBy(d.rules)) : null;
  return {
    line: lineWords(t, run, d.waitingFor),
    failure: recorded && code ? failureWords(t, code, recorded, outsidePart(run)) : recorded ? { card: recorded } : null,
    blocked: Object.fromEntries(ACTS.map((g) => [g, d.viewer.blocked[g] ? blockWords(t, d.viewer.blocked[g] as BlockCode) : null])) as Record<RunAct, Words | null>,
  };
}

/**
 * An event's title: a known one (`parseTitle`, anchored) in the viewer's words, in English too (no gate codes: B9), with
 * the recorded English as the original where they differ; an unknown one (an older log's) is shown as recorded.
 */
export function titleWords(t: T, title: string): Words {
  const p = parseTitle(title);
  if (!p) return { text: title };
  const { path, risk, gate, applied, verdict, ...rest } = p.params;
  const vars: Record<string, string> = { ...rest };
  if (path) vars.path = t(`titlePath.${path as "light" | "full"}`);
  if (risk) vars.risk = t(`titleRisk.${risk as "High" | "Medium" | "Low"}`);
  if (verdict) vars.verdict = VERDICTS.includes(verdict as Verdict) ? t(`out.verdict.${verdict as Verdict}`) : verdict;
  if (gate) vars.gate = gateWords(t, gate);
  if (applied) vars.applied = gateWords(t, applied);
  const text = (t as unknown as (k: string, v: Record<string, string>) => string)(`title.${p.key}`, vars);
  return text === title ? { text } : { text, original: title };
}
/** A gate as a title or a sentence of the log records it (G1, G2, "The question"), in the viewer's words. */
export const gateWords = (t: T, gate: string): string => t(gate === "The question" ? "titleGate.question" : `titleGate.${gate as "G1" | "G2"}`);
