"use client";

import { useMemo } from "react";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { cn } from "@starterkit/ui/lib/cn";
import { formatNumber } from "@starterkit/ui/lib/format";
import { Icon } from "@starterkit/ui/ui/icon";
import { CommandsIcon } from "@starterkit/ui/ui/icons";
import { useT } from "../i18n/lang";
import { outputTone } from "../code-tokens";
import { ciRounds, commandState, type CiCheck } from "../work-model";
import { Masked } from "./masked";

const OUTPUT_TONE = { pass: "text-code-mint", fail: "text-code-red", plain: "text-code-mute" } as const;
const DOT = { ok: "text-code-mint", fail: "text-code-red", running: "text-code-gold", notRun: "text-code-mute" } as const;

/** One check as a section: status dot, its name and command, the mark and duration, then its output, results coloured. */
function Check({ c }: { c: CiCheck }) {
  const t = useT();
  const state = commandState(c);
  return (
    <section data-slot="ci-check" data-kind={c.kind} data-status={state} className="relative grid gap-0.5 border-b border-code-sep py-2 pr-5 pl-10 last:border-b-0">
      <span aria-hidden="true" className={cn("absolute top-3.5 left-5 size-2 rounded-full bg-current", DOT[state])} />
      <h4 className="flex flex-wrap items-baseline gap-x-3 font-sans text-body-sm text-code-ink">
        <span className="font-medium">{t(`work.ci.kind.${c.kind}`)}</span>
        <span className="font-mono text-code-mute"><span aria-hidden="true" className="text-code-pink">{"❯ "}</span>{c.command}</span>
        {state === "fail" && <span className="text-code-red"><span aria-hidden="true">{"✗ "}</span>{t("work.exit", { code: c.exit! })}</span>}
        {state === "ok" && <span className="text-code-mint"><span aria-hidden="true">✓</span><span className="sr-only">{t("work.exit", { code: 0 })}</span></span>}
        {state === "notRun" && <span className="text-code-gold">{t("work.ci.notRun")}</span>}
        {state !== "notRun" && c.ms != null && <span className="ml-auto font-mono text-code-mute">{formatNumber(c.ms)} ms</span>}
      </h4>
      {c.lines.map((l, i) => <p key={i} className={cn("font-mono whitespace-pre-wrap break-all", OUTPUT_TONE[outputTone(l)])}><Masked line={l} /></p>)}
    </section>
  );
}

/**
 * See the work for CI (PRD 12.11, "Mesin uji"; design's order): the full terminal across the sheet, no editor or file
 * tree. Lint, build and tests as sections, failed tests in red; the latest round open, earlier rounds folded. The code
 * panel's look (PRD 0.68). With nothing run yet it says when it fills.
 */
export function CiTerminal({ events, max }: { events: readonly RunEvent[]; max: number | null }) {
  const t = useT();
  const rounds = useMemo(() => ciRounds(events), [events]);
  const last = rounds.at(-1);
  return (
    <section data-slot="ci-terminal" aria-label={t("work.terminal")} className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] overflow-hidden rounded-xl bg-code-panel text-code-ink ring-1 ring-code-sep">
      <div className="flex items-center gap-2 border-b border-code-sep px-5 py-2 text-caption">
        <Icon icon={CommandsIcon} size={16} className="size-4 text-code-mute" />
        <span className="tracking-wide text-code-mute uppercase">{t("work.terminal")}</span>
        {last && <span className="text-code-ink">{max != null && last.n <= max ? t("work.ci.round", { n: last.n, max }) : t("work.ci.roundN", { n: last.n })}</span>}
        <span className="ml-auto text-code-mute">{t("work.ci.hint")}</span>
      </div>
      {rounds.length === 0 ? <p className="p-4 text-body-sm text-code-mute">{t("work.ci.empty")}</p> : (
        <div data-slot="terminal-scroll" className="scroll-quiet min-h-0 overflow-auto">
          {rounds.map((r) => (
            <details key={r.n} data-slot="ci-round" data-result={r.result} open={r === last} className="group border-b border-code-sep last:border-b-0">
              <summary className="flex cursor-pointer items-center gap-2 px-5 py-2 text-caption text-code-mute hover:text-code-ink focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary">
                <span>{t("work.ci.roundN", { n: r.n })}</span>
                <span className={r.result === "passed" ? "text-code-mint" : r.result === "failed" ? "text-code-red" : "text-code-gold"}>{t(`work.ci.result.${r.result}`)}</span>
                <span className="ml-auto font-mono">{formatNumber(r.ms)} ms</span>
              </summary>
              {r.checks.length === 0 ? <p className="px-5 pb-3 text-body-sm text-code-mute">{t("work.ci.noCommands")}</p> : r.checks.map((c) => <Check key={c.seq} c={c} />)}
            </details>
          ))}
        </div>
      )}
    </section>
  );
}
