import { type AuditGate, DECISION_DAYS, DECISION_SERIES, type DecisionOutcome, type DecisionSeries } from "@starterkit/shared/aidlc/admin-decisions";
import type { ProjectRole } from "@starterkit/shared/aidlc/members";
import type { AdminDecisionDto, AdminDecisionsDto } from "@starterkit/shared/contracts/aidlc-admin";
import type { Delta } from "@starterkit/ui/ds";
import { formatNumber, formatSignedNumber } from "@starterkit/ui/lib/format";
import type { T } from "../i18n";

export const AUDIT_CARDS = ["taken", "noComment", "against", "escalated"] as const;
export type AuditCard = (typeof AUDIT_CARDS)[number];
export type AuditCardView = { key: AuditCard; label: string; value: string; lead?: string; caption?: string; delta?: Delta };

const of = (t: T, x: number, y: number) => t("admin.of", { x: formatNumber(x), y: formatNumber(y) });

/**
 * Audit / Run decisions (Q11, PRD "Area admin"): four cards over the last DECISION_DAYS days. The count against the days
 * before (a change, not good or bad: more decisions is more work going through); the two diagnostics as "X of Y", never a
 * percentage, and in words when there is nothing to count; and the Admin decisions after the deadline.
 */
export function auditCards(t: T, d: AdminDecisionsDto): AuditCardView[] {
  const change = d.taken - d.previous;
  const n = String(DECISION_DAYS);
  return [
    {
      key: "taken", label: t("admin.audit.taken"), value: formatNumber(d.taken), lead: t("admin.audit.lastDays", { n }),
      delta: { text: t("admin.audit.change", { n: formatSignedNumber(change), days: n }), direction: change > 0 ? "up" : change < 0 ? "down" : "flat", good: null },
    },
    {
      key: "noComment", label: t("admin.audit.noComment"), value: d.noComment.approvals ? of(t, d.noComment.without, d.noComment.approvals) : t("admin.dash"),
      caption: t(d.noComment.approvals ? "admin.audit.noCommentNote" : "admin.audit.noApprovals"),
    },
    {
      key: "against", label: t("admin.audit.against"), value: d.against.withSuggestion ? of(t, d.against.against, d.against.withSuggestion) : t("admin.dash"),
      caption: t(d.against.withSuggestion ? "admin.audit.againstNote" : "admin.audit.noSuggestions"),
    },
    { key: "escalated", label: t("admin.audit.escalated"), value: formatNumber(d.escalated), caption: t("admin.audit.escalatedNote") },
  ];
}

/** "Decisions per week": one series per kind, in the legend's order; a week's label is its first day. */
/** A kind's dot in the table: the colour of its series in the chart (slot i is --chart-(i+1)). */
export const SERIES_DOT: Readonly<Record<DecisionSeries, string>> = { planApproval: "bg-chart-1", finalApproval: "bg-chart-2", question: "bg-chart-3", paused: "bg-chart-4", release: "bg-chart-5", stopped: "bg-chart-6" };

export function weekSeries(t: T, d: AdminDecisionsDto): { label: string; values: number[]; slot: number }[] {
  return DECISION_SERIES.map((s, i) => ({ label: seriesName(t, s), values: d.perWeek.map((w) => w.counts[s]), slot: i }));
}

/** The week with the most decisions in the chart's series (every kind has one), for the note under it; null when none. */
export function busiestWeek(d: AdminDecisionsDto): { start: string; total: number } | null {
  let top: { start: string; total: number } | null = null;
  for (const w of d.perWeek) {
    const total = DECISION_SERIES.reduce((sum, s) => sum + w.counts[s], 0);
    if (total > (top?.total ?? 0)) top = { start: w.start, total };
  }
  return top;
}

const ROLES: readonly ProjectRole[] = ["Requester", "Owner", "Approver", "Admin", "Observer", "Member"];
/** The role a person decided as, in the app's words; one the app doesn't know, as stored. */
export const roleName = (t: T, role: string): string => ((ROLES as readonly string[]).includes(role) ? t(`projectRole.${role as ProjectRole}`) : role);
/**
 * Who decided: an Admin past the deadline is "Admin, on behalf after 24 h" (PRD); anyone else the role they decided as,
 * or for a decision that didn't keep it, what they are now, said so.
 */
export const whoLine = (t: T, r: Pick<AdminDecisionDto, "role" | "roleNow" | "viaEscalation" | "slaHours">): string => {
  if (r.viaEscalation) return t("admin.audit.onBehalf", { h: formatNumber(r.slaHours) });
  const role = roleName(t, r.role);
  return role && r.roleNow ? t("admin.audit.roleAsNow", { role }) : role;
};

/** A decision's kind in the app's own words (Home, the Decision card); a stopped request and a rollback by what they did. */
export function gateName(t: T, g: AuditGate): string {
  return g === "kill" ? t("admin.audit.gate.kill") : g === "rollback" ? t("rollback.button") : t(`home4.kind.${g}`);
}
/** A chart series' name: the gate's own, Release the G3 decisions and rollbacks together. */
export function seriesName(t: T, s: DecisionSeries): string {
  return ({ planApproval: () => gateName(t, "g1"), finalApproval: () => gateName(t, "g2"), question: () => gateName(t, "answer"), paused: () => gateName(t, "parked"), release: () => t("admin.audit.series.release"), stopped: () => t("admin.audit.series.stopped") })[s]();
}

/** Who decided, by name; an account deleted since has none, and its decisions stay. */
export const deciderName = (t: T, name: string): string => name || t("admin.audit.deleted");

/**
 * The panel's sentence (mockup "Dimas approved #104 ..."): who did what to which request, one template per outcome, a plan
 * approval apart from a final one. It says what the decision did, never what came after it (a merge may still fail).
 */
export function decisionSentence(t: T, d: Pick<AdminDecisionDto, "gate" | "outcome" | "personName" | "number">): string {
  const key = d.outcome === null ? "decided" : d.outcome === "approved" && d.gate === "g1" ? "approvedPlan" : d.outcome;
  return t(`admin.audit.sentence.${key}`, { who: deciderName(t, d.personName), n: String(d.number) });
}

/** What happened, as coloured text with its words (never colour alone). */
export const OUTCOME_INK: Record<DecisionOutcome, string> = {
  approved: "text-healthy-ink", released: "text-healthy-ink", answered: "text-progress-ink", tryAgain: "text-progress-ink", newPlan: "text-progress-ink", reopened: "text-progress-ink", releaseAsked: "text-progress-ink", appChecked: "text-progress-ink",
  held: "text-degraded-ink", sentBack: "text-degraded-ink", rejected: "text-down-ink", cancelled: "text-down-ink", rolledBack: "text-down-ink",
  closed: "text-stopped-ink", stopped: "text-stopped-ink",
};

const HOUR = 3_600_000;
/** "19 h of 24 h": the wait against the project's deadline, in whole hours (under an hour: minutes). */
export function waitedText(t: T, ms: number, slaHours: number): string {
  const sla = formatNumber(slaHours);
  if (ms < HOUR) return t("admin.audit.waitedMinutes", { m: formatNumber(Math.max(1, Math.round(ms / 60_000))), sla });
  return t("admin.audit.waitedHours", { h: formatNumber(Math.round(ms / HOUR)), sla });
}
