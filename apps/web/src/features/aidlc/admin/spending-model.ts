import { RESULTS_RANGE_DAYS } from "@starterkit/shared/aidlc/admin-results";
import type { AdminSpendingDto } from "@starterkit/shared/contracts/aidlc-admin";
import type { Delta } from "@starterkit/ui/ds";
import { formatPercent } from "@starterkit/ui/lib/format";
import type { T } from "../i18n";
import { usdText } from "../run-page";

export const SPEND_CARDS = ["today", "period", "cvd", "wasted"] as const;
export type SpendCard = (typeof SPEND_CARDS)[number];
export type SpendCardView = {
  key: SpendCard; label: string; value: string; unit?: string; caption?: string; delta?: Delta; progress?: number; code?: string;
};

/** A sum that lost a step's cost is a lower bound: "at least $2.10" (TR-06). */
const usd = (t: T, n: number, lower: boolean) => (lower ? t("admin.spend.atLeast", { usd: usdText(n) }) : usdText(n));

/**
 * Insights / Spending (Q10, PRD 1.20): four cards. Today against the day limit (every project's cap added up, or the one
 * project's), a status only; the range against the one before (less is good); the cost of each finished change as Results
 * reads it; and what went on requests rejected or stopped, as a share of the range.
 */
export function spendCards(t: T, d: AdminSpendingDto, oneProject: boolean): SpendCardView[] {
  const lb = d.costLowerBound;
  const left = Math.max(0, d.limitUsd - d.todayUsd);
  const change = d.periodUsd - d.previousUsd;
  const days = RESULTS_RANGE_DAYS[d.range];
  return [
    {
      key: "today", label: t("admin.spend.today"), value: usd(t, d.todayUsd, d.todayLowerBound), unit: t("admin.spend.ofLimit", { usd: usdText(d.limitUsd) }),
      caption: t(oneProject ? "admin.spend.todayOne" : "admin.spend.todayAll", { usd: usdText(left) }),
      progress: d.limitUsd > 0 ? Math.min(1, d.todayUsd / d.limitUsd) : 0,
    },
    {
      key: "period", label: t("admin.spend.period", { n: String(days) }), value: usd(t, d.periodUsd, lb),
      delta: {
        text: t("admin.spend.change", { usd: `${change < 0 ? "-" : change > 0 ? "+" : ""}${usdText(Math.abs(change))}`, n: String(days) }),
        direction: change < 0 ? "down" : change > 0 ? "up" : "flat", good: "down",
      },
    },
    // The same metric as Results' second question, with its code in the tooltip and its words when a step's cost was lost.
    {
      key: "cvd", label: t("admin.spend.cvd"), value: d.cvd === null ? t("admin.dash") : usdText(d.cvd), code: t("admin.q.cvd.code"),
      caption: t(d.cvd === null ? "admin.q.cvd.none" : d.cvdLowerBound ? "admin.q.cvd.lowerBound" : "admin.q.cvd.caption"),
    },
    {
      key: "wasted", label: t("admin.spend.wasted"), value: usd(t, d.wastedUsd, d.wastedLowerBound),
      caption: d.periodUsd > 0 ? t("admin.spend.wastedShare", { p: formatPercent(d.wastedUsd / d.periodUsd) }) : t("admin.spend.wastedNone"),
    },
  ];
}

/**
 * The line under "Spending per day": the days past the limit, latest named, or none. A status only (PRD 0.64): no day
 * stops the AI, so the line never says it paused or that a request waited.
 */
export function overLine(t: T, d: Pick<AdminSpendingDto, "days" | "limitUsd">, dayText: (day: string) => string): string {
  const over = d.days.filter((x) => x.over);
  if (!over.length) return t("admin.spend.overNone", { usd: usdText(d.limitUsd) });
  const last = dayText(over.at(-1)!.day);
  return over.length === 1 ? t("admin.spend.overOne", { day: last, usd: usdText(d.limitUsd) }) : t("admin.spend.overMany", { n: String(over.length), day: last, usd: usdText(d.limitUsd) });
}
