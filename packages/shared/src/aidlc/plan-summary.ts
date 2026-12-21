/**
 * The plan in short form for the plan approval card (PRD 12.13 item 1, pesanan C1): what is built in one sentence, the
 * acceptance criteria, what is not included and the fields of work. The System Analyst writes it beside goal-baseline.md;
 * the engine reads it when the plan reaches its approval and binds it to the same plan version. Anything that does not
 * pass `planSummaryOf` is no short form: the run goes on and the card says the plan is not available in short form.
 */
export const PLAN_FIELDS = ["frontend", "backend", "database", "devops"] as const;
export type PlanField = (typeof PLAN_FIELDS)[number];
export interface PlanSummary { build: string; criteria: string[]; notIncluded: string[]; fields: PlanField[] }
/** A short form bound to the plan version (`baselineVersion`) it was read with. */
export interface BoundPlanSummary extends PlanSummary { version: string }

export const PLAN_SUMMARY_MAX = { text: 300, criteria: 20, notIncluded: 20 } as const;
const KEYS = ["build", "criteria", "notIncluded", "fields"];
/** No control, line or paragraph separator, or text-direction character: each value is one plain line. */
const ODD = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
const line = (x: unknown): x is string => typeof x === "string" && x.trim().length > 0 && x.length <= PLAN_SUMMARY_MAX.text && !ODD.test(x);
const lines = (x: unknown, min: number, max: number): x is string[] => Array.isArray(x) && x.length >= min && x.length <= max && x.every(line);

/** The short form when `x` is one (exactly its four keys, each within its limits), else null. */
export function planSummaryOf(x: unknown): PlanSummary | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>;
  if (Object.keys(o).length !== KEYS.length || !KEYS.every((k) => k in o)) return null;
  if (!line(o.build) || !lines(o.criteria, 1, PLAN_SUMMARY_MAX.criteria) || !lines(o.notIncluded, 0, PLAN_SUMMARY_MAX.notIncluded)) return null;
  const f = o.fields;
  if (!Array.isArray(f) || f.length > PLAN_FIELDS.length || new Set(f).size !== f.length || !f.every((v) => (PLAN_FIELDS as readonly unknown[]).includes(v))) return null;
  return { build: o.build.trim(), criteria: o.criteria.map((c) => c.trim()), notIncluded: o.notIncluded.map((c) => c.trim()), fields: [...(f as PlanField[])] };
}
/** The short form the card may show: only when it was read with the plan version the approval is bound to. */
export function shortPlan(p: BoundPlanSummary | null | undefined, baselineVersion: string | null): PlanSummary | null {
  return p && baselineVersion && p.version === baselineVersion ? { build: p.build, criteria: p.criteria, notIncluded: p.notIncluded, fields: p.fields } : null;
}
