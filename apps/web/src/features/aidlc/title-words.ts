import { VERDICTS, type Verdict } from "@starterkit/shared/aidlc/run";
import { parseTitle } from "@starterkit/shared/aidlc/event-titles";
import type { T } from "./i18n";
import type { Words } from "./localize";

// Apart from localize.ts, which the request page opens with: the list of titles loads with the parts that word the log.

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
