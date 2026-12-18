"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { BlockedButton, CountBadge, Notice } from "@starterkit/ui/ds";
import { formatDateTime } from "@starterkit/ui/lib/format";
import { cn } from "@starterkit/ui/lib/cn";
import { Button } from "@starterkit/ui/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@starterkit/ui/ui/dropdown-menu";
import { Icon } from "@starterkit/ui/ui/icon";
import { AddIcon, AlertsIcon, ChevronDownIcon, FolderIcon, SearchIcon, TimeIcon } from "@starterkit/ui/ui/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@starterkit/ui/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@starterkit/ui/ui/tooltip";
import { openPalette } from "@/components/shell/command-palette";
import { ThemeButton } from "@/components/shell/theme-button";
import { useAuth } from "@/lib/client/auth-context";
import { usePrefs } from "@/lib/client/prefs-context";
import { ageWords, durText } from "./components/dur-text";
import { MetaItem, MetaRow } from "./components/meta";
import { useT } from "./i18n/lang";
import { canRequest, defaultProject } from "./new-request-model";
import { barMode, cardRole, decisionHref, newRequestBlock, picked, stopped } from "./top-bar-model";
import { useAidlcHomeData } from "./use-aidlc-home";
import { withFrom } from "@/lib/shared/back-list";
import { HelpPanel } from "./components/help-panel";
import { helpRole } from "./help-v2";

/** The New request modal loads on its first press (AGENTS §9: a dialog that opens on click mounts through next/dynamic). */
const NewRequestDialog = dynamic(() => import("./new-request-dialog").then((m) => m.NewRequestDialog), { ssr: false });

/** How many waiting decisions the bell lists; the rest wait on Home. */
const BELL_MAX = 5;

/** Home's summary for every project (one source with the badge, the bell and the picker), and the picked project. */
export function useBar() {
  const q = useAidlcHomeData();
  const { prefs, update } = usePrefs();
  const projects = q.data?.projects ?? [];
  return { q, projects, selected: picked(projects, prefs.project), pick: (project: string | null) => update({ project }) };
}

/**
 * The AI-DLC top bar (PRD 12.4 "Bar atas"; decision 33, design 17 Dec): the page title's slot (lifted from the page
 * header from xl), then the project picker as a quiet text button, the search box with its shortcut, the mode as a dot
 * and words, the decision bell, the theme, and New request.
 */
export function AidlcBar() {
  const t = useT();
  const { projects, selected, pick } = useBar();
  const current = projects.find((p) => p.id === selected);
  return (
    <div data-slot="aidlc-bar" className="flex min-w-0 flex-1 flex-wrap items-center gap-3 max-xl:py-2 xl:flex-nowrap">
      {/* Decision 33: from xl the page's title row is lifted into this slot (base.css, data-lift-title); the spacer keeps
          it free and never takes a pointer or focus. */}
      <div aria-hidden="true" data-slot="title-slot" className="pointer-events-none hidden w-80 shrink-0 xl:block" />
      <div aria-hidden="true" className="min-w-0 flex-1" />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="max-w-64 shrink-0 text-fg-2" aria-label={t("bar.picker", { name: current?.name ?? t("bar.allProjects") })}>
            <span className="truncate">{current?.name ?? t("bar.allProjects")}</span>
            <Icon icon={ChevronDownIcon} className="size-3.5 shrink-0 text-fg-3" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          <DropdownMenuRadioGroup value={selected ?? ""} onValueChange={(v) => pick(v || null)}>
            <DropdownMenuRadioItem value="">{t("bar.allProjects")}<span className="ml-auto text-caption text-fg-3 tabular-nums">{projects.length}</span></DropdownMenuRadioItem>
            {projects.map((p) => <DropdownMenuRadioItem key={p.id} value={p.id}><span className="truncate">{p.name}</span></DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <button type="button" onClick={openPalette} aria-keyshortcuts="Meta+K Control+K"
        className="flex h-10 w-75 min-w-0 shrink xl:min-w-48 cursor-pointer max-md:order-last max-md:w-full items-center gap-2 rounded-full bg-tray px-4 text-left text-fg-3 transition-colors duration-(--dur-fast) hover:bg-inset">
        <Icon icon={SearchIcon} className="size-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate text-body-sm">{t("bar.search")}</span>
        {/* The shortcut as quiet text, no keycaps (curated bar, PRD 0.55); aria-keyshortcuts names it. */}
        <span aria-hidden="true" className="shrink-0 text-caption text-fg-3">Ctrl K</span>
      </button>
      <DecisionBell />
      <ThemeButton />
      <NewRequest />
      <HelpPanel role={helpRole(projects, selected)} />
    </div>
  );
}

/**
 * The mode once, beside the page title (curated bar, PRD 0.55): a dot and "Practice" or "Live"; on All projects it is
 * Live when any project is live. The shell puts it in every title row that names no status of its own (AppShell
 * `titleAside`); a project page names its own source there.
 */
export function AidlcMode() {
  const t = useT();
  const { projects, selected } = useBar();
  const mode = barMode(projects, selected);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span data-slot="aidlc-mode" data-mode={mode} tabIndex={0} className="flex shrink-0 items-center gap-1.5 rounded-sm text-body-sm text-fg-2 outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary">
          <span aria-hidden="true" className={cn("size-2 rounded-full", mode === "live" ? "bg-primary" : "bg-fg-4")} />
          {t(`bar.mode.${mode}`)}
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-64">{t(`bar.modeHelp.${mode}`)}</TooltipContent>
    </Tooltip>
  );
}

/**
 * "+ New request" (PRD 12.4, item 5): the bar's one solid button. It opens the modal on the project the page shows, else
 * the picked one, else the viewer's only one. Only a project's Requester, Product Owner or Admin sends requests to it.
 */
function NewRequest() {
  const t = useT();
  const path = usePathname();
  const { q, projects, selected } = useBar();
  const [open, setOpen] = useState(false);
  const allowed = projects.filter((p) => canRequest(p.roles));
  const page = path.match(/^\/aidlc\/projects\/([0-9a-f-]{36})/i)?.[1] ?? null;
  const block = newRequestBlock(!!q.data, allowed.length);
  const reason = block.reason && t(block.reason);
  return (
    <>
      {/* The full reason is the button's description; the short grey line under it only shows it, so screen readers skip
          it. Placed under the button inside the bar's height, it takes no width from the bar (decision 33 step 3c). */}
      <span className="relative inline-flex shrink-0">
        <BlockedButton reason={reason} caption={false} variant="create-solid" size="sm" className="shrink-0" onClick={() => setOpen(true)} data-help="new-request">
          <Icon icon={AddIcon} className="size-4" />{t("bar.new")}
        </BlockedButton>
        {block.line && <span data-slot="blocked-line" aria-hidden="true" className="pointer-events-none absolute top-full right-0 mt-0.5 text-caption whitespace-nowrap text-fg-3 max-xl:hidden">{t(block.line)}</span>}
      </span>
      {open && <NewRequestDialog projects={allowed.map((p) => ({ id: p.id, spaceId: p.spaceId, name: p.name }))}
        initial={defaultProject(allowed.map((p) => p.id), page, selected)} onClose={() => setOpen(false)} />}
    </>
  );
}

/** The decision bell (PRD 12.4, item 4): the count Home's badge shows, a short list, one click to the Decision card. */
function DecisionBell() {
  const t = useT();
  const { q } = useBar();
  const [open, setOpen] = useState(false);
  const total = q.data?.needsAction.total;
  const items = q.data?.needsAction.items.slice(0, BELL_MAX) ?? [];
  const label = total ? t("bar.bellLabel", { n: total }) : t("bar.bell");
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="secondary" size="icon" data-slot="decision-bell" aria-label={label} title={label} className="relative shrink-0">
          <Icon icon={AlertsIcon} className="size-4" />
          {!!total && <span aria-hidden="true" className="absolute -top-1.5 -right-1.5"><CountBadge className="bg-action text-action-fg">{total > 99 ? "99+" : total}</CountBadge></span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label={t("bar.bell")} className="grid w-96 gap-1 p-2">
        <h2 className="px-2 pt-1 pb-1 text-title-3">{t("bar.bell")}</h2>
        {q.isError ? <p className="px-2 pb-2 text-body-sm text-fg-2">{t("bar.bellFailed")}</p>
          : !items.length ? <p className="px-2 pb-2 text-body-sm text-fg-2">{t("bar.bellEmpty")}</p>
          : <ul className="grid gap-0.5">
            {items.map((c) => (
              <li key={`${c.runId}-${c.gate}`}>
                <Link href={withFrom(decisionHref(c.runId), "decisions")} onClick={() => setOpen(false)} className="grid gap-0.5 rounded-md px-2 py-1.5 hover:bg-tray">
                  <span className="truncate text-body-sm text-fg">{c.title}</span>
                  {/* Less text (PRD 0.57): a dot and the gate word, a folder and the project, a clock and the wait. */}
                  <MetaRow>
                    <span className="inline-flex items-center gap-1.5 text-body-sm font-medium text-fg"><span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />{t(`needs.gate.${c.gate === "answer" ? "question" : c.gate}`)}</span>
                    <MetaItem tip={false} icon={FolderIcon} label={t("meta.project", { name: c.projectName })}>{c.projectName}</MetaItem>
                    <MetaItem tip={false} icon={TimeIcon} label={t("needs.waited", { ago: durText(t, c.waitingMs) })}>{ageWords(t, c.waitingMs)}</MetaItem>
                  </MetaRow>
                </Link>
              </li>
            ))}
          </ul>}
        {!!total && total > items.length && <Link href="/aidlc" onClick={() => setOpen(false)} className="px-2 py-1.5 text-body-sm text-primary hover:underline">{t("bar.bellMore", { n: total - items.length })}</Link>}
      </PopoverContent>
    </Popover>
  );
}

/** Home's count in the sidebar (PRD 12.4): the same number as the bell; its words for screen readers. */
export function DecisionBadge() {
  const t = useT();
  const total = useBar().q.data?.needsAction.total;
  if (!total) return null;
  // Decision 33: grey text beside the item ("2 waiting"), action-fg on the current item; the rail keeps the number.
  const n = total > 99 ? "99+" : String(total);
  return <><span aria-hidden="true" className="text-caption font-medium text-fg-3 tabular group-data-current/nav:text-action-fg">{n}<span className="nav-badge-word">{t("bar.navWaiting", { n: "" }).replace(/^\s*/, " ")}</span></span><span className="sr-only">{t("bar.bellLabel", { n: total })}</span></>;
}

/** The kill switch banner under the bar (PRD 12.4): the stopped projects in the picker's scope, who turned it on, when. */
export function KillBanner() {
  const t = useT();
  const { projects, selected } = useBar();
  const page = usePathname().match(/^\/aidlc\/projects\/([0-9a-f-]{36})/i)?.[1] ?? null;
  const list = stopped(projects, selected, page);
  if (!list.length) return null;
  return (
    <div data-slot="kill-banner" className="grid gap-2 border-b border-line px-6 py-2">
      {list.map((k) => (
        <Notice key={k.id} tone="error">
          <strong className="font-medium">{t("bar.kill.title", { name: k.name })}</strong>{" "}
          {t(k.byName ? "bar.kill.by" : "bar.kill.bySystem", { name: k.byName ?? "", time: formatDateTime(Date.parse(k.at)) })}
        </Notice>
      ))}
    </div>
  );
}

/** The role on the sidebar's name card: the viewer's highest AI-DLC role, else their account's own roles. */
export function AidlcRole() {
  const t = useT();
  const { user } = useAuth();
  const role = cardRole(useBar().projects);
  return <>{role ? t(`projectRole.${role}`) : user.roles.join(", ") || t("bar.noRole")}</>;
}
