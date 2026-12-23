"use client";

import type { TermBlock } from "../live-activity";
import { useEffect, useMemo, useRef, useState } from "react";
import type { PlainStepKey, PlainStepState } from "@starterkit/shared/aidlc/plain";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { isAgentActor, type Actor, type Limit } from "@starterkit/shared/aidlc/run";
import { cn } from "@starterkit/ui/lib/cn";
import { formatMinor, formatNumber, formatTime } from "@starterkit/ui/lib/format";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { CheckIcon, CodeIcon, CommandsIcon, FileIcon, LockIcon, RefreshIcon, TimeIcon } from "@starterkit/ui/ui/icons";
import type { T } from "../i18n";
import { useT } from "../i18n/lang";
import { RoleAvatar } from "./role-avatar";
import { RoleGlyph, RoleRail } from "./role-rail-view";
import type { RailRole } from "../role-rail";
import { Lines } from "./diff-lines";
import { SecurityColumns } from "./security-view";
import { CiTerminal } from "./ci-view";
import { QaColumns } from "./qa-view";
import { DocColumns, type WorkReading } from "./doc-view";
import { isDocRole } from "../doc-model";
import { titleWords } from "../localize";
import { outputTone } from "../code-tokens";
import { patchLines, plainHeadline, workCommands, workFiles, workStatus, workSummary, workTasks, type WorkFile, type WorkSummary, type WorkTasks } from "../work-model";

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

const OUTPUT_TONE = { pass: "text-code-mint glow", fail: "text-code-red glow", plain: "text-code-mute" } as const;
const usd = (n: number) => "$" + formatMinor(BigInt(Math.round(n * 100)), 2);

type Props = {
  actor: Actor; events: readonly RunEvent[]; steps: readonly { key: PlainStepKey; state: PlainStepState }[];
  limits: { rework: Limit; ci?: Limit }; live: boolean; now: number;
  /** Summary only (in the URL): the header, the rail and one sentence; `onSummary` turns it on or off. */
  summary: boolean; onSummary: (on: boolean) => void;
  /** The role rail (PRD 0.66, 0.69: it replaces the stage pills here); `gate`: G1 or G2 waits, so the header says so and nothing moves. */
  rail?: readonly RailRole[]; gate?: "g1" | "g2" | null;
  /** The document view's right column (PRD 0.61): the request and the question to the requester. */
  reading?: WorkReading;
  /** Live activity (design ruling, 23 Dec 2026): the watched agent's blocks; none, the Terminal shows the log's commands. */
  activity?: readonly TermBlock[];
  /** Set when the last live read failed: the Terminal says so with Retry. */
  onActivityRetry?: () => void;
  /** The approved plan's goals (its short form), for QA's progress while it works; null on the light path. */
  plan?: readonly string[] | null;
};

/**
 * See the work (PRD 12.11), the Software Engineer and QA Automation views: the header (who, Live or the last event, the
 * latest step), the plain stage rail, the files the agent touched, the change as numbered diff lines, the commands the
 * system ran, and the status bar. Every part reads the run's events; each says when it fills while it is empty.
 * Patches are text in React nodes only, never HTML (AGENTS §3).
 */
export function WorkBody({ actor, events, steps, limits, live, now, summary, onSummary, reading, rail = [], gate = null, activity = [], onActivityRetry, plan = null }: Props) {
  const t = useT();
  const files = useMemo(() => workFiles(events, actor), [events, actor]);
  const commands = useMemo(() => workCommands(events).slice(-6), [events]);
  const status = useMemo(() => workStatus(events, actor), [events, actor]);
  const tasks = useMemo(() => workTasks(events), [events]);
  const [pick, setPick] = useState<string | null>(null);
  // Replay re-runs the open file's line reveal (a new key remounts the lines); no slider, no speed (PRD 12.11 curation).
  const [replay, setReplay] = useState(0);
  const said = useMemo(() => workSummary(events, actor, live), [events, actor, live]);
  const tabs = files.filter((f) => f.patch);
  const open = files.find((f) => f.file === pick) ?? files.at(-1) ?? null;
  const name = t.actor(actor);
  const docView = isDocRole(actor);
  return (
    <div data-slot="work-body" className={cn("stagger-children grid min-h-0 gap-4", summary ? "content-start" : "grid-rows-[auto_auto_minmax(0,1fr)_auto]")}>
      <header className="flex items-start gap-3">
        <RoleAvatar actor={actor} name={name} glyph={isAgentActor(actor) ? <RoleGlyph agent={actor} size={20} move={live && gate == null ? "loop" : null} />
          : actor === "CI" ? <span data-slot="ci-glyph" className="inline-flex"><Icon icon={CommandsIcon} size={20} className="size-5" /></span> : undefined} />
        {/* The sheet's first focus (design): who is working and on what, announced before any control. */}
        <div data-slot="work-heading" tabIndex={-1} className="grid min-w-0 gap-0.5 rounded-sm outline-none">
          <p className="flex items-center gap-2 text-body-sm text-fg-2">
            <span className="font-medium text-fg">{name}</span>
            {live
              ? <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-1.5 rounded-full bg-healthy-mark" />{t("work.live")}</span>
              : status && now > 0 && <span>{t("work.last", { ago: agoText(t, Math.max(0, now - status.lastAt)) })}</span>}
          </p>
          <p className="truncate text-title-3 text-fg">{gate ? t(`work.gate.${gate}`) : status?.headline ? plainHeadline(titleWords(t, status.headline).text) : t(live ? "work.justStarted" : "work.noHeadline")}</p>
        </div>
        {/* The close button of the sheet sits in the corner; Summary only sits left of it. */}
        <button type="button" aria-pressed={summary} onClick={() => onSummary(!summary)}
          className={cn("mr-10 ml-auto shrink-0 rounded-md px-3 py-1.5 text-body-sm focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary", summary ? "bg-tray text-fg shadow-sm" : "text-fg-2 hover:bg-tray hover:text-fg")}>
          {t("work.summaryOnly")}
        </button>
      </header>
      {rail.length > 0 && <RoleRail rail={rail} still={gate != null} />}
      {summary ? (
        <p data-slot="work-summary" className="rounded-lg bg-card p-6 text-title-3 text-fg shadow-xs">{sentence(t, name, said)}</p>
      ) : actor === "QA" ? <QaColumns events={events} plan={plan} live={live} blocks={activity.map((b) => ({ seq: b.seq, block: [b.head, ...b.lines].join("\n") }))} />
      : actor === "CI" ? <CiTerminal events={events} max={limits.ci?.max ?? null} />
      : actor === "Security" ? <SecurityColumns events={events} live={live} />
      : docView ? <DocColumns actor={actor} events={events} live={live} reading={reading ?? { title: "", requester: null, question: null, waitingFor: [] }} /> : <>
      <div className="grid min-h-0 grid-cols-[16rem_minmax(0,1fr)] gap-4">
        <aside className="grid content-start gap-5 rounded-xl bg-card p-4 shadow-xs">
          <section className="grid gap-2">
            <h3 className="flex justify-between text-caption text-fg-3"><span>{t("work.steps")}</span>{tasks && <span className="tabular">{t("work.tasks.count", { done: tasks.done, total: tasks.items.length })}</span>}</h3>
            {/* Light path: the plan step is skipped, so no task list will come; Steps says so instead of waiting. */}
            {tasks ? <TaskList tasks={tasks} /> : <p className="text-body-sm text-fg-3">{steps.some((s) => s.key === "plan" && s.state === "skipped") ? t("work.steps.light") : t("work.steps.empty", { role: t.actor("Planner") })}</p>}
          </section>
          <section className="grid gap-2">
            <h3 className="flex justify-between text-caption text-fg-3"><span>{t("work.files")}</span>{files.length > 0 && <span className="tabular">{files.length}</span>}</h3>
            {files.length === 0
              ? <p className="text-body-sm text-fg-3">{t("work.files.empty")}</p>
              : <ul className="grid gap-1">{files.map((f) => <FileRow key={f.file} f={f} on={f.file === open?.file} onPick={() => setPick(f.file)} />)}</ul>}
          </section>
        </aside>
        {/* One dark panel in both themes, like VS Code (PRD 0.68): the editor gets the main space, the terminal under a
            hairline takes what it needs up to about a third. */}
        <div data-slot="work-split" className="grid min-h-0 grid-rows-[minmax(0,1fr)_fit-content(35%)] overflow-hidden rounded-xl bg-code-panel text-code-ink ring-1 ring-code-sep">
          <Editor file={open} tabs={tabs} onPick={setPick} replay={replay} />
          <Terminal commands={commands} activity={activity} onRetry={onActivityRetry} />
        </div>
      </div>
      </>}
      {/* The status bar as a floating dock (mockup B): facts, and Replay when the open file has lines to reveal.
          CI before its first fact has nothing to say there, so no empty pill. */}
      {(status || actor !== "CI") && <div data-slot="work-dock" className="flex items-center gap-4 justify-self-center rounded-full bg-card py-1.5 pr-1.5 pl-5 shadow-overlay">
        <MetaRow>
          {status && now > 0 && <MetaItem tip={false} icon={TimeIcon} label={t("work.started", { time: formatTime(status.startedAt) })}>{t("work.started", { time: formatTime(status.startedAt) })}</MetaItem>}
          {status && <span className="text-body-sm text-fg-2">{t("work.spent", { dur: durText(t, status.ms) })}</span>}
          {status && <span className="text-body-sm text-fg-2">{t("work.cost", { usd: usd(status.cost) })}</span>}
          {!docView && actor !== "CI" && <span className="text-body-sm text-fg-2">{t("work.tries", limits.rework)}</span>}
        </MetaRow>
        {!summary && !docView && actor !== "Security" && actor !== "CI" && actor !== "QA" && open?.patch && (
          <button type="button" onClick={() => setReplay((n) => n + 1)}
            className="inline-flex items-center gap-1.5 rounded-full bg-tray px-3 py-1.5 text-body-sm text-fg hover:bg-inset focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary">
            <Icon icon={RefreshIcon} size={16} className="size-4 text-fg-3" />{t("work.replay")}
          </button>
        )}
      </div>}
    </div>
  );
}

function FileRow({ f, on, onPick }: { f: WorkFile; on: boolean; onPick: () => void }) {
  const t = useT();
  return (
    <li>
      <button type="button" onClick={onPick} aria-pressed={on}
        className={cn("flex w-full items-center gap-2 rounded-full px-3 py-1.5 text-left text-body-sm hover:bg-tray focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary", on ? "bg-tray text-fg" : "text-fg-2")}>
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
    // A dot timeline (PRD 0.66): one line down the left, a dot per task; tasks appear in order (no stagger past 20).
    <ol data-slot="task-timeline" className={cn("scroll-quiet relative grid max-h-64 overflow-y-auto", tasks.items.length <= 20 && "stagger-children")}>
      <span aria-hidden="true" data-slot="timeline-line" className="absolute top-3 bottom-3 left-2 w-0.5 -translate-x-1/2 rounded-full bg-line-strong" />
      {tasks.items.map((x, i) => {
        const state = x.done ? "done" : i === tasks.current ? "current" : "todo";
        return (
          <li key={i} data-task={state} aria-current={state === "current" ? "step" : undefined}
            className={cn("relative flex items-start gap-3 py-1.5 text-body-sm", state === "current" ? "font-medium text-fg" : state === "done" ? "text-fg-2" : "text-fg-3")}>
            <span aria-hidden="true" data-slot="task-dot" className={cn("relative z-10 mt-0.5 grid size-4 shrink-0 place-items-center rounded-full",
              x.done ? "bg-healthy-mark text-role-on" : state === "current" ? "bg-brand-accent ring-4 ring-brand-accent/20" : "bg-card inset-ring-2 inset-ring-line")}>
              {x.done && <Icon icon={CheckIcon} size={10} strokeWidth={3} />}
            </span>
            <span className="min-w-0">{x.title}{state !== "todo" && <span className="sr-only">{`: ${t(`work.task.${state}`)}`}</span>}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** The six plain steps as labelled pills: done with a tick, the step under way in the accent tray, the rest quiet. */
function Editor({ file, tabs, onPick, replay }: { file: WorkFile | null; tabs: readonly WorkFile[]; onPick: (file: string) => void; replay: number }) {
  const t = useT();
  const patch = file?.patch;
  const lines = useMemo(() => (patch ? patchLines(patch) : []), [patch]);
  return (
    <section aria-label={t("work.editor")} className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)]">
      <div className="flex items-center gap-2 border-b border-code-sep px-4 py-2 text-body-sm">
        <Icon icon={CodeIcon} size={16} className="size-4 text-code-mute" />
        {tabs.length === 0 ? <span className="truncate text-code-ink">{file?.file ?? t("work.editor")}</span> : (
          <span className="scroll-quiet flex min-w-0 gap-1 overflow-x-auto">
            {tabs.map((f) => (
              <button key={f.file} type="button" data-slot="work-tab" aria-pressed={f.file === file?.file} onClick={() => onPick(f.file)}
                className={cn("inline-flex shrink-0 items-center gap-2 rounded-full px-3 py-0.5 font-mono focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary", f.file === file?.file ? "bg-code-surface text-code-ink" : "text-code-mute hover:text-code-ink")}>
                {f.file.split("/").pop()}
              </button>
            ))}
          </span>
        )}
        {file?.patch && <span className="ml-auto shrink-0 text-caption text-code-mute">{t("work.editor.anim")}</span>}
      </div>
      {!file ? <p className="p-4 text-body-sm text-code-mute">{t("work.editor.empty")}</p>
        : !file.patch ? <div className="grid content-start gap-1 p-4 text-body-sm"><p className="text-code-ink">{t("work.editor.none")}</p><p className="font-mono text-code-ink">{file.file}</p><p className="text-code-mute">{t("work.editor.noneWhy")}</p></div>
          : <Lines key={`${file.file}:${file.at}:${replay}`} lines={lines} file={file.file} lineWord={(n) => t("work.line", { n })} />}
    </section>
  );
}

function Terminal({ commands, activity, onRetry }: { commands: ReturnType<typeof workCommands>; activity: readonly TermBlock[]; onRetry?: () => void }) {
  const t = useT();
  // The newest output in view, like a terminal: kept at the end when a command arrives or the panel settles its size,
  // until the person scrolls up to read; scrolling back to the end follows again.
  const scroller = useRef<HTMLDivElement>(null), stick = useRef(true);
  const last = activity.length ? `a${activity.at(-1)!.seq}` : commands.at(-1)?.seq;
  const toEnd = () => { const el = scroller.current; if (el && stick.current) el.scrollTop = el.scrollHeight; };
  useEffect(toEnd, [last]);
  useEffect(() => {
    const el = scroller.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(toEnd);
    ro.observe(el);
    return () => ro.disconnect();
  }, [last]);
  const onScroll = () => { const el = scroller.current; if (el) stick.current = el.scrollHeight - el.clientHeight - el.scrollTop < 8; };
  return (
    <section aria-label={t("work.terminal")} className={cn("grid min-h-0 border-t border-code-sep", onRetry ? "grid-rows-[auto_auto_minmax(0,1fr)]" : "grid-rows-[auto_minmax(0,1fr)]")}>
      {/* TERMINAL in small caps over a hairline (PRD 0.68), then one row per command: status dot, command, duration. */}
      <div className="flex items-center gap-2 border-b border-code-sep px-5 py-2 text-caption">
        <Icon icon={CommandsIcon} size={16} className="size-4 text-code-mute" />
        <span className="tracking-wide text-code-mute uppercase">{t("work.terminal")}</span>
        <span className="ml-auto text-code-mute">{t(activity.length ? "work.terminal.liveHint" : "work.terminal.hint")}</span>
      </div>
      {/* The live read failed (AGENTS §7: an error with retry): the blocks or the log's commands stay under it. */}
      {onRetry ? (
        <div data-slot="terminal-error" className="flex items-center gap-3 border-b border-code-sep px-5 py-2">
          <p role="alert" className="m-0 text-body-sm text-code-ink">{t("work.terminal.liveFailed")}</p>
          <Button variant="secondary" size="sm" className="ml-auto shrink-0" onClick={onRetry}><Icon icon={RefreshIcon} />{t("data.retry")}</Button>
        </div>
      ) : null}
      {activity.length > 0 ? (
        // What the agent does, as it does it: each block's first line says what happens, the lines under it show it.
        // Text in React nodes only, never HTML (AGENTS §3): a block may quote any file.
        <div ref={scroller} onScroll={onScroll} data-slot="terminal-scroll" className="scroll-quiet min-h-0 overflow-auto font-mono text-body-sm">
          {activity.map((b) => (
            <div key={b.seq} data-slot="live-row" className="grid gap-0.5 border-b border-code-sep py-1.5 pr-5 pl-10">
              <p className="text-code-ink"><span aria-hidden="true" className="text-code-pink glow">{"❯ "}</span>{b.head}</p>
              {b.lines.map((l, i) => <p key={i} className="whitespace-pre-wrap break-all text-code-mute">{l}</p>)}
            </div>
          ))}
        </div>
      ) : commands.length === 0 ? <p className="p-4 text-body-sm text-code-mute">{t("work.terminal.empty")}</p> : (
        <div ref={scroller} onScroll={onScroll} data-slot="terminal-scroll" className="scroll-quiet min-h-0 overflow-auto font-mono text-body-sm">
          {commands.map((c) => {
            const state = c.exit == null ? "running" : c.exit === 0 ? "ok" : "fail";
            return (
              <div key={c.seq} data-slot="term-row" data-status={state} className="relative grid gap-0.5 border-b border-code-sep py-1.5 pr-5 pl-10">
                <span aria-hidden="true" className={cn("absolute top-3 left-5 size-2 rounded-full bg-current dot-glow", state === "ok" ? "text-code-mint" : state === "fail" ? "text-code-red" : "text-code-gold")} />
                <p className="flex flex-wrap gap-x-3 text-code-ink">
                  <span><span aria-hidden="true" className="text-code-pink glow">{"❯ "}</span>{c.command}</span>
                  {state === "fail" && <span className="text-code-red"><span aria-hidden="true">{"✗ "}</span>{t("work.exit", { code: c.exit! })}</span>}
                  {state === "ok" && <span className="sr-only">{t("work.exit", { code: 0 })}</span>}
                  {c.ms != null && <span className="ml-auto text-code-mute">{formatNumber(c.ms)} ms</span>}
                </p>
                {c.lines.map((l, i) => <p key={i} className={cn("whitespace-pre-wrap break-all", OUTPUT_TONE[outputTone(l)])}>{l}</p>)}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
