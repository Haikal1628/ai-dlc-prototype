import type { AidlcRequestRowDto } from "@starterkit/shared/contracts/aidlc";
import { plainLine, type PlainCare, type PlainLine, type PlainStepKey, type PlainStepState } from "@starterkit/shared/aidlc/plain";
import type { ParkCause, RunState } from "@starterkit/shared/aidlc/run";
import { formatMinor } from "@starterkit/ui/lib/format";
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
export function people(t: T, who: WaitingFor): string {
  const all = [...(who?.you ? [t("plain.you")] : []), ...(who?.names ?? [])];
  if (!all.length) return t("plain.someone");
  if (all.length === 1) return all[0]!;
  if (all.length === 2) return t("plain.or", { list: all[0]!, last: all[1]! });
  const rest = all.length - 2;
  return t("plain.or", { list: `${all[0]}, ${all[1]}`, last: t(rest === 1 ? "plain.oneOther" : "plain.others", { n: rest }) });
}

/** A queued request's turn (Q53, PRD 1.08 and 1.10): the request ahead by number, or its place in line for the whole app. */
export function turnWords(t: T, turn: { run: number; whole: boolean; next: boolean }, part: { name: string | null } | null): string {
  if (part && part.name === null && turn.next) return t("turn.whole");
  if (turn.whole) return t("turn.behindWhole", { run: turn.run });
  return part?.name ? t("turn.part", { run: turn.run, part: part.name }) : t("turn.run", { run: turn.run });
}
/** Where a request row is now, in one sentence: its turn while it waits for one, else the plain line of its state. */
export const whereWords = (t: T, r: Pick<AidlcRequestRowDto, "run" | "turn" | "part" | "waitingFor" | "decidedBy">): string =>
  r.turn ? turnWords(t, r.turn, r.part) : plainLineWords(t, plainLine(r.run as unknown as RunState), r.waitingFor, r.decidedBy);

export const causeWords = (t: T, cause: ParkCause): string => t(`plain.cause.${cause}`);

export function plainLineWords(t: T, line: PlainLine, who: WaitingFor, decidedBy: string | null): string {
  switch (line.kind) {
    case "sorting": case "building": case "checks": case "review": return t(`plain.${line.kind}`);
    case "closed": return t(line.after === "release" ? "plain.closedAfterRelease" : line.after === "merge" ? "plain.closedAfterMerge" : "plain.closed");
    case "planning": return t(line.rewriting ? "plain.replanning" : "plain.planning");
    case "fixing": return t("plain.fixing", { n: line.attempt, of: line.of });
    case "wait": return t(`plain.wait.${line.act}`, { who: people(t, who) });
    case "added": return t("plain.added", { date: t.date(line.at) });
    case "applying": return t(`plain.applying.${line.effect}`);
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

/** Room used (PRD 0.37): check rounds and what the run spent (no cap, PRD 1.27); "at least" when a step's cost is unknown. */
export function roomWords(t: T, ci: { used: number; max: number }, cost: { usd: number; lowerBound: boolean }): string {
  if (!ci.used && !cost.usd && !cost.lowerBound) return t("plain.room.none");
  const spent = cost.lowerBound ? t("plain.atLeast", { usd: usd(cost.usd) }) : usd(cost.usd);
  return t("plain.room", { ci: `${ci.used}/${ci.max}`, cost: spent });
}

/**
 * The Waiting on column (PRD 0.37): you first, then the others by name; empty when nobody's decision is due. `max` people
 * are named and the rest counted, so a stop every Admin may decide does not make a row ten lines high.
 */
export function waitingNames(t: T, who: WaitingFor, max = Infinity): string {
  if (!who) return "";
  const you = t("plain.you");
  const all = [...(who.you ? [you.charAt(0).toUpperCase() + you.slice(1)] : []), ...who.names];
  // One name over the limit is written out: "1 others" says less and is no shorter.
  return all.length <= max + 1 ? all.join(", ") : [...all.slice(0, max), t("plain.others", { n: all.length - max })].join(", ");
}

/** What a project's AI is doing now (PRD 0.37): requests with an agent and requests waiting for a person, or nothing. */
export function agentsWords(t: T, running: number, waiting: number): string {
  const parts = [...(running ? [t("plain.agents.working", { n: running })] : []), ...(waiting ? [t("plain.agents.waiting", { n: waiting })] : [])];
  return parts.length ? parts.join(" · ") : t("plain.agents.idle");
}

/**
 * A project below the minimum team, named by who is missing (PRD 0.37 label). Since PRD 0.78 the only rule is one Product
 * Owner; `gap` keeps the contract's shape, whose "approvers" code the API no longer gives.
 */
export function gapWords(t: T, _gap: { code: "owner" | "approvers"; owners: number; approvers: number }): string {
  return t("plain.gap.owner");
}

/** A project's last finished request: its title and how it ended, with the date; or that none has finished. */
export function lastFinishedWords(t: T, last: { number?: number; title: string; stage: string; at: number } | null): string {
  if (!last) return t("plain.last.none");
  const how = ({ merged: "added", live: "released", rolledBack: "rolledBack", rejected: "rejected" } as const)[last.stage] ?? "stopped";
  return t(`plain.last.${how}`, { title: last.title, date: t.date(last.at) });
}

/** The warning over a project below the minimum team (PRD 12.4 Members): the rule, what it has, the fix, and that work goes on. */
export function notLiveWords(t: T, _gap: { code: "owner" | "approvers"; owners: number; approvers: number }): string {
  return [t("plain.notLive.rule"), t("plain.notLive.noOwner"), t("plain.notLive.addOwner"), t("plain.notLive.carriesOn")].join(" ");
}
