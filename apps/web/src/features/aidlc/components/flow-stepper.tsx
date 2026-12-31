"use client";
import type { CSSProperties, ReactNode } from "react";
import type { Actor } from "@starterkit/shared/aidlc/run";
import { BRAND } from "@starterkit/shared/brand";
import { Avatar, StatusChip } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { Icon, type IconData } from "@starterkit/ui/ui/icon";
import {
  BranchIcon, CodeIcon, ComponentsIcon, FileIcon, FlagIcon, InternetIcon, PersonIcon, ShieldIcon, SystemIcon, TerminalIcon, TriageIcon,
} from "@starterkit/ui/ui/icons";
import { Tooltip, TooltipContent, TooltipTrigger } from "@starterkit/ui/ui/tooltip";
import { statusTone, type StatusMeaning } from "@/lib/shared/categories";
import type { FlowKey, FlowRow, Outcome, Tone, Who } from "../detail-model";
import type { T } from "../i18n";
import { useT } from "../i18n/lang";
import { usdText } from "../run-page";
import { roleFill } from "./role-avatar";
import { stepTime } from "./run-kpis";
import { StoredSentence } from "./stored-sentence";

export const FLOW_ICON: Record<FlowKey, IconData> = {
  request: FlagIcon, triage: TriageIcon, plan: FileIcon, planApproval: PersonIcon, build: CodeIcon, checks: TerminalIcon,
  qa: ShieldIcon, finalApproval: PersonIcon, added: BranchIcon, testServer: ComponentsIcon, releaseApproval: PersonIcon, live: InternetIcon,
};
/** An outcome's tone onto the shared status meanings (green worked, amber needs a look, red failed). */
const MEANING: Record<Exclude<Tone, "neutral">, StatusMeaning> = { ok: "done", warn: "sent_back", bad: "failed" };

/** The outcome in one or two words; a decision, check or verdict as a status (shape and ink, no fill), a fact as grey text. */
function outcomeText(t: T, o: Outcome): string {
  switch (o.code) {
    case "sent": return t("out.sent");
    case "triage": return t("out.triage", { path: t(o.path === "light" ? "plain.size.small" : "plain.size.larger"), risk: t(`risk.${o.risk}`) });
    case "cost": return usdText(o.usd);
    case "decision": return t(`out.${o.result}`);
    case "files": return o.n === 1 ? t("out.file") : t("out.files", { n: o.n });
    case "checks": return t(o.untried ? "out.untried" : o.passed ? "out.passed" : "out.failed");
    case "verdict": return o.onlyRead ? t("out.verdict.onlyRead") : (["PASS", "FAIL", "INCONCLUSIVE", "BLOCKED"] as const).includes(o.verdict as "PASS") ? t(`out.verdict.${o.verdict as "PASS"}`) : o.verdict;
    case "added": return t("out.added");
    case "live": case "rolledBack": return t(`out.${o.code}`);
  }
}
export function OutcomeMark({ o }: { o: Outcome }) {
  const t = useT();
  const text = outcomeText(t, o);
  // A rejection is a decision that ended the work on purpose: grey, like the Requests list says it.
  if (o.code === "decision" && o.result === "rejected") return <StatusChip health={statusTone("rejected")} label={text} />;
  return o.tone === "neutral" ? <span className="text-body-sm whitespace-nowrap text-fg-2">{text}</span> : <StatusChip health={statusTone(MEANING[o.tone])} label={text} />;
}

export function whoName(t: T, w: Who): string {
  // The final approval has no one role: the sender, a Product Owner or an Admin gives it.
  return w.kind === "person" ? w.name ?? (w.role === "Approver" ? t("flow.finalDecider") : t.actor(w.role)) : w.kind === "agent" ? t.actor(w.actor) : BRAND.name;
}
/** The actor's face: a person's avatar by name (their role's disc when the account is gone), an agent's role disc, the system's grey disc. */
export function Face({ who, size = 24 }: { who: Who; size?: 24 | 28 }) {
  const t = useT();
  if (who.kind === "person" && who.name) return <Avatar name={who.name} seed={who.name} size={size} />;
  const box = size === 24 ? "size-6" : "size-7";
  if (who.kind === "system") return <span aria-hidden="true" className={cn("grid shrink-0 place-items-center rounded-full bg-tray text-fg-3", box)}><Icon icon={SystemIcon} size={14} /></span>;
  const actor: Actor = who.kind === "agent" ? who.actor : who.role;
  const letters = t.actor(actor).split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
  return <span aria-hidden="true" className={cn("grid shrink-0 place-items-center rounded-full text-caption font-semibold", box, roleFill(actor))}>{letters}</span>;
}

/** A live clock for the current step, "3:12", then "1:05:12" past an hour; ticks with the page's shared second. */
function clock(ms: number): string {
  const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

const REACHED = (s: FlowRow["state"]) => s !== "todo";
const PASSED = (s: FlowRow["state"]) => s === "done" || s === "skipped";

/** One half of the rail beside a row's icon: grey, with an --ok fill that grows down from the top once its step is passed. */
function Rail({ half, filled }: { half: "top" | "bottom"; filled: boolean }) {
  return (
    <span aria-hidden="true" className={cn("absolute left-7.5 h-1/2 w-0.5 -translate-x-1/2 bg-line", half === "top" ? "top-0" : "top-1/2")}>
      {filled && <span data-slot="flow-fill" className="block size-full bg-healthy-mark" />}
    </span>
  );
}

function StepIcon({ row }: { row: FlowRow }) {
  const icon = <Icon icon={FLOW_ICON[row.key]} size={18} strokeWidth={1.8} />;
  // run-rapi: the step at work is a card disc in a blue ring with a soft halo, on the row's tray.
  if (row.state === "current") {
    return (
      <span className="relative z-10 grid size-9 shrink-0 place-items-center">
        <span aria-hidden="true" data-slot="flow-halo" className="absolute inset-0 rounded-full bg-progress-soft" />
        <span data-slot="flow-icon" className="relative grid size-9 place-items-center rounded-full border-2 border-progress-mark bg-card text-progress-ink ring-4 ring-progress-soft">{icon}</span>
      </span>
    );
  }
  return (
    <span data-slot="flow-icon" className={cn("relative z-10 grid size-9 shrink-0 place-items-center rounded-full border-2 bg-card",
      row.state === "done" ? "border-healthy-mark text-healthy-ink"
        : row.state === "stopped" ? "border-down-mark text-down-ink"
          : "border-dashed border-line text-fg-3")}>{icon}</span>
  );
}

/**
 * Request detail v2's Flow Stepper (PRD 0.76, mockup detail-run-v2): one row per lay step with hairline dividers; icons
 * on a rail that fills in --ok up to the current step. Right side: one outcome, the actor's face, the time; the sentence
 * is the row's tooltip (and screen reader text). The current row: a tray fill, a halo on its icon, the file being
 * written (static), a ticking time and "See the work". A step still to do: a dashed icon and its name only.
 */
export function FlowStepper({ rows, now, onSeeWork, documents }: { rows: readonly FlowRow[]; now: number; onSeeWork?: (actor: Actor) => void; /** A product's plan (PRD 19.2): documents go in, no change of the app. */ documents?: boolean }) {
  const t = useT();
  return (
    <div className="grid gap-2">
      <ol aria-label={t("flow.label")} className="m-0 list-none divide-y divide-line p-0">
        {rows.map((row, i) => {
          const prev = rows[i - 1], next = rows[i + 1];
          const actor: Actor | null = row.who?.kind === "agent" ? row.who.actor : row.key === "checks" ? "CI" : row.key === "qa" ? "QA" : null;
          const name = t(documents && row.key === "added" ? "flow.addedPlan" : `flow.${row.key}`);
          const state = row.state === "current" ? t("flow.now") : row.state === "skipped" ? t("flow.skipped") : row.state === "stopped" ? t("flow.stopped") : row.state === "todo" ? t("flow.todo") : null;
          const style = { "--flow-i": i } as CSSProperties;
          // Fixed columns (run-rapi): icon 36 px | name | result 220 px, right | actor 28 px | time, right.
          const result = row.queued ? null : row.state === "current"
            ? actor && onSeeWork && (
              <button type="button" data-help="see-work" onClick={() => onSeeWork(actor)}
                className="group/go inline-flex items-center gap-1 rounded-xs text-body-sm font-semibold text-primary outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary">
                {t("flow.seeWork")}<span aria-hidden="true" className="inline-block transition-transform duration-(--dur-fast) group-hover/go:translate-x-0.5 motion-reduce:transition-none">→</span>
              </button>
            )
            : row.state === "skipped" || row.state === "stopped" ? <span className="text-body-sm text-fg-3">{state}</span>
              : row.state === "done" && row.outcome ? <OutcomeMark o={row.outcome} /> : null;
          const body: ReactNode = (
            <>
              {prev && <Rail half="top" filled={PASSED(prev.state) && REACHED(row.state)} />}
              {next && <Rail half="bottom" filled={PASSED(row.state) && REACHED(next.state)} />}
              <StepIcon row={row} />
              <span className="grid min-w-0 gap-0.5">
                <span className={cn("text-body-sm", row.state === "todo" || row.state === "skipped" ? "font-medium text-fg-3" : "font-semibold text-fg")}>{name}</span>
                {/* One line under the name: the row is 56 px high, so the agent and its file share it. */}
                {row.state === "current" && row.who && <span className="truncate text-caption text-fg-2">{whoName(t, row.who)}{row.file && <> · <span className="font-mono">{row.file}</span></>}</span>}
                {row.queued && <span className="text-caption text-fg-2">{t("title.queued")}</span>}
                {state && row.state !== "skipped" && row.state !== "stopped" && <span className="sr-only">{state}</span>}
                {row.sentence && row.state !== "current" && <span className="sr-only"><StoredSentence text={row.sentence} /></span>}
              </span>
              <span className="flex min-w-0 justify-end">{result}</span>
              <span className="flex justify-center">{!row.queued && row.who && (row.state === "current" || row.state === "done" || row.state === "stopped") && <Face who={row.who} size={28} />}</span>
              {row.state === "current" && !row.queued
                ? <span className="text-right text-body-sm font-semibold text-fg tabular" aria-label={t("flow.elapsed", { time: stepTime(t, row.ms ?? 0) })}>
                  {now && row.startAt != null ? clock(Math.max(0, now - row.startAt)) : clock(row.ms ?? 0)}
                </span>
                : <span className="text-right text-caption text-fg-3 tabular">{!row.queued && (row.state === "done" || row.state === "stopped") && row.ms != null ? stepTime(t, row.ms) : ""}</span>}
            </>
          );
          const cls = cn("relative grid h-14 grid-cols-[2.25rem_minmax(0,1fr)_13.75rem_1.75rem_4rem] items-center gap-4 px-3", row.state === "current" && "rounded-lg border-transparent bg-tray",
            row.sentence && row.state !== "current" && "outline-none transition-colors duration-(--dur-fast) hover:rounded-lg hover:bg-tray focus-visible:rounded-lg focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary");
          return row.sentence && row.state !== "current" ? (
            <Tooltip key={row.key}>
              <TooltipTrigger asChild>
                <li data-slot="flow-row" data-state={row.state} style={style} tabIndex={0} className={cls}>{body}</li>
              </TooltipTrigger>
              <TooltipContent className="max-w-80"><StoredSentence text={row.sentence} /></TooltipContent>
            </Tooltip>
          ) : <li key={row.key} data-slot="flow-row" data-state={row.state} style={style} className={cls}>{body}</li>;
        })}
      </ol>
      <p className="m-0 px-2.5 text-caption text-fg-3">{t("flow.hint")}</p>
    </div>
  );
}
