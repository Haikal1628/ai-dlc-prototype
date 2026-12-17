import type { PlainLine, PlainStepKey, PlainStepState } from "@starterkit/shared/aidlc/plain";
import type { ParkCause } from "@starterkit/shared/aidlc/run";
import { formatDate } from "@starterkit/ui/lib/format";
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
    case "sorting": case "building": case "checks": case "review": case "closed": return t(`plain.${line.kind}`);
    case "planning": return t(line.rewriting ? "plain.replanning" : "plain.planning");
    case "fixing": return t("plain.fixing", { n: line.attempt, of: line.of });
    case "wait": return t(`plain.wait.${line.act}`, { who: people(t, who) });
    case "added": return t("plain.added", { date: formatDate(line.at) });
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
