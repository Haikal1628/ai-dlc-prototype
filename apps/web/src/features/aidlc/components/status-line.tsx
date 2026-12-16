"use client";
import type { T } from "../i18n";
import { useT } from "../i18n/lang";

/** How long ago, in words of the viewer's language. */
export function agoText(t: T, ms: number): string {
  const m = Math.floor(ms / 60_000);
  if (m < 1) return t("ago.now");
  if (m < 60) return t("ago.min", { n: m });
  const hours = Math.floor(m / 60);
  return hours < 48 ? t("ago.hours", { n: hours }) : t("ago.days", { n: Math.floor(hours / 24) });
}

/** The L1 status line (PRD §12.0): the run's one sentence, then when its last event happened, so it is never silent. */
export function StatusLine({ text, at, now }: { text: string; at: number; now: number }) {
  const t = useT();
  return (
    <p data-slot="status-line" className="text-body text-fg">
      {text} <span className="text-fg-3">{t("statusLine.last", { ago: agoText(t, Math.max(0, now - at)) })}</span>
    </p>
  );
}
