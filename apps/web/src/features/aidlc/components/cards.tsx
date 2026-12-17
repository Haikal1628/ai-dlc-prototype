"use client";
import { titleWords } from "../localize";
import { Translated } from "./translated";
import Link from "next/link";
import type { Actor } from "@starterkit/shared/aidlc/run";
import { InteractiveCard } from "@starterkit/ui/ds";
import type { T } from "../i18n";
import { useT } from "../i18n/lang";
import { agoText } from "./status-line";
import { ActorLabel, DataSourceLabel, type RunSource } from "./status";

/** A duration in words ("2 h"), for how long something has waited. */
export function durText(t: T, ms: number): string {
  const m = Math.floor(ms / 60_000);
  if (m < 1) return t("dur.short");
  if (m < 60) return t("dur.min", { n: m });
  const hours = Math.floor(m / 60);
  return hours < 48 ? t("dur.hours", { n: hours }) : t("dur.days", { n: Math.floor(hours / 24) });
}

/**
 * One project on Home: a link with its name, its data source, how many runs wait or work, the kill switch, and (for its
 * Owner and Admin) today's spend over the daily cap: a status, never a stop (Alvien's ruling, 2026-12-17).
 */
export function ProjectCard({ href, name, source, waiting, working, killed, overDayCap = false }: { href?: string; name: string; source?: RunSource; waiting: number; working: number; killed: boolean; overDayCap?: boolean }) {
  const t = useT();
  const body = (
    <>
      <span className="flex items-center justify-between gap-2"><span className="truncate text-title-sm text-fg">{name}</span>{source && <DataSourceLabel source={source} />}</span>
      <span className="text-body-sm text-fg-2">{t("project.waiting", { n: waiting })} · {t("project.working", { n: working })}</span>
      {killed && <span className="text-body-sm text-down-ink">{t("kill.title")}</span>}
      {overDayCap && <span className="text-body-sm text-degraded-ink">{t("project.overDayCap")}</span>}
    </>
  );
  // Without a page to open (the project page comes later), the card is not a link: nothing invites a press that goes nowhere.
  if (!href) return <div data-slot="project-card" className="grid gap-2 rounded-lg border border-line bg-card p-4 shadow-xs">{body}</div>;
  return <InteractiveCard asChild><Link href={href} className="grid gap-2 p-4">{body}</Link></InteractiveCard>;
}

/** A decision waiting for this viewer: the run, its gate, the project, how long it has waited; opens the decision. */
export function NeedsActionCard({ href, number, title, project, gate, waitedMs }: { href: string; number: number; title: string; project: string; gate: "g1" | "g2" | "question" | "parked"; waitedMs: number }) {
  const t = useT();
  return (
    <InteractiveCard asChild>
      <Link href={href} className="grid gap-1 p-4">
        <span className="flex items-baseline gap-2"><span className="font-mono text-caption text-fg-3">#{number}</span><span className="truncate text-body text-fg">{title}</span></span>
        <span className="text-body-sm text-fg-2">{t(`needs.gate.${gate}`)} · {project} · {t("needs.waited", { ago: durText(t, waitedMs) })}</span>
      </Link>
    </InteractiveCard>
  );
}

/** One activity entry: who acted, what happened, when; entries since the viewer's last visit say so in words. */
/** One event: who, its title (a known one in the viewer's language, with Show original), when, and its recorded text. */
export function ActivityRow({ actor, person, title, text, at, now, isNew = false, originalOpen = false }: { actor: Actor; person?: string; title: string; text: string; at: number; now: number; isNew?: boolean; originalOpen?: boolean }) {
  const t = useT();
  return (
    <li data-slot="activity-row" data-new={isNew || undefined} className="grid gap-0.5 border-b border-line py-2 last:border-b-0">
      <span className="flex flex-wrap items-baseline gap-x-2">
        <ActorLabel actor={actor} person={person} />
        <span className="text-body-sm text-fg"><Translated words={titleWords(t, title)} defaultOpen={originalOpen} /></span>
        <span className="text-caption text-fg-3">{agoText(t, Math.max(0, now - at))}</span>
        {isNew && <span className="rounded-sm bg-tray px-1.5 text-caption text-fg">{t("activity.new")}</span>}
      </span>
      {text && <span className="text-body-sm text-fg-2">{text}</span>}
    </li>
  );
}
