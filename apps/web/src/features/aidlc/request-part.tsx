"use client";

import type { MatchPartDto } from "@starterkit/shared/contracts/aidlc";
import { Button } from "@starterkit/ui/ui/button";
import { InfoTip } from "@starterkit/ui/ds";
import { useId, useState } from "react";
import { useT } from "./i18n/lang";

/** The whole app as a chosen part (SubmitAidlcRunBody.part). */
const WHOLE = "app";
export type WhenWords = "now" | "part" | "behindWhole" | "whole" | "stopped";

/** When a request sent now would start (PRD 1.10): stopped first, then the run it waits for, else now. */
export function whenOf(m: Pick<MatchPartDto, "id" | "ahead" | "aiStopped">): WhenWords {
  if (m.aiStopped) return "stopped";
  if (!m.ahead) return "now";
  if (m.id === WHOLE) return "whole";
  return m.ahead.whole ? "behindWhole" : "part";
}

/** The check step's "Part of the app" value: the part, why behind an "i" (U16), and "Change part" with the project's parts, one press each. */
export function RequestPart({ match, chosen, disabled, onChoose }: { match: MatchPartDto; chosen: boolean; disabled: boolean; onChoose: (part: string) => void }) {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  const why = chosen ? t("req.partChosen") : match.word ? t("req.partRead", { word: match.word }) : t("req.partWholeNote");
  return (
    <dd className="col-span-2 grid gap-1">
      <span className="flex flex-wrap items-center gap-x-1 text-body-sm text-fg">
        {match.name ?? t("req.partWhole")}<InfoTip label={t("req.part")}>{why}</InfoTip>
        <Button type="button" variant="link" size="sm" className="ml-auto h-auto px-0" disabled={disabled} aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>{t("req.partChange")}</Button>
      </span>
      {open && (
        <div id={id} role="group" aria-label={t("req.partChoose")} className="flex flex-wrap gap-2 pt-1">
          {[...match.choices, { id: WHOLE, name: t("req.partWhole") }].map((c) => (
            <Button key={c.id} type="button" variant="secondary" size="sm" disabled={disabled} aria-pressed={c.id === match.id} className={c.id === match.id ? "bg-tray font-medium" : undefined}
              onClick={() => { onChoose(c.id); setOpen(false); }}>{c.name}</Button>
          ))}
        </div>
      )}
    </dd>
  );
}

/** "Starts now" or what it waits for (mockup paralel.html frames 2 and 3): a dot and plain words, no choice to make. */
export function RequestWhen({ match }: { match: MatchPartDto }) {
  const t = useT();
  const w = whenOf(match), v = { run: match.ahead?.run ?? "", part: match.name ?? t("req.partWhole") };
  const text = w === "now" ? t(match.parts > 0 && match.id !== WHOLE ? "req.when.nowPart" : "req.when.nowWhole", v) : t(`req.when.${w}Text`, v);
  return (
    <section data-slot="request-when" data-when={w} aria-label={t("req.whenLabel")} role="status" className="flex items-start gap-2.5 rounded-lg border border-line bg-tray p-4 text-body-sm text-fg-2">
      <span aria-hidden="true" className={w === "now" ? "mt-1.5 size-2 shrink-0 rounded-full bg-progress-mark" : "mt-1.5 size-2 shrink-0 rounded-full border-2 border-stopped-mark"} />
      <span><span className="font-medium text-fg">{t(`req.when.${w}`, v)}</span> {text}</span>
    </section>
  );
}
