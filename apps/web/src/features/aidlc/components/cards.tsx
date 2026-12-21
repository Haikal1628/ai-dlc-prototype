"use client";
import { titleWords } from "../localize";
import { Translated } from "./translated";
import Link from "next/link";
import type { Actor } from "@starterkit/shared/aidlc/run";
import { InteractiveCard } from "@starterkit/ui/ds";
import { useT } from "../i18n/lang";
import { agoText } from "./status-line";
import { ActorLabel, DataSourceLabel, type RunSource } from "./status";
import { ageWords, durText } from "./dur-text";
import { MetaItem, MetaRow } from "./meta";
import { Count } from "./count";
import { AgentIcon, FolderIcon, PersonIcon, TimeIcon, WarningIcon } from "@starterkit/ui/ui/icons";

/** A duration in words ("2 h"), for how long something has waited; it lives in dur-text.ts, kept here for its callers. */
export { durText };

/**
 * One project on Home: a link with its name, its data source, how many runs wait or work, the kill switch, and (for its
 * Owner and Admin) today's spend over the daily cap: a status, never a stop (Alvien's ruling, 2026-12-17).
 */
export function ProjectCard({ href, name, source, waiting, working, killed, overDayCap = false }: { href?: string; name: string; source?: RunSource; waiting: number; working: number; killed: boolean; overDayCap?: boolean }) {
  const t = useT();
  const body = (
    <>
      <span className="flex items-center justify-between gap-2"><span className="truncate text-title-sm text-fg">{name}</span>{source && <DataSourceLabel source={source} />}</span>
      {/* Less text (PRD 0.57): a person and an agent icon with the count, the words for screen readers. A 0 shows as 0
          (design review of cf3c528), so Home's cards line up whatever their counts. */}
      <MetaRow>
        <MetaItem icon={PersonIcon} label={t("project.waiting", { n: waiting })}><Count value={waiting} /></MetaItem>
        <MetaItem icon={AgentIcon} label={t("project.working", { n: working })}><Count value={working} /></MetaItem>
        <MetaItem icon={WarningIcon} label={t("project.overDayCap")} hidden={!overDayCap} className="text-degraded-ink" iconClassName="text-degraded-ink">{t("project.overCap")}</MetaItem>
      </MetaRow>
      {killed && <span className="text-body-sm text-down-ink">{t("kill.title")}</span>}
    </>
  );
  // Without a page to open (the project page comes later), the card is not a link: nothing invites a press that goes nowhere.
  if (!href) return <div data-slot="project-card" className="grid gap-2 rounded-lg border border-line bg-card p-4 shadow-xs">{body}</div>;
  return <InteractiveCard asChild><Link href={href} className="grid gap-2 p-4">{body}</Link></InteractiveCard>;
}

/** A decision waiting for this viewer: the run, its gate, the project, how long it has waited; opens the decision. */
export function NeedsActionCard({ href, title, project, gate, waitedMs }: { href: string; number: number; title: string; project: string; gate: "g1" | "g2" | "g3" | "question" | "parked"; waitedMs: number }) {
  const t = useT();
  return (
    <InteractiveCard asChild>
      <Link href={href} className="grid gap-1 p-4">
        {/* The card's items sit at the start (InteractiveCard), so the title takes the full width to cut long ones. */}
        <span title={title} className="w-full min-w-0 truncate text-body text-fg">{title}</span>
        {/* Less text (PRD 0.57): a dot and the gate word, a folder and the project, a clock and the wait. */}
        <MetaRow>
          <span className="inline-flex items-center gap-1.5 text-body-sm font-medium text-fg"><span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />{t(`needs.gate.${gate}`)}</span>
          <MetaItem icon={FolderIcon} label={t("meta.project", { name: project })}>{project}</MetaItem>
          <MetaItem icon={TimeIcon} label={t("needs.waited", { ago: durText(t, waitedMs) })}>{ageWords(t, waitedMs)}</MetaItem>
        </MetaRow>
      </Link>
    </InteractiveCard>
  );
}

/** One activity entry: who acted, what happened, when; entries since the viewer's last visit say so in words. */
/** One event: who, its title (a known one in the viewer's language, with Show original), when, and its recorded text. */
export function ActivityRow({ actor, person, title, text, tasks, at, now, isNew = false, originalOpen = false }: { actor: Actor; person?: string; title: string; text: string; tasks?: { done: number; total: number }; at: number; now: number; isNew?: boolean; originalOpen?: boolean }) {
  const t = useT();
  return (
    <li data-slot="activity-row" data-new={isNew || undefined} className="grid gap-0.5 border-b border-line py-2 last:border-b-0">
      <span className="flex flex-wrap items-baseline gap-x-2">
        <ActorLabel actor={actor} person={person} />
        <span className="text-body-sm text-fg"><Translated words={titleWords(t, title)} defaultOpen={originalOpen} /></span>
        {tasks && <span className="text-caption text-fg-3 tabular">{t("work.tasks.count", tasks)}</span>}
        <span className="text-caption text-fg-3">{Math.max(0, now - at) < 60_000 ? t("age.now") : agoText(t, Math.max(0, now - at))}</span>
        {/* Less text (PRD 0.57): new since the last visit is an accent dot, "New" for screen readers. */}
        {isNew && <span className="inline-flex items-center self-center"><span aria-hidden="true" className="size-1.5 rounded-full bg-primary" /><span className="sr-only">{t("activity.newShort")}</span></span>}
      </span>
      {text && <span className="text-body-sm text-fg-2">{text}</span>}
    </li>
  );
}
