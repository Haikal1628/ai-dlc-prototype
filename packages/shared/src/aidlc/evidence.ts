import { maskText } from "../log-redact";
import type { G2Checks } from "./recommend";
import { VERDICTS, type Risk, type Verdict } from "./run";
import { untriedOf, validUntried, type Untried } from "./untried";

/**
 * The G2 facts of PRD §12.13 item 2 as the run log carries them, on the Orchestrator's "Verified PR" event: what the
 * Orchestrator measured from git, CI and the run (never an agent's word), so the final approval card shows what changed and
 * the checks and recommends from these alone. Texts are redacted the way the log is and capped.
 */
export type EvidenceSecurity = "passed" | "notCalled" | "lowOnly";
export interface Evidence {
  /** `untried`: nothing failed, and nobody could build or try the app: never shown as passed. */
  ci: { green: boolean; round: number; untried?: Untried } | null;
  qa: { verdict: Verdict; criteria: QaCriterion[] } | null;
  lockedUnchanged: boolean;
  configUnchanged: boolean;
  safety: { killSwitchOff: boolean; security: EvidenceSecurity };
  files: { path: string; added: number; removed: number }[];
  risk: Risk;
}
export const EVIDENCE_FILES_MAX = 50;
export const EVIDENCE_CRITERIA_MAX = 20;
export const EVIDENCE_TEXT_MAX = 300;
const RISKS: readonly Risk[] = ["Low", "Medium", "High"];
const SECURITY: readonly EvidenceSecurity[] = ["passed", "notCalled", "lowOnly"];

const cut = (s: string) => {
  const m = maskText(s);
  return m.length > EVIDENCE_TEXT_MAX ? `${m.slice(0, EVIDENCE_TEXT_MAX - 1)}…` : m;
};

/**
 * What settled one criterion: a test that ran in CI, a picture of the page, or only reading the code. QA's own word, but a
 * picture only when it was given one (`proofGiven`); absent when QA did not say (an older run).
 */
export const PROOFS = ["test", "picture", "code"] as const;
export type Proof = (typeof PROOFS)[number];
/** One acceptance criterion as the QA Engineer judged it: the goal, met or not, its evidence in words and what kind it is. */
export interface QaCriterion { criterion: string; met: boolean; evidence: string; proof?: Proof }
const kindOf = (c: Pick<QaCriterion, "proof">) => (c.proof ? { proof: c.proof } : {});
/** QA's findings with a "picture" it never got taken for what it was: something read in the code. So is all of it for an app nobody could try. */
export const proofGiven = (findings: readonly QaCriterion[], pictures: number, untried = false): QaCriterion[] =>
  findings.map((c) => (untried || (c.proof === "picture" && pictures === 0) ? { ...c, proof: "code" } : c));
/** QA's goals as the log carries them (the Verified PR's evidence, and every "QA verdict" event): capped and redacted. */
export function qaCriteriaOf(findings: readonly QaCriterion[]): QaCriterion[] {
  return findings.slice(0, EVIDENCE_CRITERIA_MAX).map((c) => ({ criterion: cut(c.criterion), met: c.met, evidence: cut(c.evidence), ...kindOf(c) }));
}
/** What QA says it did not check, as its "QA verdict" event carries it: capped and redacted like the goals. */
export const notCheckedOf = (xs: readonly string[]): string[] => xs.slice(0, EVIDENCE_CRITERIA_MAX).map(cut);
/**
 * QA's one sentence on what to try in the run's test server (PRD 1.10, the G2 card's "What to try"), as logged: one line,
 * redacted and capped like evidence; null when it said nothing. QA's words only: no gate, verdict or recommendation reads it.
 */
export const whatToTryOf = (s: string): string | null => { const one = s.replace(/\s+/g, " ").trim(); return one ? cut(one) : null; };
/** What the engine measured at verify (`EvidenceFacts` in apps/engine/src/evidence.ts), mapped to the logged shape. */
export function evidenceOf(f: {
  ci: { pass: boolean; round: number; untried?: Untried } | null;
  qa: { verdict: Verdict; findings: readonly QaCriterion[] } | null;
  lockedUnchanged: boolean; configUnchanged: boolean; killSwitchActive: boolean;
  /** The Security Engineer's findings when it reviewed this run; null when it was not called. */
  security: readonly { level: string }[] | null;
  files: readonly { path: string; added: number; removed: number }[];
  risk: Risk;
}): Evidence {
  return {
    ci: f.ci ? { green: f.ci.pass, round: f.ci.round, ...(f.ci.untried ? { untried: untriedOf(f.ci.untried) } : {}) } : null,
    qa: f.qa ? { verdict: f.qa.verdict, criteria: qaCriteriaOf(f.qa.findings) } : null,
    lockedUnchanged: f.lockedUnchanged,
    configUnchanged: f.configUnchanged,
    safety: { killSwitchOff: !f.killSwitchActive, security: f.security === null ? "notCalled" : f.security.length ? "lowOnly" : "passed" },
    files: f.files.slice(0, EVIDENCE_FILES_MAX).map((x) => ({ path: cut(x.path), added: x.added, removed: x.removed })),
    risk: f.risk,
  };
}

const str = (x: unknown) => typeof x === "string" && x.length <= EVIDENCE_TEXT_MAX;
const count = (x: unknown) => Number.isInteger(x) && (x as number) >= 0;
const bool = (x: unknown) => typeof x === "boolean";

/** Logged goals as the parser accepts them: at most EVIDENCE_CRITERIA_MAX, each text within its cap, else null. */
export function validCriteria(x: unknown): QaCriterion[] | null {
  if (!Array.isArray(x) || x.length > EVIDENCE_CRITERIA_MAX) return null;
  if (!x.every((c: Record<string, unknown>) => c && str(c.criterion) && bool(c.met) && str(c.evidence) && (c.proof === undefined || (PROOFS as readonly unknown[]).includes(c.proof)))) return null;
  return x.map((c: QaCriterion) => ({ criterion: c.criterion, met: c.met, evidence: c.evidence, ...kindOf(c) }));
}
/** A logged `notChecked` as the parser accepts it: a list of texts within the same caps, else null. */
export const validNotChecked = (x: unknown): string[] | null =>
  Array.isArray(x) && x.length <= EVIDENCE_CRITERIA_MAX && x.every(str) ? [...(x as string[])] : null;
/** A logged `whatToTry` as the parser accepts it: one line within the text cap, else null. */
export const validWhatToTry = (x: unknown): string | null => (str(x) && (x as string).trim() !== "" && !/[\r\n]/.test(x as string) ? (x as string) : null);
/** A logged value as the parser accepts it: the shape above within its caps, else null (the line is refused). */
export function validEvidence(x: unknown): Evidence | null {
  if (!x || typeof x !== "object") return null;
  const e = x as Record<string, unknown>;
  const ci = e.ci as Record<string, unknown> | null;
  const qa = e.qa as Record<string, unknown> | null;
  const safety = e.safety as Record<string, unknown> | undefined;
  const ok = (ci === null || (ci && bool(ci.green) && count(ci.round) && (ci.untried === undefined || validUntried(ci.untried) !== null)))
    && (qa === null || (qa && (VERDICTS as readonly unknown[]).includes(qa.verdict) && Array.isArray(qa.criteria) && qa.criteria.length <= EVIDENCE_CRITERIA_MAX
      && validCriteria(qa.criteria) !== null))
    && bool(e.lockedUnchanged) && bool(e.configUnchanged)
    && safety && bool(safety.killSwitchOff) && (SECURITY as readonly unknown[]).includes(safety.security)
    && Array.isArray(e.files) && e.files.length <= EVIDENCE_FILES_MAX
    && e.files.every((f: Record<string, unknown>) => f && str(f.path) && count(f.added) && count(f.removed))
    && (RISKS as readonly unknown[]).includes(e.risk);
  if (!ok) return null;
  const q = qa as unknown as NonNullable<Evidence["qa"]> | null;
  return {
    ci: ci ? { green: ci.green as boolean, round: ci.round as number, ...(ci.untried ? { untried: validUntried(ci.untried)! } : {}) } : null,
    qa: q ? { verdict: q.verdict, criteria: validCriteria(q.criteria)! } : null,
    lockedUnchanged: e.lockedUnchanged as boolean,
    configUnchanged: e.configUnchanged as boolean,
    safety: { killSwitchOff: safety!.killSwitchOff as boolean, security: safety!.security as EvidenceSecurity },
    files: (e.files as Evidence["files"]).map((f) => ({ path: f.path, added: f.added, removed: f.removed })),
    risk: e.risk as Risk,
  };
}

/**
 * The five checks the card shows and recommends from (decision 24): a fact not measured is left out, so `recommend` says
 * "checks missing" instead of guessing. Safety: the kill switch is off and the Security Engineer sent nothing back (only
 * Low notes, or not called).
 */
/** The five G2 checks in the card's order (PRD §12.13). */
export const G2_CHECK_KEYS: readonly (keyof G2Checks)[] = ["ci", "qaAllMet", "safety", "lockedUnchanged", "configUnchanged"];
/** All five checks, in order: one that did not run is null (not run), so it is never counted as passed. */
export function checkList(c: Partial<G2Checks>): [keyof G2Checks, boolean | null][] {
  return G2_CHECK_KEYS.map((k) => [k, typeof c[k] === "boolean" ? c[k] : null]);
}
export function g2Checks(e: Evidence): Partial<G2Checks> {
  return {
    // Checks that could not try the app did not run in full: counted neither as passed nor as failed.
    ...(e.ci && !e.ci.untried ? { ci: e.ci.green } : {}),
    ...(e.qa ? { qaAllMet: e.qa.verdict === "PASS" && e.qa.criteria.every((c) => c.met) } : {}),
    safety: e.safety.killSwitchOff,
    lockedUnchanged: e.lockedUnchanged,
    configUnchanged: e.configUnchanged,
  };
}
