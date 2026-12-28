"use client";
import Link from "next/link";
import type { AidlcProjectDto } from "@starterkit/shared/contracts/aidlc";
import { Notice } from "@starterkit/ui/ds";
import { useT } from "../i18n/lang";
import { liveWords } from "../live-words";
import { useNow } from "../store";

/**
 * The project's page says how its live app is doing when that is not simply well: turned off, down, or not looked at. In an
 * archived project (`always`) one that is well is said too, since archiving left it running.
 */
export function LiveAppLine({ app, always = false }: { app: NonNullable<AidlcProjectDto["liveApp"]>; always?: boolean }) {
  const t = useT();
  const now = useNow();
  const w = liveWords(t, app.check, now || (app.check?.at ?? app.off?.at ?? 0), app.off);
  if (!w || (!always && !w.bad && !app.off && app.check?.ok)) return null;
  return (
    <Notice tone={w.bad ? "warn" : "info"} live>
      {w.text}{w.reason && <> {t("liveNow.reason", { reason: w.reason })}</>}{w.help && <> {w.help}</>}{" "}
      <Link href={`/aidlc/requests/${app.runId}`} className="font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-solid">{t("liveNow.request", { n: app.run })}</Link>
    </Notice>
  );
}
