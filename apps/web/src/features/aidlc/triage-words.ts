import { RISK_CATEGORIES, triageRuleAt, type RiskCategoryKey, type TriageRuleKey } from "@starterkit/shared/aidlc/triage-rules";
import type { T } from "./i18n";
import type { Words } from "./localize";

const categoryWords = (t: T, recorded: string): string => {
  const key = (Object.keys(RISK_CATEGORIES) as RiskCategoryKey[]).find((k) => RISK_CATEGORIES[k] === recorded);
  return key ? t(`triage.category.${key}`) : recorded;
};
export const triageWords = (t: T, rule: TriageRuleKey, vars: Record<string, string>): string =>
  (t as unknown as (k: string, v: Record<string, string>) => string)(`triage.rule.${rule}`, vars.category ? { ...vars, category: categoryWords(t, vars.category) } : vars);
/**
 * The triage rule (`triage().rule`, recorded English) in the page's language and plain words, the decisions named as
 * people say them (no G1, no Goal Baseline); the recorded English is the original. A rule it does not know: as recorded.
 */
export function ruleWords(t: T, rule: string): Words {
  const r = triageRuleAt(rule);
  if (!r || r.end !== rule.length) return { text: rule };
  const text = triageWords(t, r.key, r.vars);
  return t.lang === "en" ? { text } : { text, original: rule };
}
