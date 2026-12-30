"use client";
import { useMemo, useState } from "react";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { useNewKeys } from "@starterkit/ui/motion";
import { cn } from "@starterkit/ui/lib/cn";
import { Icon, type IconData } from "@starterkit/ui/ui/icon";
import { CommentIcon, PersonIcon, ShieldIcon } from "@starterkit/ui/ui/icons";
import { Tooltip, TooltipContent, TooltipTrigger } from "@starterkit/ui/ui/tooltip";
import type { ActivityEntry, DocKey } from "../activity-entries";
import type { DecisionResult } from "../detail-model";
import { useT } from "../i18n/lang";
import { titleWords } from "../title-words";
import { storedText } from "../stored-text";
import { usdText } from "../run-page";
import { FLOW_ICON, whoName } from "./flow-stepper";
import { roleFill } from "./role-avatar";
import { agoText } from "./status-line";

const BASIS_ICON: Record<RunEvent["basis"], IconData> = { evidence: ShieldIcon, narrative: CommentIcon, decision: PersonIcon };
/** A decision's dot and title take its result; every other dot is the actor's own colour. */
const DECISION_DOT: Record<DecisionResult, string> = { approved: "bg-healthy-mark text-bg", changes: "bg-degraded-mark text-bg", rejected: "bg-stopped-mark text-bg" };
const DECISION_INK: Record<DecisionResult, string> = { approved: "text-healthy-ink", changes: "text-degraded-ink", rejected: "text-stopped-ink" };
const DOCS: readonly DocKey[] = ["request", "baseline", "spec", "tests"];

export function dotFill(e: ActivityEntry): string {
  if (e.decision) return DECISION_DOT[e.decision];
  if (e.who.kind === "system") return "bg-fg-3 text-bg";
  return roleFill(e.who.kind === "agent" ? e.who.actor : e.who.role);
}

function BasisMark({ basis }: { basis: RunEvent["basis"] }) {
  const t = useT();
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={-1} className="ml-1.5 inline-grid size-4.5 shrink-0 place-items-center rounded-xs bg-tray align-middle text-fg-3">
          <Icon icon={BASIS_ICON[basis]} size={11} />
          <span className="sr-only">{t(`act.basis.${basis}`)}</span>
        </span>
      </TooltipTrigger>
      <TooltipContent>{t(`act.basis.${basis}`)}</TooltipContent>
    </Tooltip>
  );
}

/**
 * Request detail v2's Activity (PRD 0.76): one line per event, oldest first: the title in bold, who, the cost; a dot on
 * the rail in the actor's colour with the step's icon; the basis as a tiny icon (shield = verified by the system,
 * bubble = an agent's explanation, person = a decision), its legend in the card's foot. A click opens the row: what
 * happened and the documents it names. A decision is tinted by its result. A new event flashes once (useNewKeys: never
 * on a refetch or the first load). Reduced motion: no flash.
 */
export function ActivityFeed({ rows, now, onOpenDoc, onOpenFile }: {
  rows: readonly ActivityEntry[]; now: number; onOpenDoc?: (doc: DocKey) => void; onOpenFile?: (path: string) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  // Design, 18 Dec 2026: the plumbing folds under one toggle at the foot, still one click away (TR-01).
  const [withSystem, setWithSystem] = useState(false);
  const systemCount = rows.filter((r) => r.system).length;
  const shown = useMemo(() => (withSystem ? rows : rows.filter((r) => !r.system)), [rows, withSystem]);
  const keys = useMemo(() => rows.map((r) => String(r.seq)), [rows]);
  const fresh = useNewKeys(keys, { enabled: rows.length > 0 });
  const toggle = (seq: number) => setOpen((o) => { const n = new Set(o); if (n.has(seq)) n.delete(seq); else n.add(seq); return n; });
  return (
    <div className="grid gap-3">
      <ol className="m-0 list-none p-0">
        {shown.map((r, i) => {
          const isOpen = open.has(r.seq);
          const docs = DOCS.filter((d) => r.docs.includes(d));
          const id = `act-${r.seq}`;
          return (
            <li key={r.seq} data-slot="activity-line" className={cn("relative rounded-lg", fresh.has(String(r.seq)) && "animate-row-new", isOpen && "bg-tray")}>
              {/* the rail through the dots: from the first dot's centre to the last one's */}
              <span aria-hidden="true" className={cn("absolute left-5 w-0.5 -translate-x-1/2 bg-line", i === 0 ? "top-1/2" : "top-0", i === shown.length - 1 ? "bottom-1/2" : "bottom-0", shown.length === 1 && "hidden")} />
              <button type="button" aria-expanded={isOpen} aria-controls={id} onClick={() => toggle(r.seq)}
                className="relative flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left outline-none transition-colors duration-(--dur-fast) hover:bg-tray focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary">
                <span aria-hidden="true" className={cn("relative z-10 grid size-7 shrink-0 place-items-center rounded-full", dotFill(r))}>
                  <Icon icon={FLOW_ICON[r.step]} size={15} />
                </span>
                <span className="min-w-0 flex-1 text-body-sm">
                  <span className={cn("font-semibold", r.decision ? DECISION_INK[r.decision] : r.system ? "text-fg-2" : "text-fg")}>{r.files.length > 1 ? t("act.edited", { n: r.files.length }) : titleWords(t, r.title).text}</span>
                  <span className="text-fg-3"> · {whoName(t, r.who)}</span>
                  {r.cost > 0 && <span className="text-fg-3 tabular"> · {usdText(r.cost)}</span>}
                  <BasisMark basis={r.basis} />
                </span>
                <span className="shrink-0 text-caption text-fg-3 tabular">{now ? agoText(t, Math.max(0, now - r.at)) : ""}</span>
              </button>
              <div id={id} hidden={!isOpen} className="grid gap-1 pr-2 pb-2 pl-11 text-body-sm text-fg-2">
                {r.text && <p className="m-0 whitespace-pre-line">{storedText(t, r.text)}</p>}
                {r.files.length > 1 && (
                  <ul className="m-0 grid list-none gap-0.5 p-0">
                    {r.files.map((f) => (
                      <li key={f}>{onOpenFile
                        ? <button type="button" onClick={() => onOpenFile(f)} className="rounded-xs font-mono text-caption text-primary underline underline-offset-4 outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary">{f}</button>
                        : <span className="font-mono text-caption">{f}</span>}</li>
                    ))}
                  </ul>
                )}
                {(docs.length > 0 || (r.file && r.files.length < 2)) && (
                  <p className="m-0 flex flex-wrap items-center gap-x-2">
                    {docs.map((d) => onOpenDoc
                      ? <button key={d} type="button" onClick={() => onOpenDoc(d)} className="rounded-xs font-medium text-primary underline underline-offset-4 outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary">{t(`act.doc.${d}`)}</button>
                      : <span key={d}>{t(`act.doc.${d}`)}</span>)}
                    {r.file && r.files.length < 2 && (onOpenFile
                      ? <button type="button" onClick={() => onOpenFile(r.file!)} className="rounded-xs font-mono text-caption text-primary underline underline-offset-4 outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary">{r.file}</button>
                      : <span className="font-mono text-caption">{r.file}</span>)}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <p className="m-0 flex flex-wrap items-center gap-x-4 gap-y-1 px-1.5 text-caption text-fg-3">
        {(["evidence", "narrative", "decision"] as const).map((b) => (
          <span key={b} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-grid size-4.5 place-items-center rounded-xs bg-tray"><Icon icon={BASIS_ICON[b]} size={11} /></span>{t(`act.basis.${b}`)}
          </span>
        ))}
        <span>{t("act.clickHint")}</span>
        {systemCount > 0 && (
          <button type="button" data-help="system-steps" aria-expanded={withSystem} onClick={() => setWithSystem((v) => !v)}
            className="ml-auto rounded-xs font-medium text-fg-2 underline underline-offset-4 outline-none hover:text-fg focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary">
            {withSystem ? t("act.hideSystem") : t("act.showSystem", { n: systemCount })}
          </button>
        )}
      </p>
    </div>
  );
}
