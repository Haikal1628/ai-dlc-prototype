"use client";

import { useMemo, useState, type CSSProperties } from "react";
import type { PlainStepKey, PlainStepState } from "@starterkit/shared/aidlc/plain";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import type { Actor, Limit } from "@starterkit/shared/aidlc/run";
import { Avatar } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { formatMinor, formatNumber, formatTime } from "@starterkit/ui/lib/format";
import { Icon } from "@starterkit/ui/ui/icon";
import { CodeIcon, CommandsIcon, FileIcon, LockIcon, TimeIcon } from "@starterkit/ui/ui/icons";
import { useT } from "../i18n/lang";
import { PRACTICE_PATCH, patchLines, workCommands, workFiles, workStatus, type PatchLine, type WorkFile } from "../work-model";
import { durText } from "./dur-text";
import { MetaItem, MetaRow } from "./meta";
import { PlainStepper } from "./plain-stepper";
import { agoText } from "./status-line";

const PRACTICE_FILE: WorkFile = { file: "", patch: PRACTICE_PATCH, change: null, locked: false, at: 0, practice: true };
const usd = (n: number) => "$" + formatMinor(BigInt(Math.round(n * 100)), 2);
/** Changed lines reveal in order, `--stagger` apart, at most 20 steps (motion rule: no stagger past 20 siblings). */
const STEPS_MAX = 19;

type Props = {
  actor: Actor; events: readonly RunEvent[]; steps: readonly { key: PlainStepKey; state: PlainStepState }[];
  limits: { rework: Limit }; practice: boolean; live: boolean; now: number;
};

/**
 * See the work (PRD 12.11), the Software Engineer and QA Automation views: the header (who, Live or the last event, the
 * latest step), the plain stage rail, the files the agent touched, the change as numbered diff lines, the commands the
 * system ran, and the status bar. Every part reads the run's events; each says when it fills while it is empty.
 * Patches are text in React nodes only, never HTML (AGENTS §3).
 */
export function WorkBody({ actor, events, steps, limits, practice, live, now }: Props) {
  const t = useT();
  const files = useMemo(() => workFiles(events, actor, { practice }), [events, actor, practice]);
  const commands = useMemo(() => workCommands(events).slice(-6), [events]);
  const status = useMemo(() => workStatus(events, actor), [events, actor]);
  const [pick, setPick] = useState<string | null>(null);
  // A practice run with no edit at all still shows the labelled sample in the editor; no file is listed for it.
  const open = files.find((f) => f.file === pick) ?? files.at(-1) ?? (practice ? { ...PRACTICE_FILE, file: t("work.practiceFile") } : null);
  return (
    <div data-slot="work-body" className="grid min-h-0 grid-rows-[auto_auto_minmax(0,1fr)_auto] gap-4">
      <header className="flex items-start gap-3">
        <Avatar name={t.actor(actor)} seed={actor} size={32} />
        <div className="grid min-w-0 gap-0.5">
          <p className="flex items-center gap-2 text-body-sm text-fg-2">
            <span className="font-medium text-fg">{t.actor(actor)}</span>
            {live
              ? <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-1.5 rounded-full bg-healthy-mark" />{t("work.live")}</span>
              : status && now > 0 && <span>{t("work.last", { ago: agoText(t, Math.max(0, now - status.lastAt)) })}</span>}
          </p>
          <p className="truncate text-title-3 text-fg">{status?.headline ?? t("work.noHeadline")}</p>
        </div>
      </header>
      <PlainStepper t={t} steps={steps} />
      <div className="grid min-h-0 grid-cols-[16rem_minmax(0,1fr)] gap-4">
        <aside className="grid content-start gap-5 rounded-lg bg-card p-4 shadow-xs">
          <section className="grid gap-2">
            <h3 className="text-caption text-fg-3">{t("work.steps")}</h3>
            <p className="text-body-sm text-fg-3">{t("work.steps.empty")}</p>
          </section>
          <section className="grid gap-2">
            <h3 className="flex justify-between text-caption text-fg-3"><span>{t("work.files")}</span>{files.length > 0 && <span className="tabular">{files.length}</span>}</h3>
            {files.length === 0
              ? <p className="text-body-sm text-fg-3">{t("work.files.empty")}</p>
              : <ul className="grid gap-1">{files.map((f) => <FileRow key={f.file} f={f} on={f.file === open?.file} onPick={() => setPick(f.file)} />)}</ul>}
          </section>
        </aside>
        <div className="grid min-h-0 grid-rows-[minmax(0,1fr)_auto] gap-4">
          <Editor file={open} />
          <Terminal commands={commands} />
        </div>
      </div>
      <MetaRow>
        {status && now > 0 && <MetaItem tip={false} icon={TimeIcon} label={t("work.started", { time: formatTime(status.startedAt) })}>{t("work.started", { time: formatTime(status.startedAt) })}</MetaItem>}
        {status && <span className="text-body-sm text-fg-2">{t("work.spent", { dur: durText(t, status.ms) })}</span>}
        {status && <span className="text-body-sm text-fg-2">{t("work.cost", { usd: usd(status.cost) })}</span>}
        <span className="text-body-sm text-fg-2">{t("work.tries", limits.rework)}</span>
      </MetaRow>
    </div>
  );
}

function FileRow({ f, on, onPick }: { f: WorkFile; on: boolean; onPick: () => void }) {
  const t = useT();
  return (
    <li>
      <button type="button" onClick={onPick} aria-pressed={on}
        className={cn("flex w-full items-center gap-2 rounded-sm px-2 py-1 text-left text-body-sm hover:bg-tray focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary", on ? "bg-tray text-fg" : "text-fg-2")}>
        <Icon icon={f.locked ? LockIcon : FileIcon} size={16} className="size-4 shrink-0 text-fg-3" />
        <span className="min-w-0 flex-1 truncate font-mono">{f.file}</span>
        {f.locked ? <span className="text-caption text-fg-3">{t("work.locked")}</span>
          : f.change && <span className="text-caption text-fg-3">{t(`work.change.${f.change}`)}</span>}
      </button>
    </li>
  );
}

function Editor({ file }: { file: WorkFile | null }) {
  const t = useT();
  const patch = file?.patch;
  const lines = useMemo(() => (patch ? patchLines(patch) : []), [patch]);
  return (
    <section aria-label={t("work.editor")} className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)_auto] rounded-lg bg-card shadow-xs">
      <div className="flex items-center gap-2 border-b border-line px-4 py-2 text-body-sm">
        <Icon icon={CodeIcon} size={16} className="size-4 text-fg-3" />
        <span className={cn("truncate text-fg", file && !file.practice && "font-mono")}>{file?.file ?? t("work.editor")}</span>
        {file?.practice && <span className="ml-auto text-caption text-fg-3">{t("work.editor.practice")}</span>}
      </div>
      {!file ? <p className="p-4 text-body-sm text-fg-3">{t("work.editor.empty")}</p>
        : !file.patch ? <div className="grid content-start gap-1 p-4 text-body-sm"><p className="text-fg">{t("work.editor.none")}</p><p className="font-mono text-fg-2">{file.file}</p><p className="text-fg-3">{t("work.editor.noneWhy")}</p></div>
          : <Lines key={`${file.file}:${file.at}`} lines={lines} />}
      {file?.patch && !file.practice && <p className="px-4 py-2 text-right text-caption text-fg-3">{t("work.editor.anim")}</p>}
    </section>
  );
}

const LINE_TONE: Record<PatchLine["kind"], string> = {
  add: "bg-diff-add", del: "bg-diff-del", ctx: "", hunk: "text-fg-3", note: "text-fg-3 italic",
};
const MARK: Record<PatchLine["kind"], string> = { add: "+", del: "-", ctx: " ", hunk: "", note: "" };

/** The diff, one row per line: the new (or old) line number, the +/- mark and the text, revealed in order. */
function Lines({ lines }: { lines: readonly PatchLine[] }) {
  let step = 0;
  return (
    <ol className="scroll-quiet min-h-0 overflow-auto py-2 font-mono text-body-sm">
      {lines.map((l, i) => {
        const changed = l.kind === "add" || l.kind === "del";
        const style = changed ? ({ animationDelay: `calc(var(--stagger) * ${Math.min(step++, STEPS_MAX)})` } as CSSProperties) : undefined;
        const n = l.kind === "add" ? l.new : l.kind === "del" ? l.old : l.kind === "ctx" ? l.new : null;
        return (
          <li key={i} data-line={l.kind} style={style} className={cn("grid grid-cols-[3rem_1rem_minmax(0,1fr)] px-2", LINE_TONE[l.kind], changed && "animate-reveal-in")}>
            <span className="pr-2 text-right text-fg-3 tabular select-none">{n ?? ""}</span>
            <span aria-hidden="true" className={cn("select-none", l.kind === "add" ? "text-diff-add-ink" : "text-diff-del-ink")}>{MARK[l.kind]}</span>
            <span className="whitespace-pre-wrap break-all text-fg">{l.text}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Terminal({ commands }: { commands: ReturnType<typeof workCommands> }) {
  const t = useT();
  return (
    <section aria-label={t("work.terminal")} className="grid max-h-72 min-h-0 grid-rows-[auto_minmax(0,1fr)] rounded-lg bg-card shadow-xs">
      <div className="flex items-center gap-2 border-b border-line px-4 py-2 text-body-sm">
        <Icon icon={CommandsIcon} size={16} className="size-4 text-fg-3" />
        <span className="text-fg">{t("work.terminal")}</span>
        <span className="ml-auto text-caption text-fg-3">{t("work.terminal.hint")}</span>
      </div>
      {commands.length === 0 ? <p className="p-4 text-body-sm text-fg-3">{t("work.terminal.empty")}</p> : (
        <div className="scroll-quiet min-h-0 overflow-auto p-4 font-mono text-body-sm">
          {commands.map((c) => (
            <div key={c.seq} className="grid gap-0.5 pb-3">
              <p className="flex flex-wrap gap-x-3 text-fg">
                <span><span aria-hidden="true" className="text-fg-3">{"> "}</span>{c.command}</span>
                {c.exit != null && <span className={c.exit === 0 ? "text-fg-3" : "text-down-ink"}>{t("work.exit", { code: c.exit })}</span>}
                {c.ms != null && <span className="text-fg-3">{formatNumber(c.ms)} ms</span>}
              </p>
              {c.lines.map((l, i) => <p key={i} className="whitespace-pre-wrap break-all text-fg-2">{l}</p>)}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
