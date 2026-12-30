import { maskText } from "../log-redact";
import { SEVERITIES, type Severity } from "./run";

/**
 * The Security Engineer's findings as the run log carries them (PRD 0.62): level, title, file and advice in plain words,
 * redacted the way the log is and capped, so See the work shows them without reading the target repo. No line number:
 * the agent's answer has none.
 */
export type Finding = { level: Severity; title: string; file?: string; advice: string };
export const FINDINGS_MAX = 20;
export const FINDING_TITLE_MAX = 200;
export const FINDING_ADVICE_MAX = 600;

const cap = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function findingList(list: readonly Finding[]): Finding[] {
  return list.slice(0, FINDINGS_MAX).map((f) => ({
    level: f.level,
    title: cap(maskText(f.title), FINDING_TITLE_MAX),
    ...(f.file ? { file: maskText(f.file) } : {}),
    advice: cap(maskText(f.advice), FINDING_ADVICE_MAX),
  }));
}

/** A logged list as the parser accepts it: at most FINDINGS_MAX items, each within the caps. */
export function validFindings(x: unknown): Finding[] | null {
  if (!Array.isArray(x) || x.length > FINDINGS_MAX) return null;
  const ok = x.every((f) => f && (SEVERITIES as readonly unknown[]).includes(f.level)
    && typeof f.title === "string" && f.title.length <= FINDING_TITLE_MAX
    && typeof f.advice === "string" && f.advice.length <= FINDING_ADVICE_MAX
    && (f.file === undefined || typeof f.file === "string"));
  if (!ok) return null;
  return x.map((f) => ({ level: f.level, title: f.title, ...(f.file !== undefined ? { file: f.file } : {}), advice: f.advice }));
}
