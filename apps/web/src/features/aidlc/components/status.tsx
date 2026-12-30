"use client";
import { type Actor, isAgentActor, isPersonActor, type Path, type Risk, type Role, type StatusKind } from "@starterkit/shared/aidlc/run";
import { Avatar, CategoryChip, type CategorySlot, type LegendItem, StatusChip } from "@starterkit/ui/ds";
import type { StatusTone } from "@starterkit/ui/lib/status";
import { cn } from "@starterkit/ui/lib/cn";
import { Icon } from "@starterkit/ui/ui/icon";
import { AgentIcon, PersonIcon, SystemIcon } from "@starterkit/ui/ui/icons";
import { statusTone } from "@/lib/shared/categories";
import type { T } from "../i18n";
import { useT } from "../i18n/lang";

/**
 * The five run statuses of PRD §12.7, each its own tone from the shared map (never a literal): working is under way,
 * waiting needs a person (amber), parked is stopped by a limit or condition (red, never the waiting tone), done is
 * verified or merged, rejected is closed on purpose (grey). The chip's word comes from the catalog.
 */
export const RUN_STATUS_TONE: Record<StatusKind, StatusTone> = {
  working: statusTone("running"), waiting: statusTone("unanswered"), parked: statusTone("parked"), done: statusTone("done"), rejected: statusTone("rejected"),
};
const KINDS: readonly StatusKind[] = ["working", "waiting", "parked", "done", "rejected"];

export function RunStatusChip({ kind }: { kind: StatusKind }) {
  const t = useT();
  return <StatusChip health={RUN_STATUS_TONE[kind]} label={t(`status.${kind}`)} />;
}
/** The legend for a card that shows run statuses (`Panel legend`). */
export const runStatusLegend = (t: T): LegendItem[] => KINDS.map((k) => ({ health: RUN_STATUS_TONE[k], label: t(`status.${k}`), description: t(`statusHelp.${k}`) }));

/** Path and risk are categories, not health: categorical slots, the value in words. */
const PATH_SLOT: Record<Path, CategorySlot> = { light: "teal", full: "violet" };
const RISK_SLOT: Record<Risk, CategorySlot> = { High: "pink", Medium: 3, Low: "neutral" };
export function PathBadge({ path }: { path: Path }) {
  const t = useT();
  return <CategoryChip slot={PATH_SLOT[path]} label={t(`path.${path}`)} />;
}
export function RiskBadge({ risk }: { risk: Risk }) {
  const t = useT();
  return <CategoryChip slot={RISK_SLOT[risk]} label={t(`risk.${risk}`)} />;
}

export type RunSource = "live" | "recorded" | "sample";
/**
 * Live, Recorded or a sample project's made-up data (decision 34: no Practice mode, so nobody works in a sample; TR-09: it
 * is never called Live): a dot and always visible text (TR rules), what it means as the title and for screen readers.
 */
export function DataSourceLabel({ source, className }: { source: RunSource; className?: string }) {
  const t = useT();
  return (
    <span data-slot="data-source" data-source={source} title={t(`sourceHelp.${source}`)}
      className={cn("inline-flex items-center gap-1.5 text-body-sm text-fg-2", source === "live" && "text-fg", className)}>
      {/* Decision 33: a dot and words, like the bar's mode (never an outlined chip); Live takes the primary dot. */}
      <span aria-hidden="true" className={cn("size-2 rounded-full", source === "live" ? "bg-primary" : "bg-fg-4")} />
      {t(`source.${source}`)}<span className="sr-only">. {t(`sourceHelp.${source}`)}</span>
    </span>
  );
}

/** "Verified by system" for evidence the system checked, "Agent explanation" for an agent's own words. */
export function SourceMark({ kind }: { kind: "system" | "agent" }) {
  const t = useT();
  return (
    <span data-slot="source-mark" data-kind={kind} className={cn("inline-flex items-center rounded-sm px-1.5 text-caption", kind === "system" ? "bg-tray text-fg" : "border border-dashed border-line-strong text-fg-3")}>
      {t(`mark.${kind}`)}
    </span>
  );
}

type ActorKind = "person" | "agent" | "system";
const kindOf = (a: Actor): ActorKind => (isPersonActor(a) ? "person" : isAgentActor(a) ? "agent" : "system");
/** Who acted: the person's name if any, the job name (decision 19), and the kind in words. */
const SYSTEM_SUFFIX = / \((system|sistem)\)$/;
const KIND_ICON = { person: PersonIcon, agent: AgentIcon, system: SystemIcon } as const;

export function ActorLabel({ actor, person, className }: { actor: Actor; person?: string; className?: string }) {
  const t = useT();
  const kind = kindOf(actor);
  return (
    <span data-slot="actor-label" data-kind={kind} className={cn("inline-flex min-w-0 items-baseline gap-1.5 text-body-sm", className)}>
      {person && <span className="truncate text-fg">{person}</span>}
      {/* The kind icon beside it says "system" (less text review): the shown name drops its "(system)" suffix here only. */}
      <span className={cn("truncate", person ? "text-fg-3" : "text-fg")}>{t.actor(actor).replace(SYSTEM_SUFFIX, "")}</span>
      {/* Less text (PRD 0.57): the kind is an icon (person, agent, system); its word stays for screen readers. */}
      <Icon icon={KIND_ICON[kind]} size={16} strokeWidth={2.5} aria-hidden="true" className="shrink-0 self-center text-fg-3" />
      <span className="sr-only">({t(`actorKind.${kind}`)})</span>
    </span>
  );
}

/** A person with their AI-DLC role: avatar, name, the role's job name. */
export function PersonRoleChip({ name, seed, role }: { name: string; seed?: string; role: Role }) {
  const t = useT();
  return (
    <span data-slot="person-role" className="inline-flex min-w-0 items-center gap-2 text-body-sm">
      <Avatar name={name} seed={seed} size={24} />
      <span className="truncate text-fg">{name}</span>
      <span className="truncate text-caption text-fg-3">{t.actor(role)}</span>
    </span>
  );
}
