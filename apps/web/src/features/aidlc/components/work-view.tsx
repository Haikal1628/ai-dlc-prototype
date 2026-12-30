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
import { titleWords } from "../title-words";
import { fileTint, outputTone, workKind } from "../code-tokens";
import { liveFiles, quietBlocks, type LiveFile } from "../live-files";
import { stepStartedAt } from "../now-model";
import { useStick } from "../use-stick";
import { WorkSplit } from "./work-split";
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
import { Masked } from "./masked";
import { blockFile, noLinesWhy } from "../hidden-model";

const OUTPUT_TONE = { pass: "text-code-mint", fail: "text-code-red", plain: "text-code-mute" } as const;
const KIND_INK = { write: "text-code-mint", look: "text-code-cyan", think: "text-code-pink", answer: "text-code-gold" } as const;
const TAB_DOT = { gold: "bg-code-gold", orange: "bg-code-orange", cyan: "bg-code-cyan", pink: "bg-code-pink", mute: "bg-code-mute" } as const;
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
  /** False until the first of it was read: what that holds was typed before people came. */
  activityRead?: boolean;
  /** Set when the last live read failed: the Terminal says so with Retry. */
  onActivityRetry?: () => void;
  /** Nobody is at work on this request (a sample, or one still queued): the rail does not move. */
  still?: boolean;
  /** The approved plan's goals (its short form), for QA's progress while it works; null on the light path. */
  plan?: readonly string[] | null;
};

/**
 * See the work (PRD 12.11), the Software Engineer and QA Automation views: the header (who, Live or the last event, the
 * latest step), the plain stage rail, the files the agent touched, the change as numbered diff lines, the commands the
 * system ran, and the status bar. Every part reads the run's events; each says when it fills while it is empty.
 * Patches are text in React nodes only, never HTML (AGENTS §3).
 */
export function WorkBody({ actor, events, steps, limits, live, now, summary, onSummary, reading, rail = [], gate = null, still = false, activity = [], activityRead = true, onActivityRetry, plan = null }: Props) {
  const t = useT();
  const docView = isDocRole(actor);
  // The run's own bookkeeping (its task list) is no change to the app: Steps shows it.
  const done = useMemo(() => workFiles(events, actor), [events, actor]);
  // The step at work: what its agent types shows in the editor or the document as it comes; its change follows at the end.
  const typing = useMemo(() => { const from = stepStartedAt(events); return live ? liveFiles(activity.filter((b) => (b.at ?? from) >= from)).filter((f) => docView || !f.file.startsWith(".aidlc/")) : []; }, [activity, events, live, docView]);
  const files = useMemo((): (WorkFile & { typed?: LiveFile })[] => [
    ...done.filter((f) => !typing.some((x) => x.file === f.file)),
    ...typing.map((x) => ({ file: x.file, patch: undefined, change: x.kind === "edit" ? "changed" as const : done.find((f) => f.file === x.file)?.change ?? null, locked: false, at: 0, typed: x })),
  ], [done, typing]);
  const commands = useMemo(() => workCommands(events).slice(-6), [events]);
  const status = useMemo(() => workStatus(events, actor), [events, actor]);
  const tasks = useMemo(() => workTasks(events), [events]);
  const [pick, setPick] = useState<string | null>(null);
  const said = useMemo(() => workSummary(events, actor, live), [events, actor, live]);
  const tabs = files.filter((f) => f.patch || f.typed);
  const open = files.find((f) => f.file === pick) ?? files.at(-1) ?? null;
  const name = t.actor(actor);
  // Picking the file the agent is at follows it again; another file stays open until then.
  const choose = (file: string) => setPick(typing.length > 0 && file === typing.at(-1)!.file ? null : file);
  const inEditor = useMemo(() => quietBlocks(activity, () => true), [activity]);
  const besideDoc = useMemo(() => quietBlocks(activity, (f) => f.endsWith(".md")), [activity]);
  // The roles without an editor of their own (documents, the security review) show their live activity under their work.
  const liveTerminal = activity.length > 0 || onActivityRetry
    ? <div data-slot="live-terminal" className="grid min-h-0 overflow-hidden rounded-xl bg-code-panel text-code-ink ring-1 ring-code-sep"><Terminal commands={[]} activity={docView ? besideDoc : activity} onRetry={onActivityRetry} /></div>
    : null;
  const headline = gate ? t(`work.gate.${gate}`) : status?.headline ? plainHeadline(titleWords(t, status.headline).text) : t(live ? "work.justStarted" : "work.noHeadline");
  return (
    <div data-slot="work-body" className={cn("stagger-children grid min-h-0 gap-4", summary ? "content-start" : "grid-rows-[auto_minmax(0,1fr)]")}>
      {/* One 52 px bar (v4, PRD 1.17): who and what, the mini rail, the run's facts and Summary only; the sheet's close
          button sits in the corner, so the bar stops short of it. The editor and terminal get the height it frees. */}
      <header data-slot="work-bar" className="relative z-10 mr-10 flex h-13 min-w-0 items-center gap-3">
        <RoleAvatar actor={actor} name={name} size={32} glyph={isAgentActor(actor) ? <RoleGlyph agent={actor} size={16} move={live && gate == null ? "loop" : null} />
          : actor === "CI" ? <span data-slot="ci-glyph" className="inline-flex"><Icon icon={CommandsIcon} size={16} className="size-4" /></span> : undefined} />
        {/* The sheet's first focus (design): who is working and on what, announced before any control. */}
        <div data-slot="work-heading" tabIndex={-1} className="grid min-w-60 flex-1 gap-0.5 rounded-sm outline-none">
          <p className="flex items-center gap-2 text-caption text-fg-2">
            <span className="font-medium text-fg">{name}</span>
            {live
              ? <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="size-1.5 rounded-full bg-healthy-mark" />{t("work.live")}</span>
              : status && now > 0 && <span>{t("work.last", { ago: agoText(t, Math.max(0, now - status.lastAt)) })}</span>}
          </p>
          {/* A long title stays on one line, cut with an ellipsis; its full text on hover (Alvien, 21 Dec 2026). */}
          <p title={headline} className="truncate text-title-2 font-semibold text-fg">{headline}</p>
        </div>
        {rail.length > 0 && <RoleRail rail={rail} still={still || gate != null} />}
        {(status || (!docView && actor !== "CI")) && (
          <MetaRow className="shrink-0 flex-nowrap whitespace-nowrap">
            {status && now > 0 && <MetaItem tip={false} icon={TimeIcon} label={t("work.started", { time: formatTime(status.startedAt) })}>{t("work.started", { time: formatTime(status.startedAt) })}</MetaItem>}
            {status && <span className="text-body-sm text-fg-2"><span className="sr-only">{t("work.spent", { dur: "" })}</span>{durText(t, status.ms)}</span>}
            {status && <span className="text-body-sm text-fg-2"><span className="sr-only">{t("work.cost", { usd: "" })}</span>{usd(status.cost)}</span>}
            {!docView && actor !== "CI" && <span className="text-body-sm text-fg-2">{t("work.tries", { used: limits.rework.used })}</span>}
          </MetaRow>
        )}
        <button type="button" aria-pressed={summary} onClick={() => onSummary(!summary)}
          className={cn("shrink-0 rounded-md px-3 py-1.5 text-body-sm whitespace-nowrap focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary", summary ? "bg-tray text-fg shadow-sm" : "text-fg-2 hover:bg-tray hover:text-fg")}>
          {t("work.summaryOnly")}
        </button>
      </header>
      {summary ? (
        <p data-slot="work-summary" className="rounded-lg bg-card p-6 text-title-3 text-fg shadow-xs">{sentence(t, name, said)}</p>
      ) : actor === "QA" ? <QaColumns events={events} plan={plan} live={live} blocks={activity.map((b) => ({ seq: b.seq, block: [b.head, ...b.lines].join("\n") }))} />
      : actor === "CI" ? <CiTerminal events={events} max={limits.ci?.max ?? null} />
      : actor === "Security" ? <SecurityColumns events={events} live={live} terminal={liveTerminal} />
      : docView ? <DocColumns actor={actor} events={events} live={live} typing={typing} terminal={liveTerminal} reading={reading ?? { title: "", requester: null, question: null, waitingFor: [] }} /> : <>
      <div className="grid min-h-0 grid-cols-[16rem_minmax(0,1fr)] gap-4">
        <aside className="scroll-quiet grid min-h-0 grid-cols-[minmax(0,1fr)] content-start gap-5 overflow-y-auto rounded-xl bg-card p-4 shadow-xs">
          <section className="grid gap-2">
            <h3 className="flex justify-between text-caption text-fg-3"><span>{t("work.steps")}</span>{tasks && <span className="tabular">{t("work.tasks.count", { done: tasks.done, total: tasks.items.length })}</span>}</h3>
            {/* Light path: the plan step is skipped, so no task list will come; Steps says so instead of waiting. */}
            {tasks ? <TaskList tasks={tasks} /> : <p className="text-body-sm text-fg-3">{steps.some((s) => s.key === "plan" && s.state === "skipped") ? t("work.steps.light") : t("work.steps.empty", { role: t.actor("Planner") })}</p>}
          </section>
          <section className="grid gap-2">
            <h3 className="flex justify-between text-caption text-fg-3"><span>{t("work.files")}</span>{files.length > 0 && <span className="tabular">{files.length}</span>}</h3>
            {files.length === 0
              ? <p className="text-body-sm text-fg-3">{t("work.files.empty")}</p>
              : <ul className="grid grid-cols-[minmax(0,1fr)] gap-1">{files.map((f) => <FileRow key={f.file} f={f} on={f.file === open?.file} onPick={() => choose(f.file)} />)}</ul>}
          </section>
        </aside>
        {/* One dark panel in both themes, like VS Code (PRD 0.68): the editor above, the terminal under a line people drag; it
            starts with the larger share, 0.9 to 1.1 (PRD 1.17, see-the-work-v4). */}
        <WorkSplit change={<Editor read={activityRead} file={open} tabs={tabs} onPick={choose} />} terminal={<Terminal commands={commands} activity={inEditor} onRetry={onActivityRetry} />} />
      </div>
      </>}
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
        <span title={f.file} className="min-w-0 flex-1 truncate font-mono">{f.file.split("/").pop()}</span>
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
    <ol data-slot="task-timeline" className={cn("scroll-quiet relative grid max-h-64 grid-cols-[minmax(0,1fr)] overflow-y-auto", tasks.items.length <= 20 && "stagger-children")}>
      <span aria-hidden="true" data-slot="timeline-line" className="absolute top-3 bottom-3 left-2 w-0.5 -translate-x-1/2 rounded-full bg-line-strong" />
      {tasks.items.map((x, i) => {
        const state = x.done ? "done" : i === tasks.current ? "current" : "todo";
        return (
          <li key={i} data-task={state} aria-current={state === "current" ? "step" : undefined}
            className={cn("relative flex items-start gap-3 py-1.5 text-body-sm", state === "current" ? "font-medium text-fg" : state === "done" ? "text-fg-2" : "text-fg-3")}>
            <span aria-hidden="true" data-slot="task-dot" className={cn("relative z-10 mt-0.5 grid size-4 shrink-0 place-items-center rounded-full",
              x.done ? "bg-healthy-mark text-bg" : state === "current" ? "bg-brand-accent ring-4 ring-brand-accent/20" : "bg-card inset-ring-2 inset-ring-line")}>
              {x.done && <Icon icon={CheckIcon} size={10} strokeWidth={3} />}
            </span>
            <span className="min-w-0 wrap-anywhere">{x.title}{state !== "todo" && <span className="sr-only">{`: ${t(`work.task.${state}`)}`}</span>}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** The six plain steps as labelled pills: done with a tick, the step under way in the accent tray, the rest quiet. */
function Editor({ file, tabs, onPick, read }: { read: boolean; file: (WorkFile & { typed?: LiveFile }) | null; tabs: readonly (WorkFile & { typed?: LiveFile })[]; onPick: (file: string) => void }) {
  const t = useT();
  const patch = file?.patch;
  const lines = useMemo(() => (patch ? patchLines(patch) : []), [patch]);
  const typed = file?.typed, atWork = typed !== undefined && !typed.done;
  // What people have seen is not typed again: a file at work when they came, its change once the step ends, a tab they go back to.
  const [seen] = useState(() => new Set<string>()), [before, setBefore] = useState<readonly string[] | null>(null);
  if (!before && read) setBefore(tabs.filter((f) => f.typed).map((f) => f.file));
  const name = file && (typed || patch) ? file.file : null;
  useEffect(() => { if (name) seen.add(name); }, [name, seen]);
  // The open file's tab is always in sight, also when the agent moves on to a file past the edge.
  const strip = useRef<HTMLSpanElement>(null), open = file?.file;
  useEffect(() => { strip.current?.querySelector("[aria-pressed='true']")?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [open]);
  const whole = name !== null && (before?.includes(name) || seen.has(name));
  return (
    <section aria-label={t("work.editor")} className="grid min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)]">
      <div className="flex items-center gap-2 border-b border-code-sep px-4 py-2 text-body-sm">
        <Icon icon={CodeIcon} size={16} className="size-4 shrink-0 text-code-mute" />
        {tabs.length === 0 ? <span className="truncate text-code-ink">{file?.file ?? t("work.editor")}</span> : (
          <span ref={strip} className="scroll-quiet flex min-w-0 gap-1 overflow-x-auto">
            {tabs.map((f) => (
              <button key={f.file} type="button" data-slot="work-tab" aria-pressed={f.file === file?.file} onClick={() => onPick(f.file)}
                className={cn("inline-flex shrink-0 items-center gap-2 rounded-full px-3 py-0.5 font-mono focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary", f.file === file?.file ? "bg-code-surface text-code-ink" : "text-code-mute hover:text-code-ink")}>
                <span aria-hidden="true" className={cn("size-1.5 rounded-full", TAB_DOT[fileTint(f.file)])} />{f.file.split("/").pop()}
              </button>
            ))}
          </span>
        )}
        {atWork && <span data-slot="typing-now" className="ml-auto inline-flex shrink-0 items-center gap-1.5 text-caption text-code-ink"><span aria-hidden="true" className="size-1.5 rounded-full bg-code-mint" />{t("work.editor.typing")}</span>}
        {file?.patch && <span className="ml-auto shrink-0 text-caption text-code-mute">{t("work.editor.anim")}</span>}
      </div>
      {!file ? <p className="p-4 text-body-sm text-code-mute">{t("work.editor.empty")}</p>
        : typed ? <Lines key={`${file.file}:typed`} lines={typed.lines} live={{ typing: atWork }} whole={whole} file={file.file} lineWord={(n) => t("work.line", { n })} />
        : !file.patch ? <div className="grid content-start gap-1 p-4 text-body-sm"><p className="text-code-ink">{t("work.editor.none")}</p><p className="font-mono text-code-ink">{file.file}</p><p data-slot="no-lines-why" className="text-code-mute">{t(`ui.run.noLines.${noLinesWhy(file.file, file.locked)}`)}</p></div>
          : <Lines key={`${file.file}:${file.at}`} lines={lines} whole={whole} file={file.file} lineWord={(n) => t("work.line", { n })} />}
    </section>
  );
}

/** A block's first line: its opening word in the colour of that kind of work, the rest plain; what follows an earlier block ("⎿ …") stays quiet. */
function BlockHead({ head, turns }: { head: string; turns?: boolean }) {
  if (/^\s/.test(head)) return <p className="text-code-mute">{head.trim()}</p>;
  const [word = ""] = head.split(" ", 1), ink = KIND_INK[workKind(word)];
  return <p className="text-code-ink"><span aria-hidden="true" className={cn("-ml-5 inline-block w-5", turns && "origin-left transition-transform duration-(--dur-fast) group-open:translate-x-1 group-open:rotate-90", ink)}>❯</span><span className={cn("font-medium", ink)}>{word}</span>{head.slice(word.length)}</p>;
}

/** An answer of this many lines or more, as the agent hands it in, stays folded: a wall of raw text over what it did (PRD 1.40). */
const FOLD = 4;
function Block({ b }: { b: TermBlock }) {
  const t = useT();
  const lines = b.lines.map((l, i) => <p key={i} className="whitespace-pre-wrap break-all text-code-mute"><Masked line={l} file={blockFile(b.head)} /></p>);
  if (b.lines.length < FOLD || workKind(b.head.split(" ", 1)[0]!) !== "answer") return <><BlockHead head={b.head} />{lines}</>;
  return (
    <details data-slot="term-answer" className="group">
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-sm focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary">
        <BlockHead head={b.head} turns /><span className="text-code-mute underline underline-offset-4 group-open:hidden">{t("work.terminal.answer")}</span>
      </summary>
      <div className="mt-1 grid gap-1">{lines}</div>
    </details>
  );
}

function Terminal({ commands, activity, onRetry }: { commands: ReturnType<typeof workCommands>; activity: readonly TermBlock[]; onRetry?: () => void }) {
  const t = useT();
  const last = activity.length ? `a${activity.at(-1)!.seq}` : commands.at(-1)?.seq;
  const { ref: scroller, onScroll } = useStick<HTMLDivElement>(last);
  return (
    <section aria-label={t("work.terminal")} className={cn("grid min-h-0 grid-cols-[minmax(0,1fr)]", onRetry ? "grid-rows-[auto_auto_minmax(0,1fr)]" : "grid-rows-[auto_minmax(0,1fr)]")}>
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
            <div key={b.seq} data-slot="live-row" className="grid gap-1 border-b border-code-sep py-2 pr-5 pl-10 last:border-b-0">
              <Block b={b} />
            </div>
          ))}
        </div>
      ) : commands.length === 0 ? <p className="p-4 text-body-sm text-code-mute">{t("work.terminal.empty")}</p> : (
        <div ref={scroller} onScroll={onScroll} data-slot="terminal-scroll" className="scroll-quiet min-h-0 overflow-auto font-mono text-body-sm">
          {commands.map((c) => {
            const state = c.exit == null ? "running" : c.exit === 0 ? "ok" : "fail";
            return (
              <div key={c.seq} data-slot="term-row" data-status={state} className="relative grid gap-0.5 border-b border-code-sep py-1.5 pr-5 pl-10">
                <span aria-hidden="true" className={cn("absolute top-3 left-5 size-2 rounded-full bg-current", state === "ok" ? "text-code-mint" : state === "fail" ? "text-code-red" : "text-code-gold")} />
                <p className="flex flex-wrap gap-x-3 text-code-ink">
                  <span><span aria-hidden="true" className="text-code-pink">{"❯ "}</span>{c.command}</span>
                  {state === "fail" && <span className="text-code-red"><span aria-hidden="true">{"✗ "}</span>{t("work.exit", { code: c.exit! })}</span>}
                  {state === "ok" && <span className="sr-only">{t("work.exit", { code: 0 })}</span>}
                  {c.ms != null && <span className="ml-auto text-code-mute">{formatNumber(c.ms)} ms</span>}
                </p>
                {c.lines.map((l, i) => <p key={i} className={cn("whitespace-pre-wrap break-all", OUTPUT_TONE[outputTone(l)])}><Masked line={l} /></p>)}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
