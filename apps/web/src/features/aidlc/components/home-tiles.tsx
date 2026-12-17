"use client";
import { StatTile, StatTiles } from "@starterkit/ui/ds";
import { formatMinor, formatNumber } from "@starterkit/ui/lib/format";
import { useT } from "../i18n/lang";

/**
 * Home's summary tiles (the kit's StatTile): decisions waiting for the viewer, runs working, spend today (and whether it is
 * over a daily cap). Spend is null for a viewer who may not see it (TR-08): then there is no spend tile at all, never a hidden value.
 */
export function HomeTiles({ waitingForYou, working, spentTodayUsd, spentNote, overDayCap = false }: { waitingForYou: number; working: number; spentTodayUsd: number | null; spentNote?: string; overDayCap?: boolean }) {
  const t = useT();
  const usd = spentTodayUsd == null ? "" : "$" + formatMinor(BigInt(Math.round(spentTodayUsd * 100)), 2);
  return (
    <StatTiles>
      <StatTile label={t("home.waitingForYou")} value={formatNumber(waitingForYou)} />
      <StatTile label={t("home.working")} value={formatNumber(working)} />
      {spentTodayUsd != null && <StatTile label={t("home.spentToday")} value={usd} caption={overDayCap ? t("home.overDayCap") : spentNote} />}
    </StatTiles>
  );
}
