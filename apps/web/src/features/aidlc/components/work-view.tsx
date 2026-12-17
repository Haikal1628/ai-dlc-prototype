"use client";

import { useMemo, useState, type CSSProperties } from "react";
import type { PlainStepKey, PlainStepState } from "@starterkit/shared/aidlc/plain";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import type { Actor, Limit } from "@starterkit/shared/aidlc/run";
import { cn } from "@starterkit/ui/lib/cn";
import { formatMinor, formatNumber, formatTime } from "@starterkit/ui/lib/format";
import { Icon } from "@starterkit/ui/ui/icon";
import { CodeIcon, CommandsIcon, FileIcon, LockIcon, RefreshIcon, TimeIcon } from "@starterkit/ui/ui/icons";
import type { T } from "../i18n";
import { useT } from "../i18n/lang";
import { categoryChip } from "@/lib/shared/categories";
import { titleWords } from "../localize";
import { PRACTICE_NAME, PRACTICE_PATCH, patchLines, plainHeadline, workCommands, workFiles, workStatus, workSummary, workTasks, type PatchLine, type WorkFile, type WorkSummary, type WorkTasks } from "../work-model";

/** The Summary only sentence, in the viewer's language; the step title in plain words. */
function sentence(t: T, role: string, s: WorkSummary | null): string {
  if (!s) return t("work.summary.none", { role });
  if (s.kind === "task") return t("work.summary.task", { role, n: s.n, total: s.total, title: s.title });
  if (s.kind === "done") return t("work.summary.done", { role, total: s.total });
  return t(`work.summary.${s.kind}`, { role, step: plainHeadline(titleWords(t, s.headline).text) });
}
import { durText } from "./dur-text";
import { MetaItem, MetaRow } from "./meta";
import { agoText } from "./status-line";

const PRACTICE_FILE: WorkFile = { file: PRACTICE_NAME, patch: PRACTICE_PATCH, change: null, locked: false, at: 0, practice: true };
/** The role avatar's solid fill, from the agent's category hue; its letters take the page colour (contrast either theme). */
const FILL: Record<string, string> = { indigo: "bg-cat-indigo", violet: "bg-cat-violet", pink: "bg-cat-pink", teal: "bg-cat-teal", brown: "bg-cat-brown" };
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
const usd = (n: number) => "$" + formatMinor(BigInt(Math.round(n * 100)), 2);
/** Changed lines reveal in order, `--stagger` apart, at most 20 steps (motion rule: no stagger past 20 siblings). */
const STEPS_MAX = 19;

type Props = {
  actor: Actor; events: readonly RunEvent[]; steps: readonly { key: PlainStepKey; state: PlainStepState }[];
  limits: { rework: Limit }; practice: boolean; live: boolean; now: number;
  /** Summary only (in the URL): the header, the rail and one sentence; `onSummary` turns it on or off. */
  summary: boolean; onSummary: (on: boolean) => void;
};

/**
 * See the work (PRD 12.11), the Software Engineer and QA Automation views: the header (who, Live or the last event, the
 * latest step), the plain stage rail, the files the agent touched, the change as numbered diff lines, the commands the
 * system ran, and the status bar. Every part reads the run's events; each says when it fills while it is empty.
 * Patches are text in React nodes only, never HTML (AGENTS §3).
 */
export function WorkBody({ actor, events, steps, limits, practice, live, now, summary, onSummary }: Props) {
  const t = useT();
  const files = useMemo(() => workFiles(events, actor), [events, actor]);
  const commands = useMemo(() => workCommands(events).slice(-6), [events]);
  const status = useMemo(() => workStatus(events, actor), [events, actor]);
  const tasks = useMemo(() => workTasks(events), [events]);
  const [pick, setPick] = useState<string | null>(null);
  // Replay re-runs the open file's line reveal (a new key remounts the lines); no slider, no speed (PRD 12.11 curation).
  const [replay, setReplay] = useState(0);
  const said = useMemo(() => workSummary(events, actor, live), [events, actor, live]);
  // A practice run with no edit at all still shows the labelled sample in the editor; no file is listed for it.
  // A practice run has no real code: the labelled sample is its own tab, never put on a real file's name.
  const sample = practice && !files.some((f) => f.patch);
  const tabs = sample ? [PRACTICE_FILE] : files.filter((f) => f.patch);
  const open = (pick === PRACTICE_NAME && sample ? PRACTICE_FILE : files.find((f) => f.file === pick)) ?? (sample ? PRACTICE_FILE : files.at(-1) ?? null);
  const name = t.actor(actor);
  return (
    <div data-slot="work-body" className={cn("grid min-h-0 gap-4", summary ? "content-start" : "grid-rows-[auto_auto_minmax(0,1fr)_auto]")}>
      <header className="flex items-start gap-3">
        <span aria-hidden="true" data-slot="work-avatar" className={cn("grid size-10 shrink-0 place-items-center rounded-full text-label font-semibold text-bg", FILL[String(categoryChip("aidlcActor", actor))] ?? "bg-cat-slate")}>{initials(name)}</span>
        {/* The sheet's first focus (design): who is working and on what, announced before any control. */}
        <div data-slot="work-heading" tabIndex={-1} className="grid min-w-0 gap-0.5 rounded-sm outline-none">
          <p className="flex items-center gap-2 text-body-sm text-fg-2">
            <span className="font-medium text-fg">{name}</span>
            {live
              ? <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-1.5 rounded-full bg-healthy-mark" />{t("work.live")}</span>
              : status && now > 0 && <span>{t("work.last", { ago: agoText(t, Math.max(0, now - status.lastAt)) })}</span>}
          </p>
          <p className="truncate text-title-3 text-fg">{status?.headline ? plainHeadline(titleWords(t, status.headline).text) : t("work.noHeadline")}</p>
        </div>
        {/* The close button of the sheet sits in the corner; Summary only sits left of it. */}
        <button type="button" aria-pressed={summary} onClick={() => onSummary(!summary)}
          className={cn("mr-10 ml-auto shrink-0 rounded-md px-3 py-1.5 text-body-sm focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary", summary ? "bg-tray text-fg shadow-sm" : "text-fg-2 hover:bg-tray hover:text-fg")}>
          {t("work.summaryOnly")}
        </button>
      </header>
      <WorkRail steps={steps} />
      {summary ? (
        <p data-slot="work-summary" className="rounded-lg bg-card p-6 text-title-3 text-fg shadow-xs">{sentence(t, name, said)}</p>
      ) : <>
      <div className="grid min-h-0 grid-cols-[16rem_minmax(0,1fr)] gap-4">
        <aside className="grid content-start gap-5 rounded-lg bg-card p-4 shadow-xs">
          <section className="grid gap-2">
            <h3 className="flex justify-between text-caption text-fg-3"><span>{t("work.steps")}</span>{tasks && <span className="tabular">{t("work.tasks.count", { done: tasks.done, total: tasks.items.length })}</span>}</h3>
            {tasks ? <TaskList tasks={tasks} /> : <p className="text-body-sm text-fg-3">{t("work.steps.empty")}</p>}
          </section>
          <section className="grid gap-2">
            <h3 className="flex justify-between text-caption text-fg-3"><span>{t("work.files")}</span>{files.length > 0 && <span className="tabular">{files.length}</span>}</h3>
            {files.length === 0
              ? <p className="text-body-sm text-fg-3">{t("work.files.empty")}</p>
              : <ul className="grid gap-1">{files.map((f) => <FileRow key={f.file} f={f} on={f.file === open?.file} onPick={() => setPick(f.file)} />)}</ul>}
          </section>
        </aside>
        <div className="grid min-h-0 grid-rows-[minmax(0,1fr)_auto] gap-4">
          <Editor file={open} tabs={tabs} onPick={setPick} replay={replay} />
          <Terminal commands={commands} />
        </div>
      </div>
      </>}
      {/* The status bar as a floating dock (mockup B): facts, and Replay when the open file has lines to reveal. */}
      <div data-slot="work-dock" className="flex items-center gap-4 justify-self-center rounded-full bg-card py-1.5 pr-1.5 pl-5 shadow-overlay">
        <MetaRow>
          {status && now > 0 && <MetaItem tip={false} icon={TimeIcon} label={t("work.started", { time: formatTime(status.startedAt) })}>{t("work.started", { time: formatTime(status.startedAt) })}</MetaItem>}
          {status && <span className="text-body-sm text-fg-2">{t("work.spent", { dur: durText(t, status.ms) })}</span>}
          {status && <span className="text-body-sm text-fg-2">{t("work.cost", { usd: usd(status.cost) })}</span>}
          <span className="text-body-sm text-fg-2">{t("work.tries", limits.rework)}</span>
        </MetaRow>
        {!summary && open?.patch && (
          <button type="button" onClick={() => setReplay((n) => n + 1)}
            className="inline-flex items-center gap-1.5 rounded-full bg-tray px-3 py-1.5 text-body-sm text-fg hover:bg-inset focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary">
            <Icon icon={RefreshIcon} size={16} className="size-4 text-fg-3" />{t("work.replay")}
          </button>
        )}
      </div>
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

/** The plan's checklist: done ones ticked, the first undone one current (the accent tray), the rest quiet. */
function TaskList({ tasks }: { tasks: WorkTasks }) {
  const t = useT();
  return (
    <ol className="scroll-quiet grid max-h-64 gap-0.5 overflow-y-auto">
      {tasks.items.map((x, i) => {
        const state = x.done ? "done" : i === tasks.current ? "current" : "todo";
        return (
          <li key={i} data-task={state} aria-current={state === "current" ? "step" : undefined}
            className={cn("flex items-start gap-2 rounded-sm px-2 py-1 text-body-sm", state === "current" ? "bg-primary-soft text-primary-ink" : state === "done" ? "text-fg-2" : "text-fg-3")}>
            <span aria-hidden="true" className={cn("mt-1 grid size-3.5 shrink-0 place-items-center rounded-full text-caption leading-none", x.done ? "bg-fg-3 text-bg" : state === "current" ? "bg-primary-ink" : "ring-1 ring-line")}>{x.done ? "✓" : ""}</span>
            <span className="min-w-0">{x.title}{state !== "todo" && <span className="sr-only">{`: ${t(`work.task.${state}`)}`}</span>}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** The six plain steps as labelled pills: done with a tick, the step under way in the accent tray, the rest quiet. */
function WorkRail({ steps }: { steps: Props["steps"] }) {
  const t = useT();
  return (
    // As many pills as the step list has (plainSteps; G3 grows it to eight), never a fixed count.
    <ol aria-label={t("steps.label")} className="grid auto-cols-fr grid-flow-col gap-1 rounded-full bg-card p-1 shadow-xs">
      {steps.map((s) => {
        const word = t(`plain.step.${s.key}`);
        const here = s.state === "current" || s.state === "stopped" || s.state === "ended";
        return (
          <li key={s.key} data-slot="work-step" data-state={s.state} aria-current={here ? "step" : undefined}
            className={cn("truncate rounded-full px-3 py-1.5 text-center text-body-sm", here ? "bg-primary-soft text-primary-ink" : s.state === "done" ? "text-fg-2" : "text-fg-3")}>
            {s.state === "done" && <span aria-hidden="true">✓</span>}{s.state === "done" && " "}{here ? t("work.rail.here", { step: word, doing: t(`work.doing.${s.state === "current" ? s.key : s.state}` as "work.doing.build") })
              : s.state === "skipped" ? t("work.rail.here", { step: word, doing: t("work.doing.skipped") }) : word}
            <span className="sr-only">{`: ${t(`plain.state.${s.state}`)}`}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Editor({ file, tabs, onPick, replay }: { file: WorkFile | null; tabs: readonly WorkFile[]; onPick: (file: string) => void; replay: number }) {
  const t = useT();
  const patch = file?.patch;
  const lines = useMemo(() => (patch ? patchLines(patch) : []), [patch]);
  return (
    <section aria-label={t("work.editor")} className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)_auto] rounded-lg bg-card shadow-xs">
      <div className="flex items-center gap-2 border-b border-line px-4 py-2 text-body-sm">
        <Icon icon={CodeIcon} size={16} className="size-4 text-fg-3" />
        {tabs.length === 0 ? <span className="truncate text-fg">{file?.file ?? t("work.editor")}</span> : (
          <span className="scroll-quiet flex min-w-0 gap-1 overflow-x-auto">
            {tabs.map((f) => (
              <button key={f.file} type="button" data-slot="work-tab" aria-pressed={f.file === file?.file} onClick={() => onPick(f.file)}
                className={cn("inline-flex shrink-0 items-center gap-2 rounded-sm px-2 py-0.5 font-mono focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary", f.file === file?.file ? "bg-tray text-fg" : "text-fg-3 hover:text-fg")}>
                {f.file.split("/").pop()}{f.practice && <span className="font-sans text-caption text-fg-3">{t("source.simulation")}</span>}
              </button>
            ))}
          </span>
        )}
        {file?.practice && <span className="ml-auto shrink-0 text-caption text-fg-3">{t("work.editor.practice")}</span>}
      </div>
      {!file ? <p className="p-4 text-body-sm text-fg-3">{t("work.editor.empty")}</p>
        : !file.patch ? <div className="grid content-start gap-1 p-4 text-body-sm"><p className="text-fg">{t("work.editor.none")}</p><p className="font-mono text-fg-2">{file.file}</p><p className="text-fg-3">{t("work.editor.noneWhy")}</p></div>
          : <Lines key={`${file.file}:${file.at}:${replay}`} lines={lines} lineWord={(n) => t("work.line", { n })} />}
      {file?.patch && !file.practice && <p className="px-4 py-2 text-right text-caption text-fg-3">{t("work.editor.anim")}</p>}
    </section>
  );
}

const LINE_TONE: Record<PatchLine["kind"], string> = {
  add: "bg-diff-add", del: "bg-diff-del", ctx: "", hunk: "text-fg-3", note: "text-fg-3 italic",
};
const MARK: Record<PatchLine["kind"], string> = { add: "+", del: "-", ctx: " ", hunk: "", note: "" };

/** The diff, one row per line: the new (or old) line number, the +/- mark and the text, revealed in order. */
function Lines({ lines, lineWord }: { lines: readonly PatchLine[]; lineWord: (n: number) => string }) {
  let step = 0;
  return (
    <ol className="scroll-quiet min-h-0 overflow-auto py-2 font-mono text-body-sm">
      {lines.map((l, i) => {
        const changed = l.kind === "add" || l.kind === "del";
        const style = changed ? ({ animationDelay: `calc(var(--stagger) * ${Math.min(step++, STEPS_MAX)})` } as CSSProperties) : undefined;
        const n = l.kind === "add" ? l.new : l.kind === "del" ? l.old : l.kind === "ctx" ? l.new : null;
        // A hunk header is a quiet separator naming where the change starts, never the raw "@@ … @@".
        if (l.kind === "hunk") return <li key={i} data-line="hunk" className={cn("px-2 py-1 font-sans text-caption text-fg-3", i > 0 && "mt-2 border-t border-line")}><span className="pl-16">{lineWord(l.at)}</span></li>;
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
                <span><span aria-hidden="true" className="text-fg-3">{"❯ "}</span>{c.command}</span>
                {c.exit != null && <span className={c.exit === 0 ? "text-fg-3" : "text-down-ink"}><span aria-hidden="true">{c.exit === 0 ? "✓ " : "✗ "}</span>{t("work.exit", { code: c.exit })}</span>}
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
