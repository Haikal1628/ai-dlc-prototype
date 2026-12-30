import { sentences } from "./templates";

/** The reasons `triage()` (run.ts) records for the path it chose, read back so a screen says them in its language. */
export const TRIAGE_RULES = {
  high: 'High-risk category {category}: mentions "{word}". High risk always takes the full path.',
  feature: 'A new feature or behaviour change: mentions "{word}". It needs a Goal Baseline and G1.',
  light: 'Small change: only "{word}", behaviour stays the same, no high-risk category.',
  bugRepro: 'Small bug fix with reproduction steps: mentions "{word}", no high-risk category.',
  /** Only in logs from before the rule asked for reproduction steps. */
  bugOld: 'Small bug fix: mentions "{word}", no high-risk category.',
  bug: 'A bug without clear reproduction steps is unclear: mentions "{word}". When in doubt, the full path.',
  unclear: "Unclear or a business change: no light-path case fits. When in doubt, the full path with a Goal Baseline and G1.",
  /** No request of the rubric: a run that writes the product's plan (PRD 19.2). */
  product: "This request writes the product's plan: documents, no code.",
} as const;
export type TriageRuleKey = keyof typeof TRIAGE_RULES;
export const triageRuleAt = sentences(TRIAGE_RULES);

/** The rubric's high-risk categories as `{category}` records them; `triage()` can name no other (its table is typed on this). */
export const RISK_CATEGORIES = {
  login: "login and sessions", roles: "permissions and roles", payments: "payments", personal: "personal data", migration: "data migration or deletion",
  security: "security and encryption", secrets: "secrets", deploy: "CI or deploy configuration", dependency: "adding a dependency",
} as const;
export type RiskCategoryKey = keyof typeof RISK_CATEGORIES;
