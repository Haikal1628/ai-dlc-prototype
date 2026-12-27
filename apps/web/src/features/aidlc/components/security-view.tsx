"use client";

import { useMemo, useState, type ReactNode } from "react";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import type { Finding } from "@starterkit/shared/aidlc/findings";
import type { Severity } from "@starterkit/shared/aidlc/run";
import { cn } from "@starterkit/ui/lib/cn";
import { Icon } from "@starterkit/ui/ui/icon";
import { CodeIcon } from "@starterkit/ui/ui/icons";
import { useT } from "../i18n/lang";
import { titleWords } from "../title-words";
import { workSteps } from "../doc-model";
import { LEVELS, securityView } from "../security-model";
import { patchLines, plainHeadline } from "../work-model";
import { Lines } from "./diff-lines";
import { Masked } from "./masked";

/** A level as text plus a small dot (no badge): the worst two in the down mark, Medium degraded, Low quiet. */
const DOT: Record<Severity, string> = { Critical: "bg-down-mark", High: "bg-down-mark", Medium: "bg-degraded-mark", Low: "bg-stopped-mark" };
function Level({ level }: { level: Severity }) {
  const t = useT();
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 text-caption text-fg-2">
      <span aria-hidden="true" className={cn("size-1.5 rounded-full", DOT[level])} />{t(`work.sec.level.${level}`)}
    </span>
  );
}

/**
 * See the work for the Security Engineer (PRD 12.11, 0.62): left its steps and why the review runs; middle the Software
 * Engineer's change with each finding above its file's diff (no line numbers: the agent's answer has none); right the
 * findings worst first and what happens with them. Text in React nodes only.
 */
export function SecurityColumns({ events, live, terminal = null }: { events: readonly RunEvent[]; live: boolean; terminal?: ReactNode }) {
  const t = useT();
  const v = useMemo(() => securityView(events), [events]);
  const steps = useMemo(() => workSteps(events, "Security"), [events]);
  const tabs = v.files.filter((f) => f.patch);
  const [pick, setPick] = useState<string | null>(null);
  // Open the file with the worst finding first, else the last one changed.
  const first = v.findings.find((f) => f.file && v.byFile.has(f.file))?.file;
  const open = tabs.find((f) => f.file === pick) ?? tabs.find((f) => f.file === first) ?? tabs.at(-1) ?? null;
  const lines = open?.patch ? patchLines(open.patch) : [];
  const pending = live && !v.reviewed;
  return (
    <div className="grid min-h-0 grid-cols-[15rem_minmax(0,1fr)_18rem] gap-4">
      <aside className="scroll-quiet grid min-h-0 grid-cols-[minmax(0,1fr)] content-start overflow-y-auto wrap-anywhere gap-5 rounded-lg bg-card p-4 shadow-xs">
        <section className="grid gap-2">
          <h3 className="text-caption text-fg-3">{t("work.steps")}</h3>
          {steps.length === 0
            ? <p className="text-body-sm text-fg-3">{t("work.doc.steps.empty")}</p>
            : <ol className="grid gap-1.5">{steps.map((s, i) => {
              const now = live && i === steps.length - 1;
              return (
                <li key={i} data-step={now ? "current" : "done"} className={cn("flex items-start gap-2 text-body-sm", now ? "text-fg" : "text-fg-2")}>
                  <span aria-hidden="true" className={cn("mt-1.5 size-2 shrink-0 rounded-full", now ? "bg-primary" : "bg-healthy-mark")} />
                  <span>{plainHeadline(titleWords(t, s.title).text)}{s.n > 1 && <span className="text-fg-3 tabular"> · {t("ui.run.times", { n: s.n })}</span>}</span>
                </li>
              );
            })}</ol>}
        </section>
        <section className="grid gap-2">
          <h3 className="text-caption text-fg-3">{t("work.sec.why")}</h3>
          <p className="rounded-md bg-tray p-3 text-body-sm text-fg">{t(v.reason === "highRiskPath" || v.reason === "highRisk" ? `work.sec.why.${v.reason}` : "work.sec.why.other")}</p>
        </section>
      </aside>
      <div className={cn("grid min-h-0 gap-4", terminal && "grid-rows-[minmax(0,1fr)_minmax(0,40%)]")}>
      <section aria-label={t("work.sec.change")} className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)_auto] rounded-lg bg-card shadow-xs">
        <div className="flex items-center gap-2 border-b border-line px-4 py-2 text-body-sm">
          <Icon icon={CodeIcon} size={16} className="size-4 text-fg-3" />
          {tabs.length === 0 ? <span className="text-fg">{t("work.sec.change")}</span> : (
            <span className="scroll-quiet flex min-w-0 gap-1 overflow-x-auto">
              {tabs.map((f) => (
                <button key={f.file} type="button" data-slot="work-tab" aria-pressed={f.file === open?.file} onClick={() => setPick(f.file)}
                  className={cn("inline-flex shrink-0 items-center gap-2 rounded-sm font-mono focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary", f.file === open?.file ? "text-fg" : "text-fg-3 hover:text-fg")}>
                  {/* The open file's name sits on the tray fill; its count stays plain grey text beside it (no badges). */}
                  <span className={cn("rounded-sm px-2 py-0.5", f.file === open?.file && "bg-tray")}>{f.file.split("/").pop()}</span>
                  {v.byFile.has(f.file) && <span className="font-sans text-caption text-fg-3">{t("work.sec.onFile", { n: v.byFile.get(f.file)!.length })}</span>}
                </button>
              ))}
            </span>
          )}
        </div>
        {!open ? <p className="p-4 text-body-sm text-fg-3">{t("work.sec.change.empty")}</p> : (
          <div className="scroll-quiet grid min-h-0 content-start gap-3 overflow-y-auto p-4">
            {(v.byFile.get(open.file) ?? []).map((f, i) => <FindingCard key={i} f={f} />)}
            <div className="overflow-hidden rounded-xl bg-code-panel ring-1 ring-code-sep"><Lines key={`${open.file}:${open.at}`} lines={lines} file={open.file} lineWord={(n) => t("work.line", { n })} /></div>
          </div>
        )}
        {open && <p className="px-4 py-2 text-right text-caption text-fg-3">{t("work.sec.anim")}</p>}
      </section>
      {terminal}
      </div>
      <aside className="scroll-quiet grid min-h-0 grid-cols-[minmax(0,1fr)] content-start overflow-y-auto wrap-anywhere gap-5 rounded-lg bg-card p-4 shadow-xs">
        <section className="grid gap-2">
          <h3 className="flex justify-between text-caption text-fg-3">
            <span>{t("work.sec.findings")}</span>
            {v.reviewed && <span className="tabular">{t("work.sec.found", { n: v.findings.length || (v.counts ? Object.values(v.counts).reduce((a, b) => a + b, 0) : 0) })}</span>}
          </h3>
          {v.findings.length > 0 ? (
            <ul className="grid gap-2">{v.findings.map((f, i) => (
              <li key={i} className="grid gap-1 rounded-md bg-tray p-3">
                <p className="flex items-start gap-2 text-body-sm text-fg"><Level level={f.level} /><span className="min-w-0"><Masked line={f.title} ink="italic text-fg-3" /></span></p>
                {f.file && <p className="truncate font-mono text-caption text-fg-3">{f.file}</p>}
              </li>
            ))}</ul>
          ) : v.wordsMissing ? (
            <p className="text-body-sm text-fg-3">{t("work.sec.wordsMissing", { counts: LEVELS.filter((l) => v.counts![l] > 0).map((l) => `${v.counts![l]} ${t(`work.sec.level.${l}`)}`).join(", ") })}</p>
          ) : v.reviewed ? <p className="text-body-sm text-fg-3">{t("work.sec.none")}</p>
            : <p className="text-body-sm text-fg-3">{t("work.sec.notYet")}</p>}
          {pending && (
            <p className="flex items-center gap-2 rounded-md border border-line p-3 text-body-sm text-fg-2">
              <span aria-hidden="true" className="size-1.5 animate-pulse rounded-full bg-primary" />{t("work.sec.checking")}
            </p>
          )}
        </section>
        <section className="grid gap-2">
          <h3 className="text-caption text-fg-3">{t("work.sec.what")}</h3>
          <div className="grid gap-1 rounded-md bg-tray p-3 text-body-sm text-fg">
            <p>{t("work.sec.what.back")}</p>
            <p>{t("work.sec.what.low")}</p>
          </div>
        </section>
      </aside>
    </div>
  );
}

/** A finding above its file's diff: the level, what is wrong in plain words, and the suggested fix. */
function FindingCard({ f }: { f: Finding }) {
  const t = useT();
  return (
    <article data-slot="finding" className="grid gap-1.5 rounded-md border border-line bg-card p-3 shadow-xs">
      <p className="flex items-start gap-2 text-body-sm font-medium text-fg"><Level level={f.level} /><span className="min-w-0"><Masked line={f.title} ink="italic text-fg-3" /></span></p>
      <p className="text-body-sm text-fg-2">{t("work.sec.fix", { advice: "" })}<Masked line={f.advice} ink="italic text-fg-3" /></p>
    </article>
  );
}
