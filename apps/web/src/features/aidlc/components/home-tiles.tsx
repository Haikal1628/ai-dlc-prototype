"use client";
import { StatTile, StatTiles } from "@starterkit/ui/ds";
import { formatMinor, formatNumber } from "@starterkit/ui/lib/format";
import { useT } from "../i18n/lang";

/** Home's summary tiles (the kit's StatTile): decisions waiting for the viewer, runs working, spend today. */
export function HomeTiles({ waitingForYou, working, spentTodayUsd }: { waitingForYou: number; working: number; spentTodayUsd: number }) {
  const t = useT();
  const usd = "$" + formatMinor(BigInt(Math.round(spentTodayUsd * 100)), 2);
  return (
    <StatTiles>
      <StatTile label={t("home.waitingForYou")} value={formatNumber(waitingForYou)} />
      <StatTile label={t("home.working")} value={formatNumber(working)} />
      <StatTile label={t("home.spentToday")} value={usd} />
    </StatTiles>
  );
}
