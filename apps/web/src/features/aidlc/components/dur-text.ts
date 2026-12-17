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
