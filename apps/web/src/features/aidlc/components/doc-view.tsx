"use client";

import { useMemo, useState, type ReactNode } from "react";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { safeSketch } from "@starterkit/shared/aidlc/sketch";
import type { Actor, Question } from "@starterkit/shared/aidlc/run";
import { AvatarStack } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { Icon } from "@starterkit/ui/ui/icon";
import { FileIcon } from "@starterkit/ui/ui/icons";
import type { T } from "../i18n";
import { useT } from "../i18n/lang";
import { titleWords } from "../title-words";
import { liveText, type LiveFile } from "../live-files";
import { useStick } from "../use-stick";
import { docSections, workDocs, workSteps, type DocBlock, type WorkDoc } from "../doc-model";
import { plainHeadline } from "../work-model";
import { Masked } from "./masked";

/** What the document view's right column reads: the request, who asked it, and the question to them, if any. */
export type WorkReading = { title: string; requester: string | null; question: Question | null; waitingFor: readonly string[] };

const DOC_NAMES = ["goal-baseline", "spec", "plan", "requirements", "architecture-review", "design", "sketch"] as const;
const docName = (t: T, d: WorkDoc) => (DOC_NAMES as readonly string[]).includes(d.name) ? t(`work.doc.${d.name}` as "work.doc.plan") : d.name;

/**
 * See the work, the document view (PRD 12.11, 0.61) for the System Analyst, Business Analyst, Solution Architect and UI/UX
 * Designer: their steps and documents, the open document in words (the latest version; the section that changed from the
 * version before is highlighted, with a cursor while the agent works; a heading with nothing under it is not written
 * yet), and what it reads: the request and its question to the requester. Text in React nodes only, never HTML.
 */
export function DocColumns({ actor, events, live, reading, terminal = null, typing = [] }: { actor: Actor; events: readonly RunEvent[]; live: boolean; /** What the agent types this step: a document grows here as it is written. */ typing?: readonly LiveFile[]; reading: WorkReading; terminal?: ReactNode }) {
  const t = useT();
  const docs = useMemo(() => {
    const kept = workDocs(events, actor);
    const now = typing.flatMap((f): WorkDoc[] => {
      const text = f.file.endsWith(".md") ? liveText(f) : null;
      return text === null ? [] : [{ file: f.file, name: (f.file.split("/").pop() ?? f.file).replace(/\.md$/i, ""), text, prev: undefined, at: Number.MAX_SAFE_INTEGER }];
    });
    return [...kept.filter((d) => !now.some((x) => x.file === d.file)), ...now];
  }, [events, actor, typing]);
  const steps = useMemo(() => workSteps(events, actor), [events, actor]);
  const [pick, setPick] = useState<string | null>(null);
  const open = docs.find((d) => d.file === pick) ?? docs.reduce<WorkDoc | null>((a, d) => (!a || d.at >= a.at ? d : a), null);
  const growing = open?.at === Number.MAX_SAFE_INTEGER;
  const { ref, onScroll } = useStick<HTMLElement>(open?.text.length, growing);
  // The UI/UX Designer's sketch is a picture, not a document (pesanan C4 a): checked again here, shown as an <img>.
  const sketch = open?.file.endsWith(".svg") ? safeSketch(open.text) : null;
  const sections = useMemo(() => (open && !open.file.endsWith(".svg") ? docSections(open.text, open.prev) : []), [open]);
  const role = t.actor(actor);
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
          <h3 className="text-caption text-fg-3">{t("work.docs")}</h3>
          {docs.length === 0 ? <p className="text-body-sm text-fg-3">{t("work.docs.none")}</p> : (
            <ul className="grid gap-1">{docs.map((d) => (
              <li key={d.file}>
                <button type="button" aria-current={d.file === open?.file ? "true" : undefined} onClick={() => setPick(d.at === Number.MAX_SAFE_INTEGER && d === docs.at(-1) ? null : d.file)}
                  className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-body-sm focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary", d.file === open?.file ? "bg-tray text-fg" : "text-fg-2 hover:bg-tray")}>
                  <Icon icon={FileIcon} size={16} className="size-4 shrink-0 text-fg-3" />{docName(t, d)}
                </button>
              </li>
            ))}</ul>
          )}
        </section>
      </aside>
      <div className={cn("grid min-h-0 gap-4", terminal && (open ? "grid-rows-[minmax(0,1fr)_minmax(0,45%)]" : "grid-rows-[auto_minmax(0,1fr)]"))}>
      <article ref={ref} onScroll={onScroll} className="scroll-quiet grid min-h-0 content-start gap-3 overflow-y-auto rounded-lg bg-card p-6 shadow-xs">
        {open ? <>
          <h3 className="text-label text-fg-2">{docName(t, open)}</h3>
          {open.file.endsWith(".svg") && (sketch ? (
            <figure data-slot="sketch" className="grid gap-2">
              {/* Black on white as drawn; inverted in the dark theme so it reads on the dark card. */}
              {/* eslint-disable-next-line @next/next/no-img-element -- a data: picture, no optimisation to gain (AGENTS.md section 9). */}
              <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(sketch)}`} alt={t("work.sketch.alt")} className="w-full rounded-md border border-line dark:invert" />
              <figcaption className="text-caption text-fg-3">{t("work.sketch.note")}</figcaption>
            </figure>
          ) : <p className="text-body-sm text-fg-3">{t("work.doc.unwritten")}</p>)}
          {sections.map((s) => (
            <section key={s.key} data-slot="doc-section" data-active={s.active ? "true" : undefined}
              className={cn("grid gap-1.5 rounded-md", s.active && "-mx-3 bg-primary-soft px-3 py-2")}>
              {s.heading !== null && <Heading level={s.level} text={s.heading} muted={s.empty} />}
              {s.empty ? <p className="text-body-sm text-fg-3">{t("work.doc.unwritten")}</p> : <Blocks blocks={s.blocks} cursor={live && s.active} />}
            </section>
          ))}
        </> : <p className="text-body-sm text-fg-3">{t("work.docs.empty", { role })}</p>}
      </article>
      {terminal}
      </div>
      <aside className="scroll-quiet grid min-h-0 grid-cols-[minmax(0,1fr)] content-start overflow-y-auto wrap-anywhere gap-5 rounded-lg bg-card p-4 shadow-xs">
        <section className="grid gap-2">
          <h3 className="text-caption text-fg-3">{t("work.reading")}</h3>
          <p className="flex items-center gap-2 text-body-sm text-fg">
            <Icon icon={FileIcon} size={16} className="size-4 shrink-0 text-fg-3" />
            {reading.requester ? t("work.reading.requestOf", { name: reading.requester }) : t("work.reading.request")}
          </p>
          <p className="text-caption text-fg-3">{reading.title}</p>
        </section>
        <section className="grid gap-2">
          <h3 className="text-caption text-fg-3">{t("work.asked")}</h3>
          {reading.question ? (
            <div className="grid gap-1.5 rounded-md bg-tray p-3 text-body-sm text-fg">
              <p>{reading.question.text}</p>
              {reading.question.answer !== undefined
                ? <p className="text-caption text-fg-3">{t("work.asked.answer", { answer: reading.question.answer })}</p>
                : (
                  // Who answers it, with their avatar as in the run header.
                  <p className="flex items-center gap-2 text-caption text-fg-3">
                    {reading.waitingFor.length > 0 && <AvatarStack names={[...reading.waitingFor]} seeds={[...reading.waitingFor]} size={24} max={2} />}
                    {t("work.asked.waiting", { name: reading.waitingFor.slice(0, 2).join(t("work.handoff.or")) || t("work.handoff.someone") })}
                  </p>
                )}
            </div>
          ) : <p className="text-body-sm text-fg-3">{t("work.asked.none")}</p>}
        </section>
      </aside>
    </div>
  );
}

function Heading({ level, text, muted }: { level: number; text: string; muted: boolean }) {
  const cls = cn(level <= 1 ? "text-title-3" : "text-body font-semibold", muted ? "text-fg-3" : "text-fg");
  return level <= 1 ? <h4 className={cls}>{text}</h4> : <h5 className={cls}>{text}</h5>;
}

/** A section's blocks; consecutive list items form one list. The cursor (while the agent writes) follows the last block. */
function Blocks({ blocks, cursor }: { blocks: readonly DocBlock[]; cursor: boolean }) {
  const groups: (DocBlock | DocBlock[])[] = [];
  for (const b of blocks) {
    const last = groups.at(-1);
    if (b.kind === "li" && Array.isArray(last)) last.push(b);
    else groups.push(b.kind === "li" ? [b] : b);
  }
  const caret = cursor && <span aria-hidden="true" data-slot="doc-cursor" className="ml-0.5 inline-block h-4 w-0.5 animate-pulse bg-primary align-middle" />;
  return groups.map((g, i) => {
    const end = i === groups.length - 1 ? caret : null;
    if (Array.isArray(g)) return <ul key={i} className="grid list-disc gap-1 pl-5 text-body text-fg">{g.map((x, j) => <li key={j}><Masked line={x.text} ink="italic text-fg-3" />{j === g.length - 1 && end}</li>)}</ul>;
    if (g.kind === "code") return <pre key={i} className="scroll-quiet overflow-x-auto rounded-md bg-tray p-3 font-mono text-body-sm text-fg"><Masked line={g.text} ink="italic text-fg-3" />{end}</pre>;
    return <p key={i} className="text-body text-fg"><Masked line={g.text} ink="italic text-fg-3" />{end}</p>;
  });
}
