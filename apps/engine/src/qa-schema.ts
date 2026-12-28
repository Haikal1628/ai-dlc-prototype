import { BLOCKED_BY, type BlockedBy, type Verdict } from "@starterkit/shared/aidlc/run";
import { PROOFS, type Proof } from "@starterkit/shared/aidlc/evidence";
import type { Finding } from "./agents";

/** The JSON QA must answer with (passed to `--json-schema`); parseQa checks it again in code, fail closed. */
export const QA_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["verdict", "findings", "notChecked"],
  properties: {
    verdict: { enum: ["PASS", "FAIL", "INCONCLUSIVE", "BLOCKED"] },
    blockedBy: { enum: [...BLOCKED_BY] },
    findings: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["criterion", "met", "evidence", "proof"],
        /** `proof`: what settled it (the G2 card names it at each criterion). */
        properties: { criterion: { type: "string" }, met: { type: "boolean" }, evidence: { type: "string" }, proof: { enum: [...PROOFS] } },
      },
    },
    /** What this review did not check (PRD 12.4 G2 card, "Not checked"); empty when nothing was left unchecked. */
    notChecked: { type: "array", items: { type: "string" } },
    /** Optional (PRD 1.10, the G2 card's "What to try"): one sentence on what to try in the test server. Decides nothing. */
    whatToTry: { type: "string" },
    note: { type: "string" },
  },
} as const;

export interface QaAnswer { verdict: Verdict; blockedBy?: BlockedBy; findings: Finding[]; notChecked?: string[]; whatToTry?: string; note?: string }
const VERDICTS: readonly string[] = ["PASS", "FAIL", "INCONCLUSIVE", "BLOCKED"];

/**
 * A QA answer the engine may act on, or null. Beyond the shape: PASS needs at least one finding and every finding met;
 * FAIL needs a finding not met; BLOCKED needs its cause. Anything else is not a verdict (the caller makes it INCONCLUSIVE).
 * `proof`, `notChecked` and `whatToTry` never decide: an answer without one (or with another shape) keeps its verdict, and the card says QA did not tell.
 */
export function parseQa(x: unknown): QaAnswer | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.verdict !== "string" || !VERDICTS.includes(o.verdict) || !Array.isArray(o.findings)) return null;
  const findings: Finding[] = [];
  for (const f of o.findings) {
    if (!f || typeof f !== "object") return null;
    const { criterion, met, evidence, proof } = f as Record<string, unknown>;
    if (typeof criterion !== "string" || typeof met !== "boolean" || typeof evidence !== "string") return null;
    findings.push({ criterion, met, evidence, ...((PROOFS as readonly unknown[]).includes(proof) ? { proof: proof as Proof } : {}) });
  }
  const verdict = o.verdict as Verdict;
  const blockedBy = (BLOCKED_BY as readonly unknown[]).includes(o.blockedBy) ? (o.blockedBy as BlockedBy) : undefined;
  if (verdict === "PASS" && (!findings.length || findings.some((f) => !f.met))) return null;
  if (verdict === "FAIL" && !findings.some((f) => !f.met)) return null;
  if (verdict === "BLOCKED" && !blockedBy) return null;
  const left = Array.isArray(o.notChecked) && o.notChecked.every((n) => typeof n === "string") ? (o.notChecked as string[]).map((n) => n.trim()).filter(Boolean) : undefined;
  return { verdict, ...(blockedBy && verdict === "BLOCKED" ? { blockedBy } : {}), findings, ...(left ? { notChecked: left } : {}),
    ...(typeof o.whatToTry === "string" && o.whatToTry.trim() ? { whatToTry: o.whatToTry.trim() } : {}), ...(typeof o.note === "string" ? { note: o.note } : {}) };
}
