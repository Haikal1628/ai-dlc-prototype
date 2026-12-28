import { RESULTS_RANGE_DAYS } from "@starterkit/shared/aidlc/admin-results";
import { FIGMA_LINE } from "@starterkit/shared/aidlc/admin-spending";
import { ACTOR_NAMES } from "@starterkit/shared/aidlc/names";
import type { Actor } from "@starterkit/shared/aidlc/run";
import type { AdminSpendingDto } from "@starterkit/shared/contracts/aidlc-admin";
import type { Delta } from "@starterkit/ui/ds";
import { formatPercent } from "@starterkit/ui/lib/format";
import type { T } from "../i18n";
import { usdText } from "../usd";

/** An agent (a log entry's actor) as the app names it; one the app doesn't know, as recorded. */
export const agentName = (t: T, actor: string): string => (Object.hasOwn(ACTOR_NAMES, actor) ? t.actor(actor as Actor) : actor);

/** "Where the money goes": one part per agent, as the API ranks them. */
export const agentParts = (t: T, d: AdminSpendingDto) => d.byAgent.map((x) => ({ id: x.actor, label: agentName(t, x.actor), value: x.usd }));

export const SPEND_CARDS = ["today", "period", "cvd", "wasted"] as const;
export type SpendCard = (typeof SPEND_CARDS)[number];
export type SpendCardView = {
  key: SpendCard; label: string; value: string; caption?: string; delta?: Delta; code?: string;
};

/** A sum that lost a step's cost is a lower bound: "at least $2.10" (TR-06). */
const usd = (t: T, n: number, lower: boolean) => (lower ? t("admin.spend.atLeast", { usd: usdText(n) }) : usdText(n));

/**
 * Insights / Spending (Q10, PRD 1.27): four cards. Today, with no limit to set it against; the range against the one
 * before (less is good); the cost of each finished change as Results reads it; and what went on requests rejected or
 * stopped, as a share of the range.
 */
export function spendCards(t: T, d: AdminSpendingDto): SpendCardView[] {
  const lb = d.costLowerBound;
  const change = d.periodUsd - d.previousUsd;
  const days = RESULTS_RANGE_DAYS[d.range];
  const cvd = t(d.cvd === null ? "admin.q.cvd.none" : d.cvdLowerBound ? "admin.q.cvd.lowerBound" : "admin.q.cvd.caption");
  return [
    { key: "today", label: t("admin.spend.today"), value: usd(t, d.todayUsd, d.todayLowerBound) },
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
      // The sums around it count the drawings in Figma and this one doesn't, so it says so once there are any.
      caption: d.cvd !== null && d.byAgent.some((x) => x.actor === FIGMA_LINE) ? t("admin.spend.cvdFigma", { text: cvd }) : cvd,
    },
    {
      key: "wasted", label: t("admin.spend.wasted"), value: usd(t, d.wastedUsd, d.wastedLowerBound),
      caption: d.periodUsd > 0 ? t("admin.spend.wastedShare", { p: formatPercent(d.wastedUsd / d.periodUsd) }) : t("admin.spend.wastedNone"),
    },
  ];
}
