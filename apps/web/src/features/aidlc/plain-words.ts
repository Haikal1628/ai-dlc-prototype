import type { PlainCare, PlainLine, PlainStepKey, PlainStepState } from "@starterkit/shared/aidlc/plain";
import type { ParkCause } from "@starterkit/shared/aidlc/run";
import { formatDate, formatMinor } from "@starterkit/ui/lib/format";
import type { T } from "./i18n";

/**
 * PRD 12.4 "Bahasa awam di seluruh halaman": the status sentence and the six-step label a first-time reader understands,
 * worded from the shared codes (`aidlc/plain.ts`). People are named; agents and gates are not.
 */
export type WaitingFor = { you: boolean; names: readonly string[] } | null;

/**
 * Who, one wording everywhere (design, approving `waitingFor`): "Dimas", "Dimas or Sari", "Dimas, Sari or 2 others";
 * the caller first as "you"; "someone" when nobody is named.
 */
function people(t: T, who: WaitingFor): string {
  const all = [...(who?.you ? [t("plain.you")] : []), ...(who?.names ?? [])];
  if (!all.length) return t("plain.someone");
  if (all.length === 1) return all[0]!;
  if (all.length === 2) return t("plain.or", { list: all[0]!, last: all[1]! });
  const rest = all.length - 2;
  return t("plain.or", { list: `${all[0]}, ${all[1]}`, last: t(rest === 1 ? "plain.oneOther" : "plain.others", { n: rest }) });
}

export const causeWords = (t: T, cause: ParkCause): string => t(`plain.cause.${cause}`);

export function plainLineWords(t: T, line: PlainLine, who: WaitingFor, decidedBy: string | null): string {
  switch (line.kind) {
    case "sorting": case "building": case "checks": case "review": return t(`plain.${line.kind}`);
    case "closed": return t(line.after === "release" ? "plain.closedAfterRelease" : line.after === "merge" ? "plain.closedAfterMerge" : "plain.closed");
    case "planning": return t(line.rewriting ? "plain.replanning" : "plain.planning");
    case "fixing": return t("plain.fixing", { n: line.attempt, of: line.of });
    case "wait": return t(`plain.wait.${line.act}`, { who: people(t, who) });
    case "added": return t("plain.added", { date: formatDate(line.at) });
    case "testServer": case "rolledBack": return t(`plain.${line.kind}`);
    case "releasing": return t(line.rollingBack ? "plain.rollingBack" : "plain.releasing");
    case "live": return t(line.rollingBack ? "plain.liveBack" : "plain.live");
    case "rejected": {
      const where = line.at ? t(`plain.rejected.${line.at}`) : t("plain.rejected");
      return decidedBy && line.at ? t("plain.by", { what: where, name: decidedBy }) : `${where}.`;
    }
    case "stopped": return decidedBy ? t("plain.by", { what: t("plain.stopped"), name: decidedBy }) : `${t("plain.stopped")}.`;
    case "paused": {
      const what = t("plain.paused", { cause: line.cause ? causeWords(t, line.cause) : t("plain.cause.unknown") });
      if (!who) return what;
      const many = (who.you ? 1 : 0) + who.names.length > 1;
      if (who.you && !many) return `${what} ${t("plain.youDecide")}`;
      const subject = people(t, who);
      return `${what} ${t(many ? "plain.decide" : "plain.decides", { who: subject.charAt(0).toUpperCase() + subject.slice(1) })}`;
    }
  }
}

/** The words under the six-step bar: the step it is on (paused at it), the small-change path, or Done. */
export function plainStepLabel(t: T, steps: readonly { key: PlainStepKey; state: PlainStepState }[]): string {
  const here = steps.find((s) => s.state === "current" || s.state === "stopped" || s.state === "ended");
  if (!here) return t("plain.done");
  const name = t(`plain.step.${here.key}`);
  const label = here.state === "stopped" ? t("plain.pausedAt", { step: name }) : here.state === "ended" ? t("plain.stoppedAt", { step: name }) : name;
  return steps.some((s) => s.state === "skipped") ? t("plain.small", { label }) : label;
}

const usd = (n: number) => "$" + formatMinor(BigInt(Math.round(n * 100)), 2);

/** A request's size in words (PRD 12.4: "Small change" or "Larger change"); empty before it is sorted. */
export const sizeWords = (t: T, size: "small" | "larger" | null): string => (size ? t(`plain.size.${size}`) : "");

/** Why a high-risk request needs extra care: the rubric's category, or the high-risk path the change touched. */
export function careWords(t: T, care: PlainCare): string {
  const what = care.category ? t(`plain.care.cat.${care.category}` as "plain.care.cat.payments") : care.path ? t("plain.care.path", { path: care.path }) : "";
  return what ? t("plain.care.with", { what }) : t("plain.care");
}

/** Room used (PRD 0.37): check rounds and cost against the cap per request; "at least" when a step's cost is unknown. */
export function roomWords(t: T, ci: { used: number; max: number }, cost: { usd: number; lowerBound: boolean; capUsd: number }): string {
  if (!ci.used && !cost.usd && !cost.lowerBound) return t("plain.room.none");
  const spent = cost.lowerBound ? t("plain.atLeast", { usd: usd(cost.usd) }) : usd(cost.usd);
  return t("plain.room", { ci: `${ci.used}/${ci.max}`, cost: spent, cap: usd(cost.capUsd) });
}

/** The Waiting on column (PRD 0.37): you first, then the others by name; empty when nobody's decision is due. */
export function waitingNames(t: T, who: WaitingFor): string {
  if (!who) return "";
  const you = t("plain.you");
  return [...(who.you ? [you.charAt(0).toUpperCase() + you.slice(1)] : []), ...who.names].join(", ");
}

/** What a project's AI is doing now (PRD 0.37): requests with an agent and requests waiting for a person, or nothing. */
export function agentsWords(t: T, running: number, waiting: number): string {
  const parts = [...(running ? [t("plain.agents.working", { n: running })] : []), ...(waiting ? [t("plain.agents.waiting", { n: waiting })] : [])];
  return parts.length ? parts.join(" · ") : t("plain.agents.idle");
}

/** A project below the minimum team (1 Product Owner, 2 Tech Leads), named by who is missing (PRD 0.37 label). */
export function gapWords(t: T, gap: { code: "owner" | "approvers"; owners: number; approvers: number }): string {
  if (gap.code === "owner") return t("plain.gap.owner");
  return t(gap.approvers >= 1 ? "plain.gap.secondApprover" : "plain.gap.approvers");
}

/** A project's last finished request: its title and how it ended, with the date; or that none has finished. */
export function lastFinishedWords(t: T, last: { number?: number; title: string; stage: string; at: number } | null): string {
  if (!last) return t("plain.last.none");
  const how = last.stage === "merged" ? "added" : last.stage === "rejected" ? "rejected" : "stopped";
  return t(`plain.last.${how}`, { title: last.title, date: formatDate(last.at) });
}

/** The warning over a project below the minimum team (PRD 12.4 Members): the rule, what it has, the fix, and that work goes on. */
export function notLiveWords(t: T, gap: { code: "owner" | "approvers"; owners: number; approvers: number }): string {
  const has = gap.code === "owner" ? t("plain.notLive.noOwner") : gap.approvers === 0 ? t("plain.notLive.noApprover") : t("plain.notLive.oneApprover");
  const fix = gap.code === "owner" ? t("plain.notLive.addOwner") : gap.approvers === 0 ? t("plain.notLive.addTwo") : t("plain.notLive.addSecond");
  return [t("plain.notLive.rule"), has, fix, t("plain.notLive.carriesOn")].join(" ");
}
