import { maskText } from "../log-redact";
import { shortPlan } from "./plan-summary";
import type { RunState } from "./run";

/**
 * The plan check (PRD 12.13 item 4, decision 24 stage 2): a separate AI, never the System Analyst who wrote the plan,
 * compares the request with the plan in short form and suggests approving it or asking for a change, with two or three
 * reasons and what a person should still check. It never suggests rejecting and it decides nothing. An answer that fails
 * `planCheckOf` is none: the approval goes on without a suggestion.
 */
export interface PlanCheck { recommend: "approve" | "change"; reasons: string[]; check: string[] }
/** The check of one plan version; `result` null: it was tried and gave nothing usable, so it isn't tried again. */
export interface BoundPlanCheck { version: string; result: PlanCheck | null }

export const PLAN_CHECK_MAX = { text: 300, check: 5 } as const;
/** Each line in one row, without control or text-direction characters, redacted the way the log is, and capped. */
const clean = (s: string) => {
  const one = maskText(s.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]+/g, " ").trim());
  return one.length > PLAN_CHECK_MAX.text ? `${one.slice(0, PLAN_CHECK_MAX.text - 1)}…` : one;
};
const lines = (x: unknown): string[] | null =>
  Array.isArray(x) && x.every((v) => typeof v === "string") ? (x as string[]).map(clean).filter(Boolean) : null;

/** The checker's answer when it is one: approve or change, two or three reasons, at most five things to check; else null. */
export function planCheckOf(x: unknown): PlanCheck | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const reasons = lines(o.reasons), check = lines(o.check);
  if ((o.recommend !== "approve" && o.recommend !== "change") || !reasons || !check) return null;
  if (reasons.length < 2 || reasons.length > 3 || check.length > PLAN_CHECK_MAX.check) return null;
  return { recommend: o.recommend, reasons, check };
}

type Checked = Pick<RunState, "stage" | "applying" | "triage" | "baselineVersion" | "planSummary" | "planCheck">;
/** A plan waiting for its approval that no one has checked yet. A high-risk run is never checked: it gets no suggestion. */
export const planCheckDue = (r: Checked): boolean =>
  r.stage === "g1" && !r.applying && r.triage?.risk !== "High" && shortPlan(r.planSummary, r.baselineVersion) !== null && r.planCheck?.version !== r.baselineVersion;
/** The check the approval card may show: the one made of the very plan version the approval is bound to. */
export const planCheckFor = (r: Checked): PlanCheck | null =>
  r.triage?.risk !== "High" && r.baselineVersion && r.planCheck?.version === r.baselineVersion ? r.planCheck.result : null;
