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
  const money = (v: number) => "$" + formatMinor(BigInt(Math.round(v * 100)), 2);
  const usd = spentTodayUsd == null ? "" : money(spentTodayUsd);
  const whole = (v: number) => formatNumber(Math.round(v));
  return (
    <StatTiles>
      {/* PRD 0.70 §12.8: each figure counts up from 0 once its data first shows; the server HTML holds the value. */}
      <StatTile label={t("home.waitingForYou")} value={formatNumber(waitingForYou)} tween={{ value: waitingForYou, format: whole, countUp: true }} />
      <StatTile label={t("home.working")} value={formatNumber(working)} tween={{ value: working, format: whole, countUp: true }} />
      {spentTodayUsd != null && <StatTile label={t("home.spentToday")} value={usd} tween={{ value: spentTodayUsd, format: money, countUp: true }} caption={overDayCap ? t("home.overDayCap") : spentNote} />}
    </StatTiles>
  );
}
