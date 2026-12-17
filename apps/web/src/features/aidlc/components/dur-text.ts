import type { T } from "../i18n";

/**
 * How long something has waited, in words ("12 min", "3 hours", "2 days"). Its own small module so the AI-DLC bar, in
 * every signed-in page's first load, can word the bell's waits without the run cards (budget fix B, decision 33 step 3d).
 */
export function durText(t: T, ms: number): string {
  const m = Math.floor(ms / 60_000);
  if (m < 1) return t("dur.short");
  if (m < 60) return t("dur.min", { n: m });
  const hours = Math.floor(m / 60);
  return hours < 48 ? t("dur.hours", { n: hours }) : t("dur.days", { n: Math.floor(hours / 24) });
}

/** Less text (PRD 0.57): an age beside a clock, a number and a unit without "ago" ("15 h"); under a minute, "now". */
export function ageWords(t: T, ms: number): string {
  const m = Math.floor(ms / 60_000);
  if (m < 1) return t("age.now");
  if (m < 60) return t("age.min", { n: m });
  const hours = Math.floor(m / 60);
  return hours < 48 ? t("age.hours", { n: hours }) : t("age.days", { n: Math.floor(hours / 24) });
}
