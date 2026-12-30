"use client";
import { useState } from "react";
import type { ImpactCode } from "@starterkit/shared/aidlc/run";
import { BlockedButton } from "@starterkit/ui/ds";
import { LazyConfirmActionDialog } from "@/components/lazy-confirm";
import { dialogWords } from "../dialog-words";
import { useT } from "../i18n/lang";
import { WayPicker } from "./decision-fields";

const WAYS = { resume: "way.resume", replan: "way.replan" } as const;

/** How a stopped run goes on: its ways, the picked one with its effect, and the button that sends it. */
export default function ParkedWays<C extends string>({ name, options, first, impact, pendingMerge, goesOn, blocked, error, pending, onSend }: {
  name: string; options: { value: C; label: string }[]; first: C | ""; impact: ImpactCode; pendingMerge: boolean; goesOn: boolean;
  blocked: string | null; error: string | null; pending: string | null; onSend: (way: C) => void;
}) {
  const t = useT();
  const [way, setWay] = useState<C | "">(first);
  const [closing, setClosing] = useState(false);
  const again = way === "resume";
  const effect = !way ? undefined : t(pendingMerge && again ? "way.addToApp" : goesOn && again ? "way.goOn" : impact !== "notMerged" && again ? "way.deployAgain" : way === "close" ? `way.close.${impact}` : WAYS[way as keyof typeof WAYS]);
  return (
    <>
      <WayPicker<C> name={name} legend={t("decision.ask.parked")} value={way} onChange={setWay} options={options.map((o) => ({ ...o, description: o.value === way ? effect : undefined }))} />
      {error && <p role="alert" className="m-0 text-body-sm text-down-ink">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <BlockedButton reason={blocked ?? (way ? null : t("parked.needPick"))} pending={pending == null ? undefined : pending === way} onClick={() => (way === "close" ? setClosing(true) : way && onSend(way))}>{t("parked.go")}</BlockedButton>
      </div>
      {/* Closing confirms with its impact (AGENTS §7): before the change is in the app the request can be reopened (PRD 1.38), after it never. */}
      {closing && (
        <LazyConfirmActionDialog {...dialogWords(t)} open onOpenChange={(o) => { if (!o) setClosing(false); }} auditFields={false} reasons={[]} destructive
          title={t("parked.closeTitle")} description={t("parked.closeBody")} impact={[t(impact === "notMerged" && !options.some((o) => o.value === "resume") ? "parked.closeImpact.final" : `parked.closeImpact.${impact}`)]} actionLabel={t("choice.parked.close")}
          onConfirm={async () => { setClosing(false); if (way) onSend(way); }} />
      )}
    </>
  );
}
